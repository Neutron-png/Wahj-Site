import { Hono } from 'hono';
import { z } from 'zod';
import type { AppEnv } from '../env';
import { success, Errors } from '../lib/errors';
import { serviceClient } from '../lib/supabase';
import { authMiddleware, purgeAllAuthCache } from '../middleware/auth';
import { requirePermission } from '../middleware/rbac';
import { parseBody } from '../lib/validate';
import { audit } from '../lib/audit';

const app = new Hono<AppEnv>();
app.use('/api/*', authMiddleware);

// GET roles + permission matrix + holders
app.get('/api/roles', requirePermission('roles.view'), async (c) => {
  const db = serviceClient(c.env);
  const [rolesRes, permsRes, rolePermsRes, userRolesRes] = await Promise.all([
    db.from('roles').select('*').order('name'),
    db.from('permissions').select('*').order('key'),
    db.from('role_permissions').select('role_id, permission_id'),
    db.from('user_roles').select('user_id, role_id'),
  ]);

  // by-resolve el holder identities be etnein flat queries (user_roles ma 3andhash
  // FK mo-bedr lel employees, fa single embedded query mosh momken)
  const userIds = [...new Set((userRolesRes.data ?? []).map((r) => (r as unknown as { user_id: string }).user_id))];
  const [{ data: profiles }, { data: emps }] = await Promise.all([
    userIds.length > 0 ? db.from('profiles').select('id, email, full_name, is_active').in('id', userIds) : Promise.resolve({ data: [] }),
    userIds.length > 0 ? db.from('employees').select('id, profile_id').in('profile_id', userIds) : Promise.resolve({ data: [] }),
  ]);
  const profileMap = new Map((profiles ?? []).map((p) => [p.id, p]));
  const employeeByProfile = new Map((emps ?? []).map((e) => [e.id, e.profile_id]));

  const holders: Record<string, { userId: string; email: string; fullName: string; isActive: boolean; employeeId: string | null }[]> = {};
  for (const ur of userRolesRes.data ?? []) {
    const row = ur as unknown as { user_id: string; role_id: string };
    const profile = profileMap.get(row.user_id);
    if (!profile) continue;
    (holders[row.role_id] ??= []).push({
      userId: row.user_id,
      email: profile.email,
      fullName: profile.full_name,
      isActive: profile.is_active,
      employeeId: employeeByProfile.get(row.user_id) ?? null,
    });
  }
  return success(c, {
    roles: rolesRes.data ?? [],
    permissions: permsRes.data ?? [],
    rolePermissions: (rolePermsRes.data ?? []).map((rp) => `${rp.role_id}:${rp.permission_id}`),
    holders,
  });
});

// PUT el permission matrix beta3et el role (roles.manage)
app.put('/api/roles/:roleId/permissions', requirePermission('roles.manage'), async (c) => {
  const auth = c.get('auth');
  const roleId = c.req.param('roleId');
  const body = await parseBody(c, z.object({ permissionIds: z.array(z.string().uuid()).max(200) }));
  const db = serviceClient(c.env);
  const { data: role } = await db.from('roles').select('id, key, is_system').eq('id', roleId).single();
  if (!role) throw Errors.notFound();
  if ((role as { key: string }).key === 'super_admin') throw Errors.badRequest('Super Admin permissions cannot be edited.');

  const { data: before } = await db.from('role_permissions').select('permission_id').eq('role_id', roleId);
  const replace = db.from('role_permissions');
  await replace.delete().eq('role_id', roleId);
  if (body.permissionIds.length > 0) {
    const { error } = await db.from('role_permissions').insert(body.permissionIds.map((pid) => ({ role_id: roleId, permission_id: pid })));
    if (error) throw Errors.internal('Could not save permissions.');
  }
  await audit(
    db,
    auth,
    'role.permissions_updated',
    'role',
    roleId,
    { permissions: (before ?? []).map((b) => b.permission_id) },
    { permissions: body.permissionIds },
  );
  // bn-nshef el cache el kolo 3ashan el holders may-estesmerosh bel permissions
  // el maso7a lel akher el AUTH_TTL
  purgeAllAuthCache();
  return success(c, { ok: true });
});

// POST create custom role (roles.manage)
app.post('/api/roles', requirePermission('roles.manage'), async (c) => {
  const auth = c.get('auth');
  const body = await parseBody(
    c,
    z.object({
      key: z.string().trim().regex(/^[a-z_]{2,40}$/, 'Lowercase letters and underscores only'),
      name: z.string().trim().min(1).max(80),
      description: z.string().trim().max(300).optional().nullable(),
      permissionIds: z.array(z.string().uuid()).max(200).default([]),
    }),
  );
  const db = serviceClient(c.env);
  const { data: role, error } = await db
    .from('roles')
    .insert({ key: body.key, name: body.name, description: body.description ?? null, is_system: false })
    .select()
    .single();
  if (error) throw Errors.conflict('Role key already exists.');
  if (body.permissionIds.length > 0) {
    await db.from('role_permissions').insert(body.permissionIds.map((pid) => ({ role_id: role.id, permission_id: pid })));
  }
  await audit(db, auth, 'role.create', 'role', role.id, null, body);
  purgeAllAuthCache();
  return success(c, role, 201);
});

export default app;
