import type { Context, Next } from 'hono';
import type { AppEnv } from '../env';
import { Errors } from '../lib/errors';

/** Application-level RBAC. El RLS layer fel database hiya line of defense el tania;
 *  di el awalanya. By-fail closed. */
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

/** By-confirm en el actor y2dr y-access el employee record el ma7took (self, subordinate,
 *  aw holders beta3et employees.view). By-mana3 IDOR 3ala /employees/:id paths. */
export function requireEmployeeAccess(getTargetEmployeeId: (c: Context<AppEnv>) => string | null | undefined) {
  return async (c: Context<AppEnv>, next: Next) => {
    const auth = c.get('auth');
    const target = getTargetEmployeeId(c);
    if (!target) throw Errors.badRequest('Employee id required.');
    if (auth.permissions.has('employees.view_all')) return next();
    if (target === auth.employeeId) return next();
    // department heads w line managers: by-verify 3an tareek DB relationship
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
