#!/usr/bin/env node
/**
 * Seed lel-development bas. Omran mat-runosh 3ala production.
 *
 * Beye3mel users demo (admin@company.local / manager@company.local /
 * employee@company.local, password "ChangeMe-2026!") + sample departments,
 * clients, projects, tasks, announcements w attendance history 3ashan el local
 * environment yekoon gehzez lel estekhdem fockl.
 *
 * Usage: npm run db:seed
 */
import { createClient } from '@supabase/supabase-js';
import { config } from 'dotenv';

config({ path: '.env.local' });
config();

const SUPABASE_URL = process.env.SUPABASE_URL;
const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!SUPABASE_URL || !SERVICE_KEY) {
  console.error('Missing SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY in .env.local');
  process.exit(1);
}

const db = createClient(SUPABASE_URL, SERVICE_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
const SEED_PASSWORD = 'ChangeMe-2026!';
const PW_MIN = 12;
if (SEED_PASSWORD.length < PW_MIN) { console.error('seed password too weak'); process.exit(1); }
const DEMO = [
  { email: 'admin@company.local', fullName: 'Admin User', code: 'WAHJ-001', roles: ['super_admin'], dept: 'Management', title: 'Studio Director' },
  { email: 'manager@company.local', fullName: 'Mona Project', code: 'WAHJ-002', roles: ['project_manager', 'hr_manager'], dept: 'Production', title: 'Production Lead' },
  { email: 'employee@company.local', fullName: 'Sam Employee', code: 'WAHJ-003', roles: ['employee'], dept: 'Production', title: '3D Artist' },
  { email: 'finance@company.local', fullName: 'Farah Finance', code: 'WAHJ-004', roles: ['finance_manager'], dept: 'Management', title: 'Finance Manager' },
];

console.log('⚠  DEVELOPMENT SEED — never run against a production project. Ctrl+C within 3s to abort…');
await new Promise((r) => setTimeout(r, 3000));

const deptIds = {};
for (const name of ['Management', 'Production', 'Post-Production']) {
  const { data } = await db.from('departments').upsert({ name }, { onConflict: 'name' }).select().single();
  deptIds[name] = data.id;
}

const roleIds = {};
const { data: roles } = await db.from('roles').select('id, key');
for (const r of roles ?? []) roleIds[r.key] = r.id;

const created = [];
for (const person of DEMO) {
  let userId;
  const { data: listData } = await db.auth.admin.listUsers({ perPage: 1000 });
  const existing = listData?.users?.find((u) => u.email === person.email);
  if (existing) {
    userId = existing.id;
    console.log(`= user exists: ${person.email}`);
  } else {
    const { data: createdUser, error } = await db.auth.admin.createUser({
      email: person.email,
      password: SEED_PASSWORD,
      email_confirm: true,
      user_metadata: { full_name: person.fullName },
    });
    if (error) {
      console.error(`✗ ${person.email}: ${error.message}`);
      continue;
    }
    userId = createdUser.user.id;
    console.log(`+ user: ${person.email} / ${SEED_PASSWORD}`);
  }
  await db.from('profiles').update({ full_name: person.fullName }).eq('id', userId);

  let empId;
  // el lookup by2awwal bel profile_id, w law mal2ah by-lawa7 bel employee_code
  // (byhsal law el auth user etms7 w el employee row et-salek mn el seed el 2adim)
  const { data: emp } = await db.from('employees').select('id, profile_id').or(`profile_id.eq.${userId},employee_code.eq.${person.code}`).limit(2);
  const empMatch = (emp ?? []).find((e) => e.profile_id === userId) ?? (emp ?? [])[0];
  if (empMatch) {
    empId = empMatch.id;
    if (empMatch.profile_id !== userId) {
      // ne3eed el rabt lel profile el gded - dev seed bas
      await db.from('employees').update({ profile_id: userId }).eq('id', empMatch.id);
      console.log(`~ employee re-linked: ${person.email}`);
    }
  } else {
    const { data: newEmp, error } = await db
      .from('employees')
      .insert({
        profile_id: userId,
        employee_code: person.code,
        job_title: person.title,
        department_id: deptIds[person.dept],
        employment_type: 'full_time',
        status: 'active',
        joined_at: '2024-01-15',
      })
      .select()
      .single();
    if (error) {
      console.error(`✗ employee ${person.email}: ${error.message}`);
      continue;
    }
    empId = newEmp.id;
  }

  for (const key of person.roles) {
    if (roleIds[key]) await db.from('user_roles').upsert({ user_id: userId, role_id: roleIds[key] });
  }
  created.push({ ...person, userId, empId });
}

// e3dad el managers
const admin = created.find((c) => c.email === 'admin@company.local');
const manager = created.find((c) => c.email === 'manager@company.local');
if (manager) await db.from('employees').update({ manager_id: admin?.empId ?? null }).eq('id', manager.empId);
if (admin) await db.from('departments').update({ head_id: admin.empId }).eq('id', deptIds['Management']);
if (manager) await db.from('departments').update({ head_id: manager.empId }).eq('id', deptIds['Production']);

// clients demo — clients.name mafeesh unique constraint fa upsret 3aleha
// byfashel; ne3mel select-then-insert 3adi.
let client = (await db.from('clients').select('id').eq('name', 'Acme Real Estate (demo)').maybeSingle()).data;
if (!client) {
  client = (await db.from('clients').insert({ name: 'Acme Real Estate (demo)', industry: 'Real Estate', status: 'active', email: 'hello@acme.example' }).select().single()).data;
}
let contact = (await db.from('client_contacts').select('id').eq('client_id', client.id).limit(1)).data?.[0];
if (!contact) {
  await db.from('client_contacts').insert({ client_id: client.id, name: 'Demo Contact', email: 'contact@acme.example', is_primary: true });
}

// project demo + tasks
const { data: project } = await db
  .from('projects')
  .upsert(
    { name: 'Acme Tower Fly-through (demo)', code: 'WAHJ-D1', client_id: client.id, status: 'active', priority: 'high', manager_id: manager?.empId ?? null, start_date: '2026-08-01', due_date: '2026-10-01', created_by: admin?.userId ?? null },
    { onConflict: 'code' },
  )
  .select()
  .single();

const employee = created.find((c) => c.email === 'employee@company.local');
if (employee) {
  await db.from('project_members').upsert({ project_id: project.id, employee_id: employee.empId }, { onConflict: 'project_id,employee_id' });
}
const { count: taskCount } = await db.from('tasks').select('id', { count: 'exact', head: true }).eq('project_id', project.id);
if ((taskCount ?? 0) === 0) {
  await db.from('tasks').insert([
    { project_id: project.id, title: 'Blockout camera paths (demo)', assignee_id: employee?.empId ?? null, status: 'in_progress', priority: 'high', due_date: '2026-09-10', tags: ['3d'], created_by: admin?.userId ?? null },
    { project_id: project.id, title: 'Lookdev - materials & lighting (demo)', assignee_id: employee?.empId ?? null, status: 'todo', priority: 'medium', due_date: '2026-09-20', tags: ['lookdev'], created_by: admin?.userId ?? null },
    { project_id: project.id, title: 'Final render + grade (demo)', status: 'todo', priority: 'urgent', due_date: '2026-09-28', tags: ['render'], created_by: admin?.userId ?? null },
  ]);
}

// announcement
const { count: annCount } = await db.from('announcements').select('id', { count: 'exact', head: true });
if ((annCount ?? 0) === 0) {
  await db.from('announcements').insert({
    title: 'Welcome to the WAHJ platform (demo)',
    body: 'This is a demo announcement. Use this space for studio updates, deadline reminders and wins.',
    author_id: admin?.userId ?? null,
    pinned: true,
  });
}

// attendance history (akharen 10 ayam shoghl)
if (employee) {
  const today = new Date();
  const rows = [];
  for (let i = 1; i <= 14 && rows.length < 10; i++) {
    const d = new Date(today);
    d.setDate(d.getDate() - i);
    if (d.getDay() === 5 || d.getDay() === 6) continue; // agaza el gama3a (gom3a w sabt)
    const late = i % 5 === 0;
    rows.push({
      employee_id: employee.empId,
      work_date: d.toISOString().slice(0, 10),
      clock_in: `${d.toISOString().slice(0, 10)}T${late ? '09:24' : '08:55'}:00Z`,
      clock_out: `${d.toISOString().slice(0, 10)}T18:05:00Z`,
      status: late ? 'late' : 'present',
      minutes_late: late ? 24 : 0,
    });
  }
  if (rows.length > 0) await db.from('attendance').upsert(rows, { onConflict: 'employee_id,work_date' });
}

// agazat rasmya
const { count: holCount } = await db.from('calendar_events').select('id', { count: 'exact', head: true }).eq('event_type', 'holiday');
if ((holCount ?? 0) === 0) {
  const y = new Date().getFullYear();
  await db.from('calendar_events').insert([
    { title: 'National Day (demo)', event_type: 'holiday', all_day: true, start_at: `${y}-09-23T00:00:00Z`, end_at: `${y}-09-23T23:59:59Z`, visibility: 'company', created_by: admin?.userId ?? null },
  ]);
}

console.log('\nSeed complete. Sign in at /login with admin@company.local / ' + SEED_PASSWORD);
console.log('⚠ Change these passwords before any real use.');
