import { Hono } from 'hono';
import { z } from 'zod';
import type { AppEnv } from '../env';
import { success, Errors } from '../lib/errors';
import { serviceClient } from '../lib/supabase';
import { authMiddleware } from '../middleware/auth';
import { requirePermission } from '../middleware/rbac';
import { parseBody, parseQuery, uuidSchema } from '../lib/validate';
import { audit, activity, notifyMany } from '../lib/audit';
import { pushEventToGoogle, removeEventsFromGoogle } from '../lib/google-push';

const app = new Hono<AppEnv>();
app.use('/api/*', authMiddleware);

// ------------------------------------------------- GET combined view range ---
// El internal company events + el approved leave + attendance info + (per user)
// el Google events by-serve lewahdo 3an tareek /api/integrations/google/events.
app.get('/api/calendar', requirePermission('calendar.view'), async (c) => {
  const q = parseQuery(
    c,
    z.object({
      from: z.string().datetime().optional(),
      to: z.string().datetime().optional(),
      type: z.enum(['meeting', 'deadline', 'holiday', 'leave', 'personal', 'other']).optional(),
    }),
  );
  const auth = c.get('auth');
  const db = serviceClient(c.env);
  const from = q.from ?? new Date(Date.now() - 7 * 86400000).toISOString();
  const to = q.to ?? new Date(Date.now() + 60 * 86400000).toISOString();
  // bn-clamp el range 3ashan from=1970&to=9999 ma-y-3melsh unbounded seq scan
  // fel isolate memory (el DoS el 7alal)
  const RANGE_MS = 180 * 86400000;
  if (Date.parse(to) - Date.parse(from) > RANGE_MS) {
    throw Errors.badRequest('Calendar range cannot exceed 180 days.');
  }

  const [events, leaves, holidays] = await Promise.all([
    db
      .from('calendar_events')
      .select('*, creator:profiles!calendar_events_created_by_fkey(full_name), projects(id, name), departments(id, name), attendees:calendar_event_attendees(user_id, response, profiles!calendar_event_attendees_user_id_fkey(full_name))')
      .gte('start_at', from)
      .lte('start_at', to)
      .order('start_at'),
    db
      .from('leave_requests')
      .select('id, start_date, end_date, employee:employees!leave_requests_employee_id_fkey(profile_id, profiles!employees_profile_id_fkey(full_name)), leave_types(name, color)')
      .eq('status', 'approved')
      .lte('start_date', to.slice(0, 10))
      .gte('end_date', from.slice(0, 10)),
    db.from('calendar_events').select('id, title, start_at, end_at, all_day').eq('event_type', 'holiday').gte('start_at', from).lte('start_at', to),
  ]);

  const { data: conn } = await db
    .from('google_calendar_connections')
    .select('sync_enabled, selected_calendar_id, selected_calendar_name')
    .eq('user_id', auth.userId)
    .maybeSingle();

  const visible = (events.data ?? []).filter((e) => {
    const row = e as unknown as {
      visibility: string;
      owner_id: string | null;
      created_by: string | null;
      attendees: { user_id: string }[] | null;
    };
    if (auth.permissions.has('calendar.manage')) return true;
    if (row.visibility === 'company') return true;
    if (row.visibility === 'private') {
      return (
        row.owner_id === auth.userId ||
        row.created_by === auth.userId ||
        (row.attendees ?? []).some((a) => a.user_id === auth.userId)
      );
    }
    return true; // el department visibility byet-narrow be RLS lel direct queries
  });

  return success(c, {
    events: visible,
    leave: leaves.data ?? [],
    holidays: holidays.data ?? [],
    googleConnection: conn ?? null,
  });
});

const eventSchema = z.object({
  title: z.string().trim().min(1).max(300),
  description: z.string().trim().max(5000).optional().nullable(),
  startAt: z.string().datetime(),
  endAt: z.string().datetime().optional().nullable(),
  allDay: z.boolean().default(false),
  location: z.string().trim().max(300).optional().nullable(),
  eventType: z.enum(['meeting', 'deadline', 'holiday', 'leave', 'personal', 'other']).default('meeting'),
  visibility: z.enum(['company', 'department', 'private']).default('company'),
  departmentId: uuidSchema.optional().nullable(),
  projectId: uuidSchema.optional().nullable(),
  attendeeIds: z.array(uuidSchema).max(50).optional(),
  reminderMinutes: z.number().int().min(0).max(10080).optional(),
});

// resolve attendee user ids + emails (el input by-qabel profile ids)
async function resolveAttendees(db: ReturnType<typeof serviceClient>, attendeeIds: string[]) {
  if (attendeeIds.length === 0) return [] as { id: string; email: string; full_name: string }[];
  const { data } = await db.from('profiles').select('id, email, full_name').in('id', attendeeIds);
  return (data ?? []).map((p) => p as unknown as { id: string; email: string; full_name: string });
}

app.post('/api/calendar/events', async (c) => {
  const auth = c.get('auth');
  const body = await parseBody(c, eventSchema);
  const db = serviceClient(c.env);

  const isManager = auth.permissions.has('calendar.manage');
  if (body.visibility === 'private' && body.eventType !== 'personal' && !isManager) {
    body.eventType = 'personal';
  }
  if (body.visibility !== 'private' && !isManager) throw Errors.forbidden('Only managers can create company-wide events.');

  const attendeeIds = [...new Set([...(body.attendeeIds ?? []), auth.userId])]; // el organizer by7adar dayman
  const attendees = await resolveAttendees(db, attendeeIds);
  const reminderMinutes = body.reminderMinutes ?? 60;

  const { data: event, error } = await db
    .from('calendar_events')
    .insert({
      title: body.title,
      description: body.description ?? null,
      start_at: body.startAt,
      end_at: body.endAt ?? null,
      all_day: body.allDay,
      location: body.location ?? null,
      event_type: body.eventType,
      visibility: body.visibility,
      department_id: body.departmentId ?? null,
      project_id: body.projectId ?? null,
      owner_id: body.visibility === 'private' ? auth.userId : null,
      created_by: auth.userId,
      source: 'internal',
    })
    .select()
    .single();
  if (error) {
    // mohem n-log el DB error el 7aqee2y - 8er keda el 400 bytl3 bl3'ebary wel sab bytlsq
    console.error('[calendar:create]', error.message);
    throw Errors.badRequest('Could not create event.');
  }

  // insert el attendees (el organizer marked accepted, el invited marked pending) 3ashan
  // el reminder scheduler yeghatty el kol ma3 el organizer
  const attendeeRows = attendees.filter((a) => a.id !== auth.userId);
  if (attendees.length > 0) {
    await db.from('calendar_event_attendees').insert(
      attendees.map((a) => ({
        event_id: event.id,
        user_id: a.id,
        reminder_minutes: reminderMinutes,
        response: a.id === auth.userId ? 'accepted' : 'pending',
      })),
    );
  }

  // notify el attendees
  await notifyMany(
    db,
    attendeeRows.map((a) => a.id),
    'calendar.invite',
    'Meeting invitation',
    `${body.title} — ${new Date(body.startAt).toLocaleString()}${body.location ? ` @ ${body.location}` : ''}`,
    '/app/calendar',
  );

  // auto-push lel Google Calendar lel organizer w kol attendee 3ando Google
  // calendar connected w sync-enabled. Google howa elly by-mail el invitations.
  const emails = attendees.map((a) => a.email);
  const { data: attendeeRowsFull } = await db
    .from('calendar_event_attendees')
    .select('id, user_id')
    .eq('event_id', event.id);
  const googlePushes: Promise<unknown>[] = [
    pushEventToGoogle(
      c.env,
      db,
      auth.userId,
      {
        title: body.title,
        description: body.description ?? null,
        start_at: body.startAt,
        end_at: body.endAt ?? null,
        all_day: body.allDay,
        location: body.location ?? null,
      },
      { attendeeEmails: emails, reminderMinutes, table: 'events', rowId: event.id },
    ),
  ];
  if (attendeeRowsFull) {
    for (const row of attendeeRowsFull as unknown as { id: string; user_id: string }[]) {
      if (row.user_id === auth.userId) continue; // el organizer byet-push 3an tareek el events row
      googlePushes.push(
        pushEventToGoogle(
          c.env,
          db,
          row.user_id,
          {
            title: body.title,
            description: body.description ?? null,
            start_at: body.startAt,
            end_at: body.endAt ?? null,
            all_day: body.allDay,
            location: body.location ?? null,
          },
          { attendeeEmails: emails, reminderMinutes, table: 'attendees', rowId: row.id },
        ),
      );
    }
  }
  await Promise.allSettled(googlePushes);

  await audit(db, auth, 'calendar.event_create', 'calendar_event', event.id, null, { title: body.title, attendees: attendeeRows.length, reminderMinutes });
  await activity(db, auth.userId, 'calendar.event_created', 'calendar_event', event.id);
  return success(c, { ...event, attendees: attendeeRows.map((a) => ({ user_id: a.id, full_name: a.full_name })) }, 201);
});

app.patch('/api/calendar/events/:id', requirePermission('calendar.manage'), async (c) => {
  const auth = c.get('auth');
  const id = c.req.param('id');
  const body = await parseBody(c, eventSchema.partial());
  const db = serviceClient(c.env);
  const { data: before } = await db.from('calendar_events').select('*').eq('id', id).eq('source', 'internal').maybeSingle();
  if (!before) throw Errors.notFound('Event not found or managed by Google.');
  const patch: Record<string, unknown> = {};
  const map: Record<string, string> = { startAt: 'start_at', endAt: 'end_at', allDay: 'all_day', eventType: 'event_type', departmentId: 'department_id', projectId: 'project_id' };
  for (const [k, v] of Object.entries(body)) {
    if (v === undefined || k === 'attendeeIds' || k === 'reminderMinutes') continue;
    patch[map[k] ?? k] = v;
  }
  if (Object.keys(patch).length > 0) {
    const { error } = await db.from('calendar_events').update(patch).eq('id', id);
    if (error) throw Errors.internal();
  }
  // attendee list changes
  if (body.attendeeIds) {
    const attendeeIds = [...new Set([...body.attendeeIds, auth.userId])].filter((u) => u !== auth.userId);
    const { data: currentRows } = await db.from('calendar_event_attendees').select('id, user_id').eq('event_id', id);
    const current = new Set((currentRows ?? []).map((r) => (r as unknown as { user_id: string }).user_id));
    const toAdd = attendeeIds.filter((u) => !current.has(u));
    const toRemove = [...current].filter((u) => !attendeeIds.includes(u));
    if (toRemove.length > 0) await db.from('calendar_event_attendees').delete().eq('event_id', id).in('user_id', toRemove);
    if (toAdd.length > 0) {
      await db.from('calendar_event_attendees').insert(toAdd.map((uid) => ({ event_id: id, user_id: uid, reminder_minutes: body.reminderMinutes ?? 60 })));
      await notifyMany(db, toAdd, 'calendar.invite', 'Meeting invitation', `${(before as unknown as { title: string }).title}`, '/app/calendar');
    }
  }
  const { data: after } = await db.from('calendar_events').select('*').eq('id', id).single();
  await audit(db, auth, 'calendar.event_update', 'calendar_event', id, before, after);
  return success(c, after);
});

app.post('/api/calendar/events/:id/respond', async (c) => {
  const auth = c.get('auth');
  const id = c.req.param('id');
  const body = await parseBody(c, z.object({ response: z.enum(['accepted', 'declined', 'pending']) }));
  const db = serviceClient(c.env);
  const { error } = await db
    .from('calendar_event_attendees')
    .update({ response: body.response })
    .eq('event_id', id)
    .eq('user_id', auth.userId);
  if (error) throw Errors.badRequest('No invitation found for this event.');
  return success(c, { response: body.response });
});

app.delete('/api/calendar/events/:id', async (c) => {
  const auth = c.get('auth');
  const id = c.req.param('id');
  const db = serviceClient(c.env);
  const { data: before } = await db.from('calendar_events').select('*').eq('id', id).maybeSingle();
  if (!before) throw Errors.notFound();
  const row = before as unknown as { source: string; visibility: string; owner_id: string | null; created_by: string | null; google_event_id: string | null; google_calendar_id: string | null };
  const isManager = auth.permissions.has('calendar.manage');
  const isOwner = row.owner_id === auth.userId || row.created_by === auth.userId;
  if (row.source !== 'internal') throw Errors.badRequest('Google-sourced events are managed in Google Calendar.');
  if (!isManager && !(row.visibility === 'private' && isOwner)) throw Errors.forbidden();
  // by-gather kol el Google mirror (event row + attendee rows) 3ashan el deletion yet-propagate
  const pairs: { googleEventId: string; googleCalendarId: string }[] = [];
  if (row.google_event_id && row.google_calendar_id && row.owner_id) {
    pairs.push({ googleEventId: row.google_event_id, googleCalendarId: row.google_calendar_id });
  }
  const { data: attendeeMirrors } = await db
    .from('calendar_event_attendees')
    .select('google_event_id, google_calendar_id, user_id')
    .eq('event_id', id);
  for (const a of (attendeeMirrors ?? []) as unknown as { google_event_id: string | null; google_calendar_id: string | null }[]) {
    if (a.google_event_id && a.google_calendar_id) pairs.push({ googleEventId: a.google_event_id, googleCalendarId: a.google_calendar_id });
  }
  await db.from('calendar_events').delete().eq('id', id);
  await audit(db, auth, 'calendar.event_delete', 'calendar_event', id, before, null);
  // mohem: waitUntil 3ashan el worker msh by2tel el promise lama el response yerga3 -
  // law 3amalna void bas el delete mn google hayetlagha awi
  if (row.owner_id) c.executionCtx.waitUntil(removeEventsFromGoogle(c.env, db, row.owner_id, pairs));
  return success(c, { deleted: true });
});

export default app;
