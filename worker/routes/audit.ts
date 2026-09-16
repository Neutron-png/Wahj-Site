import { Hono } from 'hono';
import { z } from 'zod';
import type { AppEnv } from '../env';
import { success, Errors } from '../lib/errors';
import { serviceClient } from '../lib/supabase';
import { authMiddleware } from '../middleware/auth';
import { requirePermission } from '../middleware/rbac';
import { parseQuery, paginationSchema, uuidSchema } from '../lib/validate';

const app = new Hono<AppEnv>();
app.use('/api/*', authMiddleware);

// --------------------------------------------------------------- audit logs ---
app.get('/api/audit-logs', requirePermission('audit_logs.view'), async (c) => {
  const q = parseQuery(
    c,
    paginationSchema.extend({
      action: z.string().trim().max(80).optional(),
      entity: z.string().trim().max(60).optional(),
      entityId: z.string().trim().max(80).optional(),
      actorId: uuidSchema.optional(),
    }),
  );
  const db = serviceClient(c.env);
  let query = db.from('audit_logs').select('*, actor:profiles!audit_logs_actor_id_fkey(full_name, email)', { count: 'exact' });
  if (q.action) query = query.ilike('action', `%${q.action}%`);
  if (q.entity) query = query.eq('entity', q.entity);
  if (q.entityId) query = query.eq('entity_id', q.entityId);
  if (q.actorId) query = query.eq('actor_id', q.actorId);
  if (q.search) { const _s = sanitizeSearch(q.search); if (_s) query = query.ilike('action', `%${_s}%`); }
  const from = (q.page - 1) * q.perPage;
  const { data, error, count } = await query.order('created_at', { ascending: false }).range(from, from + q.perPage - 1);
  if (error) throw Errors.internal();
  return success(c, { items: data ?? [], page: q.page, perPage: q.perPage, total: count ?? 0 });
});

// ------------------------------------------------------------ activity feed ---
app.get('/api/activity-logs', requirePermission('activity_logs.view'), async (c) => {
  const q = parseQuery(c, paginationSchema.extend({ entity: z.string().trim().max(60).optional() }));
  const db = serviceClient(c.env);
  let query = db.from('activity_logs').select('*, actor:profiles!activity_logs_actor_id_fkey(full_name)', { count: 'exact' });
  if (q.entity) query = query.eq('entity', q.entity);
  const from = (q.page - 1) * q.perPage;
  const { data, error, count } = await query.order('created_at', { ascending: false }).range(from, from + q.perPage - 1);
  if (error) throw Errors.internal();
  return success(c, { items: data ?? [], page: q.page, perPage: q.perPage, total: count ?? 0 });
});

// ------------------------------------------------- login events (all users) ---
app.get('/api/login-events', requirePermission('audit_logs.view'), async (c) => {
  const q = parseQuery(
    c,
    paginationSchema.extend({ event: z.enum(['login', 'logout', 'failed', 'password_reset']).optional() }),
  );
  const db = serviceClient(c.env);
  let query = db.from('login_events').select('*', { count: 'exact' });
  if (q.event) query = query.eq('event', q.event);
  if (q.search) query = query.ilike('email', `%${sanitizeSearch(q.search)}%`);
  const from = (q.page - 1) * q.perPage;
  const { data, error, count } = await query.order('created_at', { ascending: false }).range(from, from + q.perPage - 1);
  if (error) throw Errors.internal();
  return success(c, { items: data ?? [], page: q.page, perPage: q.perPage, total: count ?? 0 });
});


/** By-sanitize el search terms el user-supplied 3abel el PostgREST filter interpolation. */
function sanitizeSearch(raw: string): string {
  return raw
    .replace(/[^a-zA-Z0-9\u0600-\u06FF\s@-]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 100);
}

export default app;
