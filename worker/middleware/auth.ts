import type { Context, Next } from 'hono';
import type { AppEnv, AuthContext } from '../env';
import { serviceClient, userClient } from '../lib/supabase';
import { Errors } from '../lib/errors';
import { logLoginEvent } from '../lib/audit';
import { base64UrlDecode } from '../lib/crypto';

/**
 * By-verify el Supabase JWT **locally** 3an tareek el JWKS beta3 el project
 * (ma feesh network round-trip lel Supabase Auth), ba3dein by-load el profile
 * + RBAC data be parallel queries w short-lived in-process cache lel
 * roles/permissions. Law el local verification mosh momken by-fallback lel
 * remote verification. By-fail closed lel disabled accounts.
 */

// ------------------------------------------------------------- JWKS cache ---
type Jwk = JsonWebKey & { kid: string; kty: string; alg: string; crv?: string; n?: string; e?: string; x?: string; y?: string };
let jwks: { keys: Jwk[]; expires: number } | null = null;
let jwksFailedUntil = 0;

async function getJwks(env: AppEnv['Bindings']): Promise<Jwk[]> {
  if (jwks && jwks.expires > Date.now()) return jwks.keys;
  if (jwksFailedUntil > Date.now()) return []; // failure hadi - mat3awedsh kol request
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
    // legacy JWT projects ma by3ardo JWKS - stop retrying l-mudda 10 minutes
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
  // legacy HS256 tokens mosh momken yet-verifeyed men gheyr el JWT secret - defer to remote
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

// Full auth context per access token: kol request gowa el TTL bn-serve kol
// 7aga men el memory (zero outbound calls). El disabled/banned users byet-handlo
// be: (a) purgeAuthCache 3ala el disable action, (b) Supabase ban
// by-revoke el refresh tokens, (c) RLS policies by-check is_active.
type AuthCore = {
  userId: string;
  email: string | null;
  fullName: string;
  employeeId: string | null;
  roles: string[];
  permissions: string[];
  // aal el token el 2asly - lazem yet-check 3ala kol request (cached w cold)
  // 3ashan el MFA enforcement mayt-6a3sh bel cache
  aal: string;
  expires: number;
};
const authCache = new Map<string, AuthCore>();
const AUTH_TTL = 30_000;

// el roles el lazem AAL2 (MFA) 3ala kol request
const PRIVILEGED = ['super_admin', 'ceo', 'hr_manager', 'finance_manager'];

/** By-purge kol el cached auth contexts beta3et user (call 3ala disable/role change). */
export function purgeAuthCache(userId: string): void {
  for (const [k, v] of authCache) if (v.userId === userId) authCache.delete(k);
}

/** By-purge el cache el kolo - call ba3d role/permission matrix changes 3ashan
 *  el holders may-estesmerosh bel permissions el maso7a lel akher TTL. */
export function purgeAllAuthCache(): void {
  authCache.clear();
}

async function hashToken(token: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token));
  return Array.from(new Uint8Array(digest)).map((b) => b.toString(16).padStart(2, '0')).join('');
}

// ------------------------------------------------------------- the middleware ---

/** By-read el claims beta3 el JWT men 8eir verification — bet-esta5dem BAS ba3d
 *  ma el token yet-verify 3an tareek el remote getUser (el 2asleya et-2akadet).
 *  El legacy JWT projects (JWKS 404) el local verify by-fashel fehom, fa el
 *  fallback da howa el taree2 3ashan negib el aal beta3 el token. */
function decodeJwtAal(token: string): string | null {
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  try {
    const payload = JSON.parse(new TextDecoder().decode(base64UrlDecode(parts[1]))) as { aal?: string };
    return payload.aal ?? null;
  } catch {
    return null;
  }
}

export async function authMiddleware(c: Context<AppEnv>, next: Next) {
  const header = c.req.header('Authorization');
  const token = header?.startsWith('Bearer ') ? header.slice(7) : null;
  if (!token) throw Errors.unauthorized();

  const env = c.env;
  const db = serviceClient(c.env ?? env);
  void db;

  // 1. by-verify el token - locally law momken, remote fallback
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
    // el token et-authenticate men GoTrue (el source of truth) fa el aal claim
    // beta3o amin — mn-8eer da el legacy-JWT fallback by-ramy el aal w kol
    // privileged user yefdal 3ala el MFA gate lel abad (JWKS 404)
    const remoteAal = decodeJwtAal(token);
    if (remoteAal) tokenAal = remoteAal;
  }

  // 2. by-serve el auth context el kolo men el cache lamma fresh (zero outbound calls)
  const cacheKey = await hashToken(token);
  const cachedCore = authCache.get(cacheKey);
  if (cachedCore && cachedCore.expires > Date.now()) {
    // MFA re-check 3ala el cached path kaman - el aal byt-verify fel step 1
    // fa hena ne-re-enforce el rule dedd el token el 2asly mosh el cache
    if (cachedCore.roles.some((r) => PRIVILEGED.includes(r)) && tokenAal !== 'aal2') {
      throw Errors.mfaRequired();
    }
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

  // 3. cold path: by-load profile + roles + employee be parallel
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

  // MFA enforcement: el privileged roles lazem yekoon 3andeha AAL2 session (TOTP).
  // El check hena 3amad: LAZEM yekoon ABEL el authCache.set - law et-cache awalan
  // el request el 2adim benafs el token hay-explode el bypass fel cached path.
  // El MFA setup/challenge by7sal client-side dedd Supabase Auth
  // (shoof src/pages/auth/MfaSetup.tsx); el worker bas byerfaud el aal1 tokens.
  if (roleData.roles.some((r) => PRIVILEGED.includes(r)) && tokenAal !== 'aal2') {
    throw Errors.mfaRequired();
  }

  authCache.set(cacheKey, {
    userId,
    email: profile.email,
    fullName: profile.full_name,
    employeeId: (empRes.data as unknown as { id: string } | null)?.id ?? null,
    roles: roleData.roles,
    permissions: roleData.permissions,
    aal: tokenAal,
    expires: Date.now() + AUTH_TTL,
  });
  for (const [k, v] of authCache) if (v.expires < Date.now()) authCache.delete(k);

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
