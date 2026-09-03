-- ============================================================================
-- 0011: Project deliverables checklist
-- Statuses mirror the production flow: not started (مبيتعملش), in progress
-- (بيتعمل), delivered but not yet accepted (متسلمش لسه), approved (اتسلم).
-- ============================================================================

create type public.deliverable_status as enum ('not_started', 'in_progress', 'delivered', 'approved', 'rejected');

create table public.project_deliverables (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  title text not null check (char_length(title) between 1 and 300),
  description text,
  status public.deliverable_status not null default 'not_started',
  due_date date,
  notes text,
  position integer not null default 0,
  completed_at timestamptz,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger trg_project_deliverables_updated_at before update on public.project_deliverables
  for each row execute function public.set_updated_at();

alter table public.project_deliverables enable row level security;

-- same visibility as the parent project
create policy deliverables_select on public.project_deliverables
  for select to authenticated
  using (is_active_user(auth.uid()) and public.can_view_project(project_id, auth.uid()));

-- manage: projects.update holders or the project manager
create policy deliverables_write on public.project_deliverables
  for all to authenticated
  using (
    is_active_user(auth.uid())
    and (
      has_permission(auth.uid(), 'projects.update')
      or exists (
        select 1 from public.projects p
        where p.id = project_id
          and p.manager_id = (select e.id from public.employees e where e.profile_id = auth.uid())
      )
    )
  )
  with check (
    is_active_user(auth.uid())
    and (
      has_permission(auth.uid(), 'projects.update')
      or exists (
        select 1 from public.projects p
        where p.id = project_id
          and p.manager_id = (select e.id from public.employees e where e.profile_id = auth.uid())
      )
    )
  );

create index if not exists idx_deliverables_project on public.project_deliverables (project_id, position);
create index if not exists idx_deliverables_status on public.project_deliverables (project_id, status);
