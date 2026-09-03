# Google Calendar OAuth Setup

This integration is a real OAuth 2.0 authorization-code flow with PKCE and offline access, executed entirely server-side (the Worker). The client secret never reaches the browser.

## Scopes requested (minimum necessary)

```
https://www.googleapis.com/auth/calendar.events    read/write events
https://www.googleapis.com/auth/calendar.readonly  list calendars
https://www.googleapis.com/auth/userinfo.email     identify the account
```

No Gmail, no Drive, no contacts.

## Step-by-step

### 1. Create a Google Cloud project
- https://console.cloud.google.com → **Create project** (e.g. `wahj-platform`).

### 2. Enable the API
- **APIs & Services → Library** → search **Google Calendar API** → **Enable**.

### 3. Configure the OAuth consent screen
- **APIs & Services → OAuth consent screen**
  - User type: **Internal** if you use Google Workspace (no verification needed). Otherwise **External**.
  - App name: `WAHJ Platform`; add your support email; add the app domain.
  - Scopes: add the three scopes above.
- **External projects:** add your employees' emails under **Test users**. In Testing mode everything works for them for 7-day token windows. To remove the test-user requirement, **Publish** the app: the Calendar scopes are classified as low-sensitivity, so unverified-app warnings don't block the flow, but Google will show an "unverified" notice; you can complete the (free) verification by submitting the consent screen for review with a demo video/homepage. *Do not skip publishing/verification if Google's console shows that it is required for your configuration — follow what the console tells you.*

### 4. Create OAuth credentials
- **APIs & Services → Credentials → Create credentials → OAuth client ID**
  - Application type: **Web application**
  - **Authorized JavaScript origins:**
    - `http://localhost:5173` (dev)
    - `https://wahj.studio` (production)
  - **Authorized redirect URIs** (must match `GOOGLE_REDIRECT_URI` exactly):
    - `http://127.0.0.1:8787/api/integrations/google/callback` (local worker)
    - `https://wahj.studio/api/integrations/google/callback` (production)
- Copy the **Client ID** and **Client secret**.

### 5. Configure the Worker

Local (`.dev.vars`):
```
GOOGLE_CLIENT_ID=xxxx.apps.googleusercontent.com
GOOGLE_CLIENT_SECRET=GOCSPX-...
GOOGLE_REDIRECT_URI=http://127.0.0.1:8787/api/integrations/google/callback
TOKEN_ENCRYPTION_KEY=<node -e "console.log(require('crypto').randomBytes(32).toString('base64'))">
COOKIE_SECRET=<another 32 random bytes, base64>
```

Production:
```bash
npx wrangler secret put GOOGLE_CLIENT_ID
npx wrangler secret put GOOGLE_CLIENT_SECRET
npx wrangler secret put GOOGLE_REDIRECT_URI   # https://wahj.studio/api/integrations/google/callback
npx wrangler secret put TOKEN_ENCRYPTION_KEY
npx wrangler secret put COOKIE_SECRET
```

### 6. Test locally
1. `npm run dev`, sign in, go to **Account → Integrations → Google Calendar → Connect**.
2. Consent → redirect back → status shows **Connected**.
3. **Select Calendar** → pick your calendar → **Sync Now** → events appear on the company calendar marked with the ⇄/Google badge.

### 7. Production
Repeat step 4/5 with production URLs. Users connect individually from `/app/integrations`. Disconnecting revokes the token with Google and deletes encrypted secrets from the database.

## Troubleshooting

| Symptom | Cause / fix |
|---|---|
| `redirect_uri_mismatch` | Redirect URI in Google Console ≠ `GOOGLE_REDIRECT_URI` (protocol, port, trailing slash). |
| `access_denied` / admin policy | Workspace admin must allow the app, or user isn't a test user. |
| "Google did not grant offline access" | Previously connected — remove the app at https://myaccount.google.com/permissions and reconnect. |
| `invalid_grant` on refresh | Token revoked/expired — the UI will ask the user to reconnect. |
