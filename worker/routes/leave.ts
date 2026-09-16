import { Hono } from 'hono';
import { z } from 'zod';
import type { AppEnv } from '../env';
import { success, Errors } from '../lib/errors';
import { serviceClient } from '../lib/supabase';
import { authMiddleware } from '../middleware/auth';
import { requirePermission } from '../middleware/rbac';
import { parseBody, parseQuery, paginationSchema, uuidSchema } from '../lib/validate';
import { audit, activity, notify, notifyMany } from '../lib/audit';
import { templates, sendEmail } from '../integrations/email';

const app = new Hono<AppEnv>();
app.use('/api/*', authMiddleware);

const requestSelect =
  '*, employee:employees!leave_requests_employee_id_fkey(id, employee_code, profile_id, profiles!employees_profile_id_fkey(full_name, email)), leave_types(id, name, color, is_paid), reviewer:profiles!leave_requests_reviewer_id_fkey(full_name)';

// ------------------------------------------------------------------ list ---
app.get('/api/leave-requests', async (c) => {
  const auth = c.get('auth');
  const q = parseQuery(
    c,
    paginationSchema.extend({
      status: z.string().optional(),
      employeeId: uuidSchema.optional(),
      scope: z.enum(['mine', 'all']).default('mine'),
    }),
  );
  const db = serviceClient(c.env);
  let query = db.from('leave_requests').select(requestSelect, { count: 'exact' });
  if (q.scope === 'all') {
    if (!auth.permissions.has('leave.view_all')) throw Errors.forbidden();
  } else {
    if (!auth.permissions.has('leave.view_own')) throw Errors.forbidden();
    if (!auth.employeeId) throw Errors.badRequest('No employee record linked.');
    query = query.eq('employee_id', auth.employeeId);
  }
  if (q.status) query = query.eq('status', q.status);
  if (q.employeeId) query = query.eq('employee_id', q.employeeId);
  const from = (q.page - 1) * q.perPage;
  const { data, error, count } = await query.order('created_at', { ascending: false }).range(from, from + q.perPage - 1);
  if (error) throw Errors.internal();
  return success(c, { items: data ?? [], page: q.page, perPage: q.perPage, total: count ?? 0 });
});

// ------------------------------------------------------------- GET balances ---
app.get('/api/leave-requests/balances', requirePermission('leave.view_own'), async (c) => {
  const q = parseQuery(c, z.object({ employeeId: uuidSchema.optional() }));
  const auth = c.get('auth');
  const db = serviceClient(c.env);
  const employeeId = q.employeeId ?? auth.employeeId;
  if (!employeeId) throw Errors.badRequest('No employee record linked.');
  if (employeeId !== auth.employeeId && !auth.permissions.has('leave.view_all')) throw Errors.forbidden();

  const year = new Date().getFullYear();
  const [{ data: types }, { data: used }] = await Promise.all([
    db.from('leave_types').select('id, name, days_per_year, color, is_paid').eq('is_active', true).order('name'),
    db
      .from('leave_requests')
      .select('leave_type_id, days')
      .eq('employee_id', employeeId)
      .eq('status', 'approved')
      .gte('start_date', `${year}-01-01`)
      .lte('start_date', `${year}-12-31`),
  ]);
  const usedByType: Record<string, number> = {};
  for (const u of used ?? []) {
    const row = u as unknown as { leave_type_id: string; days: number };
    usedByType[row.leave_type_id] = (usedByType[row.leave_type_id] ?? 0) + row.days;
  }
  return success(
    c,
    (types ?? []).map((t) => {
      const row = t as unknown as { id: string; name: string; days_per_year: number; color: string; is_paid: boolean };
      return { ...row, used: usedByType[row.id] ?? 0, remaining: row.days_per_year - (usedByType[row.id] ?? 0) };
    }),
  );
});

// ----------------------------------------------------------------- create ---
app.post('/api/leave-requests', requirePermission('leave.create'), async (c) => {
  const auth = c.get('auth');
  if (!auth.employeeId) throw Errors.badRequest('No employee record linked.');
  const body = await parseBody(
    c,
    z.object({
      leaveTypeId: uuidSchema,
      startDate: z.string().date(),
      endDate: z.string().date(),
      reason: z.string().trim().min(1).max(2000),
    }),
  );
  if (body.endDate < body.startDate) throw Errors.badRequest('End date must be on or after start date.');
  const days = Math.round(((new Date(body.endDate).getTime() - new Date(body.startDate).getTime()) / 86400000 + 1) * 10) / 10;
  const db = serviceClient(c.env);

  const { data: type } = await db.from('leave_types').select('id, name, days_per_year').eq('id', body.leaveTypeId).eq('is_active', true).single();
  if (!type) throw Errors.badRequest('Invalid leave type.');
  if (days > (type as { days_per_year: number }).days_per_year && (type as { days_per_year: number }).days_per_year > 0) {
    throw Errors.badRequest(`Request exceeds the annual allowance of ${(type as { days_per_year: number }).days_per_year} days.`);
  }

  const { data: request, error } = await db
    .from('leave_requests')
    .insert({
      employee_id: auth.employeeId,
      leave_type_id: body.leaveTypeId,
      start_date: body.startDate,
      end_date: body.endDate,
      days,
      reason: body.reason,
      status: 'pending',
    })
    .select(requestSelect)
    .single();
  if (error) throw Errors.badRequest('Could not submit request (duplicate dates or invalid data).');

  // notify el approvers: HR managers + CEO + line manager
  const { data: approvers } = await db
    .from('user_roles')
    .select('user_id, roles(key)')
    .in('roles.key', ['hr_manager', 'ceo', 'super_admin']);
  const approverIds = [...new Set((approvers ?? []).map((a) => (a as unknown as { user_id: string }).user_id))];
  await notifyMany(db, approverIds, 'leave.requested', 'New leave request', `${auth.fullName} requested ${(type as { name: string }).name} (${body.startDate} → ${body.endDate}).`, '/app/leave');

  const dates = `${body.startDate} → ${body.endDate}`;
  for (const id of approverIds) {
    const { data: prof } = await db.from('profiles').select('email, full_name').eq('id', id).single();
    if (prof) {
      const tpl = templates.leaveRequested((prof as { full_name: string }).full_name, auth.fullName, dates, `${c.env.APP_URL}/app/leave`);
      await sendEmail(c.env, { to: (prof as { email: string }).email, ...tpl });
    }
  }

  await audit(db, auth, 'leave.create', 'leave_request', request.id, null, { dates, days });
  await activity(db, auth.userId, 'leave.requested', 'leave_request', request.id);
  return success(c, request, 201);
});

// -------------------------------------------------------- approve / reject ---
app.post('/api/leave-requests/:id/review', async (c) => {
  const auth = c.get('auth');
  const id = c.req.param('id');
  const body = await parseBody(
    c,
    z.object({
      decision: z.enum(['approved', 'rejected']),
      note: z.string().trim().max(1000).optional(),
    }),
  );
  const permission = body.decision === 'approved' ? 'leave.approve' : 'leave.reject';
  if (!auth.permissions.has(permission)) throw Errors.forbidden();

  const db = serviceClient(c.env);
  const { data: before } = await db.from('leave_requests').select(requestSelect).eq('id', id).maybeSingle();
  if (!before) throw Errors.notFound();
  const beforeRow = before as unknown as {
    status: string;
    employee: { profile_id: string; profiles: { full_name: string; email: string } };
    leave_types: { name: string };
    start_date: string;
    end_date: string;
  };

  // authorization nuance: reviewer mosh super/ceo ma-y2drsh y-review el request beta3o
  const isSelf = beforeRow.employee.profile_id === auth.userId;
  const elevated = auth.roles.includes('super_admin') || auth.roles.includes('ceo');
  if (isSelf && !elevated) throw Errors.forbidden('You cannot review your own leave request.');
  if (beforeRow.status !== 'pending') throw Errors.conflict('This request has already been reviewed.');

  const { data: after, error } = await db
    .from('leave_requests')
    .update({ status: body.decision, review_note: body.note ?? null })
    .eq('id', id)
    .select(requestSelect)
    .single();
  if (error) throw Errors.internal('Review failed.');

  const dates = `${beforeRow.start_date} → ${beforeRow.end_date}`;
  const tpl = templates.leaveDecision(beforeRow.employee.profiles.full_name, body.decision, dates, body.note);
  await sendEmail(c.env, { to: beforeRow.employee.profiles.email, ...tpl });
  await notify(
    db,
    beforeRow.employee.profile_id,
    `leave.${body.decision}`,
    `Leave request ${body.decision}`,
    `${beforeRow.leave_types.name} (${dates})`,
    '/app/leave',
  );

  // el approved leave by-create calendar entries 3ashan el visibility
  if (body.decision === 'approved') {
    await db.from('calendar_events').upsert(
      {
        title: `Leave: ${beforeRow.employee.profiles.full_name}`,
        event_type: 'leave',
        source: 'internal',
        visibility: 'company',
        start_at: `${beforeRow.start_date}T00:00:00Z`,
        end_at: `${beforeRow.end_date}T23:59:59Z`,
        all_day: true,
        created_by: auth.userId,
      },
      { onConflict: 'google_calendar_id,google_event_id' },
    );
  }

  await audit(db, auth, `leave.${body.decision}`, 'leave_request', id, before, after);
  await activity(db, auth.userId, `leave.${body.decision}`, 'leave_request', id);
  return success(c, after);
});

// ----------------------------------------------------------------- cancel ---
app.post('/api/leave-requests/:id/cancel', requirePermission('leave.create'), async (c) => {
  const auth = c.get('auth');
  const id = c.req.param('id');
  const db = serviceClient(c.env);
  const { data: before } = await db.from('leave_requests').select('id, status, employee_id').eq('id', id).maybeSingle();
  if (!before) throw Errors.notFound();
  const row = before as unknown as { id: string; status: string; employee_id: string };
  if (row.employee_id !== auth.employeeId) throw Errors.forbidden('You can only cancel your own requests.');
  if (row.status !== 'pending') throw Errors.conflict('Only pending requests can be cancelled.');
  const { data: after } = await db.from('leave_requests').update({ status: 'cancelled' }).eq('id', id).select().single();
  await audit(db, auth, 'leave.cancel', 'leave_request', id, before, after);
  return success(c, after);
});

// ------------------------------------------------------------- leave types ---
app.get('/api/leave-types', async (c) => {
  const db = serviceClient(c.env);
  const { data } = await db.from('leave_types').select('*').order('name');
  return success(c, data ?? []);
});

app.post('/api/leave-types', requirePermission('leave.manage_types'), async (c) => {
  const auth = c.get('auth');
  const body = await parseBody(
    c,
    z.object({
      name: z.string().trim().min(1).max(80),
      daysPerYear: z.number().min(0).max(365),
      isPaid: z.boolean().default(true),
      color: z.string().regex(/^#[0-9a-fA-F]{6}$/).default('#6b7280'),
      requiresNote: z.boolean().default(false),
    }),
  );
  const db = serviceClient(c.env);
  const { data, error } = await db
    .from('leave_types')
    .insert({ name: body.name, days_per_year: body.daysPerYear, is_paid: body.isPaid, color: body.color, requires_note: body.requiresNote })
    .select()
    .single();
  if (error) throw Errors.conflict('Leave type name already exists.');
  await audit(db, auth, 'leave_type.create', 'leave_type', data.id, null, body);
  return success(c, data, 201);
});

app.patch('/api/leave-types/:id', requirePermission('leave.manage_types'), async (c) => {
  const auth = c.get('auth');
  const id = c.req.param('id');
  const body = await parseBody(
    c,
    z.object({
      name: z.string().trim().min(1).max(80).optional(),
      daysPerYear: z.number().min(0).max(365).optional(),
      isPaid: z.boolean().optional(),
      color: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
      isActive: z.boolean().optional(),
    }),
  );
  const db = serviceClient(c.env);
  const patch: Record<string, unknown> = {};
  const map: Record<string, string> = { daysPerYear: 'days_per_year', isPaid: 'is_paid', isActive: 'is_active' };
  for (const [k, v] of Object.entries(body)) {
    if (v === undefined) continue;
    patch[map[k] ?? k] = v;
  }
  const { data, error } = await db.from('leave_types').update(patch).eq('id', id).select().single();
  if (error) throw Errors.internal();
  await audit(db, auth, 'leave_type.update', 'leave_type', id, null, data);
  return success(c, data);
});

export default app;
