import type { SupabaseClient } from '@supabase/supabase-js';
import type { Env } from '../env';
import { loadAccessToken, googleApi } from '../integrations/google';

// el shape el mo5tasar bta3 el connection row - byt3ad 3ala kol el Google helpers
export type GoogleConnRow = {
  access_token_enc: string;
  refresh_token_enc: string | null;
  access_token_expires_at: string | null;
  selected_calendar_id: string | null;
  sync_enabled: boolean;
  user_id: string;
};

/**
 * Wa7da el 7aqee2a le kol el Google operations: geb el connection bta3et el user,
 * w law el access token expired by-refresh-o w by-save el token el geded fel DB.
 * Mesh me7tag ay 7aga tanya - kol el callers (push/remove/routes) bey-est3mlha.
 *
 * returns { ok: true, row, token } aw { ok: false, error }
 */
export async function loadGoogleConnection(
  env: Env,
  db: SupabaseClient,
  userId: string,
  opts: { requireSyncEnabled?: boolean } = {},
): Promise<{ ok: true; row: GoogleConnRow; token: string } | { ok: false; error: 'not_connected' | 'sync_disabled' | string }> {
  const { data: conn } = await db
    .from('google_calendar_connections')
    .select('access_token_enc, refresh_token_enc, access_token_expires_at, selected_calendar_id, sync_enabled, user_id')
    .eq('user_id', userId)
    .maybeSingle();
  if (!conn) return { ok: false, error: 'not_connected' };
  const row = conn as unknown as GoogleConnRow;
  if (opts.requireSyncEnabled && (!row.sync_enabled || !row.selected_calendar_id)) return { ok: false, error: 'sync_disabled' };
  const { token, refreshed } = await loadAccessToken(env, row);
  if (refreshed) {
    await db
      .from('google_calendar_connections')
      .update({ access_token_enc: refreshed.accessTokenEnc, access_token_expires_at: refreshed.expiresAt.toISOString() })
      .eq('user_id', row.user_id);
  }
  return { ok: true, row, token };
}

/**
 * By-push el calendar event el internal gowa el Google Calendar el selected
 * beta3 el user, ma3 el attendee emails (Google howa elly by-ba3t el invitations)
 * w reminder. 3atan ma by-throw — el failures byet-safto 3ala el row el target.
 */
export async function pushEventToGoogle(
  env: Env,
  db: SupabaseClient,
  userId: string,
  event: {
    id?: string;
    title: string;
    description: string | null;
    start_at: string;
    end_at: string | null;
    all_day: boolean;
    location: string | null;
  },
  opts: { attendeeEmails: string[]; reminderMinutes: number; table: 'events' | 'attendees'; rowId: string },
): Promise<{ ok: boolean; googleEventId?: string; error?: string }> {
  try {
    const conn = await loadGoogleConnection(env, db, userId, { requireSyncEnabled: true });
    if (!conn.ok) return { ok: false, error: conn.error };

    const endAt = event.end_at ?? new Date(new Date(event.start_at).getTime() + 3600_000).toISOString();
    const googleEvent = await googleApi.createEvent(env, conn.token, conn.row.selected_calendar_id as string, {
      summary: event.title,
      description: event.description ?? undefined,
      location: event.location ?? undefined,
      ...(opts.attendeeEmails.length > 0 ? { attendees: opts.attendeeEmails.map((email) => ({ email })) } : {}),
      reminders: {
        useDefault: false,
        overrides: [{ method: 'popup', minutes: opts.reminderMinutes }, { method: 'email', minutes: opts.reminderMinutes }],
      },
      start: event.all_day ? { date: event.start_at.slice(0, 10) } : { dateTime: event.start_at },
      end: event.all_day ? { date: endAt.slice(0, 10) } : { dateTime: endAt },
    });

    if (!googleEvent) return { ok: false, error: 'google_rejected' };

    if (opts.table === 'events') {
      await db
        .from('calendar_events')
        .update({ google_event_id: googleEvent.id, google_calendar_id: conn.row.selected_calendar_id, last_synced_at: new Date().toISOString() })
        .eq('id', opts.rowId);
    } else {
      await db
        .from('calendar_event_attendees')
        .update({ google_event_id: googleEvent.id, google_calendar_id: conn.row.selected_calendar_id, google_push_error: null })
        .eq('id', opts.rowId);
    }
    return { ok: true, googleEventId: googleEvent.id };
  } catch (err) {
    const message = String(err).includes('GOOGLE_REAUTH_REQUIRED') ? 'reauth_required' : String(err).slice(0, 200);
    console.error('[google-push]', message);
    if (opts.table === 'attendees') {
      await db.from('calendar_event_attendees').update({ google_push_error: message }).eq('id', opts.rowId);
    }
    return { ok: false, error: message };
  }
}

/**
 * By-remove el mirrored events men el Google Calendar el selected beta3et el owner.
 * Best-effort w 3atan ma by-throw — outage beta3 Google mosh lazem y-block el delete
 * el local. El pairs momken tegy men el event row nafso w/aw el attendee rows beta3to.
 */
export async function removeEventsFromGoogle(
  env: Env,
  db: SupabaseClient,
  userId: string,
  pairs: { googleEventId: string; googleCalendarId: string }[],
): Promise<void> {
  const unique = pairs.filter(
    (p, i, arr) => p.googleEventId && p.googleCalendarId && arr.findIndex((q) => q.googleEventId === p.googleEventId && q.googleCalendarId === p.googleCalendarId) === i,
  );
  if (unique.length === 0) return;
  try {
    const conn = await loadGoogleConnection(env, db, userId, { requireSyncEnabled: true });
    if (!conn.ok) return;
    for (const p of unique) {
      try {
        await googleApi.deleteEvent(env, conn.token, p.googleCalendarId, p.googleEventId);
      } catch (err) {
        // 404/410 = already gone on Google's side - deh success fel delete
        if (!String(err).includes('404') && !String(err).includes('410')) console.error('[google-push:remove]', String(err).slice(0, 200));
      }
    }
  } catch (err) {
    console.error('[google-push:remove]', String(err).slice(0, 200));
  }
}
