# Security Model & Configuration

## Defense in depth

| Layer | Enforcement |
|---|---|
| 1. Worker API | JWT verification → account status → RBAC permission → resource-ownership checks → Zod validation |
| 2. Postgres RLS | Policies on every table; `is_active_user()` in every policy (disabled users see nothing) |
| 3. Storage | Private bucket + storage policies keyed on path owner / permission |
| 4. Frontend | Permission-aware routing (convenience only — never the security boundary) |

## Authentication

- Supabase Auth: email/password, JWTs (1 h access tokens, rotating refresh tokens).
- Password policy: minimum 12 characters enforced on change; complexity prompts in UI.
- Disable flow: `POST /api/employees/:id/disable` → `profiles.is_active=false` + Supabase `ban_duration` (revokes refresh tokens immediately) → RLS makes every query return empty. Records preserved.
- Session/device management: sign-in history from `login_events`; `POST /api/me/revoke-other-sessions` forces a global refresh-token revoke.
- Failed sign-ins recorded (email + IP + UA) and surfaced in Security page + admin logs.

## Authorization

- Roles/permissions/assignments live in the DB; Super Admin bypasses only through explicit server logic.
- Sensitive invariants (DB triggers, migration 0003):
  - Users cannot deactivate themselves or change their own email.
  - Leave reviewers cannot approve their own request; only `pending` requests transition.
  - `audit_logs`/`login_events` have no client DML grants; `user_roles`/`roles`/`permissions`/`role_permissions` have no client write grants.
- IDOR: `requireEmployeeAccess` validates manager/department-head relationships before returning any employee record; document access re-validates audience rules per request; project/task access resolves through membership.

## Input & output

- Zod validation on 100% of bodies and query strings; filenames sanitized; upload MIME allowlist + 25 MB cap matching DB constraints.
- Errors: `{ success: false, error: { code, message } }`. Stack traces and SQL details are logged server-side only (`console.error` → Cloudflare logs).
- Audit `before/after` snapshots redact keys matching `password|token|secret|authorization|cookie`.

## Transport & headers

- HTTPS enforced (Cloudflare Full-strict); HSTS in production.
- `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy` locked down.
- CORS: explicit allowlist from `ALLOWED_ORIGINS` — never `*`, credentials allowed only for allowlisted origins.
- SPA served from Cloudflare assets; worker-first for `/api/*` prevents asset-shadowing of API routes.

## OAuth (Google)

- Authorization-code flow + PKCE (S256); state is HMAC-signed (`COOKIE_SECRET`) with a 10-minute expiry and carries only `{uid, verifier, exp}`.
- Client secret used exclusively in the Worker; tokens stored AES-256-GCM encrypted (`TOKEN_ENCRYPTION_KEY`); access tokens refreshed server-side; disconnect revokes at Google.
- Scopes limited to Calendar + userinfo.email.

## Automated checks

```bash
npm run security:check   # secret scan + dangerous patterns + npm audit
npm run test:api         # live authz/IDOR assertions against the running API
npm run test:rls         # live DB-level RLS assertions
```

Self-audit performed (see README checklist): IDOR, BOLA, broken access control, missing RLS, exposed secrets, SQLi (all queries parameterized via supabase-js), XSS (no `dangerouslySetInnerHTML`; React escaping), CSRF (Bearer-token auth, no ambient cookies for API), open redirects (redirect targets are constants), mass assignment (explicit field maps), weak sessions (rotating refresh tokens + revoke endpoints).

## Reporting

Found an issue? Email security@wahj.studio. Please do not test against production data.

## Hardening status (security-grade checklist)

| Control | Status |
|---|---|
| RBAC (database-backed) + RLS on every table | ✅ |
| Audit logs (append-only) + login events | ✅ |
| MFA (TOTP) **enforced** for super_admin / ceo / hr_manager / finance_manager — the worker refuses AAL1 tokens (403 MFA_REQUIRED) | ✅ |
| Content-Security-Policy on admin + public workers | ✅ |
| Rate limiting (login, password change, revoke sessions, bootstrap, media) | ✅ in-app · add Cloudflare WAF rules for edge-global coverage |
| Password policy 12+ chars — enforced in app, scripts, and change-password | ✅ app · ⚠ set minimum length in Supabase Auth settings too |
| Leaked-password protection + Turnstile CAPTCHA | ⚠ enable in Supabase Auth settings |
| Dependabot (npm + github-actions) | ✅ |
| Nightly automated backup (GitHub Actions, 30-day artifacts) | ✅ — add R2 push for long retention |
| Deployment separation (public worker hard-denies the admin surface) | ✅ |
| Service-role key exposure | ✅ server-only — **rotate any key that was ever pasted in chat** |

### Key rotation procedure
1. Supabase → API Keys → create a **new secret key**.
2. Update `.env.local` + `.dev.vars`, then `npx wrangler secret put SUPABASE_SERVICE_ROLE_KEY` and the same with `-c wrangler.site.jsonc`.
3. Verify sign-in + CMS publish work, then **delete the old key**.

### Cloudflare WAF (edge-global rate limiting)
Dashboard → wahj-platform → Security → WAF → Rate limiting rules:
- `(http.request.uri.path contains "/api/auth")` → 20 req/min per IP
- `(http.request.uri.path contains "/api/admin")` → 60 req/min per IP
