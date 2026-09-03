import type { Context, Next } from 'hono';
import type { AppEnv } from '../env';
import { Errors } from '../lib/errors';

/** Application-level RBAC. The database RLS layer is the second line of defense;
 *  this is the first. Fails closed. */
export function requirePermission(...required: string[]) {
  return async (c: Context<AppEnv>, next: Next) => {
    const auth = c.get('auth');
    if (!auth) throw Errors.unauthorized();
    for (const perm of required) {
      if (!auth.permissions.has(perm)) throw Errors.forbidden();
    }
    await next();
  };
}

/** Ensures the actor can access the given employee record (self, subordinate,
 *  or holders of employees.view). Prevents IDOR on /employees/:id paths. */
export function requireEmployeeAccess(getTargetEmployeeId: (c: Context<AppEnv>) => string | null | undefined) {
  return async (c: Context<AppEnv>, next: Next) => {
    const auth = c.get('auth');
    const target = getTargetEmployeeId(c);
    if (!target) throw Errors.badRequest('Employee id required.');
    if (auth.permissions.has('employees.view_all')) return next();
    if (target === auth.employeeId) return next();
    // department heads and line managers: verify via DB relationship
    const { serviceClient } = await import('../lib/supabase');
    const db = serviceClient(c.env);
    const { data } = await db
      .from('employees')
      .select('manager_id, department_id, departments!inner(head_id)')
      .eq('id', target)
      .maybeSingle();
    const targetRow = data as unknown as { manager_id: string; departments: { head_id: string } } | null;
    if (targetRow && targetRow.manager_id === auth.employeeId) return next();
    if (targetRow && targetRow.departments?.head_id === auth.employeeId) return next();
    throw Errors.forbidden();
  };
}
