import type { Env } from '../env';
import { base64UrlEncode, encrypt, decrypt } from '../lib/crypto';

// ---------------------------------------------------------------------------
// Real Google Calendar OAuth 2.0 integration (authorization code flow, offline
// access). Minimum scopes: calendar read/write 3ala calendar wa7ed. Ma feesh
// Gmail, ma feesh Drive. El client secret 3ayesh bas fel Worker secrets.
// Scopes:
//   https://www.googleapis.com/auth/calendar.events  - CRUD 3ala el events
//   https://www.googleapis.com/auth/calendar.readonly - list el calendars
//   https://www.googleapis.com/auth/userinfo.email    - y-mayyez el account
// ---------------------------------------------------------------------------

export const GOOGLE_SCOPES = [
  'https://www.googleapis.com/auth/calendar.events',
  'https://www.googleapis.com/auth/calendar.readonly',
  'https://www.googleapis.com/auth/userinfo.email',
];

export type GoogleTokens = {
  access_token: string;
  refresh_token?: string;
  expires_in: number;
  scope: string;
  token_type: string;
};

export type GoogleCalendar = { id: string; summary: string; primary: boolean; accessRole: string };

export type GoogleEvent = {
  id: string;
  summary?: string;
  description?: string;
  location?: string;
  start?: { dateTime?: string; date?: string };
  end?: { dateTime?: string; date?: string };
  status?: string;
  htmlLink?: string;
};

export function buildAuthorizeUrl(env: Env, state: string, codeChallenge: string): string {
  const params = new URLSearchParams({
    client_id: env.GOOGLE_CLIENT_ID,
    redirect_uri: env.GOOGLE_REDIRECT_URI,
    response_type: 'code',
    scope: GOOGLE_SCOPES.join(' '),
    access_type: 'offline',
    prompt: 'consent',
    include_granted_scopes: 'false',
    state,
    code_challenge: codeChallenge,
    code_challenge_method: 'S256',
  });
  return `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`;
}

export async function exchangeCode(env: Env, code: string, codeVerifier: string): Promise<GoogleTokens> {
  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      code,
      client_id: env.GOOGLE_CLIENT_ID,
      client_secret: env.GOOGLE_CLIENT_SECRET,
      redirect_uri: env.GOOGLE_REDIRECT_URI,
      grant_type: 'authorization_code',
      code_verifier: codeVerifier,
    }),
  });
  if (!res.ok) throw new Error(`google token exchange failed: ${res.status}`);
  return (await res.json()) as GoogleTokens;
}

export async function refreshAccessToken(env: Env, refreshToken: string): Promise<GoogleTokens> {
  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      refresh_token: refreshToken,
      client_id: env.GOOGLE_CLIENT_ID,
      client_secret: env.GOOGLE_CLIENT_SECRET,
      grant_type: 'refresh_token',
    }),
  });
  if (!res.ok) throw new Error(`google token refresh failed: ${res.status}`);
  return (await res.json()) as GoogleTokens;
}

export async function revokeToken(env: Env, token: string): Promise<void> {
  await fetch('https://oauth2.googleapis.com/revoke', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ token }),
  }).catch(() => undefined);
}

export async function getUserInfo(accessToken: string): Promise<{ email: string }> {
  const res = await fetch('https://www.googleapis.com/oauth2/v2/userinfo', {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!res.ok) throw new Error('google userinfo failed');
  return (await res.json()) as { email: string };
}

export async function listCalendars(accessToken: string): Promise<GoogleCalendar[]> {
  const res = await fetch('https://www.googleapis.com/calendar/v3/users/me/calendarList?minAccessRole=writer', {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!res.ok) throw new Error(`google calendarList failed: ${res.status}`);
  const data = (await res.json()) as { items?: GoogleCalendar[] };
  return (data.items ?? []).map((c) => ({ id: c.id, summary: c.summary, primary: !!c.primary, accessRole: c.accessRole }));
}

async function calendarApi(env: Env, accessToken: string, calendarId: string, method: string, path: string, body?: unknown) {
  const res = await fetch(
    `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(calendarId)}${path}`,
    {
      method,
      headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
      body: body ? JSON.stringify(body) : undefined,
    },
  );
  if (res.status === 401) throw new Error('GOOGLE_TOKEN_EXPIRED');
  if (!res.ok && res.status !== 404 && res.status !== 410) {
    const text = await res.text();
    throw new Error(`google api ${method} ${path} failed: ${res.status} ${text.slice(0, 200)}`);
  }
  if (res.status === 404 || res.status === 410) return null;
  return res.status === 204 ? null : await res.json();
}

export const googleApi = {
  listEvents: (env: Env, token: string, calId: string, opts: { timeMin: string; timeMax: string; pageToken?: string }) =>
    calendarApi(
      env,
      token,
      calId,
      'GET',
      `/events?timeMin=${encodeURIComponent(opts.timeMin)}&timeMax=${encodeURIComponent(opts.timeMax)}&maxResults=250&singleEvents=true&orderBy=startTime${opts.pageToken ? `&pageToken=${opts.pageToken}` : ''}`,
    ) as Promise<{ items?: GoogleEvent[]; nextPageToken?: string } | null>,
  getEvent: (env: Env, token: string, calId: string, eventId: string) =>
    calendarApi(env, token, calId, 'GET', `/events/${encodeURIComponent(eventId)}`) as Promise<GoogleEvent | null>,
  createEvent: (env: Env, token: string, calId: string, event: Record<string, unknown>) =>
    calendarApi(env, token, calId, 'POST', '/events', event) as Promise<GoogleEvent | null>,
  updateEvent: (env: Env, token: string, calId: string, eventId: string, event: Record<string, unknown>) =>
    calendarApi(env, token, calId, 'PUT', `/events/${encodeURIComponent(eventId)}`, event) as Promise<GoogleEvent | null>,
  deleteEvent: (env: Env, token: string, calId: string, eventId: string) =>
    calendarApi(env, token, calId, 'DELETE', `/events/${encodeURIComponent(eventId)}`) as Promise<null>,
};

// --------------------------------------------------- token storage helpers ---
export async function storeTokens(
  env: Env,
  tokens: GoogleTokens,
): Promise<{ accessTokenEnc: string; refreshTokenEnc: string | null; expiresAt: Date }> {
  const accessTokenEnc = await encrypt(tokens.access_token, env.TOKEN_ENCRYPTION_KEY);
  const refreshTokenEnc = tokens.refresh_token ? await encrypt(tokens.refresh_token, env.TOKEN_ENCRYPTION_KEY) : null;
  return { accessTokenEnc, refreshTokenEnc, expiresAt: new Date(Date.now() + (tokens.expires_in - 60) * 1000) };
}

export async function loadAccessToken(
  env: Env,
  row: { access_token_enc: string | null; refresh_token_enc: string | null; access_token_expires_at: string | null },
): Promise<{ token: string; refreshed?: { accessTokenEnc: string; expiresAt: Date } }> {
  if (!row.access_token_enc) throw new Error('connection has no access token');
  const token = await decrypt(row.access_token_enc, env.TOKEN_ENCRYPTION_KEY);
  const expired = !row.access_token_expires_at || new Date(row.access_token_expires_at).getTime() < Date.now();
  if (!expired) return { token };
  if (!row.refresh_token_enc) throw new Error('GOOGLE_REAUTH_REQUIRED');
  const refreshToken = await decrypt(row.refresh_token_enc, env.TOKEN_ENCRYPTION_KEY);
  const fresh = await refreshAccessToken(env, refreshToken);
  const stored = {
    accessTokenEnc: await encrypt(fresh.access_token, env.TOKEN_ENCRYPTION_KEY),
    expiresAt: new Date(Date.now() + (fresh.expires_in - 60) * 1000),
  };
  return { token: fresh.access_token, refreshed: stored };
}

/** PKCE pair lel authorize request; el verifier by-ride gowa el signed state. */
export async function makePkce(): Promise<{ verifier: string; challenge: string }> {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  const verifier = base64UrlEncode(bytes);
  const digestBuf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier));
  return { verifier, challenge: base64UrlEncode(new Uint8Array(digestBuf)) };
}
