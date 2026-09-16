-- 0019: INFO-level advisor items — `schema_migrations` (el tracking table
-- beta3et el migrations) w `site_previews` (el drafts — el worker bey-read-ha
-- bel service role el by-pass RLS) 3and-hom RLS enabled men 8eer policies.
-- El behavior el neawi deny-all lel clients fel 7al-ten. bn-document-ho be
-- explicit deny-all policies — nafs el security bal-do7ol, bas el linter
-- byshoof policy mawgo3a.
create policy schema_migrations_deny_all on public.schema_migrations
  for all to anon, authenticated
  using (false)
  with check (false);

create policy site_previews_deny_all on public.site_previews
  for all to anon, authenticated
  using (false)
  with check (false);
