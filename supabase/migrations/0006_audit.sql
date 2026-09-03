-- ============================================================================
-- 0006: Audit logs, activity logs, login events - append-only, restricted
-- ============================================================================

create table public.audit_logs (
  id bigint generated always as identity primary key,
  actor_id uuid references public.profiles(id) on delete set null,
  actor_email text,
  action text not null,          -- e.g. 'employee.create', 'leave.approve', 'auth.login'
  entity text not null,          -- e.g. 'employee', 'project', 'settings'
  entity_id text,
  ip inet,
  user_agent text,
  before jsonb,
  after jsonb,
  created_at timestamptz not null default now()
);

create table public.activity_logs (
  id bigint generated always as identity primary key,
  actor_id uuid references public.profiles(id) on delete set null,
  action text not null,
  entity text not null,
  entity_id text,
  metadata jsonb not null default '{}',
  created_at timestamptz not null default now()
);

create table public.login_events (
  id bigint generated always as identity primary key,
  user_id uuid references public.profiles(id) on delete set null,
  email text,
  event text not null check (event in ('login', 'logout', 'failed', 'password_reset', 'mfa_challenge')),
  ip inet,
  user_agent text,
  created_at timestamptz not null default now()
);

alter table public.audit_logs    enable row level security;
alter table public.activity_logs enable row level security;
alter table public.login_events  enable row level security;

-- read access only for authorized roles
create policy audit_logs_select on public.audit_logs
  for select to authenticated
  using (is_active_user(auth.uid()) and has_permission(auth.uid(), 'audit_logs.view'));

create policy activity_logs_select on public.activity_logs
  for select to authenticated
  using (is_active_user(auth.uid()) and has_permission(auth.uid(), 'activity_logs.view'));

-- users see their own login history (device/session management)
create policy login_events_select on public.login_events
  for select to authenticated
  using (is_active_user(auth.uid()) and (user_id = auth.uid() or has_permission(auth.uid(), 'audit_logs.view')));

-- append-only for clients: no insert/update/delete via anon/authenticated keys.
-- All writes go through the Worker (service role) or the DB triggers below.
revoke insert, update, delete on public.audit_logs    from authenticated;
revoke insert, update, delete on public.login_events  from authenticated;
revoke delete on public.activity_logs from authenticated;

-- ---- server-side append for security-relevant auth events (security definer) ---
create or replace function public.log_login_event(
  p_user uuid, p_email text, p_event text, p_ip text default null, p_user_agent text default null
) returns void
language plpgsql security definer set search_path = public as $$
begin
  insert into public.login_events (user_id, email, event, ip, user_agent)
  values (p_user, p_email, p_event,
          case when p_ip is null then null else p_ip::inet end,
          left(p_user_agent, 400));
end;
$$;

revoke all on function public.log_login_event(uuid, text, text, text, text) from public, anon, authenticated;

-- indexes
create index if not exists idx_audit_logs_created    on public.audit_logs (created_at desc);
create index if not exists idx_audit_logs_actor      on public.audit_logs (actor_id, created_at desc);
create index if not exists idx_audit_logs_entity     on public.audit_logs (entity, entity_id);
create index if not exists idx_activity_logs_created on public.activity_logs (created_at desc);
create index if not exists idx_activity_logs_actor   on public.activity_logs (actor_id, created_at desc);
create index if not exists idx_login_events_user     on public.login_events (user_id, created_at desc);
create index if not exists idx_login_events_email    on public.login_events (email, created_at desc);
