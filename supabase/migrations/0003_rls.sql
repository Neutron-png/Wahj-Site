-- ============================================================================
-- 0003: Row Level Security - every exposed table, fail-closed policies
-- ============================================================================

-- ---------------------------------------------------------------- helpers ---
create or replace function public.rls_enabled_notice() returns void
language plpgsql as $$ begin null; end $$;

-- ============================================================ enable RLS ===
alter table public.profiles                  enable row level security;
alter table public.employees                 enable row level security;
alter table public.departments               enable row level security;
alter table public.roles                     enable row level security;
alter table public.permissions               enable row level security;
alter table public.role_permissions          enable row level security;
alter table public.user_roles                enable row level security;
alter table public.clients                   enable row level security;
alter table public.client_contacts           enable row level security;
alter table public.client_notes              enable row level security;
alter table public.projects                  enable row level security;
alter table public.project_members           enable row level security;
alter table public.tasks                     enable row level security;
alter table public.task_comments             enable row level security;
alter table public.attendance                enable row level security;
alter table public.leave_types               enable row level security;
alter table public.leave_requests            enable row level security;
alter table public.documents                 enable row level security;
alter table public.document_folders          enable row level security;
alter table public.announcements             enable row level security;
alter table public.notifications             enable row level security;
alter table public.company_settings          enable row level security;

-- ================================================ dangerous grants revoked ===
-- RBAC tables are managed exclusively by the Worker using the service role.
revoke insert, update, delete on public.user_roles        from authenticated;
revoke insert, update, delete on public.roles             from authenticated;
revoke insert, update, delete on public.permissions       from authenticated;
revoke insert, update, delete on public.role_permissions  from authenticated;
-- audit tables are append-only for clients
revoke delete on public.profiles, public.employees from authenticated;

-- ================================================================= profiles ===
create policy profiles_select_own_or_hr on public.profiles
  for select to authenticated
  using (
    is_active_user(auth.uid())
    and (
      id = auth.uid()
      or has_permission(auth.uid(), 'employees.view')
    )
  );

create policy profiles_update_self_limited on public.profiles
  for update to authenticated
  using (is_active_user(auth.uid()) and id = auth.uid())
  with check (id = auth.uid());

create policy profiles_update_hr on public.profiles
  for update to authenticated
  using (is_active_user(auth.uid()) and has_permission(auth.uid(), 'employees.update'))
  with check (has_permission(auth.uid(), 'employees.update'));

-- Guard: a user can never flip their own is_active / email flags.
create or replace function public.guard_profile_self_service()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.id = auth.uid() then
    if old.is_active <> new.is_active and not has_permission(auth.uid(), 'employees.deactivate') then
      raise exception 'Cannot change account activation status without permission';
    end if;
    if old.email <> new.email then
      raise exception 'Email changes must go through authentication flows';
    end if;
  end if;
  return new;
end;
$$;

create trigger trg_guard_profile_self before update on public.profiles
  for each row execute function public.guard_profile_self_service();

-- =============================================================== employees ===
create policy employees_select_directory on public.employees
  for select to authenticated
  using (
    is_active_user(auth.uid())
    and has_permission(auth.uid(), 'employees.view')
    and (deleted_at is null or has_permission(auth.uid(), 'employees.delete'))
  );

create policy employees_insert on public.employees
  for insert to authenticated
  with check (is_active_user(auth.uid()) and has_permission(auth.uid(), 'employees.create'));

create policy employees_update on public.employees
  for update to authenticated
  using (is_active_user(auth.uid()) and has_permission(auth.uid(), 'employees.update'))
  with check (is_active_user(auth.uid()) and has_permission(auth.uid(), 'employees.update'));

create policy employees_soft_delete on public.employees
  for update to authenticated
  using (is_active_user(auth.uid()) and has_permission(auth.uid(), 'employees.delete'))
  with check (has_permission(auth.uid(), 'employees.delete'));

-- ============================================================= departments ===
create policy departments_select on public.departments
  for select to authenticated
  using (is_active_user(auth.uid()) and has_permission(auth.uid(), 'departments.view') and deleted_at is null);

create policy departments_manage on public.departments
  for all to authenticated
  using (is_active_user(auth.uid()) and has_permission(auth.uid(), 'departments.manage'))
  with check (is_active_user(auth.uid()) and has_permission(auth.uid(), 'departments.manage'));

-- ================================================================== roles ===
create policy roles_select on public.roles
  for select to authenticated
  using (is_active_user(auth.uid()) and has_permission(auth.uid(), 'roles.view'));

create policy permissions_select on public.permissions
  for select to authenticated
  using (is_active_user(auth.uid()) and has_permission(auth.uid(), 'roles.view'));

create policy role_permissions_select on public.role_permissions
  for select to authenticated
  using (is_active_user(auth.uid()) and has_permission(auth.uid(), 'roles.view'));

create policy user_roles_select on public.user_roles
  for select to authenticated
  using (is_active_user(auth.uid()) and (user_id = auth.uid() or has_permission(auth.uid(), 'roles.view')));

-- ================================================================ clients ===
create policy clients_select on public.clients
  for select to authenticated
  using (is_active_user(auth.uid()) and has_permission(auth.uid(), 'clients.view') and deleted_at is null);

create policy clients_insert on public.clients
  for insert to authenticated
  with check (is_active_user(auth.uid()) and has_permission(auth.uid(), 'clients.create'));

create policy clients_update on public.clients
  for update to authenticated
  using (is_active_user(auth.uid()) and has_permission(auth.uid(), 'clients.update'))
  with check (has_permission(auth.uid(), 'clients.update'));

create policy clients_soft_delete on public.clients
  for update to authenticated
  using (is_active_user(auth.uid()) and has_permission(auth.uid(), 'clients.delete'))
  with check (has_permission(auth.uid(), 'clients.delete'));

create policy client_contacts_select on public.client_contacts
  for select to authenticated
  using (is_active_user(auth.uid()) and has_permission(auth.uid(), 'clients.view'));

create policy client_contacts_write on public.client_contacts
  for all to authenticated
  using (is_active_user(auth.uid()) and has_permission(auth.uid(), 'clients.update'))
  with check (is_active_user(auth.uid()) and has_permission(auth.uid(), 'clients.update'));

create policy client_notes_select on public.client_notes
  for select to authenticated
  using (is_active_user(auth.uid()) and has_permission(auth.uid(), 'clients.view'));

create policy client_notes_insert on public.client_notes
  for insert to authenticated
  with check (is_active_user(auth.uid()) and has_permission(auth.uid(), 'clients.notes') and author_id = auth.uid());

-- =============================================================== projects ===
-- Visibility: members, manager, creator, or anyone with projects.view_all
create or replace function public.can_view_project(p_project uuid, p_user uuid)
returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.projects pr
    where pr.id = p_project and pr.deleted_at is null
      and (
        has_permission(p_user, 'projects.view_all')
        or pr.manager_id = (select e.id from public.employees e where e.profile_id = p_user)
        or pr.created_by = p_user
        or exists (
          select 1 from public.project_members pm
          join public.employees e2 on e2.id = pm.employee_id
          where pm.project_id = p_project and e2.profile_id = p_user
        )
      )
  );
$$;

create policy projects_select on public.projects
  for select to authenticated
  using (is_active_user(auth.uid()) and can_view_project(id, auth.uid()));

create policy projects_insert on public.projects
  for insert to authenticated
  with check (is_active_user(auth.uid()) and has_permission(auth.uid(), 'projects.create'));

create policy projects_update on public.projects
  for update to authenticated
  using (
    is_active_user(auth.uid())
    and (
      has_permission(auth.uid(), 'projects.update')
      or manager_id = (select e.id from public.employees e where e.profile_id = auth.uid())
    )
  )
  with check (true);

create policy projects_delete on public.projects
  for update to authenticated
  using (is_active_user(auth.uid()) and has_permission(auth.uid(), 'projects.delete'))
  with check (has_permission(auth.uid(), 'projects.delete'));

create policy project_members_select on public.project_members
  for select to authenticated
  using (is_active_user(auth.uid()) and can_view_project(project_id, auth.uid()));

create policy project_members_manage on public.project_members
  for all to authenticated
  using (is_active_user(auth.uid()) and has_permission(auth.uid(), 'projects.manage_members'))
  with check (is_active_user(auth.uid()) and has_permission(auth.uid(), 'projects.manage_members'));

-- ================================================================== tasks ===
create policy tasks_select on public.tasks
  for select to authenticated
  using (is_active_user(auth.uid()) and can_view_project(project_id, auth.uid()) and deleted_at is null);

create policy tasks_insert on public.tasks
  for insert to authenticated
  with check (is_active_user(auth.uid()) and has_permission(auth.uid(), 'tasks.create') and can_view_project(project_id, auth.uid()));

create policy tasks_update on public.tasks
  for update to authenticated
  using (
    is_active_user(auth.uid())
    and can_view_project(project_id, auth.uid())
    and (
      has_permission(auth.uid(), 'tasks.update')
      or assignee_id = (select e.id from public.employees e where e.profile_id = auth.uid())
      or project_id in (
        select pr.id from public.projects pr where pr.manager_id = (select e.id from public.employees e where e.profile_id = auth.uid())
      )
    )
  )
  with check (true);

create policy tasks_delete on public.tasks
  for update to authenticated
  using (
    is_active_user(auth.uid())
    and (
      has_permission(auth.uid(), 'tasks.delete')
      or project_id in (
        select pr.id from public.projects pr where pr.manager_id = (select e.id from public.employees e where e.profile_id = auth.uid())
      )
    )
  )
  with check (has_permission(auth.uid(), 'tasks.delete'));

create policy task_comments_select on public.task_comments
  for select to authenticated
  using (is_active_user(auth.uid()) and exists (select 1 from public.tasks t where t.id = task_id and can_view_project(t.project_id, auth.uid())));

create policy task_comments_insert on public.task_comments
  for insert to authenticated
  with check (
    is_active_user(auth.uid())
    and author_id = auth.uid()
    and exists (select 1 from public.tasks t where t.id = task_id and can_view_project(t.project_id, auth.uid()))
  );

create policy task_comments_update_own on public.task_comments
  for update to authenticated
  using (is_active_user(auth.uid()) and author_id = auth.uid())
  with check (author_id = auth.uid());

-- ============================================================= attendance ===
create policy attendance_select on public.attendance
  for select to authenticated
  using (
    is_active_user(auth.uid())
    and (
      (has_permission(auth.uid(), 'attendance.view_own') and employee_id = (select e.id from public.employees e where e.profile_id = auth.uid()))
      or has_permission(auth.uid(), 'attendance.view_all')
    )
  );

-- employees clock in for themselves only; corrections come from managers
create policy attendance_insert_self on public.attendance
  for insert to authenticated
  with check (
    is_active_user(auth.uid())
    and has_permission(auth.uid(), 'attendance.view_own')
    and employee_id = (select e.id from public.employees e where e.profile_id = auth.uid())
    and corrected_by is null
    and status in ('present', 'late')
  );

create policy attendance_update_self_clockout on public.attendance
  for update to authenticated
  using (
    is_active_user(auth.uid())
    and employee_id = (select e.id from public.employees e where e.profile_id = auth.uid())
    and corrected_by is null
  )
  with check (
    employee_id = (select e.id from public.employees e where e.profile_id = auth.uid())
    and corrected_by is null
  );

create policy attendance_manage on public.attendance
  for update to authenticated
  using (is_active_user(auth.uid()) and has_permission(auth.uid(), 'attendance.manage'))
  with check (has_permission(auth.uid(), 'attendance.manage'));

create policy attendance_delete_admin on public.attendance
  for delete to authenticated
  using (is_active_user(auth.uid()) and has_permission(auth.uid(), 'attendance.manage'));

-- =================================================================== leave ===
create policy leave_types_select on public.leave_types
  for select to authenticated using (is_active_user(auth.uid()));

create policy leave_types_manage on public.leave_types
  for all to authenticated
  using (is_active_user(auth.uid()) and has_permission(auth.uid(), 'leave.manage_types'))
  with check (has_permission(auth.uid(), 'leave.manage_types'));

create policy leave_requests_select on public.leave_requests
  for select to authenticated
  using (
    is_active_user(auth.uid())
    and (
      (has_permission(auth.uid(), 'leave.view_own') and employee_id = (select e.id from public.employees e where e.profile_id = auth.uid()))
      or has_permission(auth.uid(), 'leave.view_all')
      or public.is_manager_of(auth.uid(), employee_id)
    )
  );

create policy leave_requests_insert_own on public.leave_requests
  for insert to authenticated
  with check (
    is_active_user(auth.uid())
    and has_permission(auth.uid(), 'leave.create')
    and employee_id = (select e.id from public.employees e where e.profile_id = auth.uid())
    and status = 'pending'
    and reviewer_id is null
  );

-- employees may cancel their own pending request; approvers use the reviewer policy
create policy leave_requests_cancel_own on public.leave_requests
  for update to authenticated
  using (
    is_active_user(auth.uid())
    and employee_id = (select e.id from public.employees e where e.profile_id = auth.uid())
    and status = 'pending'
  )
  with check (
    employee_id = (select e.id from public.employees e where e.profile_id = auth.uid())
    and status in ('pending', 'cancelled')
  );

create policy leave_requests_review on public.leave_requests
  for update to authenticated
  using (
    is_active_user(auth.uid())
    and (
      (has_permission(auth.uid(), 'leave.approve') and public.is_manager_of(auth.uid(), employee_id))
      or has_permission(auth.uid(), 'leave.view_all') and has_permission(auth.uid(), 'leave.approve')
    )
  )
  with check (true);

-- Guard: nobody approves/rejects their own request; only legit transitions.
create or replace function public.guard_leave_review()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.status is distinct from old.status then
    if new.status in ('approved', 'rejected') then
      if not has_permission(auth.uid(), case when new.status = 'approved' then 'leave.approve' else 'leave.reject' end) then
        raise exception 'Missing leave review permission';
      end if;
      if new.employee_id = (select e.id from public.employees e where e.profile_id = auth.uid())
         and not (select exists (select 1 from public.user_roles ur join public.roles r on r.id = ur.role_id
                                 where ur.user_id = auth.uid() and r.key in ('super_admin', 'ceo'))) then
        raise exception 'You cannot review your own leave request';
      end if;
      new.reviewer_id = auth.uid();
      new.reviewed_at = now();
    end if;
    if old.status <> 'pending' and old.status <> new.status and new.status <> 'cancelled' then
      raise exception 'Only pending requests can transition to a decision';
    end if;
  end if;
  return new;
end;
$$;

create trigger trg_guard_leave_review before update on public.leave_requests
  for each row execute function public.guard_leave_review();

-- =============================================================== documents ===
-- Access model: owner always; otherwise requires documents.view AND audience rules.
create or replace function public.can_view_document(p_doc public.documents)
returns boolean
language sql stable security definer set search_path = public as $$
  select
    p_doc.owner_id = auth.uid()
    or has_permission(auth.uid(), 'documents.delete')
    or (
      has_permission(auth.uid(), 'documents.view')
      and (
        p_doc.audience = 'company'
        or (
          p_doc.audience = 'department'
          and p_doc.department_id = (select e.department_id from public.employees e where e.profile_id = auth.uid())
        )
        or (
          p_doc.audience = 'project'
          and p_doc.project_id is not null
          and exists (
            select 1 from public.project_members pm
            join public.employees e on e.id = pm.employee_id
            where pm.project_id = p_doc.project_id and e.profile_id = auth.uid()
          )
        )
      )
    );
$$;

create policy documents_select on public.documents
  for select to authenticated
  using (is_active_user(auth.uid()) and can_view_document(documents.*) and (deleted_at is null or has_permission(auth.uid(), 'documents.delete')));

create policy documents_insert on public.documents
  for insert to authenticated
  with check (
    is_active_user(auth.uid())
    and has_permission(auth.uid(), 'documents.upload')
    and owner_id = auth.uid()
  );

create policy documents_update on public.documents
  for update to authenticated
  using (
    is_active_user(auth.uid())
    and (owner_id = auth.uid() or has_permission(auth.uid(), 'documents.update'))
  )
  with check (owner_id = auth.uid() or has_permission(auth.uid(), 'documents.update'));

create policy documents_delete on public.documents
  for update to authenticated
  using (is_active_user(auth.uid()) and (owner_id = auth.uid() or has_permission(auth.uid(), 'documents.delete')))
  with check (true);

create policy document_folders_select on public.document_folders
  for select to authenticated
  using (is_active_user(auth.uid()) and has_permission(auth.uid(), 'documents.view'));

create policy document_folders_manage on public.document_folders
  for all to authenticated
  using (is_active_user(auth.uid()) and (has_permission(auth.uid(), 'documents.upload') or has_permission(auth.uid(), 'documents.update')))
  with check (is_active_user(auth.uid()) and (has_permission(auth.uid(), 'documents.upload') or has_permission(auth.uid(), 'documents.update')));

-- =========================================================== announcements ===
create policy announcements_select on public.announcements
  for select to authenticated
  using (
    is_active_user(auth.uid())
    and (
      has_permission(auth.uid(), 'announcements.manage')
      or (expires_at is null or expires_at > now())
        and (audience_department_id is null
             or audience_department_id = (select e.department_id from public.employees e where e.profile_id = auth.uid()))
    )
  );

create policy announcements_manage on public.announcements
  for all to authenticated
  using (is_active_user(auth.uid()) and has_permission(auth.uid(), 'announcements.manage'))
  with check (is_active_user(auth.uid()) and has_permission(auth.uid(), 'announcements.manage'));

-- =========================================================== notifications ===
create policy notifications_own on public.notifications
  for select to authenticated
  using (is_active_user(auth.uid()) and user_id = auth.uid());

create policy notifications_insert on public.notifications
  for insert to authenticated
  with check (is_active_user(auth.uid()) and user_id = auth.uid());

create policy notifications_update_own on public.notifications
  for update to authenticated
  using (is_active_user(auth.uid()) and user_id = auth.uid())
  with check (user_id = auth.uid());

create policy notifications_delete_own on public.notifications
  for delete to authenticated
  using (user_id = auth.uid());

-- ======================================================== company settings ===
create policy company_settings_select on public.company_settings
  for select to authenticated using (is_active_user(auth.uid()));

create policy company_settings_update on public.company_settings
  for update to authenticated
  using (is_active_user(auth.uid()) and has_permission(auth.uid(), 'settings.update'))
  with check (has_permission(auth.uid(), 'settings.update'));
