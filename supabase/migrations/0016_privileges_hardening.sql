-- 0016: Supabase advisor cleanup — 1) el public site-media bucket makan
-- policy SELECT 3areeda bt-sma7 bel listing el files koloha (el public object
-- URLs byeshtghalo men 8eer el policy aslan, wel admin listing bey-stakhdem
-- service role el by-pass RLS). 2) el SVG et-shalat men el bucket — bey-7mel
-- <script> w by-koon stored XSS 3al el storage origin. 3) el functions el
-- SECURITY DEFINER mat-konsh callable mn el anon/REST — el policies el
-- authenticated byefdal 3andha el grant beta3ha.

-- ---------------------------------------------------------------- storage ---
drop policy if exists site_media_public_read on storage.objects;

update storage.buckets
set allowed_mime_types = array_remove(allowed_mime_types, 'image/svg+xml')
where id = 'site-media';

-- ============================================ EXECUTE privileges (0028/0029) ===
-- el trigger functions mat-she8elha 8er el triggers — mafeesh leaza tany
-- t-caller-ha directly. Supabase by-3mel EXPLICIT grants default lel functions
-- fa revoke men public ma-by-kefysh — lazem revoke lel anon w authenticated
-- b-ism-hom kaman.
revoke execute on function public.handle_new_user()                 from public, anon, authenticated;
revoke execute on function public.sync_email_verified()             from public, anon, authenticated;
revoke execute on function public.guard_leave_review()              from public, anon, authenticated;
revoke execute on function public.guard_profile_self_service()      from public, anon, authenticated;
revoke execute on function public.guard_documents_storage_path()    from public, anon, authenticated;

-- el RBAC helpers el policies bet-esta3melha: n-sheel-ha men anon + public
-- bas, w n-rje3 explicit grant lel authenticated 3ashan el RLS policies
-- tefdal shghala (el check el calling role by-requires EXECUTE)
revoke execute on function public.has_permission(uuid, text)        from public, anon;
revoke execute on function public.is_active_user(uuid)              from public, anon;
revoke execute on function public.is_manager_of(uuid, uuid)         from public, anon;
revoke execute on function public.can_view_project(uuid, uuid)      from public, anon;
revoke execute on function public.can_view_document(public.documents) from public, anon;
revoke execute on function public.current_employee_id()             from public, anon;
revoke execute on function public.user_role_keys(uuid)              from public, anon;

grant execute on function public.has_permission(uuid, text)         to authenticated;
grant execute on function public.is_active_user(uuid)               to authenticated;
grant execute on function public.is_manager_of(uuid, uuid)          to authenticated;
grant execute on function public.can_view_project(uuid, uuid)       to authenticated;
grant execute on function public.can_view_document(public.documents) to authenticated;
grant execute on function public.current_employee_id()              to authenticated;
grant execute on function public.user_role_keys(uuid)               to authenticated;
