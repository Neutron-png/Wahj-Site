import { Hono } from 'hono';
import { z } from 'zod';
import type { AppEnv } from '../env';
import { success, Errors } from '../lib/errors';
import { serviceClient } from '../lib/supabase';
import { authMiddleware } from '../middleware/auth';
import { requirePermission, requireEmployeeAccess } from '../middleware/rbac';
import { parseBody, parseQuery, paginationSchema, uuidSchema } from '../lib/validate';
import { audit, activity, notify } from '../lib/audit';
import { purgeAuthCache } from '../middleware/auth';
import { templates, sendEmail } from '../integrations/email';

const app = new Hono<AppEnv>();
app.use('/api/*', authMiddleware);

const employeeSelect =
  'id, employee_code, job_title, employment_type, status, joined_at, phone, emergency_contact, department_id, manager_id, created_at, profile:profiles!employees_profile_id_fkey(id, email, full_name, avatar_url, is_active, last_login_at, mfa_enrolled), departments!employees_department_id_fkey(id, name), manager:employees!manager_id(id, profile_id, profiles!employees_profile_id_fkey(full_name))';

const createSchema = z.object({
  email: z.string().trim().toLowerCase().email(),
  fullName: z.string().trim().min(2).max(120),
  employeeCode: z.string().trim().min(2).max(32).regex(/^[A-Za-z0-9-]+$/),
  jobTitle: z.string().trim().max(120).optional().nullable(),
  departmentId: uuidSchema.optional().nullable(),
  managerId: uuidSchema.optional().nullable(),
  employmentType: z.enum(['full_time', 'part_time', 'contract', 'intern']).default('full_time'),
  joinedAt: z.string().date().optional().nullable(),
  phone: z.string().trim().max(40).optional().nullable(),
  emergencyContact: z
    .object({ name: z.string().max(120), relationship: z.string().max(60), phone: z.string().max(40) })
    .optional()
    .nullable(),
  roleKeys: z.array(z.string().trim().min(1).max(50)).min(1),
  sendWelcomeEmail: z.boolean().default(true),
});

// ---------------------------------------------------------------- GET list ---
app.get('/api/employees', requirePermission('employees.view'), async (c) => {
  const q = parseQuery(
    c,
    paginationSchema.extend({
      departmentId: uuidSchema.optional(),
      status: z.enum(['active', 'on_leave', 'terminated']).optional(),
      includeDisabled: z.enum(['true', 'false']).default('false'),
    }),
  );
  const db = serviceClient(c.env);
  let query = db.from('employees').select(employeeSelect, { count: 'exact' }).is('deleted_at', null);
  if (!q.includeDisabled.startsWith('t')) query = query.neq('status', 'terminated');
  if (q.departmentId) query = query.eq('department_id', q.departmentId);
  if (q.status) query = query.eq('status', q.status);
  if (q.search) { const _s = sanitizeSearch(q.search); if (_s) query = query.ilike('profiles.full_name', `%${_s}%`); }
  const from = (q.page - 1) * q.perPage;
  const { data, error, count } = await query
    .order('created_at', { ascending: false })
    .range(from, from + q.perPage - 1);
  if (error) throw Errors.internal();
  // strip el private fields 3an el viewers men gheyr employees.view_all
  const canSeeAll = c.get('auth').permissions.has('employees.view_all');
  const rows = (data ?? []).map((e) => {
    const row = e as Record<string, unknown>;
    if (!canSeeAll) {
      const profile = row.profile as Record<string, unknown> | undefined;
      if (profile) {
        row.profile = { ...profile, last_login_at: undefined, mfa_enrolled: undefined };
      }
      row.emergency_contact = undefined;
      row.phone = undefined;
    }
    return row;
  });
  return success(c, { items: rows, page: q.page, perPage: q.perPage, total: count ?? 0 });
});

// ---------------------------------------------------------------- GET :id ---
app.get('/api/employees/:id', requirePermission('employees.view'), requireEmployeeAccess((c) => c.req.param('id')), async (c) => {
  const id = c.req.param('id');
  const db = serviceClient(c.env);
  const { data: employee } = await db.from('employees').select(employeeSelect).eq('id', id).is('deleted_at', null).maybeSingle();
  if (!employee) throw Errors.notFound('Employee not found.');

  const [attendance, leaves, projects, activityRows] = await Promise.all([
    db.from('attendance').select('*').eq('employee_id', id).order('work_date', { ascending: false }).limit(10),
    db
      .from('leave_requests')
      .select('*, leave_types(name, color)')
      .eq('employee_id', id)
      .order('created_at', { ascending: false })
      .limit(10),
    db
      .from('project_members')
      .select('projects!inner(id, name, status)')
      .eq('employee_id', id),
    db.from('activity_logs').select('id, action, entity, entity_id, created_at').eq('entity_id', id).order('created_at', { ascending: false }).limit(15),
  ]);

  return success(c, {
    employee,
    attendance: attendance.data ?? [],
    leaveRequests: leaves.data ?? [],
    projects: (projects.data ?? []).map((p) => (p as unknown as { projects: unknown }).projects),
    activity: activityRows.data ?? [],
  });
});

// ------------------------------------------------------------- POST create ---
app.post('/api/employees', requirePermission('employees.create'), async (c) => {
  const auth = c.get('auth');
  const body = await parseBody(c, createSchema);
  const db = serviceClient(c.env);

  const { data: authUser, error: createErr } = await db.auth.admin.inviteUserByEmail(body.email, {
    data: { full_name: body.fullName },
  });
  if (createErr) {
    if (createErr.message?.toLowerCase().includes('already')) throw Errors.conflict('A user with this email already exists.');
    console.error('[employee:create-auth-failed]', createErr.message);
    throw Errors.internal('Could not create the user account.');
  }
  // el roles el privileged - grant beta3hom men el CREATE path lazem yekoon 3and
  // el caller roles.assign kaman, 3ashan employees.create ma-tb2ash primitive
  // lel privilege escalation (ma3molo mwazaf y3mel nafso super_admin)
  const CREATE_PRIVILEGED_ROLES = new Set(['super_admin', 'ceo', 'hr_manager', 'finance_manager']);

  const userId = authUser.user!.id;

  // el profile by-et-create automatic be el DB trigger; nestedanna ba3dein bn-update el name
  const { error: profileErr } = await db.from('profiles').update({ full_name: body.fullName }).eq('id', userId);
  if (profileErr) console.error('[employee:profile-update-failed]', profileErr.message);

  const { data: employee, error: empErr } = await db
    .from('employees')
    .insert({
      profile_id: userId,
      employee_code: body.employeeCode,
      job_title: body.jobTitle ?? null,
      department_id: body.departmentId ?? null,
      manager_id: body.managerId ?? null,
      employment_type: body.employmentType,
      joined_at: body.joinedAt ?? null,
      phone: body.phone ?? null,
      emergency_contact: body.emergencyContact ?? null,
      created_by: auth.userId,
    })
    .select(employeeSelect)
    .single();
  if (empErr) {
    // roll back el auth user 3ashan man-seb-sh orphaned accounts
    await db.auth.admin.deleteUser(userId);
    throw Errors.conflict('Could not create the employee record. ' + (empErr.code === '23505' ? 'Employee code or email already in use.' : ''));
  }

  const { data: roleIds } = await db.from('roles').select('id, key').in('key', body.roleKeys);
  const requestedPrivileged = (roleIds ?? []).filter((r) => CREATE_PRIVILEGED_ROLES.has(r.key));
  if (requestedPrivileged.length > 0 && !auth.permissions.has('roles.assign')) {
    // rollback lel auth user el 2adim - ma3molo employee account beta3b
    await db.auth.admin.deleteUser(userId);
    throw Errors.forbidden('Granting privileged roles requires the roles.assign permission.');
  }
  if (roleIds && roleIds.length > 0) {
    await db.from('user_roles').insert(roleIds.map((r) => ({ user_id: userId, role_id: r.id, granted_by: auth.userId })));
  }

  await audit(db, auth, 'employee.create', 'employee', employee.id, null, { email: body.email, employee_code: body.employeeCode, roles: body.roleKeys });
  await activity(db, auth.userId, 'employee.created', 'employee', employee.id, { name: body.fullName });

  if (body.sendWelcomeEmail) {
    const tpl = templates.welcome(body.fullName, `${c.env.APP_URL}/login`);
    await sendEmail(c.env, { to: body.email, ...tpl });
  }
  await notify(db, userId, 'welcome', 'Welcome to WAHJ', 'Your account is ready. Complete your profile and set up your calendar.', '/app/profile');
  return success(c, employee, 201);
});

// ------------------------------------------------------------ PATCH update ---
app.patch('/api/employees/:id', requirePermission('employees.update'), async (c) => {
  const auth = c.get('auth');
  const id = c.req.param('id');
  const body = await parseBody(
    c,
    z.object({
      jobTitle: z.string().trim().max(120).optional().nullable(),
      departmentId: uuidSchema.optional().nullable(),
      managerId: uuidSchema.optional().nullable(),
      employmentType: z.enum(['full_time', 'part_time', 'contract', 'intern']).optional(),
      status: z.enum(['active', 'on_leave', 'terminated']).optional(),
      joinedAt: z.string().date().optional().nullable(),
      phone: z.string().trim().max(40).optional().nullable(),
      emergencyContact: z
        .object({ name: z.string().max(120), relationship: z.string().max(60), phone: z.string().max(40) })
        .optional()
        .nullable(),
      fullName: z.string().trim().min(2).max(120).optional(),
    }),
  );
  const db = serviceClient(c.env);
  const { data: before } = await db.from('employees').select(employeeSelect).eq('id', id).is('deleted_at', null).maybeSingle();
  if (!before) throw Errors.notFound();

  const empPatch: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(body)) {
    if (v === undefined || k === 'fullName') continue;
    empPatch[k === 'jobTitle' ? 'job_title' : k === 'departmentId' ? 'department_id' : k === 'managerId' ? 'manager_id' : k === 'employmentType' ? 'employment_type' : k === 'joinedAt' ? 'joined_at' : k === 'emergencyContact' ? 'emergency_contact' : k] = v;
  }
  if (Object.keys(empPatch).length > 0) {
    const { error } = await db.from('employees').update(empPatch).eq('id', id);
    if (error) throw Errors.internal('Update failed.');
  }
  if (body.fullName) {
    await db.from('profiles').update({ full_name: body.fullName }).eq('id', (before as unknown as { profile: { id: string } }).profile.id);
  }
  const { data: after } = await db.from('employees').select(employeeSelect).eq('id', id).single();
  await audit(db, auth, 'employee.update', 'employee', id, before, after);
  await activity(db, auth.userId, 'employee.updated', 'employee', id);
  return success(c, after);
});

// ------------------------------------------------- POST :id/disable|enable ---
async function setDisabled(c: Parameters<typeof success>[0], id: string, disable: boolean) {
  const auth = c.get('auth');
  if (!auth.permissions.has('employees.deactivate')) throw Errors.forbidden();
  const db = serviceClient(c.env);
  const { data: employee } = await db.from('employees').select('id, profile_id, profiles!employees_profile_id_fkey(email, is_active)').eq('id', id).is('deleted_at', null).maybeSingle();
  if (!employee) throw Errors.notFound();
  const row = employee as unknown as { id: string; profile_id: string; profiles: { email: string; is_active: boolean } };
  if (row.profile_id === auth.userId) throw Errors.badRequest('You cannot disable your own account.');

  await db.from('profiles').update({ is_active: !disable }).eq('id', row.profile_id);
  purgeAuthCache(row.profile_id);
  // ban/unban fel Supabase Auth by-revoke el refresh tokens foran
  await db.auth.admin.updateUserById(row.profile_id, { ban_duration: disable ? '876000h' : 'none' });
  await audit(db, auth, disable ? 'employee.disable' : 'employee.enable', 'employee', id, { is_active: row.profiles.is_active }, { is_active: !disable });
  await activity(db, auth.userId, disable ? 'employee.disabled' : 'employee.enabled', 'employee', id);
  return success(c, { id, disabled: disable });
}

app.post('/api/employees/:id/disable', (c) => setDisabled(c, c.req.param('id'), true));
app.post('/api/employees/:id/enable', (c) => setDisabled(c, c.req.param('id'), false));

// ------------------------------------------------------------------ DELETE ---
app.delete('/api/employees/:id', requirePermission('employees.delete'), async (c) => {
  const auth = c.get('auth');
  const id = c.req.param('id');
  const db = serviceClient(c.env);
  if (auth.employeeId === id) throw Errors.badRequest('You cannot delete your own record.');
  const { data: before } = await db.from('employees').select(employeeSelect).eq('id', id).maybeSingle();
  if (!before) throw Errors.notFound();
  const { error } = await db.from('employees').update({ deleted_at: new Date().toISOString(), status: 'terminated' }).eq('id', id);
  if (error) throw Errors.internal();
  purgeAuthCache((before as unknown as { profile: { id: string } }).profile.id);
  await audit(db, auth, 'employee.delete', 'employee', id, before, { deleted_at: 'now' });
  await activity(db, auth.userId, 'employee.deleted', 'employee', id);
  return success(c, { deleted: true });
});

// ---------------------------------------------------- POST :id (un)assign role ---
app.post('/api/employees/:id/roles', requirePermission('roles.assign'), async (c) => {
  const auth = c.get('auth');
  const id = c.req.param('id');
  const body = await parseBody(c, z.object({ roleKey: z.string().trim().min(1), action: z.enum(['grant', 'revoke']) }));
  const db = serviceClient(c.env);

  const { data: employee } = await db.from('employees').select('id, profile_id').eq('id', id).maybeSingle();
  if (!employee) throw Errors.notFound();
  const profileId = (employee as unknown as { profile_id: string }).profile_id;

  // last-super-admin guard: bey-shtaghal lel AY revoke beta3 super_admin
  // mosh bas el self-revoke - 3ashan el workspace ma-yefdalshe-ZERO super admins
  if (body.action === 'revoke' && body.roleKey === 'super_admin') {
    const { count } = await db
      .from('user_roles')
      .select('user_id', { count: 'exact', head: true })
      .eq('roles.key', 'super_admin');
    if ((count ?? 0) <= 1) throw Errors.badRequest('Cannot revoke the last Super Admin.');
  }

  // self-grant guard: el 3andeho roles.assign bas mesh super_admin ma-y3arfsh
  // y-3mel nafso super_admin (el escalate loop el classic)
  if (body.action === 'grant' && body.roleKey === 'super_admin' && profileId === auth.userId) {
    throw Errors.forbidden('You cannot grant Super Admin to yourself.');
  }
  const { data: role } = await db.from('roles').select('id, key').eq('key', body.roleKey).single();
  if (!role) throw Errors.badRequest('Unknown role.');

  if (body.action === 'grant') {
    await db.from('user_roles').upsert({ user_id: profileId, role_id: role.id, granted_by: auth.userId });
  } else {
    await db.from('user_roles').delete().eq('user_id', profileId).eq('role_id', role.id);
  }
  purgeAuthCache(profileId);
  await audit(db, auth, `role.${body.action}`, 'profile', profileId, null, { role: body.roleKey });
  await activity(db, auth.userId, `role.${body.action}d`, 'profile', profileId, { role: body.roleKey });
  return success(c, { ok: true });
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
