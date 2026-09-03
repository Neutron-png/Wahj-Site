-- ============================================================================
-- 0002: Roles, permissions, RBAC helper functions
-- ============================================================================

-- ------------------------------------------------------------------ roles ---
create table public.roles (
  id uuid primary key default gen_random_uuid(),
  key text not null unique,
  name text not null,
  description text,
  is_system boolean not null default false, -- system roles cannot be deleted
  created_at timestamptz not null default now()
);

create table public.permissions (
  id uuid primary key default gen_random_uuid(),
  key text not null unique,
  description text
);

create table public.role_permissions (
  role_id uuid not null references public.roles(id) on delete cascade,
  permission_id uuid not null references public.permissions(id) on delete cascade,
  granted_at timestamptz not null default now(),
  primary key (role_id, permission_id)
);

create table public.user_roles (
  user_id uuid not null references public.profiles(id) on delete cascade,
  role_id uuid not null references public.roles(id) on delete cascade,
  granted_by uuid references public.profiles(id) on delete set null,
  granted_at timestamptz not null default now(),
  primary key (user_id, role_id)
);

-- ------------------------------------------------- RBAC helper functions ---
-- SECURITY DEFINER: these run as the function owner (postgres) so they can
-- read the RBAC tables even under RLS. They expose only boolean answers.

create or replace function public.has_permission(p_user uuid, p_permission text)
returns boolean
language sql stable security definer set search_path = public as $$
  select
    p_user is not null
    and exists (
      select 1
      from public.user_roles ur
      join public.roles r on r.id = ur.role_id
      where ur.user_id = p_user and r.key = 'super_admin'
    )
    or exists (
      select 1
      from public.user_roles ur
      join public.role_permissions rp on rp.role_id = ur.role_id
      join public.permissions p on p.id = rp.permission_id
      where ur.user_id = p_user and p.key = p_permission
    );
$$;

create or replace function public.is_active_user(p_user uuid)
returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(
    (select p.is_active from public.profiles p where p.id = p_user),
    false
  );
$$;

create or replace function public.current_employee_id()
returns uuid
language sql stable security definer set search_path = public as $$
  select e.id from public.employees e where e.profile_id = auth.uid() and e.deleted_at is null;
$$;

create or replace function public.user_role_keys(p_user uuid)
returns text[]
language sql stable security definer set search_path = public as $$
  select coalesce(array_agg(r.key), '{}')
  from public.user_roles ur join public.roles r on r.id = ur.role_id
  where ur.user_id = p_user;
$$;

-- is the employee a manager (direct or via department head) of p_employee?
create or replace function public.is_manager_of(p_user uuid, p_employee uuid)
returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1
    from public.employees e
    where e.id = p_employee
      and (
        e.manager_id = (select emp.id from public.employees emp where emp.profile_id = p_user)
        or e.department_id in (
          select d.id from public.departments d
          join public.employees head on head.id = d.head_id
          where head.profile_id = p_user
        )
      )
  );
$$;

-- ------------------------------------------------------------ seed roles ---
insert into public.roles (key, name, description, is_system) values
  ('super_admin',      'Super Admin',      'Full unrestricted access',                 true),
  ('ceo',              'CEO',              'Executive oversight access',               true),
  ('hr_manager',       'HR Manager',       'Manages employees, attendance, leave',     true),
  ('finance_manager',  'Finance Manager',  'Finance and client/billing visibility',    true),
  ('project_manager',  'Project Manager',  'Manages projects, tasks and their team',   true),
  ('employee',         'Employee',         'Standard employee access',                 true);

-- ------------------------------------------------------ seed permissions ---
insert into public.permissions (key, description) values
  -- employees
  ('employees.view',          'View employee directory'),
  ('employees.view_all',      'View full employee records incl. private fields'),
  ('employees.create',        'Create employees'),
  ('employees.update',        'Update employee records'),
  ('employees.deactivate',    'Enable / disable employee accounts'),
  ('employees.delete',        'Soft-delete employees'),
  -- departments
  ('departments.view',        'View departments'),
  ('departments.manage',      'Create / update / delete departments'),
  -- roles & permissions
  ('roles.view',              'View roles and permission matrix'),
  ('roles.assign',            'Assign / revoke user roles'),
  ('roles.manage',            'Create roles and edit permission matrix'),
  -- projects
  ('projects.view',           'View projects'),
  ('projects.view_all',       'View all projects (incl. ones not a member of)'),
  ('projects.create',         'Create projects'),
  ('projects.update',         'Update projects'),
  ('projects.delete',         'Archive / delete projects'),
  ('projects.manage_members', 'Add / remove project members'),
  -- tasks
  ('tasks.view',              'View tasks'),
  ('tasks.create',            'Create tasks'),
  ('tasks.update',            'Update tasks'),
  ('tasks.delete',            'Delete tasks'),
  -- clients / CRM
  ('clients.view',            'View clients and contacts'),
  ('clients.create',          'Create clients'),
  ('clients.update',          'Update clients'),
  ('clients.delete',          'Delete clients'),
  ('clients.notes',           'Write client communication notes'),
  -- finance
  ('finance.view',            'View financial data (budgets, rates)'),
  ('finance.update',          'Edit financial data'),
  -- attendance
  ('attendance.view_own',     'View own attendance'),
  ('attendance.view_all',     'View everyone''s attendance'),
  ('attendance.manage',       'Correct attendance records'),
  -- leave
  ('leave.view_own',          'View own leave requests'),
  ('leave.view_all',          'View all leave requests'),
  ('leave.create',            'Create leave requests'),
  ('leave.approve',           'Approve leave requests'),
  ('leave.reject',            'Reject leave requests'),
  ('leave.manage_types',      'Manage leave types'),
  -- documents
  ('documents.view',          'View documents'),
  ('documents.upload',        'Upload documents'),
  ('documents.update',        'Rename / move documents'),
  ('documents.delete',        'Delete documents'),
  -- announcements
  ('announcements.view',      'View announcements'),
  ('announcements.manage',    'Create / edit / delete announcements'),
  -- calendar
  ('calendar.view',           'View company calendar'),
  ('calendar.manage',         'Create / edit / delete company events'),
  -- notifications
  ('notifications.view',      'View own notifications'),
  -- dashboard
  ('dashboard.view',          'View dashboard'),
  -- audit
  ('audit_logs.view',         'View audit logs'),
  ('activity_logs.view',      'View activity feed'),
  -- settings
  ('settings.view',           'View company settings'),
  ('settings.update',         'Update company settings'),
  -- integrations
  ('integrations.view',       'View integration status'),
  ('integrations.manage',     'Manage integrations');

-- -------------------------------------------------- role -> permissions ---
-- super_admin bypasses has_permission() by design (see has_permission).

-- ceo: broad read + approvals
insert into public.role_permissions (role_id, permission_id)
select r.id, p.id from public.roles r, public.permissions p
where r.key = 'ceo' and p.key in (
  'employees.view','employees.view_all',
  'departments.view','departments.manage',
  'roles.view',
  'projects.view','projects.view_all','projects.create','projects.update',
  'tasks.view','tasks.create','tasks.update',
  'clients.view','clients.create','clients.update','clients.notes','finance.view',
  'attendance.view_own','attendance.view_all',
  'leave.view_own','leave.view_all','leave.approve','leave.reject',
  'documents.view','announcements.view','calendar.view','calendar.manage',
  'notifications.view','dashboard.view','audit_logs.view','activity_logs.view',
  'settings.view','integrations.view'
);

-- hr_manager: people + attendance + leave administration
insert into public.role_permissions (role_id, permission_id)
select r.id, p.id from public.roles r, public.permissions p
where r.key = 'hr_manager' and p.key in (
  'employees.view','employees.view_all','employees.create','employees.update','employees.deactivate',
  'departments.view','departments.manage',
  'roles.view',
  'attendance.view_own','attendance.view_all','attendance.manage',
  'leave.view_own','leave.view_all','leave.approve','leave.reject','leave.manage_types',
  'documents.view','documents.upload','documents.update','documents.delete',
  'announcements.view','announcements.manage',
  'notifications.view','dashboard.view','activity_logs.view','audit_logs.view',
  'settings.view','settings.update'
);

-- finance_manager
insert into public.role_permissions (role_id, permission_id)
select r.id, p.id from public.roles r, public.permissions p
where r.key = 'finance_manager' and p.key in (
  'employees.view','departments.view',
  'projects.view','projects.view_all',
  'tasks.view',
  'clients.view','clients.create','clients.update','clients.notes',
  'finance.view','finance.update',
  'attendance.view_own','leave.view_own','leave.approve','leave.reject',
  'documents.view','documents.upload',
  'announcements.view','calendar.view','notifications.view','dashboard.view',
  'activity_logs.view','settings.view'
);

-- project_manager
insert into public.role_permissions (role_id, permission_id)
select r.id, p.id from public.roles r, public.permissions p
where r.key = 'project_manager' and p.key in (
  'employees.view',
  'departments.view',
  'projects.view','projects.view_all','projects.create','projects.update','projects.delete','projects.manage_members',
  'tasks.view','tasks.create','tasks.update','tasks.delete',
  'clients.view','clients.notes',
  'attendance.view_own',
  'leave.view_own','leave.approve','leave.reject',
  'documents.view','documents.upload','documents.update',
  'announcements.view','calendar.view','calendar.manage',
  'notifications.view','dashboard.view','activity_logs.view'
);

-- employee (baseline)
insert into public.role_permissions (role_id, permission_id)
select r.id, p.id from public.roles r, public.permissions p
where r.key = 'employee' and p.key in (
  'employees.view',
  'departments.view',
  'projects.view',
  'tasks.view','tasks.update',
  'attendance.view_own',
  'leave.view_own','leave.create',
  'documents.view','documents.upload',
  'announcements.view',
  'calendar.view',
  'notifications.view',
  'dashboard.view'
);

-- --------------------------------------------------- default leave types ---
insert into public.leave_types (name, days_per_year, is_paid, color, requires_note) values
  ('Annual Leave', 21, true, '#10b981', false),
  ('Sick Leave',   14, true, '#f59e0b', true),
  ('Unpaid Leave',  0, false, '#6b7280', false),
  ('Public Holiday', 0, true, '#3b82f6', false);

-- -------------------------------------------------- default settings row ---
insert into public.company_settings (id, company_name, website, email)
values (1, 'WAHJ', 'https://wahj.studio', 'hello@wahj.studio')
on conflict (id) do nothing;
