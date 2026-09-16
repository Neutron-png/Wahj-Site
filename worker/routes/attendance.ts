import { Hono } from 'hono';
import { z } from 'zod';
import type { AppEnv } from '../env';
import { success, Errors } from '../lib/errors';
import { serviceClient } from '../lib/supabase';
import { authMiddleware } from '../middleware/auth';
import { requirePermission } from '../middleware/rbac';
import { parseBody, parseQuery, uuidSchema } from '../lib/validate';
import { audit, activity } from '../lib/audit';

const app = new Hono<AppEnv>();
app.use('/api/*', authMiddleware);

// ------------------------------------------------------------ GET /me/today ---
app.get('/api/attendance/today', requirePermission('attendance.view_own'), async (c) => {
  const auth = c.get('auth');
  if (!auth.employeeId) throw Errors.badRequest('No employee record linked to your account.');
  const db = serviceClient(c.env);
  const today = new Date().toISOString().slice(0, 10);
  const { data: record } = await db.from('attendance').select('*').eq('employee_id', auth.employeeId).eq('work_date', today).maybeSingle();
  const { data: settings } = await db.from('company_settings').select('work_start_time, late_grace_minutes, working_days').single();
  return success(c, { record: record ?? null, workStart: settings?.work_start_time ?? '09:00', lateGrace: settings?.late_grace_minutes ?? 15, workingDays: settings?.working_days ?? [0, 1, 2, 3, 4] });
});

// ------------------------------------------------------------- POST clock-in ---
app.post('/api/attendance/clock-in', requirePermission('attendance.view_own'), async (c) => {
  const auth = c.get('auth');
  if (!auth.employeeId) throw Errors.badRequest('No employee record linked to your account.');
  const db = serviceClient(c.env);
  const now = new Date();
  const today = now.toISOString().slice(0, 10);

  const { data: existing } = await db.from('attendance').select('id, clock_in').eq('employee_id', auth.employeeId).eq('work_date', today).maybeSingle();
  if (existing) throw Errors.conflict('You have already clocked in today.');

  const { data: settings } = await db.from('company_settings').select('work_start_time, late_grace_minutes').single();
  const start = settings?.work_start_time ?? '09:00';
  const grace = settings?.late_grace_minutes ?? 15;
  const minutesLate = computeMinutesLate(now, start, grace, companyTzOffsetHours());

  const { data: record, error } = await db
    .from('attendance')
    .insert({
      employee_id: auth.employeeId,
      work_date: today,
      clock_in: now.toISOString(),
      status: minutesLate > 0 ? 'late' : 'present',
      minutes_late: minutesLate,
    })
    .select()
    .single();
  if (error) throw Errors.conflict('Could not clock in.');
  await activity(db, auth.userId, 'attendance.clock_in', 'attendance', record.id, { minutes_late: minutesLate });
  return success(c, record, 201);
});

// ------------------------------------------------------------ POST clock-out ---
app.post('/api/attendance/clock-out', requirePermission('attendance.view_own'), async (c) => {
  const auth = c.get('auth');
  if (!auth.employeeId) throw Errors.badRequest('No employee record linked to your account.');
  const db = serviceClient(c.env);
  const today = new Date().toISOString().slice(0, 10);
  const { data: record } = await db.from('attendance').select('*').eq('employee_id', auth.employeeId).eq('work_date', today).maybeSingle();
  if (!record) throw Errors.badRequest('You have not clocked in today.');
  if ((record as { clock_out: string | null }).clock_out) throw Errors.conflict('You have already clocked out today.');
  const { data: updated, error } = await db
    .from('attendance')
    .update({ clock_out: new Date().toISOString() })
    .eq('id', (record as { id: string }).id)
    .select()
    .single();
  if (error) throw Errors.internal();
  await activity(db, auth.userId, 'attendance.clock_out', 'attendance', (record as { id: string }).id);
  return success(c, updated);
});

// --------------------------------------------------------------- GET history ---
app.get('/api/attendance', requirePermission('attendance.view_all'), async (c) => {
  const q = parseQuery(
    c,
    z.object({
      employeeId: uuidSchema.optional(),
      from: z.string().date().optional(),
      to: z.string().date().optional(),
      page: z.coerce.number().int().min(1).default(1),
      perPage: z.coerce.number().int().min(1).max(100).default(31),
    }),
  );
  const db = serviceClient(c.env);
  let query = db
    .from('attendance')
    .select('*, employee:employees!attendance_employee_id_fkey(id, employee_code, profile_id, profiles!employees_profile_id_fkey(full_name))', { count: 'exact' });
  if (q.employeeId) query = query.eq('employee_id', q.employeeId);
  if (q.from) query = query.gte('work_date', q.from);
  if (q.to) query = query.lte('work_date', q.to);
  const from = (q.page - 1) * q.perPage;
  const { data, error, count } = await query.order('work_date', { ascending: false }).range(from, from + q.perPage - 1);
  if (error) throw Errors.internal();
  return success(c, { items: data ?? [], total: count ?? 0, page: q.page, perPage: q.perPage });
});

// ------------------------------------------------------- GET monthly report ---
app.get('/api/attendance/report', requirePermission('attendance.view_all'), async (c) => {
  const q = parseQuery(c, z.object({ month: z.string().regex(/^\d{4}-\d{2}$/) }));
  const db = serviceClient(c.env);
  const [year, month] = q.month.split('-').map(Number);
  const from = `${q.month}-01`;
  const to = new Date(Date.UTC(year, month, 0)).toISOString().slice(0, 10);
  const { data, error } = await db
    .from('attendance')
    .select('employee_id, status, minutes_late, work_date, clock_in, clock_out, employee:employees!attendance_employee_id_fkey(id, employee_code, profiles!employees_profile_id_fkey(full_name))')
    .gte('work_date', from)
    .lte('work_date', to);
  if (error) throw Errors.internal();
  const perEmployee: Record<string, { employee: unknown; present: number; late: number; absent: number; leave: number; totalMinutesLate: number }> = {};
  for (const row of data ?? []) {
    const r = row as unknown as { employee_id: string; status: string; minutes_late: number; employee: unknown };
    const entry = (perEmployee[r.employee_id] ??= { employee: r.employee, present: 0, late: 0, absent: 0, leave: 0, totalMinutesLate: 0 });
    entry[r.status as 'present' | 'late' | 'absent' | 'leave'] += 1;
    entry.totalMinutesLate += r.minutes_late;
  }
  return success(c, Object.values(perEmployee));
});

// ------------------------------------------------------- PATCH admin correct ---
app.patch('/api/attendance/:id', requirePermission('attendance.manage'), async (c) => {
  const auth = c.get('auth');
  const id = c.req.param('id');
  const body = await parseBody(
    c,
    z.object({
      clockIn: z.string().datetime().optional().nullable(),
      clockOut: z.string().datetime().optional().nullable(),
      status: z.enum(['present', 'late', 'absent', 'leave', 'holiday']).optional(),
      minutesLate: z.number().int().min(0).max(1440).optional(),
      notes: z.string().trim().max(500).optional().nullable(),
    }),
  );
  const db = serviceClient(c.env);
  const { data: before } = await db.from('attendance').select('*').eq('id', id).maybeSingle();
  if (!before) throw Errors.notFound();
  const patch: Record<string, unknown> = { corrected_by: auth.userId };
  const map: Record<string, string> = { clockIn: 'clock_in', clockOut: 'clock_out', minutesLate: 'minutes_late' };
  for (const [k, v] of Object.entries(body)) {
    if (v === undefined) continue;
    patch[map[k] ?? k] = v;
  }
  const { data: after, error } = await db.from('attendance').update(patch).eq('id', id).select().single();
  if (error) throw Errors.internal('Correction failed.');
  // Kol admin correction by-generate audit log (hard requirement).
  await audit(db, auth, 'attendance.correct', 'attendance', id, before, after);
  return success(c, after);
});

/**
 * El late calculation dedd sa3at el shoghl beta3et el company.
 * El timezone offset beta3et el company m-thabet 3ala el default el m-configured
 * (UTC+3, Asia/Riyadh) elly y-kowon matching ma3 company_settings.timezone.
 */
function companyTzOffsetHours(): number {
  return 3;
}

function computeMinutesLate(now: Date, workStart: string, graceMinutes: number, tzOffsetHours: number): number {
  // by-shift el "now" gowa el company-local wall clock, ba3dein by-qaren ma3 start time beta3 el yom
  const local = new Date(now.getTime() + tzOffsetHours * 3600_000);
  const [h, m] = workStart.split(':').map(Number);
  const startLocal = new Date(local);
  startLocal.setUTCHours(h, m, 0, 0);
  const late = Math.round((local.getTime() - startLocal.getTime()) / 60_000);
  return late > graceMinutes ? late : 0;
}

export default app;
