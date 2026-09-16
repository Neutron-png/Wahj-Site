import { Hono } from 'hono';
import { z } from 'zod';
import type { AppEnv } from '../env';
import { success, Errors } from '../lib/errors';
import { serviceClient } from '../lib/supabase';
import { authMiddleware } from '../middleware/auth';
import { requirePermission } from '../middleware/rbac';
import { parseBody, parseQuery, paginationSchema, uuidSchema } from '../lib/validate';
import { audit, activity, notify } from '../lib/audit';
import { templates, sendEmail } from '../integrations/email';

const app = new Hono<AppEnv>();
app.use('/api/*', authMiddleware);

const taskSelect =
  '*, assignee:employees!tasks_assignee_id_fkey(id, profile_id, profiles!employees_profile_id_fkey(full_name, avatar_url)), project:projects(id, name), comments:task_comments(id)';

// ------------------------------------------------------------------ list ---
app.get('/api/tasks', requirePermission('tasks.view'), async (c) => {
  const q = parseQuery(
    c,
    paginationSchema.extend({
      projectId: uuidSchema.optional(),
      assigneeId: uuidSchema.optional(),
      status: z.string().optional(),
      priority: z.string().optional(),
      tag: z.string().trim().max(40).optional(),
      mine: z.enum(['true', 'false']).default('false'),
      sort: z.enum(['due', 'priority', 'recent']).default('due'),
    }),
  );
  const db = serviceClient(c.env);
  let query = db.from('tasks').select(taskSelect, { count: 'exact' }).is('deleted_at', null);
  if (q.projectId) query = query.eq('project_id', q.projectId);
  if (q.assigneeId) query = query.eq('assignee_id', q.assigneeId);
  if (q.status) query = query.eq('status', q.status);
  if (q.priority) query = query.eq('priority', q.priority);
  if (q.tag) query = query.contains('tags', [q.tag]);
  if (q.mine === 'true' && c.get('auth').employeeId) query = query.eq('assignee_id', c.get('auth').employeeId);
  if (q.search) { const _s = sanitizeSearch(q.search); if (_s) query = query.ilike('title', `%${_s}%`); }

  const orderMap = {
    due: { column: 'due_date', ascending: true },
    priority: { column: 'priority', ascending: false },
    recent: { column: 'created_at', ascending: false },
  } as const;
  const from = (q.page - 1) * q.perPage;
  const { data, error, count } = await query
    .order('position', { ascending: true })
    .order(orderMap[q.sort].column, { ascending: orderMap[q.sort].ascending, nullsFirst: false })
    .range(from, from + q.perPage - 1);
  if (error) throw Errors.internal();
  const items = (data ?? []).map((t) => {
    const row = t as Record<string, unknown>;
    return { ...row, comments: (row.comments as unknown[]).length };
  });
  return success(c, { items, page: q.page, perPage: q.perPage, total: count ?? 0 });
});

// ------------------------------------------------------------------- get ---
app.get('/api/tasks/:id', requirePermission('tasks.view'), async (c) => {
  const id = c.req.param('id');
  const db = serviceClient(c.env);
  const { data: task } = await db.from('tasks').select(taskSelect).eq('id', id).is('deleted_at', null).maybeSingle();
  if (!task) throw Errors.notFound();
  const { data: comments } = await db
    .from('task_comments')
    .select('*, author:profiles!task_comments_author_id_fkey(id, full_name, avatar_url)')
    .eq('task_id', id)
    .order('created_at', { ascending: true });
  return success(c, { task: { ...task, comments: undefined }, comments: comments ?? [] });
});

const createTaskSchema = z.object({
  projectId: uuidSchema,
  title: z.string().trim().min(1).max(300),
  description: z.string().trim().max(5000).optional().nullable(),
  assigneeId: uuidSchema.optional().nullable(),
  status: z.enum(['todo', 'in_progress', 'review', 'completed', 'archived']).default('todo'),
  priority: z.enum(['low', 'medium', 'high', 'urgent']).default('medium'),
  dueDate: z.string().date().optional().nullable(),
  tags: z.array(z.string().trim().min(1).max(30)).max(10).default([]),
});

app.post('/api/tasks', requirePermission('tasks.create'), async (c) => {
  const auth = c.get('auth');
  const body = await parseBody(c, createTaskSchema);
  const db = serviceClient(c.env);
  const { data: task, error } = await db
    .from('tasks')
    .insert({
      project_id: body.projectId,
      title: body.title,
      description: body.description ?? null,
      assignee_id: body.assigneeId ?? null,
      status: body.status,
      priority: body.priority,
      due_date: body.dueDate ?? null,
      tags: body.tags,
      created_by: auth.userId,
    })
    .select(taskSelect)
    .single();
  if (error) throw Errors.badRequest('Could not create task.');

  const row = task as unknown as { id: string; assignee: { profile_id: string; profiles: { full_name: string; email: string } } | null; project: { name: string } };
  if (row.assignee) {
    const tpl = templates.taskAssigned(row.assignee.profiles.full_name, body.title, row.project.name, `${c.env.APP_URL}/app/tasks/${row.id}`);
    await sendEmail(c.env, { to: row.assignee.profiles.email, ...tpl });
    await notify(db, row.assignee.profile_id, 'task.assigned', 'New task assigned', body.title, `/app/tasks/${row.id}`);
  }
  await audit(db, auth, 'task.create', 'task', task.id, null, { title: body.title });
  await activity(db, auth.userId, 'task.created', 'task', task.id, { title: body.title });
  return success(c, task, 201);
});

const updateTaskSchema = z.object({
  title: z.string().trim().min(1).max(300).optional(),
  description: z.string().trim().max(5000).optional().nullable(),
  assigneeId: uuidSchema.optional().nullable(),
  status: z.enum(['todo', 'in_progress', 'review', 'completed', 'archived']).optional(),
  priority: z.enum(['low', 'medium', 'high', 'urgent']).optional(),
  dueDate: z.string().date().optional().nullable(),
  tags: z.array(z.string().trim().min(1).max(30)).max(10).optional(),
  position: z.number().int().min(0).max(1e9).optional(),
});

app.patch('/api/tasks/:id', requirePermission('tasks.update'), async (c) => {
  const auth = c.get('auth');
  const id = c.req.param('id');
  const body = await parseBody(c, updateTaskSchema);
  const db = serviceClient(c.env);
  const { data: before } = await db.from('tasks').select('*, assignee:employees!tasks_assignee_id_fkey(profile_id)').eq('id', id).is('deleted_at', null).maybeSingle();
  if (!before) throw Errors.notFound();
  const beforeRow = before as unknown as { status: string; assignee: { profile_id: string } | null; project_id: string };

  const patch: Record<string, unknown> = {};
  const map: Record<string, string> = { assigneeId: 'assignee_id', dueDate: 'due_date' };
  for (const [k, v] of Object.entries(body)) {
    if (v === undefined) continue;
    patch[map[k] ?? k] = v;
  }
  if (body.status === 'completed' && beforeRow.status !== 'completed') patch.completed_at = new Date().toISOString();
  if (body.status && body.status !== 'completed') patch.completed_at = null;
  if (Object.keys(patch).length === 0) throw Errors.badRequest('Nothing to update.');

  const { data: task, error } = await db.from('tasks').update(patch).eq('id', id).select(taskSelect).single();
  if (error) throw Errors.internal('Update failed.');

  // notify el assignee el geded 3ala el reassignment
  const afterRow = task as unknown as { assignee: { profile_id: string } | null; title: string };
  if (afterRow.assignee && afterRow.assignee.profile_id !== beforeRow.assignee?.profile_id) {
    await notify(db, afterRow.assignee.profile_id, 'task.assigned', 'Task assigned to you', afterRow.title, `/app/tasks/${id}`);
  }
  await audit(db, auth, 'task.update', 'task', id, before, task);
  return success(c, task);
});

app.delete('/api/tasks/:id', requirePermission('tasks.delete'), async (c) => {
  const auth = c.get('auth');
  const id = c.req.param('id');
  const db = serviceClient(c.env);
  const { data: before } = await db.from('tasks').select('id, title').eq('id', id).maybeSingle();
  if (!before) throw Errors.notFound();
  await db.from('tasks').update({ deleted_at: new Date().toISOString() }).eq('id', id);
  await audit(db, auth, 'task.delete', 'task', id, before, null);
  return success(c, { deleted: true });
});

// -------------------------------------------------------------- comments ---
app.post('/api/tasks/:id/comments', requirePermission('tasks.update'), async (c) => {
  const auth = c.get('auth');
  const id = c.req.param('id');
  const body = await parseBody(c, z.object({ body: z.string().trim().min(1).max(5000) }));
  const db = serviceClient(c.env);
  const { data: task } = await db.from('tasks').select('id, title, assignee:employees!tasks_assignee_id_fkey(profile_id), projects(manager_id)').eq('id', id).maybeSingle();
  if (!task) throw Errors.notFound();
  const { data: comment, error } = await db
    .from('task_comments')
    .insert({ task_id: id, author_id: auth.userId, body: body.body })
    .select('*, author:profiles!task_comments_author_id_fkey(id, full_name, avatar_url)')
    .single();
  if (error) throw Errors.internal();

  const taskRow = task as unknown as { assignee: { profile_id: string } | null };
  if (taskRow.assignee && taskRow.assignee.profile_id !== auth.userId) {
    await notify(db, taskRow.assignee.profile_id, 'task.comment', 'New comment on your task', body.body.slice(0, 120), `/app/tasks/${id}`);
  }
  await activity(db, auth.userId, 'task.commented', 'task', id);
  return success(c, comment, 201);
});

// ------------------------------------------------------ kanban reorder ---
app.post('/api/tasks/reorder', requirePermission('tasks.update'), async (c) => {
  const body = await parseBody(
    c,
    z.object({
      updates: z
        .array(z.object({ id: uuidSchema, status: z.enum(['todo', 'in_progress', 'review', 'completed', 'archived']), position: z.number().int().min(0) }))
        .min(1)
        .max(100),
    }),
  );
  const db = serviceClient(c.env);
  await Promise.all(
    body.updates.map((u) => {
      const patch: Record<string, unknown> = { status: u.status, position: u.position };
      if (u.status === 'completed') patch.completed_at = new Date().toISOString();
      return db.from('tasks').update(patch).eq('id', u.id);
    }),
  );
  return success(c, { updated: body.updates.length });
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
