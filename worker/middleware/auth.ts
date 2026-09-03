import type { Context, Next } from 'hono';
import type { AppEnv, AuthContext } from '../env';
import { serviceClient, userClient } from '../lib/supabase';
import { Errors } from '../lib/errors';
import { logLoginEvent } from '../lib/audit';
import { base64UrlDecode } from '../lib/crypto';

/**
 * Verifies the Supabase JWT **locally** via the project's JWKS (no network
 * round-trip to Supabase Auth), then loads the profile + RBAC data with
 * parallel queries and a short-lived in-process cache for roles/permissions.
 * Falls back to remote verification if local verification is not possible.
 * Fails closed for disabled accounts.
 */

// ------------------------------------------------------------- JWKS cache ---
type Jwk = JsonWebKey & { kid: string; kty: string; alg: string; crv?: string; n?: string; e?: string; x?: string; y?: string };
let jwks: { keys: Jwk[]; expires: number } | null = null;
let jwksFailedUntil = 0;

async function getJwks(env: AppEnv['Bindings']): Promise<Jwk[]> {
  if (jwks && jwks.expires > Date.now()) return jwks.keys;
  if (jwksFailedUntil > Date.now()) return []; // recent failure - don't retry every request
  try {
    const res = await fetch(`${env.SUPABASE_URL}/auth/v1/jwks`, {
      headers: { apikey: env.SUPABASE_SERVICE_ROLE_KEY },
    });
    if (!res.ok) throw new Error(`jwks ${res.status}`);
    const data = (await res.json()) as { keys: Jwk[] };
    jwks = { keys: data.keys ?? [], expires: Date.now() + 3600_000 };
    jwksFailedUntil = 0;
    return jwks.keys;
  } catch (err) {
    console.error('[auth:jwks-failed]', err);
    // legacy JWT projects expose no JWKS - stop retrying for 10 minutes
    jwksFailedUntil = Date.now() + 600_000;
    return [];
  }
}

type LocalClaims = { userId: string; email: string | null; aal: string };

async function verifyTokenLocally(token: string, env: AppEnv['Bindings']): Promise<LocalClaims | null> {
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  let header: { alg: string; kid?: string };
  let payload: { sub?: string; email?: string; exp?: number; iss?: string; aal?: string };
  try {
    header = JSON.parse(new TextDecoder().decode(base64UrlDecode(parts[0])));
    payload = JSON.parse(new TextDecoder().decode(base64UrlDecode(parts[1])));
  } catch {
    return null;
  }
  if (!payload.sub || !payload.exp || payload.exp * 1000 < Date.now()) return null;
  // legacy HS256 tokens cannot be verified without the JWT secret - defer to remote
  if (header.alg !== 'ES256' && header.alg !== 'RS256') return null;

  const keys = await getJwks(env);
  const key = header.kid ? keys.find((k) => k.kid === header.kid) : keys[0];
  if (!key) return null;

  try {
    const cryptoKey =
      header.alg === 'ES256'
        ? await crypto.subtle.importKey('jwk', key, { name: 'ECDSA', namedCurve: 'P-256' } as unknown as EcdsaParams, false, ['verify'])
        : await crypto.subtle.importKey('jwk', key, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' } as unknown as RsaHashedImportParams, false, ['verify']);
    const sigBuf = base64UrlDecode(parts[2]).buffer as ArrayBuffer;
    const dataBuf = new TextEncoder().encode(`${parts[0]}.${parts[1]}`);
    const ok = await crypto.subtle.verify(
      header.alg === 'ES256' ? { name: 'ECDSA', hash: 'SHA-256' } : 'RSASSA-PKCS1-v1_5',
      cryptoKey,
      sigBuf,
      dataBuf,
    );
    if (!ok) return null;
    return { userId: payload.sub, email: payload.email ?? null, aal: payload.aal ?? 'aal1' };
  } catch (err) {
    console.error('[auth:local-verify-failed]', err);
    return null;
  }
}

// Full auth context per access token: on every request within the TTL we serve
// everything from memory (zero outbound calls). Disabled/banned users are
// handled by: (a) purgeAuthCache on the disable action, (b) Supabase ban
// revoking refresh tokens, (c) RLS policies that check is_active.
type AuthCore = {
  userId: string;
  email: string | null;
  fullName: string;
  employeeId: string | null;
  roles: string[];
  permissions: string[];
  expires: number;
};
const authCache = new Map<string, AuthCore>();
const AUTH_TTL = 30_000;

/** Purges all cached auth contexts for a user (call on disable/role change). */
export function purgeAuthCache(userId: string): void {
  for (const [k, v] of authCache) if (v.userId === userId) authCache.delete(k);
}

async function hashToken(token: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token));
  return Array.from(new Uint8Array(digest)).map((b) => b.toString(16).padStart(2, '0')).join('');
}

// ------------------------------------------------------------- the middleware ---
export async function authMiddleware(c: Context<AppEnv>, next: Next) {
  const header = c.req.header('Authorization');
  const token = header?.startsWith('Bearer ') ? header.slice(7) : null;
  if (!token) throw Errors.unauthorized();

  const env = c.env;
  const db = serviceClient(c.env ?? env);
  void db;

  // 1. verify the token - locally when possible, remote as fallback
  let userId: string | null = null;
  let tokenEmail: string | null = null;
  let tokenAal = 'aal1';
  const local = await verifyTokenLocally(token, env);
  if (local) {
    userId = local.userId;
    tokenEmail = local.email;
    tokenAal = local.aal;
  } else {
    const client = userClient(env, token);
    const { data: userData, error: userErr } = await client.auth.getUser(token);
    if (userErr || !userData?.user) throw Errors.unauthorized('Invalid or expired session.');
    userId = userData.user.id;
    tokenEmail = userData.user.email ?? null;
  }

  // 2. serve the entire auth context from cache when fresh (zero outbound calls)
  const cacheKey = await hashToken(token);
  const cachedCore = authCache.get(cacheKey);
  if (cachedCore && cachedCore.expires > Date.now()) {
    c.set('auth', {
      userId: cachedCore.userId,
      email: tokenEmail ?? cachedCore.email ?? "",
      fullName: cachedCore.fullName,
      isActive: true,
      employeeId: cachedCore.employeeId,
      roles: cachedCore.roles,
      permissions: new Set(cachedCore.permissions),
      ip: ipOf(c),
      userAgent: c.req.header('User-Agent') ?? null,
    });
    await next();
    return;
  }

  // 3. cold path: load profile + roles + employee in parallel
  const dbMain = serviceClient(env);
  const rolesPromise = (async () => {
    const { data: roleRows, error } = await dbMain
      .from('user_roles')
      .select('role_id, roles(key)')
      .eq('user_id', userId!);
    if (error) throw error;
    const roles: string[] = [];
    const roleIds: string[] = [];
    for (const row of (roleRows ?? []) as unknown as { role_id: string; roles: { key: string } | null }[]) {
      if (row.roles?.key) {
        roles.push(row.roles.key);
        roleIds.push(row.role_id);
      }
    }
    if (roles.includes('super_admin')) {
      const { data: allPerms } = await dbMain.from('permissions').select('key');
      return { roles, permissions: (allPerms ?? []).map((p) => p.key) };
    }
    if (roleIds.length === 0) return { roles, permissions: [] as string[] };
    const { data: permRows } = await dbMain
      .from('role_permissions')
      .select('permissions(key)')
      .in('role_id', roleIds);
    const permissions: string[] = [];
    for (const row of (permRows ?? []) as unknown as { permissions: { key: string } | null }[]) {
      if (row.permissions?.key) permissions.push(row.permissions.key);
    }
    return { roles, permissions };
  })();

  const [profileRes, roleRes, empRes] = await Promise.all([
    dbMain
      .from('profiles')
      .select('id, email, full_name, is_active')
      .eq('id', userId)
      .maybeSingle(),
    rolesPromise,
    dbMain.from('employees').select('id').eq('profile_id', userId!).is('deleted_at', null).maybeSingle(),
  ]);

  const profile = profileRes.data as unknown as { id: string; email: string; full_name: string; is_active: boolean } | null;
  if (!profile) throw Errors.unauthorized('Account not provisioned for this workspace.');
  if (!profile.is_active) {
    await logLoginEvent(dbMain, userId, profile.email, 'failed', ipOf(c), c.req.header('User-Agent') ?? null, 'account_disabled');
    throw Errors.disabled();
  }

  const roleData = await roleRes;
  authCache.set(cacheKey, {
    userId,
    email: profile.email,
    fullName: profile.full_name,
    employeeId: (empRes.data as unknown as { id: string } | null)?.id ?? null,
    roles: roleData.roles,
    permissions: roleData.permissions,
    expires: Date.now() + AUTH_TTL,
  });
  for (const [k, v] of authCache) if (v.expires < Date.now()) authCache.delete(k);

  // MFA enforcement: privileged roles must hold an AAL2 session (TOTP).
  // The MFA setup/challenge happens client-side against Supabase Auth
  // (see src/pages/auth/MfaSetup.tsx); the worker simply refuses aal1 tokens.
  const PRIVILEGED = ['super_admin', 'ceo', 'hr_manager', 'finance_manager'];
  if (roleData.roles.some((r) => PRIVILEGED.includes(r)) && tokenAal !== 'aal2') {
    throw Errors.mfaRequired();
  }

  const auth: AuthContext = {
    userId,
    email: tokenEmail ?? profile.email,
    fullName: profile.full_name,
    isActive: profile.is_active,
    employeeId: (empRes.data as unknown as { id: string } | null)?.id ?? null,
    roles: roleData.roles,
    permissions: new Set(roleData.permissions),
    ip: ipOf(c),
    userAgent: c.req.header('User-Agent') ?? null,
  };
  c.set('auth', auth);
  await next();
}

export function ipOf(c: Context<AppEnv>): string | null {
  return (
    c.req.header('CF-Connecting-IP') ??
    c.req.header('X-Forwarded-For')?.split(',')[0]?.trim() ??
    null
  );
}
