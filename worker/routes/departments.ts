import { Hono } from 'hono';
import { z } from 'zod';
import type { AppEnv } from '../env';
import { success, Errors } from '../lib/errors';
import { serviceClient } from '../lib/supabase';
import { authMiddleware } from '../middleware/auth';
import { requirePermission } from '../middleware/rbac';
import { parseBody, uuidSchema } from '../lib/validate';
import { audit, activity } from '../lib/audit';

const app = new Hono<AppEnv>();
app.use('/api/*', authMiddleware);

app.get('/api/departments', requirePermission('departments.view'), async (c) => {
  const db = serviceClient(c.env);
  const { data, error } = await db
    .from('departments')
    .select('*, head:employees!departments_head_fkey(id, profile_id, profiles!employees_profile_id_fkey(full_name)), employees!employees_department_id_fkey(count)')
    .is('deleted_at', null)
    .order('name');
  if (error) throw Errors.internal();
  return success(c, (data ?? []).map((d) => {
    const row = d as unknown as Record<string, unknown>;
    const emps = row.employees as unknown as { count: number }[] | undefined;
    return { ...row, employee_count: emps?.[0]?.count ?? 0, employees: undefined };
  }));
});

app.post('/api/departments', requirePermission('departments.manage'), async (c) => {
  const auth = c.get('auth');
  const body = await parseBody(
    c,
    z.object({
      name: z.string().trim().min(1).max(120),
      description: z.string().trim().max(1000).optional().nullable(),
      headId: uuidSchema.optional().nullable(),
    }),
  );
  const db = serviceClient(c.env);
  const { data, error } = await db
    .from('departments')
    .insert({ name: body.name, description: body.description ?? null, head_id: body.headId ?? null })
    .select()
    .single();
  if (error) {
    if (error.code === '23505') throw Errors.conflict('A department with this name already exists.');
    throw Errors.internal();
  }
  await audit(db, auth, 'department.create', 'department', data.id, null, data);
  await activity(db, auth.userId, 'department.created', 'department', data.id, { name: body.name });
  return success(c, data, 201);
});

app.patch('/api/departments/:id', requirePermission('departments.manage'), async (c) => {
  const auth = c.get('auth');
  const id = c.req.param('id');
  const body = await parseBody(
    c,
    z.object({
      name: z.string().trim().min(1).max(120).optional(),
      description: z.string().trim().max(1000).optional().nullable(),
      headId: uuidSchema.optional().nullable(),
    }),
  );
  const db = serviceClient(c.env);
  const { data: before } = await db.from('departments').select('*').eq('id', id).maybeSingle();
  if (!before) throw Errors.notFound();
  const patch: Record<string, unknown> = {};
  if (body.name !== undefined) patch.name = body.name;
  if (body.description !== undefined) patch.description = body.description;
  if (body.headId !== undefined) patch.head_id = body.headId;
  const { data, error } = await db.from('departments').update(patch).eq('id', id).select().single();
  if (error) throw Errors.conflict('Update failed (name already in use?).');
  await audit(db, auth, 'department.update', 'department', id, before, data);
  return success(c, data);
});

app.delete('/api/departments/:id', requirePermission('departments.manage'), async (c) => {
  const auth = c.get('auth');
  const id = c.req.param('id');
  const db = serviceClient(c.env);
  const { data: before } = await db.from('departments').select('*').eq('id', id).maybeSingle();
  if (!before) throw Errors.notFound();
  const { error } = await db.from('departments').update({ deleted_at: new Date().toISOString() }).eq('id', id);
  if (error) throw Errors.internal();
  await audit(db, auth, 'department.delete', 'department', id, before, null);
  await activity(db, auth.userId, 'department.deleted', 'department', id);
  return success(c, { deleted: true });
});

export default app;
