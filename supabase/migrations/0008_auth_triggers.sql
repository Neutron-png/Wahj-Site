-- ============================================================================
-- 0008: Profile bootstrap trigger - auto-create profiles row on signup
-- Keeps auth.users and public.profiles in sync.
-- ============================================================================

create or replace function public.handle_new_user()
returns trigger
language plpgsql security definer set search_path = public
as $$
begin
  insert into public.profiles (id, email, full_name, email_verified_at)
  values (
    new.id,
    new.email,
    coalesce(new.raw_user_meta_data ->> 'full_name', split_part(new.email, '@', 1)),
    case when new.email_confirmed_at is not null then new.email_confirmed_at else null end
  )
  on conflict (id) do update
    set email = excluded.email,
        email_verified_at = coalesce(public.profiles.email_verified_at, excluded.email_verified_at);
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- keep verification flag in sync
create or replace function public.sync_email_verified()
returns trigger
language plpgsql security definer set search_path = public
as $$
begin
  update public.profiles
  set email_verified_at = coalesce(email_verified_at, new.email_confirmed_at)
  where id = new.id and new.email_confirmed_at is not null;
  return new;
end;
$$;

drop trigger if exists on_auth_user_updated on auth.users;
create trigger on_auth_user_updated
  after update of email_confirmed_at on auth.users
  for each row execute function public.sync_email_verified();
