import { Hono } from 'hono';
import { z } from 'zod';
import type { AppEnv } from '../env';
import { success, Errors } from '../lib/errors';
import { serviceClient } from '../lib/supabase';
import { parseBody } from '../lib/validate';
import { audit } from '../lib/audit';
import { strictLimit } from '../middleware/rate-limit';
import { authMiddleware } from '../middleware/auth';

/**
 * First-admin bootstrap.
 *
 * Fail-closed design:
 *  1. By-eshtaghal bas while el workspace ma 3andaha-ZERO super admins.
 *  2. El caller LAZEM yekoon authenticated (authMiddleware), email-verified,
 *     w by-claim lel nafso bas - el userId by-gey men el session mosh el body.
 *  3. Ba3d el insert bn-re-count w bn-rollback law et-za2ad race (TOCTOU guard).
 *  4. El action by-et-log fel audit. Ba3d ma el admin el awal y-goom el endpoint da
 *     by-koon inert lel abad - el admin grants el gaya by-tet3mel men el roles UI el 3adi.
 *
 * El offline path el moka-aded howa `npm run bootstrap:admin`.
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

app.post('/api/bootstrap/claim', authMiddleware, async (c) => {
  const auth = c.get('auth');
  const db = serviceClient(c.env);
  const { count } = await db
    .from('user_roles')
    .select('user_id', { count: 'exact', head: true })
    .eq('roles.key', 'super_admin');
  if ((count ?? 0) > 0) throw Errors.forbidden('Setup is already complete. Use the Roles UI to grant admin access.');

  // el grant lel caller nafso bas - mat-dehsh userId gheyr beta3ak fel body
  const body = await parseBody(c, z.object({ userId: z.string().uuid() }));
  if (body.userId !== auth.userId) throw Errors.forbidden('You can only claim setup for your own account.');

  const { data: user, error: userErr } = await db.auth.admin.getUserById(body.userId);
  if (userErr || !user.user) throw Errors.notFound('No such user.');
  if (!user.user.email_confirmed_at) throw Errors.badRequest('Verify your email address first.');

  const { data: role, error: roleErr } = await db.from('roles').select('id').eq('key', 'super_admin').single();
  if (roleErr || !role) throw Errors.internal('System roles missing - run migrations.');

  const { error: grantErr } = await db.from('user_roles').insert({ user_id: body.userId, role_id: role.id });
  if (grantErr) throw Errors.conflict('Could not grant the role (maybe already granted).');

  // TOCTOU guard: law race et-la2et 2 claims w homa et-hato fe nafs el wa2t,
  // bn-re-count w bn-shiel el grant da law 2eedna kanet el tanya
  const { count: postCount } = await db
    .from('user_roles')
    .select('user_id', { count: 'exact', head: true })
    .eq('roles.key', 'super_admin');
  if ((postCount ?? 0) > 1) {
    await db.from('user_roles').delete().eq('user_id', body.userId).eq('role_id', role.id);
    throw Errors.conflict('Another admin claimed setup concurrently. Try again.');
  }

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
