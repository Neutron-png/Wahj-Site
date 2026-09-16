import { Hono } from 'hono';
import { z } from 'zod';
import type { AppEnv } from '../env';
import { success, Errors } from '../lib/errors';
import { serviceClient } from '../lib/supabase';
import { authMiddleware } from '../middleware/auth';
import { strictLimit } from '../middleware/rate-limit';
import { parseBody, parseQuery } from '../lib/validate';
import { audit, activity, logLoginEvent } from '../lib/audit';

const app = new Hono<AppEnv>();
// auth middleware lel kol el gowa el module da MA-DA /api/auth/* — el
// login-event endpoint lazem y-qabel callers men gheyr authentication (failed logins).
app.use('/api/*', async (c, next) => {
  if (c.req.path.startsWith('/api/auth/')) return next();
  await authMiddleware(c, next);
});

// ------------------------------------------- POST /auth/login-event (public) ---
// Client-side audit trail lel login/logout/failed attempts. Rate limited w
// validated; by-et-saf fel service role 3ashan el table mosh client-writable.
app.post('/api/auth/login-event', strictLimit, async (c) => {
  const body = await parseBody(
    c,
    z.object({
      event: z.enum(['login', 'logout', 'failed', 'password_reset']),
      email: z.string().trim().email().max(200).optional(),
    }),
  );
  const db = serviceClient(c.env);
  await logLoginEvent(
    db,
    null,
    body.email ?? null,
    body.event,
    c.req.header('CF-Connecting-IP') ?? null,
    c.req.header('User-Agent') ?? null,
  );
  return success(c, { ok: true });
});

// ------------------------------------------------------------------ GET /me ---
app.get('/api/me', async (c) => {
  const auth = c.get('auth');
  const db = serviceClient(c.env);
  const [{ data: profile }, { data: employee }, { data: roleRows }] = await Promise.all([
    db.from('profiles').select('id, email, full_name, avatar_url, is_active, mfa_enrolled, last_login_at, created_at').eq('id', auth.userId).single(),
    db
      .from('employees')
      .select('*, departments!employees_department_id_fkey(id, name), manager:employees!manager_id(id, profile_id, profiles!employees_profile_id_fkey(full_name))')
      .eq('profile_id', auth.userId)
      .is('deleted_at', null)
      .maybeSingle(),
    db.from('user_roles').select('roles(id, key, name)').eq('user_id', auth.userId),
  ]);
  const roles = (roleRows ?? []).map((r) => (r as unknown as { roles: { id: string; key: string; name: string } }).roles);
  return success(c, {
    profile,
    employee: employee ?? null,
    roles,
    permissions: [...auth.permissions],
  });
});

// ----------------------------------------------------------------- PATCH /me ---
app.patch('/api/me', async (c) => {
  const auth = c.get('auth');
  const body = await parseBody(
    c,
    z.object({
      fullName: z.string().trim().min(1).max(120).optional(),
      avatarUrl: z.string().url().max(500).optional().nullable(),
    }),
  );
  const db = serviceClient(c.env);
  const patch: Record<string, unknown> = {};
  if (body.fullName !== undefined) patch.full_name = body.fullName;
  if (body.avatarUrl !== undefined) patch.avatar_url = body.avatarUrl;
  if (Object.keys(patch).length === 0) throw Errors.badRequest('Nothing to update.');
  const { data, error } = await db.from('profiles').update(patch).eq('id', auth.userId).select().single();
  if (error) throw Errors.internal('Profile update failed.');
  await activity(db, auth.userId, 'profile.update', 'profile', auth.userId);
  return success(c, data);
});

// ------------------------------------------------- POST /me/change-password ---
app.post('/api/me/change-password', strictLimit, async (c) => {
  const auth = c.get('auth');
  const body = await parseBody(
    c,
    z.object({
      currentPassword: z.string().min(1).max(200),
      newPassword: z.string().min(12, 'New password must be at least 12 characters').max(200),
    }),
  );
  const db = serviceClient(c.env);
  // by-verify el current password be sign in
  const { error: signInError } = await db.auth.signInWithPassword({
    email: auth.email,
    password: body.currentPassword,
  });
  if (signInError) throw Errors.unauthorized('Current password is incorrect.');
  const { error: updateError } = await db.auth.admin.updateUserById(auth.userId, { password: body.newPassword });
  if (updateError) throw Errors.internal('Password update failed.');
  await audit(db, auth, 'auth.password_changed', 'profile', auth.userId);
  return success(c, { changed: true });
});

// ------------------------------------------------------ GET /me/login-events ---
app.get('/api/me/login-events', async (c) => {
  const auth = c.get('auth');
  const q = parseQuery(c, z.object({ limit: z.coerce.number().int().min(1).max(100).default(25) }));
  const db = serviceClient(c.env);
  const { data, error } = await db
    .from('login_events')
    .select('id, event, ip, user_agent, created_at')
    .eq('user_id', auth.userId)
    .order('created_at', { ascending: false })
    .limit(q.limit);
  if (error) throw Errors.internal();
  return success(c, data);
});

// --------------------------------------------- POST /me/revoke-other-sessions ---
app.post('/api/me/revoke-other-sessions', strictLimit, async (c) => {
  const auth = c.get('auth');
  const db = serviceClient(c.env);
  // El ban lel second wa7eda by-force Supabase Auth y-revoke kol el refresh tokens;
  // el client by-refresh foran be el in-memory access token beta3o, w ba3dein
  // bn-shel el ban. Kol device tanya lazem t-sign in tani.
  const { error: banErr } = await db.auth.admin.updateUserById(auth.userId, { ban_duration: '1s' });
  if (banErr) throw Errors.internal('Could not revoke sessions.');
  const { error: unbanErr } = await db.auth.admin.updateUserById(auth.userId, { ban_duration: 'none' });
  if (unbanErr) console.error('[revoke-sessions:unban-failed]', auth.userId);
  await audit(db, auth, 'auth.sessions_revoked', 'profile', auth.userId);
  return success(c, { revoked: true });
});

export default app;
