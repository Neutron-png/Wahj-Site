-- ============================================================================
-- 0010: Meeting attendees + reminders
-- ============================================================================

create table public.calendar_event_attendees (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.calendar_events(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  response text not null default 'pending' check (response in ('pending', 'accepted', 'declined')),
  reminder_minutes integer not null default 60 check (reminder_minutes between 0 and 10080),
  reminded_at timestamptz,
  -- per-attendee google mirror bookkeeping
  google_calendar_id text,
  google_event_id text,
  google_push_error text,
  created_at timestamptz not null default now(),
  unique (event_id, user_id)
);

alter table public.calendar_event_attendees enable row level security;

-- attendees are visible to anyone who can see the event's basic visibility:
-- company events -> all active users; private events -> owner/creator + attendee
create policy calendar_attendees_select on public.calendar_event_attendees
  for select to authenticated
  using (
    is_active_user(auth.uid())
    and (
      user_id = auth.uid()
      or has_permission(auth.uid(), 'calendar.manage')
      or exists (
        select 1 from public.calendar_events e
        where e.id = event_id
          and (
            e.visibility = 'company'
            or e.created_by = auth.uid()
            or e.owner_id = auth.uid()
          )
      )
    )
  );

-- organizer (creator) or calendar managers manage the attendee list
create policy calendar_attendees_write on public.calendar_event_attendees
  for all to authenticated
  using (
    is_active_user(auth.uid())
    and (
      has_permission(auth.uid(), 'calendar.manage')
      or exists (
        select 1 from public.calendar_events e
        where e.id = event_id and e.created_by = auth.uid()
      )
    )
  )
  with check (
    is_active_user(auth.uid())
    and (
      has_permission(auth.uid(), 'calendar.manage')
      or exists (
        select 1 from public.calendar_events e
        where e.id = event_id and e.created_by = auth.uid()
      )
    )
  );

-- users respond to their own invitation
create policy calendar_attendees_respond on public.calendar_event_attendees
  for update to authenticated
  using (is_active_user(auth.uid()) and user_id = auth.uid())
  with check (user_id = auth.uid());

create index if not exists idx_event_attendees_event on public.calendar_event_attendees (event_id);
create index if not exists idx_event_attendees_user on public.calendar_event_attendees (user_id);
create index if not exists idx_event_attendees_pending_reminder
  on public.calendar_event_attendees (event_id) where reminded_at is null;
