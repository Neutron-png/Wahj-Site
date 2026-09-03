import { Hono } from 'hono';
import { z } from 'zod';
import type { AppEnv } from '../env';
import { success, Errors } from '../lib/errors';
import { serviceClient } from '../lib/supabase';
import { authMiddleware } from '../middleware/auth';
import { requirePermission } from '../middleware/rbac';
import { parseQuery, paginationSchema } from '../lib/validate';

const app = new Hono<AppEnv>();
app.use('/api/*', authMiddleware);

// ------------------------------------------------------------------ list ---
app.get('/api/notifications', requirePermission('notifications.view'), async (c) => {
  const auth = c.get('auth');
  const q = parseQuery(c, paginationSchema.extend({ unreadOnly: z.enum(['true', 'false']).default('false') }));
  const db = serviceClient(c.env);
  let query = db.from('notifications').select('*', { count: 'exact' }).eq('user_id', auth.userId);
  if (q.unreadOnly === 'true') query = query.is('read_at', null);
  const from = (q.page - 1) * q.perPage;
  const { data, error, count } = await query.order('created_at', { ascending: false }).range(from, from + q.perPage - 1);
  if (error) throw Errors.internal();
  return success(c, { items: data ?? [], page: q.page, perPage: q.perPage, total: count ?? 0 });
});

app.get('/api/notifications/unread-count', requirePermission('notifications.view'), async (c) => {
  const db = serviceClient(c.env);
  const { count } = await db
    .from('notifications')
    .select('id', { count: 'exact', head: true })
    .eq('user_id', c.get('auth').userId)
    .is('read_at', null);
  return success(c, { count: count ?? 0 });
});

app.post('/api/notifications/:id/read', requirePermission('notifications.view'), async (c) => {
  const auth = c.get('auth');
  const id = c.req.param('id');
  const db = serviceClient(c.env);
  const { error } = await db.from('notifications').update({ read_at: new Date().toISOString() }).eq('id', id).eq('user_id', auth.userId);
  if (error) throw Errors.internal();
  return success(c, { ok: true });
});

app.post('/api/notifications/read-all', requirePermission('notifications.view'), async (c) => {
  const db = serviceClient(c.env);
  const { error } = await db
    .from('notifications')
    .update({ read_at: new Date().toISOString() })
    .eq('user_id', c.get('auth').userId)
    .is('read_at', null);
  if (error) throw Errors.internal();
  return success(c, { ok: true });
});

app.delete('/api/notifications/:id', requirePermission('notifications.view'), async (c) => {
  const auth = c.get('auth');
  const db = serviceClient(c.env);
  const { error } = await db.from('notifications').delete().eq('id', c.req.param('id')).eq('user_id', auth.userId);
  if (error) throw Errors.internal();
  return success(c, { deleted: true });
});

export default app;
