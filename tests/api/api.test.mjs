import { createClient } from '@supabase/supabase-js';
import { config } from 'dotenv';

config({ path: '.env.local' });
config();

const SUPABASE_URL = process.env.SUPABASE_URL;
const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
const BASE = process.env.API_BASE ?? 'http://127.0.0.1:8787';

const admin = createClient(SUPABASE_URL, SERVICE_KEY, { auth: { persistSession: false } });
const stamp = Date.now();
let failures = 0;

async function apiCall(token, method, path, body) {
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  let json = null;
  try { json = await res.json(); } catch { /* */ }
  return { status: res.status, json };
}

function check(name, cond, extra = '') {
  if (cond) console.log(`PASS ${name}`);
  else { failures += 1; console.error(`FAIL ${name} ${extra}`); }
}

async function makeUser(email, roleKeys) {
  const { data: created, error: ce } = await admin.auth.admin.createUser({
    email, password: 'Test-Password-123!', email_confirm: true,
  });
  if (ce) throw new Error('createUser: ' + ce.message);
  const userId = created.user.id;
  await admin.from('employees').insert({ profile_id: userId, employee_code: `T-${stamp}-${email.slice(0, 5)}` });
  if (roleKeys.length > 0) {
    const { data: roles } = await admin.from('roles').select('id, key').in('key', roleKeys);
    await admin.from('user_roles').insert(roles.map((r) => ({ user_id: userId, role_id: r.id })));
  }
  const anonKey = process.env.VITE_SUPABASE_PUBLISHABLE_KEY;
  const { createClient: cc } = await import('@supabase/supabase-js');
  const signInClient = cc(SUPABASE_URL, anonKey, { auth: { persistSession: false } });
  const { data: session, error: se } = await signInClient.auth.signInWithPassword({ email, password: 'Test-Password-123!' });
  if (se) throw new Error('sign-in failed: ' + se.message);
  return { userId, token: session.session.access_token, email };
}

const employee = await makeUser(`t-emp-${stamp}@test.local`, ['employee']);
const hr = await makeUser(`t-hr-${stamp}@test.local`, ['hr_manager', 'employee']);

check('unauthenticated /api/me is 401', (await apiCall(null, 'GET', '/api/me')).status === 401);
check('invalid JWT is 401', (await apiCall('garbage.token.here', 'GET', '/api/me')).status === 401);

const me = await apiCall(employee.token, 'GET', '/api/me');
check('authenticated /api/me is 200', me.status === 200 && me.json?.data?.profile?.email === employee.email, `got ${me.status}`);

check('employee GET /api/attendance (view_all) is 403', (await apiCall(employee.token, 'GET', '/api/attendance')).status === 403);
check('employee POST /api/employees is 403', (await apiCall(employee.token, 'POST', '/api/employees', {
  email: `x-${stamp}@test.local`, fullName: 'X', employeeCode: 'X-1', roleKeys: ['employee'],
})).status === 403);
check('employee GET /api/audit-logs is 403', (await apiCall(employee.token, 'GET', '/api/audit-logs')).status === 403);

const { data: emp } = await admin.from('employees').select('id').limit(1);
check('employee POST roles grant is 403', (await apiCall(employee.token, 'POST', `/api/employees/${emp?.[0]?.id}/roles`, { roleKey: 'super_admin', action: 'grant' })).status === 403);

const { data: pending } = await admin.from('leave_requests').select('id').eq('status', 'pending').limit(1);
if (pending?.[0]) {
  check('employee cannot approve leave (403)', (await apiCall(employee.token, 'POST', `/api/leave-requests/${pending[0].id}/review`, { decision: 'approved' })).status === 403);
} else {
  console.log('SKIP no pending leave');
}

check('employee PUT /api/settings is 403', (await apiCall(employee.token, 'PUT', '/api/settings', { companyName: 'Hacked' })).status === 403);

const hrAtt = await apiCall(hr.token, 'GET', '/api/attendance');
check('hr_manager AAL1 gets 403 MFA_REQUIRED (enforcement control)', hrAtt.status === 403 && hrAtt.json?.error?.code === 'MFA_REQUIRED', `got ${hrAtt.status} code=${hrAtt.json?.error?.code}`);

let limited = false;
for (let i = 0; i < 25; i++) {
  const { status } = await apiCall(null, 'POST', '/api/auth/login-event', { event: 'failed', email: 'spam@test.local' });
  if (status === 429) { limited = true; break; }
}
check('login-event endpoint rate limits (429)', limited);

await admin.auth.admin.deleteUser(employee.userId);
await admin.auth.admin.deleteUser(hr.userId);

console.log(failures === 0 ? 'ALL PASS' : `${failures} FAILED`);
process.exit(failures === 0 ? 0 : 1);
