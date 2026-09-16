# WAHJ Platform — Website + Company Management System

A complete, production-ready platform for **WAHJ** (وهج) — a ~10-person creative studio. One repository ships **two independent products**:

| # | Product | URL | What it is |
|---|---|---|---|
| 1 | **Public Website** | `wahj.studio` | The original WAHJ marketing site, served untouched, but now **database-driven** through a CMS |
| 2 | **Company Platform** | `app.wahj.studio` | Employee portal + admin dashboard + Website CMS (login required) |

Built on **Cloudflare Workers** (edge compute) + **Supabase** (Postgres + Auth + Storage). React 18 + TypeScript + Hono + Tailwind. Zero servers to maintain.

> 🛡️ Full security documentation: [`docs/security.md`](docs/security.md) + the visual report at [`docs/security-report.html`](docs/security-report.html).

---

## Table of Contents

1. [Architecture](#architecture)
2. [The Public Website](#the-public-website)
3. [The Website CMS](#the-website-cms)
4. [The Company Platform](#the-company-platform)
5. [The Security System](#the-security-system)
6. [Repository Layout](#repository-layout)
7. [Getting Started — Full Step-by-Step](#getting-started--full-step-by-step)
8. [Commands Reference](#commands-reference)
9. [Environment Variables](#environment-variables)
10. [Database Schema](#database-schema)
11. [Testing](#testing)
12. [Deployment](#deployment)
13. [CI/CD & Backups](#cicd--backups)
14. [Google Calendar Integration](#google-calendar-integration)
15. [Known Limitations](#known-limitations)

---

## Architecture

Two deployments from one repo. The public site **cannot** reach admin code — the isolation is enforced at the worker entrypoint, not just the UI.

```
                        ┌─────────────────────────────────────────────┐
   wahj.studio ────────▶│  PUBLIC WORKER — worker/site.ts             │
                        │  assets: dist-site/ (original WAHJ site)    │
                        │  · serves / (static site + CMS injection)   │
                        │  · /api/site  ← read-only published content │
                        │  · /api/site/preview/:id ← draft snapshots  │
                        │  · 403 HARD-DENY on every admin/portal path │
                        └──────────────────┬──────────────────────────┘
                                           │ service-role key (server only)
                        ┌──────────────────┴──────────────────────────┐
   app.wahj.studio ────▶│  ADMIN WORKER — worker/index.ts             │
                        │  assets: dist/ (React portal + admin)       │
                        │  · /api/* — Hono: auth + RBAC + audit       │
                        │  · /admin/* — CMS, employees, projects…     │
                        └──────────────────┬──────────────────────────┘
                                           │
                        ┌──────────────────▼──────────────────────────┐
                        │  SUPABASE                                   │
                        │  · Postgres — RLS on EVERY table            │
                        │  · Auth — JWT, MFA, ban/disable             │
                        │  · Storage — documents (private),           │
                        │             site-media (public)             │
                        └─────────────────────────────────────────────┘
```

**The 3-layer security model** (the frontend is never trusted):

1. **Worker API layer** — JWT verification → account status → RBAC permission → resource ownership → Zod validation.
2. **Postgres RLS layer** — a policy on every table; disabled users see **zero rows** (`is_active_user()` inside every policy).
3. **Storage layer** — private bucket (documents, 5-min signed URLs) + public bucket (site media, managed writes only).

---

## The Public Website

The original WAHJ site is **never modified**. It lives in `public/site/` and the pipeline makes it dynamic:

### How a page request works

1. Visitor requests `/` on the public worker.
2. `worker/lib/site-serve.ts` fetches all `site_content` rows (cached in the isolate for 60s).
3. **Draft projects are filtered out** (`filterPublished()`) — drafts physically never reach the public response.
4. The original `index.html` is read, and one line is injected **before** `app.js` runs:

   ```html
   <script>window.CMS_CONTENT = {company:…, services:…, projects:…};</script>
   ```
5. The original `app.js` checks `window.CMS_CONTENT` first; if present it renders database content instead of its baked-in `data.js`. No source file of the site changes — ever.
6. Response is served with security headers + CSP.

### Routes on the public worker

| Route | Behavior |
|---|---|
| `/` , `/services`, `/work`, … | Original site pages with CMS content injected |
| `/api/site` | **Read-only** JSON of published content (draft projects filtered). The *only* API route allowed. |
| `/preview/:id` | Draft snapshot (site_previews table, 30-min TTL, unguessable UUIDv4) |
| `/admin/*`, `/app/*`, `/login`, `/api/auth/*`, `/api/admin/*`, … | **403 Forbidden** — explicit deny list in the worker |
| Legacy paths (`/work.html`, `/services.html`…) | Redirected into the hash router |

### Media pipeline

CMS images upload to the **public `site-media` bucket** (images + video only, 25 MB cap, SVG excluded to prevent stored XSS, sanitized filenames, decoded-size verified). The public site references them by URL. Upload/delete requires the `site.manage` permission.

### Publishing & drafts

| Action | What happens |
|---|---|
| Edit in CMS | Changes validated (Zod) and saved to `site_content` — URL fields are scheme-checked (`http(s)` only, `javascript:` rejected) |
| **Preview** | A full draft snapshot is stored in `site_previews` → the editor opens `/preview/<id>`; in local dev the link points at `127.0.0.1:8787`, in production at the public domain. Valid 30 minutes, auto-cleaned by the cron |
| **Publish** | Content goes live on the site immediately — the worker's 5s content cache is the max staleness. Every publish is audit-logged |

---

## The Website CMS

Located at `/admin/website`, permission-gated to `site.manage` (Super Admin + CEO by default). Schema-driven — one generic editor handles every collection:

| Screen | What you do |
|---|---|
| **Dashboard** | Stats: projects, published vs draft, media count, last publish |
| **Collections** | Every content key as an editable list: company, services, capabilities, projects, categories, clients, process, team, testimonials, nav, mega menu |
| **Entry Editor** | Type-aware fields: text / textarea / array / image (upload → site-media) / select (project status) |
| **Preview** | One click → server-rendered draft snapshot, shareable link |
| **Publish** | Goes live on wahj.studio instantly |

Projects have a **status** field: `published` / `draft`. Draft = invisible to the public site (filtered at injection), visible in previews.

---

## The Company Platform

Login at `/login` (Supabase Auth). Roles: `super_admin`, `ceo`, `hr_manager`, `finance_manager`, `project_manager`, `employee` — 54 granular permissions stored in the database.

### Employee portal (`/app/*`)

| Module | Highlights |
|---|---|
| Dashboard | Personal stats, activity feed, announcements |
| Projects | Kanban + list, members, deliverables, deadlines |
| Tasks | Kanban, assignment, status flow |
| Clients / CRM | Company-wide client directory |
| Attendance | Clock in/out, late calculation (company TZ), view own or all by permission |
| Leave | Requests, balances, manager approval (can't approve your own) |
| Calendar | Company events + **real Google Calendar two-way sync** |
| Documents | Private bucket, audience sharing (private/department/project/company), 5-min signed URLs |
| Announcements | Company or department targeted |
| Notifications | In-app, read/unread |
| Profile | Own data, password change, sessions/devices |
| Security | Login history (IP + device), MFA enrollment, revoke other sessions |
| Integrations | Connect/disconnect Google Calendar |

### Admin (`/admin/*`)

| Module | Highlights |
|---|---|
| Employees | CRUD, soft delete, disable (ban + RLS eviction), role grants, private-field masking |
| Departments | Structure management |
| Roles & Permissions | Matrix view of 54 permissions × 6 roles |
| Website Content | The CMS (above) |
| Media Library | site-media bucket browser |
| Audit Logs | Append-only trail: actor, action, entity, IP, before/after (redacted) |
| Login Events | Logins, logouts, failures with IP + user agent |
| Company Settings | Timezone, work hours, late threshold |

### Self-service & guardrails

Users can't deactivate themselves, change their own email, approve their own leave, or revoke the last super admin. All enforced server-side.

---

## The Security System

> Full technical write-up: [`docs/security.md`](docs/security.md) · Visual report: [`docs/security-report.html`](docs/security-report.html)

### Layer 1 — Worker API (every route, no exceptions)

```
Request → JWT verify (local JWKS + remote fallback that re-reads the AAL claim)
        → account is_active? (403 otherwise)
        → MFA AAL2 required for privileged roles? (403 MFA_REQUIRED — enforced before AND after the auth cache)
        → has_permission(user, action)? (403)
        → resource ownership / audience check (no IDOR)
        → Zod schema validation (body + query, size-capped)
        → handler (service-role DB access, server only)
        → audit log write
```

### Layer 2 — Database (RLS on every table)

Every policy includes `is_active_user()` — **disabling an employee instantly evicts them from all data**, even with a still-valid JWT. Roles/permissions live in `roles / permissions / role_permissions / user_roles` tables with a SQL `has_permission()` helper. Clients get **zero write grants** — everything mutates through the worker with the service-role key.

### Layer 3 — Storage

- `documents` (private): access only via worker-issued 5-minute signed URLs after permission + audience checks.
- `site-media` (public): public read (it's a website), managed writes only (`site.manage`).

### Authentication details

| Control | Implementation |
|---|---|
| Passwords | Delegated to Supabase Auth (bcrypt); app enforces 12-char minimum on reset forms |
| MFA | TOTP. **Mandatory for super_admin / ceo / hr_manager / finance_manager** — the worker rejects AAL1 tokens with `403 MFA_REQUIRED` |
| Sessions | 1-hour access tokens + rotating refresh tokens; revoke-all-others endpoint |
| Disable user | Supabase ban (refresh tokens revoked) + `is_active=false` (RLS fail-closed) + audit |
| Login history | Every login/logout/failure with IP + user agent, shown to the user in Security page |

### Hardening

| Control | Detail |
|---|---|
| Rate limiting | 20 req/min (per-isolate) on login-event, change-password, bootstrap, revoke-sessions **and media upload**; 429s are structured |
| Input validation | Zod on 100% of inputs with a 5 MB default body cap; `sanitizeSearch()` strips SQL metacharacters; single-field `.ilike()` instead of interpolable `.or()` |
| Filename sanitization | Path traversal, control chars stripped, 200-char cap, `{uuid}-{safe-name}` storage keys |
| File uploads | MIME allowlist + size caps (25 MB docs / 25 MB media) + decoded-size verification |
| Errors | Always structured `{success:false, error:{code,message}}` — no stack traces, no SQL, no internals |
| Headers | CSP, HSTS (prod), `X-Content-Type-Options: nosniff`, frame-deny, referrer-policy, Permissions-Policy |
| CORS | Explicit allowlist — no wildcards, ever |
| OAuth (Google) | PKCE + HMAC-signed state (10-min expiry) + AES-256-GCM encrypted refresh tokens; Calendar scopes only |
| Audit logs | Append-only (DML revoked from clients), sensitive fields redacted, before/after snapshots |
| Secrets | Service-role key server-only; publishable key in browser; `.env*` + `.dev.vars` git-ignored; `npm run security:check` scans 125 files for leaked secrets |

### Penetration test summary (all automated, all passing)

| Suite | Result |
|---|---|
| `tests/pentest.mjs` — auth bypass, privilege escalation, IDOR, injection, XSS, upload abuse, rate limits, info disclosure | **39/39 SECURE** |
| `tests/pentest-site.mjs` — public site: admin exposure, API surface, asset leaks, draft leaks, traversal | **0 CRITICAL · 0 HIGH** |
| `tests/rls/rls.test.mjs` — live database isolation tests | **9/9 PASS** |
| `tests/api/api.test.mjs` — live API authz tests | **11/11 PASS** |

---

## Repository Layout

```
├── public/site/            ORIGINAL WAHJ website (untouched) — served verbatim
├── legacy-site/            Original site's source tools (data.js, build.js)
├── src/                    React frontend
│   ├── components/ui.tsx   Design system (Blueprint/composed style)
│   ├── layouts/            PublicLayout, AppLayout (permission-aware sidebar)
│   ├── pages/public/       Marketing pages
│   ├── pages/auth/         Login, forgot/reset password, first-admin setup
│   ├── pages/app/          Portal: dashboard, projects, tasks, clients,
│   │                       attendance, leave, calendar, documents,
│   │                       announcements, notifications, profile, security
│   └── pages/admin/        Employees, departments, roles, website CMS,
│                           media library, audit logs, settings
├── worker/
│   ├── index.ts            ADMIN worker entry (Hono API + SPA)
│   ├── site.ts             PUBLIC worker entry (site + CMS injection + hard-deny)
│   ├── middleware/         JWT auth, RBAC guards, rate limiting
│   ├── routes/             Route modules per domain
│   ├── integrations/       Google Calendar OAuth, email abstraction
│   └── lib/                supabase clients, crypto (AES-GCM/HMAC), audit,
│                           validation, site-serve (CMS injection engine)
├── supabase/migrations/    0001…0019 SQL migrations (schema, RBAC, RLS,
│                           storage, audit, calendar, MFA + 0014-0019
│                           security hardening: FK indexes, with-check fixes,
│                           RBAC helpers moved to the non-exposed `rbac` schema)
├── scripts/                migrations, seed, bootstrap-admin, backup,
│                           security-check, build-site
├── tests/                  unit (vitest) + api + rls + pentest + pentest-site
├── docs/                   setup, deployment, security, backup, oauth guides
├── design-proposals/       HTML design prototypes (A–F3) + security report
├── wrangler.jsonc          ADMIN deployment config
└── wrangler.site.jsonc     PUBLIC deployment config
```

---

## Getting Started — Full Step-by-Step

Prerequisites: **Node 20+**, **npm**, a free [Supabase](https://supabase.com) account, a [Cloudflare](https://dash.cloudflare.com) account (for deploy only).

### 1 · Clone & install

```bash
git clone https://github.com/Neutron-png/Wahj-Site.git
cd Wahj-Site
npm install
```

### 2 · Create the Supabase project

1. Go to [supabase.com](https://supabase.com) → **New project** → pick a name/region/password.
2. When ready, copy from **Project Settings → API**:
   - **Project URL** → `https://<ref>.supabase.co`
   - **Publishable / anon key** (safe for browsers)
   - **Service role key** (⚠️ **server-only — never in the frontend, never in git**)

### 3 · Configure environment

```bash
# browser + CLI config (safe values only)
cp .env.example .env.local

# worker secrets (git-ignored)
cp .dev.vars.example .dev.vars
```

Fill `.env.local`:

```ini
VITE_SUPABASE_URL=https://<ref>.supabase.co
VITE_SUPABASE_PUBLISHABLE_KEY=<publishable-key>
SUPABASE_URL=https://<ref>.supabase.co
SUPABASE_SERVICE_ROLE_KEY=<service-role-key>
DATABASE_URL=postgresql://postgres.<ref>:<db-password>@aws-0-<region>.pooler.supabase.com:5432/postgres
```

> `DATABASE_URL` = Supabase → **Connect** → **Session pooler** string. Used by migrations, RLS tests, and backups.

Fill `.dev.vars` (worker secrets — generate random keys where noted):

```ini
SUPABASE_URL=https://<ref>.supabase.co
SUPABASE_SERVICE_ROLE_KEY=<service-role-key>
TOKEN_ENCRYPTION_KEY=<node -e "console.log(require('crypto').randomBytes(32).toString('base64'))">
COOKIE_SECRET=<same command, different result>
APP_URL=http://127.0.0.1:8787
ALLOWED_ORIGINS=http://localhost:5173,http://127.0.0.1:8787
# optional (Google Calendar):
GOOGLE_CLIENT_ID=
GOOGLE_CLIENT_SECRET=
GOOGLE_REDIRECT_URI=http://127.0.0.1:8787/api/integrations/google/callback
```

### 4 · Create the database schema

```bash
npm run db:migrate
```

Applies `supabase/migrations/0001…0019` in order: tables → indexes → RBAC tables + seeded 6 roles / 54 permissions → RLS policies on every table → storage buckets + policies → audit/login triggers → calendar tables → MFA columns → security hardening (FK indexes, with-check fixes, `rbac` schema for SECURITY DEFINER helpers, storage-policy tightening). Idempotent — safe to re-run.

### 5 · Create the first admin (fail-closed)

```bash
npm run bootstrap:admin admin@wahj.studio --password "Minimum12Chars!"
```

Creates the auth user + `super_admin` role. **Inert once any super admin exists** — the script and the `/setup` claim endpoint both refuse to run if an admin already exists. Alternative path: sign up via Supabase Auth → verify email → visit `/setup`.

### 6 · (Optional) demo data

```bash
npm run db:seed        # DEVELOPMENT ONLY — demo employees/projects/tasks
```

### 7 · Run it

```bash
npm run dev
```

- Worker API: http://127.0.0.1:8787
- Web (Vite, `/api` proxied): http://localhost:5173

Login → portal at `/login`. First admin should enroll MFA at `/app/security` (required for privileged roles).

### 8 · Configure Supabase Auth (dashboard)

- **Authentication → Providers → Email**: enable *Confirm email* (production), minimum password length ≥ 12, enable *leaked password protection*.
- **URL Configuration**: Site URL = your domain; add `https://<domain>/reset-password` to redirect URLs.
- **MFA**: TOTP is supported out of the box; the worker enforces it for privileged roles.

---

## Commands Reference

| Command | What it does |
|---|---|
| `npm run dev` | Worker (:8787) + Vite (:5173) in parallel |
| `npm run build` | Typecheck + production bundle → `dist/` |
| `npm run lint` / `npm run typecheck` | ESLint / TS strict |
| `npm run test` | Unit tests (vitest) |
| `npm run test:api` | Live API security tests (needs running stack + .env.local) |
| `npm run test:rls` | Live database RLS isolation tests |
| `npm run test:pentest` | Attack the running admin API (39 vectors) |
| `npm run test:pentest:site` | Attack the running public site worker (:8788) |
| `npm run db:migrate` | Apply SQL migrations |
| `npm run db:seed` | Demo data (dev only) |
| `npm run bootstrap:admin <email>` | Grant first Super Admin (fail-closed) |
| `npm run backup` | Full data export → `backups/` (git-ignored) |
| `npm run security:check` | Secret scan + dangerous-pattern scan + npm audit |
| `npm run build:site` | Build public site bundle → `dist-site/` |
| `npm run preview:site` | Run the **public worker** locally on :8788 |
| `npm run deploy` | Build + deploy admin/CMS worker |
| `npm run deploy:site` | Build + deploy public website worker |

---

## Environment Variables

**Frontend (`.env.local` — browser-safe only):**

| Variable | Purpose |
|---|---|
| `VITE_SUPABASE_URL` | Supabase project URL |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | Publishable (anon) key — RLS is the real protection |
| `VITE_API_URL` | Empty (Vite proxy in dev, same-origin in prod) |
| `DATABASE_URL` | CLI scripts only (migrate/backup/RLS tests) — never shipped |

**Worker secrets (`.dev.vars` locally, `wrangler secret put` in prod):**

| Secret | Purpose |
|---|---|
| `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` | Server-only DB/Auth access — **never client-side** |
| `TOKEN_ENCRYPTION_KEY` | 32-byte base64 — AES-256-GCM key for OAuth tokens at rest |
| `COOKIE_SECRET` | HMAC key for signed OAuth state |
| `GOOGLE_CLIENT_ID/SECRET/REDIRECT_URI` | Google Calendar OAuth |
| `APP_URL`, `ALLOWED_ORIGINS` | Redirects + explicit CORS allowlist |
| `RESEND_API_KEY`, `EMAIL_FROM` | Optional transactional email |

---

## Database Schema

19 migrations. Highlights:

| Domain | Tables |
|---|---|
| Identity | `profiles`, `employees`, `departments` |
| RBAC | `roles`, `permissions`, `role_permissions`, `user_roles` + `has_permission()` SQL |
| Work | `projects`, `tasks`, `clients` |
| Time | `attendance`, `leave_types`, `leave_requests`, `leave_balances` |
| Calendar | `calendar_events`, `google_calendar_connections` (encrypted tokens) |
| Content | `site_content`, `site_previews` (30-min TTL, service-role only) |
| Files | `documents` (private bucket) |
| Comms | `announcements`, `notifications` |
| Trust | `audit_logs`, `activity_logs`, `login_events` (all append-only, client DML revoked) |
| Settings | `company_settings` |

Every table: UUID PKs, FKs, indexes, soft deletes where relevant, `created_at/updated_at`, **RLS with `is_active_user()`**.

---

## Testing

```bash
npm run test            # 22 unit tests
npm run test:api        # 11 live authz/IDOR assertions
npm run test:rls        # 9 live database isolation tests
npm run test:pentest    # 39 attack vectors against the admin API
npm run test:pentest:site  # 40+ vectors against the public site
npm run security:check  # secret scan + npm audit
```

`test:api` / `test:rls` / pentests run against a **real running stack** (local dev or staging) using two throwaway test accounts — they verify the actual security posture, not mocks. CI runs unit tests + lint + typecheck + `security:check` on every push; live suites are run before releases.

---

## Deployment

### Two deployments, one repo

```bash
npm run deploy          # ADMIN worker (wrangler.jsonc)  → app.yourdomain.com
npm run deploy:site     # PUBLIC worker (wrangler.site.jsonc) → yourdomain.com
```

### One-time Cloudflare setup

```bash
npx wrangler login
npx wrangler secret put SUPABASE_URL
npx wrangler secret put SUPABASE_SERVICE_ROLE_KEY
npx wrangler secret put TOKEN_ENCRYPTION_KEY
npx wrangler secret put COOKIE_SECRET
# + Google/email secrets if used
```

Then: Cloudflare dashboard → Workers → each worker → **Domains** → attach the domain. Update `vars` in both wrangler configs (`APP_URL`, `ALLOWED_ORIGINS`, `GOOGLE_REDIRECT_URI`) to production URLs. Full guide: [`docs/cloudflare-deployment.md`](docs/cloudflare-deployment.md).

### Production posture

- Admin worker: `DEPLOYMENT_ROLE=admin` — never serves the public site.
- Public worker: hard-deny list for all admin/portal/auth routes (403) — verified by `test:pentest:site`.
- Secrets live only in Wrangler/GitHub secrets — never in the repo.
- Custom SMTP (Supabase → Auth → SMTP) recommended before inviting real users.
- Cloudflare WAF rate-limiting rules recommended for edge-global limits.

---

## CI/CD & Backups

| File | Purpose |
|---|---|
| `.github/workflows/deploy.yml` | On push to `main`: lint + typecheck + unit tests + security gate → deploys admin and site workers independently |
| `.github/workflows/backup.yml` | Nightly DB backup, 30-day artifact retention |
| `.github/dependabot.yml` | Weekly dependency scanning |

Restore procedure: [`docs/backup.md`](docs/backup.md).

---

## Google Calendar Integration

Real server-side OAuth 2.0 (auth code + PKCE + offline access). Tokens encrypted AES-256-GCM at rest; scopes limited to Calendar (`calendar.events`, `calendar.readonly`, `userinfo.email`). Basic setup: [`docs/google-calendar-setup.md`](docs/google-calendar-setup.md).

### How the flow works

1. Employee clicks **Connect** on `/app/integrations`.
2. Frontend calls `GET /api/integrations/google/authorize` **with the Bearer token** → receives a consent URL (PKCE + HMAC-signed state, 10-min expiry) → navigates to it.
3. Google consent → redirect to `GET /api/integrations/google/callback?code&state` (public endpoint — state signature proves identity).
4. Worker exchanges the code, encrypts tokens (AES-256-GCM), stores the connection, redirects back to `/app/integrations`.
5. **Push:** creating an internal event mirrors it to the employee's selected Google calendar (`lib/google-push.ts`). **Pull:** "Sync Now" imports Google events into the system. **Delete propagation:** deleting an event locally removes every Google mirror (event + attendee copies).

### Issues we hit locally — and the exact fixes (all in the codebase now)

| # | Symptom | Root cause | Fix (committed) |
|---|---|---|---|
| 1 | Raw `401 UNAUTHORIZED` JSON when clicking Connect | The old button did browser navigation (`<a href>`) — browsers don't send `Authorization` headers on navigation | Authorize endpoint now returns the URL as JSON; frontend fetches it with the Bearer token, then navigates (`8771c57`) |
| 2 | `500 — ReferenceError: Buffer is not defined` in the authorize route | `nodejs_compat` with `compatibility_date 2024-07-25` does **not** expose `Buffer` as a global in Workers | Explicit `import { Buffer } from 'node:buffer'` in `worker/routes/integrations.ts` (`abcc16e`) |
| 3 | Google: `Error 400: redirect_uri_mismatch` | The exact callback URL wasn't registered on the OAuth client | Google Console → Clients → **Authorized redirect URIs** → add `http://127.0.0.1:8787/api/integrations/google/callback` (http, not https; `127.0.0.1`, not `localhost`; no trailing slash). Takes 5 min – a few hours to propagate |
| 4 | Raw `401 UNAUTHORIZED` JSON on the **callback** (after approving on Google) | Every route module registers a module-wide `app.use('/api/*', authMiddleware)`; the integrations module was mounted after them, so the public callback hit the first guard | Mount `integrations` module **first** in `worker/index.ts` (it enforces auth per-route) (`d5b4bc8`) |
| 5 | Google: `Error 403: access_denied — app has not completed the verification process` | OAuth app in **Testing** publishing status; the account isn't an approved tester | Two options — see below. Recommended: **Publish app** to production |
| 6 | Events deleted in the system stayed in Google Calendar | Deletion was local-only | `removeEventsFromGoogle()` — best-effort propagation of event + attendee mirrors (`781c53b`) |

### Testing mode vs Production (important!)

| | Testing + Test users | **Publish app → In production** ✅ |
|---|---|---|
| Who can connect | Only accounts explicitly added as Test users (cap 100) | Any Google account |
| Token lifetime | **Expires every 7 days** — users must reconnect weekly | Permanent |
| Warning screen | None | Once per user ("unverified app" → **Advanced → Go to app**) |

> For an internal team, **publish the app** (requires completing the Branding page first). Full Google verification is optional — it only removes the one-time warning.

### When you deploy — Google Calendar checklist

The local credentials (`127.0.0.1:8787`) **will not work in production**. Do this once:

1. **Add the production redirect URI** in Google Console → Clients → Authorized redirect URIs:
   ```
   https://<your-admin-domain>/api/integrations/google/callback
   ```
   (keep the local one too — multiple URIs are allowed)
2. **Set the worker secret** (the value, not the placeholder):
   ```bash
   npx wrangler secret put GOOGLE_CLIENT_ID
   npx wrangler secret put GOOGLE_CLIENT_SECRET
   ```
3. **Update `GOOGLE_REDIRECT_URI`** in `wrangler.jsonc` vars to the production URL from step 1 (and make sure `APP_URL` points to your admin domain — the callback redirects there).
4. **Publishing status = In production** on the Google Auth Platform → Audience page (see table above), Branding page complete (app name, support email, home page URL).
5. Optional hygiene: rotate `TOKEN_ENCRYPTION_KEY` only if it was ever exposed — rotating it invalidates stored Google tokens (users just reconnect).
6. Verify after deploy: Connect on the production domain → consent → **Connected** badge → create + delete an event and confirm both propagate to Google.

---

## Known Limitations

- Rate limiting is per-isolate (in-memory) — appropriate for a ~10-person team; add Cloudflare WAF rules for global limits.
- Leaked-password protection (HaveIBeenPwned) requires the Supabase **Pro plan** — enable it from Authentication → Providers → Email when upgrading.
- 7 RBAC helper functions (`has_permission`, `is_active_user`, …) are `SECURITY DEFINER` and executable by `authenticated` by design (the RLS policies call them); they were moved out of the REST-exposed `public` schema into `rbac` so they can't be invoked via PostgREST RPC.
- Google sync pulls on demand (sync button + status check), not webhooks.
- "Late" attendance uses the configured company timezone (default `Asia/Riyadh`).
- Employees see the directory; private fields (phone, emergency contact, last login) require `employees.view_all`.

## Security posture (2026-09 hardening pass)

All findings from a full audit (static review + 5 live test suites + Supabase advisor) are fixed: MFA cache-bypass, unauthenticated bootstrap claim, privilege escalation via employee creation, cross-user document reads, public-site XSS sinks, draft-project leakage on the public `/api/site`, media-upload DoS, RLS `with check (true)` gaps, `site_previews` retention, and body-size caps. Code comments are written in Franco-Egyptian Arabic throughout.

## License

Private company tool — all rights reserved. © WAHJ
