import { Hono } from 'hono';
import { z } from 'zod';
import { Buffer } from 'node:buffer';
import type { AppEnv } from '../env';
import { success, Errors } from '../lib/errors';
import { serviceClient } from '../lib/supabase';
import { authMiddleware } from '../middleware/auth';
import { parseBody, uuidSchema } from '../lib/validate';
import { audit } from '../lib/audit';
import { sign, verify, decrypt } from '../lib/crypto';
import {
  buildAuthorizeUrl,
  exchangeCode,
  makePkce,
  getUserInfo,
  listCalendars,
  googleApi,
  loadAccessToken,
  storeTokens,
  revokeToken,
  GOOGLE_SCOPES,
} from '../integrations/google';

const app = new Hono<AppEnv>();

// ------------------------------------------------------- GET  /authorize ---
// Returns the Google consent-screen URL (JSON). The browser cannot attach a
// Bearer token on plain navigation, so the frontend fetches this with auth
// and then navigates to the returned url.
app.get('/api/integrations/google/authorize', authMiddleware, async (c) => {
  const auth = c.get('auth');
  const { verifier, challenge } = await makePkce();
  const nonce = crypto.randomUUID();
  const statePayload = JSON.stringify({
    uid: auth.userId,
    verifier,
    nonce,
    exp: Date.now() + 10 * 60 * 1000,
  });
  const state = `${Buffer.from(statePayload).toString('base64url')}.${await sign(statePayload, c.env.COOKIE_SECRET)}`;
  return success(c, { url: buildAuthorizeUrl(c.env, state, challenge) });
});

// -------------------------------------------------------- GET  /callback ---
// Google redirects here with ?code&state. Exchanges the code, stores encrypted
// tokens, and redirects back to the app's Integrations page.
app.get('/api/integrations/google/callback', async (c) => {
  const url = new URL(c.req.url);
  const code = url.searchParams.get('code');
  const stateRaw = url.searchParams.get('state');
  const errorParam = url.searchParams.get('error');
  const fail = (msg: string) => c.redirect(`${c.env.APP_URL}/app/integrations?google_error=${encodeURIComponent(msg)}`);
  if (errorParam) return fail(`Google authorization failed: ${errorParam}`);
  if (!code || !stateRaw) return fail('Missing authorization parameters.');

  const [payloadB64, signature] = stateRaw.split('.');
  if (!payloadB64 || !signature) return fail('Invalid state.');
  const payload = Buffer.from(payloadB64, 'base64url').toString('utf8');
  if (!(await verify(payload, signature, c.env.COOKIE_SECRET))) return fail('Invalid state signature.');
  let state: { uid: string; verifier: string; exp: number };
  try {
    state = JSON.parse(payload);
  } catch {
    return fail('Invalid state.');
  }
  if (Date.now() > state.exp) return fail('Authorization session expired. Try again.');

  try {
    const tokens = await exchangeCode(c.env, code, state.verifier);
    if (!tokens.refresh_token) return fail('Google did not grant offline access. Remove app access in your Google account and reconnect.');
    const grantedScopes = tokens.scope ?? GOOGLE_SCOPES.join(' ');
    const userInfo = await getUserInfo(tokens.access_token);
    const stored = await storeTokens(c.env, tokens);

    const db = serviceClient(c.env);
    const { data: primaryCal } = await db.from('google_calendar_connections').select('id').eq('user_id', state.uid).maybeSingle();
    await db
      .from('google_calendar_connections')
      .upsert(
        {
          user_id: state.uid,
          google_email: userInfo.email,
          access_token_enc: stored.accessTokenEnc,
          refresh_token_enc: stored.refreshTokenEnc,
          access_token_expires_at: stored.expiresAt.toISOString(),
          scope: grantedScopes,
          sync_enabled: true,
          last_sync_error: null,
        },
        { onConflict: 'user_id' },
      );
    void primaryCal;
    return c.redirect(`${c.env.APP_URL}/app/integrations?google_connected=1`);
  } catch (err) {
    console.error('[google:callback]', err);
    return fail('Could not complete the Google connection.');
  }
});

// --------------------------------------------------------- GET  /status ---
app.get('/api/integrations/google/status', authMiddleware, async (c) => {
  const auth = c.get('auth');
  const db = serviceClient(c.env);
  const { data: conn } = await db
    .from('google_calendar_connections')
    .select('google_email, scope, sync_enabled, selected_calendar_id, selected_calendar_name, last_sync_at, last_sync_error, access_token_expires_at, created_at')
    .eq('user_id', auth.userId)
    .maybeSingle();
  const configured = !!(c.env.GOOGLE_CLIENT_ID && c.env.GOOGLE_CLIENT_SECRET);
  return success(c, { configured, connected: !!conn, connection: conn ?? null, scopes: GOOGLE_SCOPES });
});

// ---------------------------------------------------- POST /disconnect ---
app.post('/api/integrations/google/disconnect', authMiddleware, async (c) => {
  const auth = c.get('auth');
  const db = serviceClient(c.env);
  const { data: conn } = await db.from('google_calendar_connections').select('*').eq('user_id', auth.userId).maybeSingle();
  if (!conn) throw Errors.notFound('No Google connection.');
  const row = conn as unknown as { refresh_token_enc: string | null };
  if (row.refresh_token_enc) {
    try {
      const refreshToken = await decrypt(row.refresh_token_enc, c.env.TOKEN_ENCRYPTION_KEY);
      await revokeToken(c.env, refreshToken);
    } catch (err) {
      console.error('[google:revoke-failed]', err);
    }
  }
  // remove connection + google-sourced events
  await db.from('google_calendar_connections').delete().eq('user_id', auth.userId);
  await db.from('calendar_events').delete().eq('source', 'google').eq('owner_id', auth.userId);
  await audit(db, auth, 'google_calendar.disconnect', 'google_calendar_connection', auth.userId, null, null);
  return success(c, { disconnected: true });
});

// ------------------------------------------------------- GET  /calendars ---
app.get('/api/integrations/google/calendars', authMiddleware, async (c) => {
  const auth = c.get('auth');
  const db = serviceClient(c.env);
  const { data: conn } = await db.from('google_calendar_connections').select('*').eq('user_id', auth.userId).maybeSingle();
  if (!conn) throw Errors.notFound('Connect Google Calendar first.');
  const row = conn as unknown as { access_token_enc: string; refresh_token_enc: string | null; access_token_expires_at: string | null; user_id: string };
  try {
    const { token, refreshed } = await loadAccessToken(c.env, row);
    if (refreshed) {
      await db
        .from('google_calendar_connections')
        .update({ access_token_enc: refreshed.accessTokenEnc, access_token_expires_at: refreshed.expiresAt.toISOString() })
        .eq('user_id', row.user_id);
    }
    const calendars = await listCalendars(token);
    return success(c, calendars);
  } catch (err) {
    if (String(err).includes('REAUTH_REQUIRED')) throw Errors.badRequest('Google session expired. Please reconnect your account.');
    throw Errors.internal('Could not list Google calendars.');
  }
});

// ---------------------------------------------------- POST /select-calendar ---
app.post('/api/integrations/google/select-calendar', authMiddleware, async (c) => {
  const auth = c.get('auth');
  const body = await parseBody(
    c,
    z.object({ calendarId: z.string().trim().min(1).max(300), calendarName: z.string().trim().max(200), enabled: z.boolean().default(true) }),
  );
  const db = serviceClient(c.env);
  const { error } = await db
    .from('google_calendar_connections')
    .update({ selected_calendar_id: body.calendarId, selected_calendar_name: body.calendarName, sync_enabled: body.enabled })
    .eq('user_id', auth.userId);
  if (error) throw Errors.internal();
  await audit(db, auth, 'google_calendar.select', 'google_calendar_connection', auth.userId, null, body);
  return success(c, { ok: true });
});

// ----------------------------------------------------------- POST /events ---
// Create an internal event in the user's connected Google calendar.
app.post('/api/integrations/google/events', authMiddleware, async (c) => {
  const auth = c.get('auth');
  const body = await parseBody(
    c,
    z.object({
      calendarEventId: uuidSchema, // our internal event to mirror
    }),
  );
  const db = serviceClient(c.env);
  const { data: conn } = await db.from('google_calendar_connections').select('*').eq('user_id', auth.userId).maybeSingle();
  if (!conn) throw Errors.notFound('Connect Google Calendar first.');
  const row = conn as unknown as {
    access_token_enc: string;
    refresh_token_enc: string | null;
    access_token_expires_at: string | null;
    selected_calendar_id: string | null;
    user_id: string;
  };
  if (!row.selected_calendar_id) throw Errors.badRequest('Select a target Google calendar first.');
  const { data: event } = await db.from('calendar_events').select('*').eq('id', body.calendarEventId).maybeSingle();
  if (!event) throw Errors.notFound('Event not found.');
  const ev = event as unknown as {
    title: string;
    description: string | null;
    start_at: string;
    end_at: string | null;
    all_day: boolean;
    location: string | null;
  };
  try {
    const { token, refreshed } = await loadAccessToken(c.env, row);
    if (refreshed) {
      await db
        .from('google_calendar_connections')
        .update({ access_token_enc: refreshed.accessTokenEnc, access_token_expires_at: refreshed.expiresAt.toISOString() })
        .eq('user_id', row.user_id);
    }
    const gEvent = await googleApi.createEvent(c.env, token, row.selected_calendar_id, {
      summary: ev.title,
      description: ev.description ?? undefined,
      location: ev.location ?? undefined,
      start: ev.all_day ? { date: ev.start_at.slice(0, 10) } : { dateTime: ev.start_at },
      end: ev.all_day ? { date: (ev.end_at ?? ev.start_at).slice(0, 10) } : { dateTime: ev.end_at ?? new Date(new Date(ev.start_at).getTime() + 3600000).toISOString() },
    });
    if (gEvent) {
      await db
        .from('calendar_events')
        .update({ google_event_id: gEvent.id, google_calendar_id: row.selected_calendar_id, last_synced_at: new Date().toISOString() })
        .eq('id', body.calendarEventId);
    }
    return success(c, { mirrored: true, googleEventId: gEvent?.id ?? null });
  } catch (err) {
    console.error('[google:event-create]', err);
    throw Errors.internal('Could not create the Google event.');
  }
});

// -------------------------------------------------------------- POST /sync ---
// Pull events from the selected Google calendar into calendar_events
// (source='google') for the next 60 days and prune stale ones.
app.post('/api/integrations/google/sync', authMiddleware, async (c) => {
  const auth = c.get('auth');
  const db = serviceClient(c.env);
  const { data: conn } = await db.from('google_calendar_connections').select('*').eq('user_id', auth.userId).maybeSingle();
  if (!conn) throw Errors.notFound('Connect Google Calendar first.');
  const row = conn as unknown as {
    access_token_enc: string;
    refresh_token_enc: string | null;
    access_token_expires_at: string | null;
    selected_calendar_id: string | null;
    sync_enabled: boolean;
    user_id: string;
  };
  if (!row.sync_enabled || !row.selected_calendar_id) throw Errors.badRequest('Select a calendar and enable sync first.');

  const timeMin = new Date(Date.now() - 7 * 86400000).toISOString();
  const timeMax = new Date(Date.now() + 60 * 86400000).toISOString();
  try {
    const { token, refreshed } = await loadAccessToken(c.env, row);
    if (refreshed) {
      await db
        .from('google_calendar_connections')
        .update({ access_token_enc: refreshed.accessTokenEnc, access_token_expires_at: refreshed.expiresAt.toISOString() })
        .eq('user_id', row.user_id);
    }
    let imported = 0;
    let pageToken: string | undefined;
    const seenGoogleIds = new Set<string>();
    do {
      const page = (await googleApi.listEvents(c.env, token, row.selected_calendar_id, { timeMin, timeMax, pageToken })) as {
        items?: { id: string; summary?: string; description?: string; location?: string; start?: { dateTime?: string; date?: string }; end?: { dateTime?: string; date?: string }; status?: string }[];
        nextPageToken?: string;
      } | null;
      for (const g of page?.items ?? []) {
        if (g.status === 'cancelled' || !g.id) continue;
        seenGoogleIds.add(g.id);
        const startAt = g.start?.dateTime ?? (g.start?.date ? `${g.start.date}T00:00:00Z` : null);
        const endAt = g.end?.dateTime ?? (g.end?.date ? `${g.end.date}T23:59:59Z` : null);
        if (!startAt) continue;
        const { error } = await db
          .from('calendar_events')
          .upsert(
            {
              title: g.summary ?? '(untitled)',
              description: g.description ?? null,
              location: g.location ?? null,
              start_at: startAt,
              end_at: endAt,
              all_day: !!g.start?.date,
              event_type: 'meeting',
              source: 'google',
              visibility: 'private',
              owner_id: row.user_id,
              created_by: row.user_id,
              google_calendar_id: row.selected_calendar_id,
              google_event_id: g.id,
              last_synced_at: new Date().toISOString(),
            },
            { onConflict: 'google_calendar_id,google_event_id' },
          );
        if (!error) imported += 1;
      }
      pageToken = page?.nextPageToken;
    } while (pageToken);

    // prune events deleted in Google
    const { data: existing } = await db
      .from('calendar_events')
      .select('id, google_event_id')
      .eq('source', 'google')
      .eq('google_calendar_id', row.selected_calendar_id)
      .gte('start_at', timeMin)
      .lte('start_at', timeMax);
    const stale = (existing ?? [])
      .map((e) => (e as unknown as { id: string; google_event_id: string | null }))
      .filter((e) => e.google_event_id && !seenGoogleIds.has(e.google_event_id))
      .map((e) => e.id);
    if (stale.length > 0) await db.from('calendar_events').delete().in('id', stale);

    await db.from('google_calendar_connections').update({ last_sync_at: new Date().toISOString(), last_sync_error: null }).eq('user_id', row.user_id);
    return success(c, { imported, pruned: stale.length, lastSyncAt: new Date().toISOString() });
  } catch (err) {
    const message = String(err).includes('REAUTH_REQUIRED') ? 'Google session expired. Reconnect your account.' : 'Sync failed. Check the server logs.';
    console.error('[google:sync]', err);
    await db.from('google_calendar_connections').update({ last_sync_error: message }).eq('user_id', row.user_id);
    throw Errors.badRequest(message);
  }
});

// --------------------------------------------------- GET  /events (google) ---
// Lists the user's imported Google events for calendar display.
app.get('/api/integrations/google/events', authMiddleware, async (c) => {
  const auth = c.get('auth');
  const db = serviceClient(c.env);
  const from = new URL(c.req.url).searchParams.get('from') ?? new Date(Date.now() - 7 * 86400000).toISOString();
  const to = new URL(c.req.url).searchParams.get('to') ?? new Date(Date.now() + 60 * 86400000).toISOString();
  const { data } = await db
    .from('calendar_events')
    .select('*')
    .eq('source', 'google')
    .eq('owner_id', auth.userId)
    .gte('start_at', from)
    .lte('start_at', to)
    .order('start_at');
  return success(c, data ?? []);
});

export default app;
