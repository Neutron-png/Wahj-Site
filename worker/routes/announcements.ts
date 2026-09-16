import { Hono } from 'hono';
import { z } from 'zod';
import type { AppEnv } from '../env';
import { success, Errors } from '../lib/errors';
import { serviceClient } from '../lib/supabase';
import { authMiddleware } from '../middleware/auth';
import { requirePermission } from '../middleware/rbac';
import { parseBody, parseQuery, paginationSchema, uuidSchema } from '../lib/validate';
import { audit, activity, notifyMany } from '../lib/audit';
import { templates, sendEmail } from '../integrations/email';

const app = new Hono<AppEnv>();
app.use('/api/*', authMiddleware);

// ------------------------------------------------------------------ list ---
app.get('/api/announcements', requirePermission('announcements.view'), async (c) => {
  const q = parseQuery(c, paginationSchema.extend({ includeExpired: z.enum(['true', 'false']).default('false') }));
  const auth = c.get('auth');
  const db = serviceClient(c.env);
  let query = db
    .from('announcements')
    .select('*, author:profiles!announcements_author_id_fkey(id, full_name, avatar_url), departments(id, name)', { count: 'exact' });
  if (!c.get('auth').permissions.has('announcements.manage') || q.includeExpired === 'false') {
    query = query.or(`expires_at.is.null,expires_at.gt.${new Date().toISOString()}`);
  }
  if (!auth.permissions.has('announcements.manage')) {
    // narrow lel company-wide + el department beta3ty (RLS by-enforce kaman)
    const { data: emp } = await db.from('employees').select('department_id').eq('profile_id', auth.userId).maybeSingle();
    const deptId = emp ? (emp as { department_id: string | null }).department_id : null;
    query = query.or(`audience_department_id.is.null${deptId ? `,audience_department_id.eq.${deptId}` : ''}`);
  }
  const from = (q.page - 1) * q.perPage;
  const { data, error, count } = await query
    .order('pinned', { ascending: false })
    .order('published_at', { ascending: false })
    .range(from, from + q.perPage - 1);
  if (error) throw Errors.internal();
  return success(c, { items: data ?? [], page: q.page, perPage: q.perPage, total: count ?? 0 });
});

const announcementSchema = z.object({
  title: z.string().trim().min(1).max(200),
  body: z.string().trim().min(1).max(10000),
  pinned: z.boolean().default(false),
  audienceDepartmentId: uuidSchema.optional().nullable(),
  expiresAt: z.string().datetime().optional().nullable(),
  sendEmail: z.boolean().default(false),
});

app.post('/api/announcements', requirePermission('announcements.manage'), async (c) => {
  const auth = c.get('auth');
  const body = await parseBody(c, announcementSchema);
  const db = serviceClient(c.env);
  const { data: announcement, error } = await db
    .from('announcements')
    .insert({
      title: body.title,
      body: body.body,
      pinned: body.pinned,
      audience_department_id: body.audienceDepartmentId ?? null,
      expires_at: body.expiresAt ?? null,
      author_id: auth.userId,
    })
    .select('*, author:profiles!announcements_author_id_fkey(id, full_name, avatar_url)')
    .single();
  if (error) throw Errors.internal();

  // notify el audience
  let userIds: string[] = [];
  if (body.audienceDepartmentId) {
    const { data: emps } = await db.from('employees').select('profile_id').eq('department_id', body.audienceDepartmentId).eq('status', 'active');
    userIds = (emps ?? []).map((e) => (e as { profile_id: string }).profile_id);
  } else {
    const { data: profs } = await db.from('profiles').select('id').eq('is_active', true);
    userIds = (profs ?? []).map((p) => (p as { id: string }).id);
  }
  await notifyMany(db, userIds.filter((id) => id !== auth.userId), 'announcement', body.title, body.body.slice(0, 140), '/app/announcements');

  if (body.sendEmail) {
    const tpl = templates.announcement(body.title, body.body.slice(0, 200), `${c.env.APP_URL}/app/announcements`);
    const { data: emails } = await db.from('profiles').select('email').in('id', userIds);
    await Promise.allSettled((emails ?? []).map((e) => sendEmail(c.env, { to: (e as { email: string }).email, ...tpl })));
  }

  await audit(db, auth, 'announcement.create', 'announcement', announcement.id, null, { title: body.title });
  await activity(db, auth.userId, 'announcement.published', 'announcement', announcement.id, { title: body.title });
  return success(c, announcement, 201);
});

app.patch('/api/announcements/:id', requirePermission('announcements.manage'), async (c) => {
  const auth = c.get('auth');
  const id = c.req.param('id');
  const body = await parseBody(c, announcementSchema.partial());
  const db = serviceClient(c.env);
  const { data: before } = await db.from('announcements').select('*').eq('id', id).maybeSingle();
  if (!before) throw Errors.notFound();
  const patch: Record<string, unknown> = {};
  const map: Record<string, string> = { audienceDepartmentId: 'audience_department_id', expiresAt: 'expires_at' };
  for (const [k, v] of Object.entries(body)) {
    if (v === undefined || k === 'sendEmail') continue;
    patch[map[k] ?? k] = v;
  }
  const { data: after, error } = await db.from('announcements').update(patch).eq('id', id).select().single();
  if (error) throw Errors.internal();
  await audit(db, auth, 'announcement.update', 'announcement', id, before, after);
  return success(c, after);
});

app.delete('/api/announcements/:id', requirePermission('announcements.manage'), async (c) => {
  const auth = c.get('auth');
  const id = c.req.param('id');
  const db = serviceClient(c.env);
  const { data: before } = await db.from('announcements').select('id, title').eq('id', id).maybeSingle();
  if (!before) throw Errors.notFound();
  await db.from('announcements').delete().eq('id', id);
  await audit(db, auth, 'announcement.delete', 'announcement', id, before, null);
  return success(c, { deleted: true });
});

export default app;
