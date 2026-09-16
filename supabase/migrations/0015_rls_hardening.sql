-- 0015: RLS hardening — se7 el with-check(true) el mitraka w el gaps ely
-- Supabase advisor/static review 2adhom. Kol policy men dol kanet bt-sma7
-- b-tampering 3ala rows el msh me3ada lel caller.

-- ================================================================== documents ===
-- el owner kan y-2ader y-wegeh storage_path lel folder beta3et user tany
-- w y-geeb signed URL lel file mosh beta3o. bn-3mel el storage_path immutable
-- lel folder beta3et el owner, w el delete policy byb2a 3andeha with check aslan.
create or replace function public.guard_documents_storage_path()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.storage_path is distinct from old.storage_path
     and new.storage_path not like 'documents/' || new.owner_id::text || '/%' then
    raise exception 'storage_path lazem yefdal gowa el folder beta3 el owner';
  end if;
  return new;
end;
$$;

drop trigger if exists trg_guard_documents_path on public.documents;
create trigger trg_guard_documents_path before update on public.documents
  for each row execute function public.guard_documents_storage_path();

drop policy if exists documents_delete on public.documents;
create policy documents_delete on public.documents
  for update to authenticated
  using (is_active_user(auth.uid()) and (owner_id = auth.uid() or has_permission(auth.uid(), 'documents.delete')))
  with check (is_active_user(auth.uid()) and (owner_id = auth.uid() or has_permission(auth.uid(), 'documents.delete')));

-- =================================================================== tasks ===
-- kanet with check (true): el assignee y-2ader y-na2el el task lel ay project
-- w y-8ayar el assignee lel ay 7ad. bn-3eed el using conditions fel with check.
drop policy if exists tasks_update on public.tasks;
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
  with check (
    is_active_user(auth.uid())
    and can_view_project(project_id, auth.uid())
    and (
      has_permission(auth.uid(), 'tasks.update')
      or assignee_id = (select e.id from public.employees e where e.profile_id = auth.uid())
      or project_id in (
        select pr.id from public.projects pr where pr.manager_id = (select e.id from public.employees e where e.profile_id = auth.uid())
      )
    )
  );

-- ================================================================ projects ===
drop policy if exists projects_update on public.projects;
create policy projects_update on public.projects
  for update to authenticated
  using (
    is_active_user(auth.uid())
    and (
      has_permission(auth.uid(), 'projects.update')
      or manager_id = (select e.id from public.employees e where e.profile_id = auth.uid())
    )
  )
  with check (
    is_active_user(auth.uid())
    and (
      has_permission(auth.uid(), 'projects.update')
      or manager_id = (select e.id from public.employees e where e.profile_id = auth.uid())
    )
  );

-- ========================================================== leave_requests ===
-- kanet with check (true): el reviewer y-2ader y-8ayar el days/dates/reason
-- beta3et request decided men 8eir audit. bn-3eed el using fel with check.
drop policy if exists leave_requests_review on public.leave_requests;
create policy leave_requests_review on public.leave_requests
  for update to authenticated
  using (
    is_active_user(auth.uid())
    and (
      (has_permission(auth.uid(), 'leave.approve') and public.is_manager_of(auth.uid(), employee_id))
      or has_permission(auth.uid(), 'leave.view_all') and has_permission(auth.uid(), 'leave.approve')
    )
  )
  with check (
    is_active_user(auth.uid())
    and (
      (has_permission(auth.uid(), 'leave.approve') and public.is_manager_of(auth.uid(), employee_id))
      or has_permission(auth.uid(), 'leave.view_all') and has_permission(auth.uid(), 'leave.approve')
    )
  );

-- ============================================================ task_comments ===
-- el author y-2ader y-7awwel el comment lel ay task 8er visible lelo.
drop policy if exists task_comments_update_own on public.task_comments;
create policy task_comments_update_own on public.task_comments
  for update to authenticated
  using (is_active_user(auth.uid()) and author_id = auth.uid())
  with check (
    author_id = auth.uid()
    and exists (select 1 from public.tasks t where t.id = task_id and can_view_project(t.project_id, auth.uid()))
  );

-- ================================================================= profiles ===
-- kanet el HR (employees.update) y-2ader y-8ayar is_active beta3et AY profile
-- w el email beta3et el users el tanyeen. el guard delwa2ty by-cover kol el
-- profiles mosh el self bas: is_active lazem employees.deactivate, email ma-by-
-- et-8ayyarsh abadan.
create or replace function public.guard_profile_self_service()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  -- el guard el da by-etshteghal 3ala el authenticated JWT users bas — el
  -- service_role/admin (auth.uid() null) by-3admel the guard fa el worker
  -- disable/enable flow yefdal shaghal
  if auth.uid() is not null then
    if old.is_active <> new.is_active and not has_permission(auth.uid(), 'employees.deactivate') then
      raise exception 'Cannot change account activation status without employees.deactivate permission';
    end if;
    if old.email <> new.email then
      raise exception 'Email changes must go through authentication flows';
    end if;
  end if;
  return new;
end;
$$;
