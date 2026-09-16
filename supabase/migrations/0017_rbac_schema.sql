-- 0017: Bn-2awwed el SECURITY DEFINER functions el RBAC lel schema `rbac`
-- (mafeesh REST exposure). Supabase advisor kan m-dehresh warning 0029
-- "authenticated_security_definer_function_executable" 3ashan el functions
-- kanet callable via /rest/v1/rpc. El schema `public` howa el el API schema
-- el mkshoofa — schema rbac ma-bt-t3ardsh fa el RPC endpoint by-vanish.
--
-- Ne-stakhdem ALTER FUNCTION ... SET SCHEMA 3amad: by-keep el OID nafs el
-- function, fa el RLS policies + el triggers el sha-elha by-name b-OID
-- (pg_policy / pg_trigger) mosh bel text — fa kol el policies tefdal
-- shghala mn 8eer ma n-3awed nebny-ha. El worker (service role) by-stakhdem
-- el functions fel policies nafs-ha fa lazem USAGE 3ala el schema.

create schema if not exists rbac;

-- el USAGE 3ashan el calling roles (authenticated fel RLS policies +
-- service_role/postgres lel worker) y-2ader y-execute el functions
grant usage on schema rbac to authenticated, anon, service_role;

alter function public.has_permission(uuid, text)                     set schema rbac;
alter function public.is_active_user(uuid)                           set schema rbac;
alter function public.is_manager_of(uuid, uuid)                      set schema rbac;
alter function public.can_view_project(uuid, uuid)                   set schema rbac;
alter function public.can_view_document(public.documents)            set schema rbac;
alter function public.current_employee_id()                          set schema rbac;
alter function public.user_role_keys(uuid)                           set schema rbac;
alter function public.handle_new_user()                              set schema rbac;
alter function public.sync_email_verified()                          set schema rbac;
alter function public.guard_leave_review()                           set schema rbac;
alter function public.guard_profile_self_service()                   set schema rbac;
alter function public.guard_documents_storage_path()                 set schema rbac;
