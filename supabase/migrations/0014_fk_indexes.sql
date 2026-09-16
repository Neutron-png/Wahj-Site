-- 0014: Indexes lel foreign keys el matfahmesh (el Supabase performance
-- advisor kan m-dehresh warning). Kol FK column hena mafeesh index bybd2 bih,
-- fa by3mel slow seq scan 3and delete/update 3ala el referenced table.

create index if not exists idx_announcements_author        on public.announcements (author_id);
create index if not exists idx_attendance_corrected_by     on public.attendance (corrected_by);
create index if not exists idx_calendar_events_created_by  on public.calendar_events (created_by);
create index if not exists idx_calendar_events_department  on public.calendar_events (department_id);
create index if not exists idx_client_notes_author         on public.client_notes (author_id);
create index if not exists idx_clients_created_by          on public.clients (created_by);
create index if not exists idx_company_settings_updated_by on public.company_settings (updated_by);
create index if not exists idx_document_folders_created_by on public.document_folders (created_by);
create index if not exists idx_document_folders_department on public.document_folders (department_id);
create index if not exists idx_documents_department        on public.documents (department_id);
create index if not exists idx_employees_created_by        on public.employees (created_by);
create index if not exists idx_leave_requests_leave_type   on public.leave_requests (leave_type_id);
create index if not exists idx_leave_requests_reviewer     on public.leave_requests (reviewer_id);
create index if not exists idx_deliverables_created_by     on public.project_deliverables (created_by);
create index if not exists idx_projects_created_by         on public.projects (created_by);
create index if not exists idx_role_permissions_permission on public.role_permissions (permission_id);
create index if not exists idx_site_content_updated_by     on public.site_content (updated_by);
create index if not exists idx_site_previews_created_by    on public.site_previews (created_by);
create index if not exists idx_task_comments_author        on public.task_comments (author_id);
create index if not exists idx_tasks_created_by            on public.tasks (created_by);
create index if not exists idx_user_roles_granted_by       on public.user_roles (granted_by);
create index if not exists idx_user_roles_role             on public.user_roles (role_id);
