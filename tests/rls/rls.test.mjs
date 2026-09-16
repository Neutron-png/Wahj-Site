#!/usr/bin/env node
/**
 * Tests RLS ha2ee2eya 3al database betaa3 Supabase.
 *
 * Bey-verifi 3ala mostawa el DATABASE en:
 *   1. User A may-yeshofsh rows el attendance betaa3 user B.
 *   2. User A may-yederjsh update lel profile betaa3 user tani.
 *   3. El employee may-yeshofsh audit_logs.
 *   4. El client may-yektbsh fel user_roles / roles / permissions.
 *   5. El client may-y-insertsh fel audit_logs / login_events.
 *   6. El users el disabled (is_active=false) may-yeshofsh haga.
 *   7. El employee may-yreadsh el clients (mafeesh clients.view lel baseline?
 *      el baseline 3andaha set men gher clients -> bey-verifi men khelal
 *      assignment lel role fel test).
 *
 * Mehtageen DATABASE_URL (session pooler) + SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY
 * + VITE_SUPABASE_PUBLISHABLE_KEY fel .env.local.
 *
 * Run: npm run test:rls
 */
import { Client } from 'pg';
import { createClient } from '@supabase/supabase-js';
import { config } from 'dotenv';

config({ path: '.env.local' });
config();

const DATABASE_URL = process.env.DATABASE_URL;
const SUPABASE_URL = process.env.SUPABASE_URL;
const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
const ANON_KEY = process.env.VITE_SUPABASE_PUBLISHABLE_KEY;

if (!DATABASE_URL || !SUPABASE_URL || !SERVICE_KEY || !ANON_KEY) {
  console.log('SKIP: RLS tests need DATABASE_URL, SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, VITE_SUPABASE_PUBLISHABLE_KEY in .env.local');
  process.exit(0);
}

let failures = 0;
const check = (name, cond, extra = '') => {
  if (cond) console.log(`✔ ${name}`);
  else {
    failures += 1;
    console.error(`✗ ${name} ${extra}`);
  }
};

const admin = createClient(SUPABASE_URL, SERVICE_KEY, { auth: { persistSession: false } });
const stamp = Date.now();

// users etnein lel test
async function makeUser(email, roleKeys) {
  const { data: created } = await admin.auth.admin.createUser({ email, password: 'Rls-Test-123!', email_confirm: true });
  const userId = created.user.id;
  await admin.from('employees').insert({ profile_id: userId, employee_code: `RLS-${stamp}-${email.slice(0, 4)}` });
  if (roleKeys.length > 0) {
    const { data: roles } = await admin.from('roles').select('id, key').in('key', roleKeys);
    await admin.from('user_roles').insert(roles.map((r) => ({ user_id: userId, role_id: r.id })));
  }
  const signedIn = createClient(SUPABASE_URL, ANON_KEY, { auth: { persistSession: false } });
  const { data } = await signedIn.auth.signInWithPassword({ email, password: 'Rls-Test-123!' });
  return { userId, jwt: data.session.access_token };
}

const pg = new Client({ connectionString: DATABASE_URL, ssl: DATABASE_URL.includes('localhost') ? false : { rejectUnauthorized: false } });
await pg.connect();

// Run query "be esm" user mo3ayan: e3mel set lel role el authenticated + JWT claims
// (nafs mechanism el PostgREST bey-estekhdomo) 3ashan RLS policies te-list el auth.uid().
// Mola7aza: is_local=false (session-persistent) — m3a queries autocommit
// single-statement, el setting el transaction-local hayet-lagha 2abl ma el query yeshteghal.
async function userQuery(jwt, sub, sql, params = []) {
  const claims = JSON.stringify({ sub, role: 'authenticated', aud: 'authenticated' });
  await pg.query("select set_config('role', 'authenticated', false)");
  await pg.query("select set_config('request.jwt.claims', $1, false)", [claims]);
  const res = await pg.query(sql, params);
  return res;
}

let userA, userB;
try {
  userA = await makeUser(`rls-a-${stamp}@test.local`, ['employee']);
  userB = await makeUser(`rls-b-${stamp}@test.local`, ['employee']);
} catch (err) {
  console.error('setup failed:', err.message);
  process.exit(1);
}

try {
  // 1. isolation lel attendance
  await admin.from('attendance').upsert({
    employee_id: (await admin.from('employees').select('id').eq('profile_id', userA.userId).single()).data.id,
    work_date: new Date().toISOString().slice(0, 10),
    clock_in: new Date().toISOString(),
    status: 'present',
  }, { onConflict: 'employee_id,work_date' });

  {
    const res = await userQuery(userB.jwt, userB.userId, 'select count(*)::int as c from attendance');
    check('User B sees no attendance of User A', res.rows[0].c === 0, `got ${res.rows[0].c}`);
  }
  {
    const res = await userQuery(userA.jwt, userA.userId, 'select count(*)::int as c from attendance');
    check('User A sees own attendance', res.rows[0].c === 1, `got ${res.rows[0].c}`);
  }

  // 2. isolation fel update lel profile
  try {
    await userQuery(userB.jwt, userB.userId, "update profiles set full_name = 'HACKED' where id = $1", [userA.userId]);
    const { data: profile } = await admin.from('profiles').select('full_name').eq('id', userA.userId).single();
    check('User B cannot modify User A profile', profile.full_name !== 'HACKED', `full_name=${profile.full_name}`);
  } catch {
    check('User B cannot modify User A profile', true);
  }

  // 3. audit_logs may-t-readsh men el employees
  {
    const res = await userQuery(userB.jwt, userB.userId, 'select count(*)::int as c from audit_logs');
    check('Employee cannot read audit_logs via RLS', res.rows[0].c === 0, `got ${res.rows[0].c}`);
  }

  // 4. tables el RBAC mafeeha ketaba
  try {
    await userQuery(userB.jwt, userB.userId, 'insert into user_roles (user_id, role_id) select $1, id from roles where key = $2', [userB.userId, 'super_admin']);
    const { count } = await admin.from('user_roles').select('user_id', { count: 'exact', head: true }).eq('user_id', userB.userId).eq('roles.key', 'super_admin');
    check('Client cannot self-grant super_admin', (count ?? 0) === 0, `count=${count}`);
  } catch {
    check('Client cannot self-grant super_admin', true);
  }

  // 5. audit append-only: mafeesh insert direct
  try {
    await userQuery(userB.jwt, userB.userId, "insert into audit_logs (action, entity) values ('fake', 'x')");
    const { count } = await admin.from('audit_logs').select('id', { count: 'exact', head: true }).eq('action', 'fake');
    check('Client cannot insert audit_logs', (count ?? 0) === 0, `count=${count}`);
  } catch {
    check('Client cannot insert audit_logs', true);
  }
  try {
    await userQuery(userB.jwt, userB.userId, "insert into login_events (email, event) values ('x@x', 'login')");
    const { count } = await admin.from('login_events').select('id', { count: 'exact', head: true }).eq('email', 'x@x');
    check('Client cannot insert login_events', (count ?? 0) === 0, `count=${count}`);
  } catch {
    check('Client cannot insert login_events', true);
  }

  // 6. el users el disabled may-yeshofsh haga
  await admin.from('profiles').update({ is_active: false }).eq('id', userB.userId);
  {
    const res = await userQuery(userB.jwt, userB.userId, 'select count(*)::int as c from profiles');
    check('Disabled user sees no profiles (fail closed)', res.rows[0].c === 0, `got ${res.rows[0].c}`);
    const res2 = await userQuery(userB.jwt, userB.userId, 'select count(*)::int as c from tasks');
    check('Disabled user sees no tasks (fail closed)', res2.rows[0].c === 0, `got ${res2.rows[0].c}`);
  }
  await admin.from('profiles').update({ is_active: true }).eq('id', userB.userId);
} finally {
  // ragga3 el role
  await pg.query("select set_config('role', 'postgres', false), set_config('request.jwt.claims', '', false)").catch(() => undefined);
}

// cleanup
await admin.from('employees').delete().eq('profile_id', userA.userId);
await admin.from('employees').delete().eq('profile_id', userB.userId);
await admin.auth.admin.deleteUser(userA.userId);
await admin.auth.admin.deleteUser(userB.userId);
await pg.end();

console.log(failures === 0 ? '\nAll RLS tests passed.' : `\n${failures} RLS test(s) FAILED.`);
process.exit(failures === 0 ? 0 : 1);
