import { Hono } from 'hono';
import { z } from 'zod';
import type { AppEnv } from '../env';
import { success, Errors } from '../lib/errors';
import { serviceClient } from '../lib/supabase';
import { authMiddleware } from '../middleware/auth';
import { requirePermission } from '../middleware/rbac';
import { parseBody, parseQuery, paginationSchema, uuidSchema } from '../lib/validate';
import { audit, activity, notifyMany } from '../lib/audit';

const app = new Hono<AppEnv>();
app.use('/api/*', authMiddleware);

const projectSelect =
  '*, client:clients(id, name), manager:employees!projects_manager_id_fkey(id, profile_id, profiles!employees_profile_id_fkey(full_name)), members:project_members(employee_id, role_on_project, employees(id, profile_id, profiles!employees_profile_id_fkey(full_name, avatar_url)))';

const upsertSchema = z.object({
  name: z.string().trim().min(1).max(200),
  code: z.string().trim().max(20).regex(/^[A-Za-z0-9-]*$/).optional().nullable(),
  description: z.string().trim().max(5000).optional().nullable(),
  clientId: uuidSchema.optional().nullable(),
  status: z.enum(['planning', 'active', 'on_hold', 'completed', 'archived']).optional(),
  priority: z.enum(['low', 'medium', 'high', 'urgent']).optional(),
  startDate: z.string().date().optional().nullable(),
  dueDate: z.string().date().optional().nullable(),
  budget: z.number().min(0).max(1e12).optional().nullable(),
  managerId: uuidSchema.optional().nullable(),
  memberIds: z.array(uuidSchema).max(100).optional(),
});

// ------------------------------------------------------------------ list ---
app.get('/api/projects', requirePermission('projects.view'), async (c) => {
  const q = parseQuery(
    c,
    paginationSchema.extend({
      status: z.string().optional(),
      clientId: uuidSchema.optional(),
      mine: z.enum(['true', 'false']).default('false'),
      sort: z.enum(['recent', 'due', 'name']).default('recent'),
    }),
  );
  const db = serviceClient(c.env);
  let query = db.from('projects').select(projectSelect, { count: 'exact' }).is('deleted_at', null);
  if (q.status) query = query.eq('status', q.status);
  if (q.clientId) query = query.eq('client_id', q.clientId);
  if (q.mine === 'true' && c.get('auth').employeeId) {
    query = query.or(
      `manager_id.eq.${c.get('auth').employeeId},id.in.(select project_id from project_members where employee_id=${c.get('auth').employeeId})`,
    );
  }
  if (q.search) { const _s = sanitizeSearch(q.search); if (_s) query = query.ilike('name', `%${_s}%`); }
  const order = q.sort === 'due' ? { column: 'due_date', ascending: true } : q.sort === 'name' ? { column: 'name', ascending: true } : { column: 'created_at', ascending: false };
  const from = (q.page - 1) * q.perPage;
  const { data, error, count } = await query
    .order(order.column, { ascending: order.ascending, nullsFirst: false })
    .range(from, from + q.perPage - 1);
  if (error) throw Errors.internal();
  return success(c, { items: data ?? [], page: q.page, perPage: q.perPage, total: count ?? 0 });
});

// ------------------------------------------------------------------- get ---
app.get('/api/projects/:id', requirePermission('projects.view'), async (c) => {
  const id = c.req.param('id');
  const db = serviceClient(c.env);
  const { data: project } = await db.from('projects').select(projectSelect).eq('id', id).is('deleted_at', null).maybeSingle();
  if (!project) throw Errors.notFound();
  const [taskStats, events] = await Promise.all([
    db.from('tasks').select('status', { count: 'exact' }).eq('project_id', id).is('deleted_at', null),
    db.from('calendar_events').select('id, title, start_at, event_type').eq('project_id', id).gte('start_at', new Date().toISOString()).order('start_at').limit(5),
  ]);
  const counts: Record<string, number> = {};
  for (const t of taskStats.data ?? []) {
    const s = (t as unknown as { status: string }).status;
    counts[s] = (counts[s] ?? 0) + 1;
  }
  return success(c, { project, taskCounts: counts, upcomingEvents: events.data ?? [] });
});

// ---------------------------------------------------------------- create ---
app.post('/api/projects', requirePermission('projects.create'), async (c) => {
  const auth = c.get('auth');
  const body = await parseBody(c, upsertSchema);
  const db = serviceClient(c.env);
  const { data: project, error } = await db
    .from('projects')
    .insert({
      name: body.name,
      code: body.code || null,
      description: body.description ?? null,
      client_id: body.clientId ?? null,
      status: body.status ?? 'planning',
      priority: body.priority ?? 'medium',
      start_date: body.startDate ?? null,
      due_date: body.dueDate ?? null,
      budget: body.budget ?? null,
      manager_id: body.managerId ?? null,
      created_by: auth.userId,
    })
    .select(projectSelect)
    .single();
  if (error) throw Errors.conflict('Could not create project (duplicate code?).');

  if (body.memberIds && body.memberIds.length > 0) {
    await db.from('project_members').insert(body.memberIds.map((eid) => ({ project_id: project.id, employee_id: eid })));
    const { data: memberProfiles } = await db.from('employees').select('profile_id').in('id', body.memberIds);
    await notifyMany(db, (memberProfiles ?? []).map((m) => (m as { profile_id: string }).profile_id), 'project.assignment', 'Added to project', `You were added to ${body.name}.`, `/app/projects/${project.id}`);
  }
  await audit(db, auth, 'project.create', 'project', project.id, null, { name: body.name });
  await activity(db, auth.userId, 'project.created', 'project', project.id, { name: body.name });
  return success(c, project, 201);
});

// ---------------------------------------------------------------- update ---
app.patch('/api/projects/:id', requirePermission('projects.update'), async (c) => {
  const auth = c.get('auth');
  const id = c.req.param('id');
  const body = await parseBody(c, upsertSchema.partial());
  const db = serviceClient(c.env);
  const { data: before } = await db.from('projects').select('*').eq('id', id).is('deleted_at', null).maybeSingle();
  if (!before) throw Errors.notFound();
  const patch: Record<string, unknown> = {};
  const map: Record<string, string> = { clientId: 'client_id', startDate: 'start_date', dueDate: 'due_date', managerId: 'manager_id' };
  for (const [k, v] of Object.entries(body)) {
    if (v === undefined || k === 'memberIds') continue;
    patch[map[k] ?? k] = v;
  }
  if (Object.keys(patch).length > 0) {
    const { error } = await db.from('projects').update(patch).eq('id', id);
    if (error) throw Errors.internal('Update failed.');
  }
  if (body.memberIds) {
    const { data: current } = await db.from('project_members').select('employee_id').eq('project_id', id);
    const currentIds = new Set((current ?? []).map((m) => (m as { employee_id: string }).employee_id));
    const toAdd = body.memberIds.filter((m) => !currentIds.has(m));
    if (toAdd.length > 0) {
      await db.from('project_members').insert(toAdd.map((eid) => ({ project_id: id, employee_id: eid })));
      const { data: addedProfiles } = await db.from('employees').select('profile_id').in('id', toAdd);
      await notifyMany(db, (addedProfiles ?? []).map((m) => (m as { profile_id: string }).profile_id), 'project.assignment', 'Added to project', `You were added to ${(before as { name: string }).name}.`, `/app/projects/${id}`);
    }
    const toRemove = [...currentIds].filter((m) => !body.memberIds!.includes(m));
    if (toRemove.length > 0) await db.from('project_members').delete().eq('project_id', id).in('employee_id', toRemove);
  }
  const { data: after } = await db.from('projects').select(projectSelect).eq('id', id).single();
  await audit(db, auth, 'project.update', 'project', id, before, after);
  await activity(db, auth.userId, 'project.updated', 'project', id);
  return success(c, after);
});

// ---------------------------------------------------------------- delete ---
app.delete('/api/projects/:id', requirePermission('projects.delete'), async (c) => {
  const auth = c.get('auth');
  const id = c.req.param('id');
  const db = serviceClient(c.env);
  const { data: before } = await db.from('projects').select('id, name').eq('id', id).maybeSingle();
  if (!before) throw Errors.notFound();
  await db.from('projects').update({ deleted_at: new Date().toISOString(), status: 'archived' }).eq('id', id);
  await audit(db, auth, 'project.delete', 'project', id, before, null);
  await activity(db, auth.userId, 'project.archived', 'project', id);
  return success(c, { deleted: true });
});

// ------------------------------------------------------------ deliverables ---
const DELIVERABLE_STATUSES = ['not_started', 'in_progress', 'delivered', 'approved', 'rejected'] as const;

app.get('/api/projects/:id/deliverables', requirePermission('projects.view'), async (c) => {
  const projectId = c.req.param('id');
  const db = serviceClient(c.env);
  const { data, error } = await db
    .from('project_deliverables')
    .select('*')
    .eq('project_id', projectId)
    .order('position', { ascending: true })
    .order('created_at', { ascending: true });
  if (error) throw Errors.internal();
  return success(c, data ?? []);
});

const deliverableSchema = z.object({
  title: z.string().trim().min(1).max(300),
  description: z.string().trim().max(3000).optional().nullable(),
  status: z.enum(DELIVERABLE_STATUSES).default('not_started'),
  dueDate: z.string().date().optional().nullable(),
  notes: z.string().trim().max(2000).optional().nullable(),
});

app.post('/api/projects/:id/deliverables', requirePermission('projects.update'), async (c) => {
  const auth = c.get('auth');
  const projectId = c.req.param('id');
  const body = await parseBody(c, deliverableSchema);
  const db = serviceClient(c.env);
  const { data: project } = await db.from('projects').select('id').eq('id', projectId).is('deleted_at', null).maybeSingle();
  if (!project) throw Errors.notFound();

  const { count } = await db.from('project_deliverables').select('id', { count: 'exact', head: true }).eq('project_id', projectId);
  const { data: item, error } = await db
    .from('project_deliverables')
    .insert({
      project_id: projectId,
      title: body.title,
      description: body.description ?? null,
      status: body.status,
      due_date: body.dueDate ?? null,
      notes: body.notes ?? null,
      position: count ?? 0,
      created_by: auth.userId,
    })
    .select()
    .single();
  if (error) throw Errors.internal('Could not add deliverable.');
  await audit(db, auth, 'deliverable.create', 'project_deliverable', item.id, null, { title: body.title, status: body.status });
  return success(c, item, 201);
});

app.patch('/api/projects/:id/deliverables/:did', requirePermission('projects.update'), async (c) => {
  const auth = c.get('auth');
  const { id, did } = c.req.param();
  const body = await parseBody(
    c,
    z.object({
      title: z.string().trim().min(1).max(300).optional(),
      description: z.string().trim().max(3000).optional().nullable(),
      status: z.enum(DELIVERABLE_STATUSES).optional(),
      dueDate: z.string().date().optional().nullable(),
      notes: z.string().trim().max(2000).optional().nullable(),
    }),
  );
  const db = serviceClient(c.env);
  const { data: before } = await db.from('project_deliverables').select('*').eq('id', did).eq('project_id', id).maybeSingle();
  if (!before) throw Errors.notFound();
  const patch: Record<string, unknown> = {};
  const map: Record<string, string> = { dueDate: 'due_date' };
  for (const [k, v] of Object.entries(body)) {
    if (v === undefined) continue;
    patch[map[k] ?? k] = v;
  }
  if (body.status === 'approved' || body.status === 'delivered') patch.completed_at = new Date().toISOString();
  if (body.status === 'not_started' || body.status === 'in_progress') patch.completed_at = null;
  const { data: after, error } = await db.from('project_deliverables').update(patch).eq('id', did).select().single();
  if (error) throw Errors.internal('Update failed.');
  await audit(db, auth, 'deliverable.update', 'project_deliverable', did, before, after);
  return success(c, after);
});

app.delete('/api/projects/:id/deliverables/:did', requirePermission('projects.update'), async (c) => {
  const auth = c.get('auth');
  const { id, did } = c.req.param();
  const db = serviceClient(c.env);
  const { data: before } = await db.from('project_deliverables').select('*').eq('id', did).eq('project_id', id).maybeSingle();
  if (!before) throw Errors.notFound();
  await db.from('project_deliverables').delete().eq('id', did);
  await audit(db, auth, 'deliverable.delete', 'project_deliverable', did, before, null);
  return success(c, { deleted: true });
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
