-- ============================================================================
-- 0001: Initial schema - core tables, enums, constraints
-- WAHJ company management platform
-- ============================================================================

create extension if not exists "pgcrypto";
create extension if not exists "pg_trgm";

-- ----------------------------------------------------------------- enums ---
create type public.employee_status as enum ('active', 'on_leave', 'terminated');
create type public.project_status as enum ('planning', 'active', 'on_hold', 'completed', 'archived');
create type public.task_status as enum ('todo', 'in_progress', 'review', 'completed', 'archived');
create type public.task_priority as enum ('low', 'medium', 'high', 'urgent');
create type public.client_status as enum ('lead', 'active', 'inactive');
create type public.attendance_status as enum ('present', 'late', 'absent', 'leave', 'holiday');
create type public.leave_status as enum ('pending', 'approved', 'rejected', 'cancelled');
create type public.document_audience as enum ('private', 'department', 'project', 'company');

-- ---------------------------------------------------------------- helpers ---
create or replace function public.set_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- --------------------------------------------------------------- profiles ---
create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text not null unique,
  full_name text not null default '',
  avatar_url text,
  is_active boolean not null default true,
  email_verified_at timestamptz,
  mfa_enrolled boolean not null default false,
  last_login_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
comment on table public.profiles is 'Mirror of auth.users with company-specific status flags. is_active=false blocks all access.';

create trigger trg_profiles_updated_at before update on public.profiles
  for each row execute function public.set_updated_at();

-- ------------------------------------------------------------ departments ---
create table public.departments (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  description text,
  head_id uuid, -- FK added after employees exists
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  constraint departments_name_unique unique (name)
);

create trigger trg_departments_updated_at before update on public.departments
  for each row execute function public.set_updated_at();

-- ------------------------------------------------------------- employees ---
create table public.employees (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null unique references public.profiles(id) on delete cascade,
  employee_code text not null unique,
  job_title text,
  department_id uuid references public.departments(id) on delete set null,
  manager_id uuid references public.employees(id) on delete set null,
  employment_type text not null default 'full_time'
    check (employment_type in ('full_time', 'part_time', 'contract', 'intern')),
  status public.employee_status not null default 'active',
  joined_at date,
  phone text,
  emergency_contact jsonb, -- { name, relationship, phone }
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  constraint employees_code_format check (employee_code ~ '^[A-Za-z0-9\-]{2,32}$')
);

create trigger trg_employees_updated_at before update on public.employees
  for each row execute function public.set_updated_at();

alter table public.departments
  add constraint departments_head_fkey
  foreign key (head_id) references public.employees(id) on delete set null;

-- ---------------------------------------------------------------- clients ---
create table public.clients (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  industry text,
  website text,
  email text,
  phone text,
  address text,
  notes text,
  status public.client_status not null default 'lead',
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

create trigger trg_clients_updated_at before update on public.clients
  for each row execute function public.set_updated_at();

create table public.client_contacts (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.clients(id) on delete cascade,
  name text not null,
  email text,
  phone text,
  position text,
  is_primary boolean not null default false,
  created_at timestamptz not null default now()
);

create table public.client_notes (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.clients(id) on delete cascade,
  author_id uuid not null references public.profiles(id) on delete set null,
  body text not null check (char_length(body) between 1 and 5000),
  created_at timestamptz not null default now()
);

-- --------------------------------------------------------------- projects ---
create table public.projects (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  code text unique,
  description text,
  client_id uuid references public.clients(id) on delete set null,
  status public.project_status not null default 'planning',
  priority public.task_priority not null default 'medium',
  start_date date,
  due_date date,
  budget numeric(14, 2) check (budget is null or budget >= 0),
  manager_id uuid references public.employees(id) on delete set null,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  constraint projects_dates_check check (start_date is null or due_date is null or start_date <= due_date)
);

create trigger trg_projects_updated_at before update on public.projects
  for each row execute function public.set_updated_at();

create table public.project_members (
  project_id uuid not null references public.projects(id) on delete cascade,
  employee_id uuid not null references public.employees(id) on delete cascade,
  role_on_project text not null default 'member',
  added_at timestamptz not null default now(),
  primary key (project_id, employee_id)
);

-- ------------------------------------------------------------------ tasks ---
create table public.tasks (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  title text not null check (char_length(title) between 1 and 300),
  description text,
  assignee_id uuid references public.employees(id) on delete set null,
  created_by uuid references public.profiles(id) on delete set null,
  status public.task_status not null default 'todo',
  priority public.task_priority not null default 'medium',
  due_date date,
  tags text[] not null default '{}',
  position integer not null default 0,
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

create trigger trg_tasks_updated_at before update on public.tasks
  for each row execute function public.set_updated_at();

create table public.task_comments (
  id uuid primary key default gen_random_uuid(),
  task_id uuid not null references public.tasks(id) on delete cascade,
  author_id uuid not null references public.profiles(id) on delete set null,
  body text not null check (char_length(body) between 1 and 5000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger trg_task_comments_updated_at before update on public.task_comments
  for each row execute function public.set_updated_at();

-- ------------------------------------------------------------- attendance ---
create table public.attendance (
  id uuid primary key default gen_random_uuid(),
  employee_id uuid not null references public.employees(id) on delete cascade,
  work_date date not null,
  clock_in timestamptz,
  clock_out timestamptz,
  status public.attendance_status not null default 'present',
  minutes_late integer not null default 0 check (minutes_late >= 0),
  notes text,
  corrected_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint attendance_employee_date_unique unique (employee_id, work_date),
  constraint attendance_clock_order_check check (clock_out is null or clock_in is null or clock_out > clock_in)
);

create trigger trg_attendance_updated_at before update on public.attendance
  for each row execute function public.set_updated_at();

-- ------------------------------------------------------------------ leave ---
create table public.leave_types (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  days_per_year numeric(4, 1) not null default 0 check (days_per_year >= 0),
  is_paid boolean not null default true,
  color text not null default '#6b7280',
  requires_note boolean not null default false,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

create table public.leave_requests (
  id uuid primary key default gen_random_uuid(),
  employee_id uuid not null references public.employees(id) on delete cascade,
  leave_type_id uuid not null references public.leave_types(id) on delete restrict,
  start_date date not null,
  end_date date not null,
  days numeric(4, 1) not null check (days > 0),
  reason text not null check (char_length(reason) between 1 and 2000),
  status public.leave_status not null default 'pending',
  reviewer_id uuid references public.profiles(id) on delete set null,
  review_note text,
  reviewed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint leave_dates_check check (end_date >= start_date)
);

create trigger trg_leave_requests_updated_at before update on public.leave_requests
  for each row execute function public.set_updated_at();

-- --------------------------------------------------------------- documents ---
create table public.document_folders (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  parent_id uuid references public.document_folders(id) on delete cascade,
  department_id uuid references public.departments(id) on delete set null,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger trg_document_folders_updated_at before update on public.document_folders
  for each row execute function public.set_updated_at();

create table public.documents (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 255),
  storage_path text not null unique, -- path inside the private `documents` bucket
  mime_type text not null,
  size_bytes bigint not null check (size_bytes >= 0),
  folder_id uuid references public.document_folders(id) on delete set null,
  owner_id uuid not null references public.profiles(id) on delete cascade,
  audience public.document_audience not null default 'private',
  department_id uuid references public.departments(id) on delete set null,
  project_id uuid references public.projects(id) on delete set null,
  description text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  constraint documents_safe_mime check (
    mime_type in (
      'image/png','image/jpeg','image/gif','image/webp','image/svg+xml',
      'application/pdf',
      'application/msword',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      'application/vnd.ms-excel',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'application/vnd.ms-powerpoint',
      'application/vnd.openxmlformats-officedocument.presentationml.presentation',
      'application/zip',
      'text/plain','text/csv','text/markdown',
      'video/mp4','video/quicktime',
      'application/json'
    )
  ),
  constraint documents_size_limit check (size_bytes <= 26214400) -- 25 MB
);

create trigger trg_documents_updated_at before update on public.documents
  for each row execute function public.set_updated_at();

-- ----------------------------------------------------------- announcements ---
create table public.announcements (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(title) between 1 and 200),
  body text not null check (char_length(body) between 1 and 10000),
  author_id uuid not null references public.profiles(id) on delete set null,
  pinned boolean not null default false,
  audience_department_id uuid references public.departments(id) on delete cascade,
  published_at timestamptz not null default now(),
  expires_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger trg_announcements_updated_at before update on public.announcements
  for each row execute function public.set_updated_at();

-- ------------------------------------------------------------ notifications ---
create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  type text not null,
  title text not null,
  body text,
  link text,
  read_at timestamptz,
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------- company settings ---
create table public.company_settings (
  id integer primary key default 1 check (id = 1),
  company_name text not null default 'WAHJ',
  logo_url text,
  website text,
  email text,
  phone text,
  address text,
  timezone text not null default 'Asia/Riyadh',
  currency text not null default 'SAR',
  working_days integer[] not null default '{0,1,2,3,4}', -- 0=Sunday .. 6=Saturday
  work_start_time time not null default '09:00',
  work_end_time time not null default '18:00',
  late_grace_minutes integer not null default 15 check (late_grace_minutes >= 0),
  leave_year_start_month integer not null default 1 check (leave_year_start_month between 1 and 12),
  notification_settings jsonb not null default '{"email_enabled": false, "in_app_enabled": true}',
  google_calendar_enabled boolean not null default false,
  updated_by uuid references public.profiles(id) on delete set null,
  updated_at timestamptz not null default now()
);

-- prevent multiple singleton rows
create policy company_settings_singleton on public.company_settings
  for select using (true); -- placeholder replaced by RLS migration; table not exposed yet

drop policy company_settings_singleton on public.company_settings;
