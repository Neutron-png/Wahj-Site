# Architecture

## System overview

The platform is a single Cloudflare Worker deployment composed of:

1. **Static assets** — the built React SPA (`dist/`), served by Cloudflare's asset layer (`not_found_handling: single-page-application`).
2. **Worker API** — a Hono app mounted on `/api/*` via `run_worker_first`. It never serves HTML.

### Request lifecycle

```
Browser ──▶ Cloudflare edge
             │  /            → static asset (SPA shell)
             │  /api/health  → Worker (no auth)
             │  /api/*       → Worker: authMiddleware → route handler
                                  │
                                  ├─ verify Supabase JWT (supabase.auth.getUser)
                                  ├─ load profile (is_active check → 403 if disabled)
                                  ├─ load user_roles → permissions (super_admin ⇒ all)
                                  ├─ requirePermission(...) per route
                                  ├─ Zod-validate body/query
                                  ├─ service-role queries (explicitly authorized)
                                  └─ audit/activity/notification writes
```

### Why service-role queries + manual checks (instead of anon-key passthrough)

The Worker is the only client of the database. It uses the service-role key but **every** operation is gated by the in-process RBAC layer first. RLS remains enabled as defense-in-depth: even a Worker bug that forgets a permission check cannot widen what RLS allows beyond the calling user's identity (policies using `auth.uid()` still apply when we set the JWT; service-role intentionally bypasses them, which is why the Worker-side checks are the primary gate and are tested by `tests/api`).

### Data model (core tables)

- `profiles` — 1:1 with `auth.users`; `is_active` is the company kill-switch.
- `employees` — company record: code, title, department, manager, employment data, soft delete.
- `departments`, `roles`, `permissions`, `role_permissions`, `user_roles` — RBAC.
- `clients`, `client_contacts`, `client_notes` — CRM.
- `projects`, `project_members`, `tasks`, `task_comments` — delivery.
- `attendance`, `leave_types`, `leave_requests` — time.
- `document_folders`, `documents` + Storage bucket `documents` — files.
- `announcements`, `notifications` — communication.
- `calendar_events`, `google_calendar_connections` — calendar (internal vs google-sourced).
- `audit_logs`, `activity_logs`, `login_events` — observability/compliance.
- `company_settings` — singleton row of company configuration.

### RBAC decision flow

```
has_permission(user, perm)  ── SQL function (SECURITY DEFINER)
  ├─ super_admin role        ⇒ true
  └─ user_roles ⋈ role_permissions ⋈ permissions ⇒ true/false
```

The Worker mirrors this into a per-request `Set<string>`; RLS calls the SQL function directly. Both are seeded identically by migration 0002.

### Google Calendar integration

```
GET /api/integrations/google/authorize
  → builds PKCE pair, signs {uid, verifier, exp} with COOKIE_SECRET (HMAC)
  → 302 to accounts.google.com (scopes: calendar.events, calendar.readonly, userinfo.email)

GET /api/integrations/google/callback
  → verifies HMAC state + expiry, exchanges code (client secret server-side)
  → stores refresh+access tokens AES-256-GCM encrypted in google_calendar_connections
  → redirects to /app/integrations

POST /api/integrations/google/sync
  → refreshes access token if expired (rotating stored ciphertext)
  → pulls events ±window into calendar_events (source='google'), prunes deleted
```

Disconnect revokes the grant with Google and deletes stored tokens + imported events.

### Email

`worker/integrations/email.ts` defines an `EmailProvider` interface with a Resend implementation and a console transport. Templates: welcome, task assigned, leave requested/decided, announcement. Auth lifecycle email (verify/reset) is handled natively by Supabase Auth.

### Performance notes

- ~10 users by design; indexes cover every hot path (migration 0004).
- Pagination everywhere; React Query caches + invalidates precisely.
- SPA chunks split (vendor/supabase) for fast first paint; assets served from Cloudflare edge.
