-- ============================================================================
-- 0012: Public site media + cross-domain draft previews
-- ============================================================================

-- Public bucket for website media (project thumbnails, heroes, galleries,
-- videos). Public read via stable URLs; writes restricted to site managers.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'site-media', 'site-media', true, 104857600,
  array[
    'image/png','image/jpeg','image/webp','image/gif','image/svg+xml',
    'video/mp4','video/quicktime','video/webm'
  ]
)
on conflict (id) do update
  set public = true,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

-- anyone (even anon) may read — it powers the public website
create policy site_media_public_read on storage.objects
  for select using (bucket_id = 'site-media');

-- only site content managers may write
create policy site_media_manage on storage.objects
  for all to authenticated
  using (
    bucket_id = 'site-media'
    and public.is_active_user(auth.uid())
    and public.has_permission(auth.uid(), 'site.manage')
  )
  with check (
    bucket_id = 'site-media'
    and public.is_active_user(auth.uid())
    and public.has_permission(auth.uid(), 'site.manage')
  );

-- Draft preview snapshots: the admin worker stores a content draft here and the
-- public website worker serves it to holders of the preview id. Rows expire.
create table public.site_previews (
  id uuid primary key default gen_random_uuid(),
  content jsonb not null,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '30 minutes'
);

alter table public.site_previews enable row level security;

-- no client access at all: created/read by the workers via the service role
revoke all on public.site_previews from authenticated;
revoke all on public.site_previews from anon;

create index if not exists idx_site_previews_expires on public.site_previews (expires_at);
