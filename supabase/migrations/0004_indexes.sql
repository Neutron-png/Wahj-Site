-- ============================================================================
-- 0004: Indexes for hot query paths
-- ============================================================================

create index if not exists idx_employees_department      on public.employees (department_id) where deleted_at is null;
create index if not exists idx_employees_manager        on public.employees (manager_id);
create index if not exists idx_employees_status         on public.employees (status) where deleted_at is null;
create index if not exists idx_employees_profile        on public.employees (profile_id);

create index if not exists idx_projects_status          on public.projects (status) where deleted_at is null;
create index if not exists idx_projects_client          on public.projects (client_id);
create index if not exists idx_projects_manager         on public.projects (manager_id);
create index if not exists idx_projects_due             on public.projects (due_date) where deleted_at is null;
create index if not exists idx_project_members_employee on public.project_members (employee_id);

create index if not exists idx_tasks_project            on public.tasks (project_id) where deleted_at is null;
create index if not exists idx_tasks_assignee           on public.tasks (assignee_id) where deleted_at is null;
create index if not exists idx_tasks_status             on public.tasks (status) where deleted_at is null;
create index if not exists idx_tasks_due                on public.tasks (due_date) where deleted_at is null;
create index if not exists idx_tasks_project_status     on public.tasks (project_id, status);
create index if not exists idx_task_comments_task       on public.task_comments (task_id, created_at);

create index if not exists idx_clients_status           on public.clients (status) where deleted_at is null;
create index if not exists idx_clients_name_trgm        on public.clients using gin (name gin_trgm_ops);
create index if not exists idx_client_contacts_client   on public.client_contacts (client_id);
create index if not exists idx_client_notes_client      on public.client_notes (client_id, created_at desc);

create index if not exists idx_attendance_employee_date on public.attendance (employee_id, work_date desc);
create index if not exists idx_attendance_date          on public.attendance (work_date);

create index if not exists idx_leave_requests_employee  on public.leave_requests (employee_id, created_at desc);
create index if not exists idx_leave_requests_status    on public.leave_requests (status) where status = 'pending';
create index if not exists idx_leave_requests_dates     on public.leave_requests (start_date, end_date);

create index if not exists idx_documents_folder         on public.documents (folder_id) where deleted_at is null;
create index if not exists idx_documents_owner          on public.documents (owner_id);
create index if not exists idx_documents_project        on public.documents (project_id);
create index if not exists idx_documents_name_trgm      on public.documents using gin (name gin_trgm_ops);
create index if not exists idx_document_folders_parent  on public.document_folders (parent_id);

create index if not exists idx_announcements_published  on public.announcements (published_at desc);
create index if not exists idx_announcements_dept       on public.announcements (audience_department_id);

create index if not exists idx_notifications_user_unread on public.notifications (user_id, created_at desc) where read_at is null;
create index if not exists idx_notifications_user        on public.notifications (user_id, created_at desc);

create index if not exists idx_departments_head         on public.departments (head_id);

create index if not exists idx_user_roles_user          on public.user_roles (user_id);
create index if not exists idx_role_permissions_role    on public.role_permissions (role_id);

-- used by RLS hot paths
create index if not exists idx_employees_profile_lookup on public.employees (profile_id) where deleted_at is null;
