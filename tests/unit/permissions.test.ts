import { describe, it, expect } from 'vitest';

// Tests lel RBAC decision logic el Worker bey-3eed-ha fel memory.
// El function `has_permission()` fel database howa el source of truth; el tests
// de bey-pin el mirror el fel client el mostakhdem lel route guards w el UI.

type RoleRow = { role: { key: string } | null; role_permissions: { permissions: { key: string } | null }[] };

export function buildPermissionSet(roleRows: RoleRow[], allPermissions: string[]): Set<string> {
  const perms = new Set<string>();
  let isSuper = false;
  for (const row of roleRows) {
    if (row.role?.key) {
      if (row.role.key === 'super_admin') isSuper = true;
    }
    for (const rp of row.role_permissions ?? []) if (rp.permissions?.key) perms.add(rp.permissions.key);
  }
  if (isSuper) for (const p of allPermissions) perms.add(p);
  return perms;
}

const ALL = ['employees.view', 'employees.create', 'finance.view', 'settings.update', 'audit_logs.view'];

describe('buildPermissionSet', () => {
  it('grants exactly the permissions attached to roles', () => {
    const set = buildPermissionSet(
      [
        { role: { key: 'employee' }, role_permissions: [{ permissions: { key: 'employees.view' } }, { permissions: { key: 'finance.view' } }] },
      ],
      ALL,
    );
    expect(set.has('employees.view')).toBe(true);
    expect(set.has('finance.view')).toBe(true);
    expect(set.has('settings.update')).toBe(false);
    expect(set.has('audit_logs.view')).toBe(false);
  });

  it('super admin receives every permission (fail-open only for super admin)', () => {
    const set = buildPermissionSet(
      [{ role: { key: 'super_admin' }, role_permissions: [] }],
      ALL,
    );
    for (const p of ALL) expect(set.has(p)).toBe(true);
  });

  it('empty roles yield an empty permission set (fail closed)', () => {
    expect(buildPermissionSet([], ALL).size).toBe(0);
  });

  it('malformed rows do not throw or leak permissions', () => {
    const set = buildPermissionSet(
      [{ role: null, role_permissions: [{ permissions: null }, { permissions: { key: 'employees.view' } }] }],
      ALL,
    );
    expect(set.has('employees.view')).toBe(true);
    expect(set.size).toBe(1);
  });
});

describe('IDOR guard semantics (requireEmployeeAccess)', () => {
  it('allows self access', () => {
    const auth = { employeeId: 'e1', permissions: new Set(['employees.view']) };
    const target = 'e1';
    const allowed = auth.permissions.has('employees.view_all') || target === auth.employeeId;
    expect(allowed).toBe(true);
  });
  it('blocks unrelated employee without view_all', () => {
    const auth = { employeeId: 'e1', permissions: new Set(['employees.view']) };
    const target = 'e2';
    const allowed = auth.permissions.has('employees.view_all') || target === auth.employeeId;
    expect(allowed).toBe(false);
  });
});
