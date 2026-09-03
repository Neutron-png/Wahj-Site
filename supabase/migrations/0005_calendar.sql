-- ============================================================================
-- 0005: Company calendar + Google Calendar connections
-- ============================================================================

-- --------------------------------------------------------- calendar events ---
create table public.calendar_events (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(title) between 1 and 300),
  description text,
  start_at timestamptz not null,
  end_at timestamptz,
  all_day boolean not null default false,
  location text,
  event_type text not null default 'other'
    check (event_type in ('meeting', 'deadline', 'holiday', 'leave', 'personal', 'other')),
  source text not null default 'internal' check (source in ('internal', 'google')),
  visibility text not null default 'company' check (visibility in ('company', 'department', 'private')),
  created_by uuid references public.profiles(id) on delete set null,
  department_id uuid references public.departments(id) on delete cascade,
  owner_id uuid references public.profiles(id) on delete cascade, -- for private events
  project_id uuid references public.projects(id) on delete set null,
  -- google sync bookkeeping
  google_calendar_id text,
  google_event_id text,
  last_synced_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint calendar_events_time_check check (end_at is null or end_at > start_at),
  constraint calendar_events_google_unique unique (google_calendar_id, google_event_id)
);

create trigger trg_calendar_events_updated_at before update on public.calendar_events
  for each row execute function public.set_updated_at();

alter table public.calendar_events enable row level security;

create policy calendar_events_select on public.calendar_events
  for select to authenticated
  using (
    is_active_user(auth.uid())
    and has_permission(auth.uid(), 'calendar.view')
    and (
      visibility = 'company'
      or (visibility = 'department' and department_id = (select e.department_id from public.employees e where e.profile_id = auth.uid()))
      or (visibility = 'private' and (owner_id = auth.uid() or created_by = auth.uid()))
      or created_by = auth.uid()
    )
  );

create policy calendar_events_insert on public.calendar_events
  for insert to authenticated
  with check (
    is_active_user(auth.uid())
    and (
      (has_permission(auth.uid(), 'calendar.manage') and visibility in ('company', 'department'))
      or (visibility = 'private' and owner_id = auth.uid())
    )
    and source = 'internal'
  );

create policy calendar_events_update on public.calendar_events
  for update to authenticated
  using (
    is_active_user(auth.uid())
    and source = 'internal'
    and (
      (has_permission(auth.uid(), 'calendar.manage') and visibility in ('company', 'department'))
      or (visibility = 'private' and owner_id = auth.uid())
    )
  )
  with check (source = 'internal');

create policy calendar_events_delete on public.calendar_events
  for delete to authenticated
  using (
    is_active_user(auth.uid())
    and source = 'internal'
    and (
      (has_permission(auth.uid(), 'calendar.manage') and visibility in ('company', 'department'))
      or (visibility = 'private' and owner_id = auth.uid())
    )
  );

-- ------------------------------------------------ google_calendar_connections ---
create table public.google_calendar_connections (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references public.profiles(id) on delete cascade,
  google_email text not null,
  -- AES-256-GCM encrypted at rest by the Worker; never readable by clients
  access_token_enc text,
  refresh_token_enc text,
  access_token_expires_at timestamptz,
  scope text not null,
  selected_calendar_id text,
  selected_calendar_name text,
  sync_enabled boolean not null default false,
  last_sync_at timestamptz,
  last_sync_error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger trg_google_connections_updated_at before update on public.google_calendar_connections
  for each row execute function public.set_updated_at();

alter table public.google_calendar_connections enable row level security;

-- users see only their own connection metadata (never the token columns via API)
create policy google_connections_select_own on public.google_calendar_connections
  for select to authenticated
  using (is_active_user(auth.uid()) and user_id = auth.uid());

-- all writes happen through the Worker with the service role key
revoke insert, update, delete on public.google_calendar_connections from authenticated;

create index if not exists idx_calendar_events_range     on public.calendar_events (start_at, end_at);
create index if not exists idx_calendar_events_type      on public.calendar_events (event_type);
create index if not exists idx_calendar_events_project   on public.calendar_events (project_id);
create index if not exists idx_calendar_events_owner     on public.calendar_events (owner_id);
create index if not exists idx_google_connections_user   on public.google_calendar_connections (user_id);
