import { Hono } from 'hono';
import { z } from 'zod';
import type { AppEnv } from '../env';
import { success, Errors } from '../lib/errors';
import { serviceClient } from '../lib/supabase';
import { parseBody } from '../lib/validate';
import { audit } from '../lib/audit';
import { strictLimit } from '../middleware/rate-limit';

/**
 * First-admin bootstrap.
 *
 * Fail-closed design:
 *  1. Only works while the workspace has ZERO super admins.
 *  2. The caller must already be an authenticated, email-verified Supabase user
 *     (they sign up / accept the invite first).
 *  3. The action is audit-logged. After the first admin exists this endpoint is
 *     permanently inert - subsequent admin grants use the normal roles UI.
 *
 * The equivalent offline path is `npm run bootstrap:admin`.
 */
const app = new Hono<AppEnv>();

app.use('/api/bootstrap/*', strictLimit);

app.post('/api/bootstrap/status', async (c) => {
  const db = serviceClient(c.env);
  const { count } = await db
    .from('user_roles')
    .select('user_id', { count: 'exact', head: true })
    .eq('roles.key', 'super_admin');
  return success(c, { bootstrapped: (count ?? 0) > 0 });
});

app.post('/api/bootstrap/claim', async (c) => {
  const db = serviceClient(c.env);
  const { count } = await db
    .from('user_roles')
    .select('user_id', { count: 'exact', head: true })
    .eq('roles.key', 'super_admin');
  if ((count ?? 0) > 0) throw Errors.forbidden('Setup is already complete. Use the Roles UI to grant admin access.');

  const body = await parseBody(c, z.object({ userId: z.string().uuid() }));
  const { data: user, error: userErr } = await db.auth.admin.getUserById(body.userId);
  if (userErr || !user.user) throw Errors.notFound('No such user.');
  if (!user.user.email_confirmed_at) throw Errors.badRequest('Verify your email address first.');

  const { data: role, error: roleErr } = await db.from('roles').select('id').eq('key', 'super_admin').single();
  if (roleErr || !role) throw Errors.internal('System roles missing - run migrations.');

  const { error: grantErr } = await db.from('user_roles').insert({ user_id: body.userId, role_id: role.id });
  if (grantErr) throw Errors.conflict('Could not grant the role (maybe already granted).');

  await db.from('activity_logs').insert({
    actor_id: body.userId,
    action: 'bootstrap.super_admin_granted',
    entity: 'profile',
    entity_id: body.userId,
  });
  await audit(
    db,
    { userId: body.userId, email: user.user.email ?? null, ip: c.req.header('CF-Connecting-IP') ?? null, userAgent: c.req.header('User-Agent') ?? null },
    'bootstrap.super_admin_granted',
    'profile',
    body.userId,
    null,
    { role: 'super_admin' },
  );
  return success(c, { granted: true });
});

export default app;
