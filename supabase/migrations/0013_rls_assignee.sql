-- ============================================================================
-- 0013: RLS hardening — an assignee always sees their own tasks, even if they
-- were never added to the project members list.
-- ============================================================================

drop policy if exists tasks_select on public.tasks;
create policy tasks_select on public.tasks
  for select to authenticated
  using (
    is_active_user(auth.uid())
    and deleted_at is null
    and (
      public.can_view_project(project_id, auth.uid())
      or assignee_id = (select e.id from public.employees e where e.profile_id = auth.uid() and e.deleted_at is null)
    )
  );
