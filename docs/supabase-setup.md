# Supabase Setup

## 1. Create the project

1. Go to https://supabase.com → **New project** (any region close to your company).
2. Save the database password somewhere safe.
3. When ready, collect from **Project Settings → API**:
   - `Project URL` → `SUPABASE_URL` / `VITE_SUPABASE_URL`
   - `anon` / `publishable` key → `VITE_SUPABASE_PUBLISHABLE_KEY`
   - `service_role` / `secret` key → `SUPABASE_SERVICE_ROLE_KEY` (**server-only**)

## 2. Apply migrations

Option A — script (uses the session pooler connection string):

```bash
# .env.local
DATABASE_URL=postgresql://postgres.<ref>:<password>@aws-0-<region>.pooler.supabase.com:5432/postgres
npm run db:migrate
```

Option B — Supabase CLI:

```bash
npm i -g supabase
supabase login
supabase link --project-ref <ref>
supabase db push
```

Migrations apply in order:

| File | Contents |
|---|---|
| `0001_initial_schema.sql` | core tables, enums, constraints, triggers |
| `0002_roles_permissions.sql` | RBAC tables + seeded roles/permissions + `has_permission()` helpers + leave types + settings row |
| `0003_rls.sql` | RLS on every table + policies + self-service guards |
| `0004_indexes.sql` | performance indexes |
| `0005_calendar.sql` | `calendar_events`, `google_calendar_connections` + RLS |
| `0006_audit.sql` | `audit_logs`, `activity_logs`, `login_events` (append-only for clients) |
| `0007_storage.sql` | private `documents` bucket + storage policies |
| `0008_auth_triggers.sql` | auto-create `profiles` row on signup, email-verification sync |

## 3. Auth configuration (dashboard)

**Authentication → Sign In / Providers → Email:**
- Production: enable **Confirm email**.
- Disable "Allow new users to sign up" if you prefer admin-only invites (the Worker invites users with `inviteUserByEmail`). If signup is disabled, use the bootstrap CLI to create the first admin.

**Authentication → URL Configuration:**
- Site URL: `https://wahj.studio` (or `http://localhost:5173` for dev)
- Redirect URLs:
  - `https://wahj.studio/**` (or your domain)
  - `http://localhost:5173/**` (dev only)

**SMTP (Authentication → Emails):** for production, configure custom SMTP or the built-in provider so verification/reset emails arrive from your domain.

**MFA (Authentication → Factors):** enable when ready; the schema already tracks enrollment.

## 4. Verify

```bash
npm run test:rls      # real RLS assertions against the DB
```

## 5. Storage

Migration 0007 creates the private `documents` bucket (25 MB limit, MIME allowlist). Files are uploaded by the Worker under `{user_id}/{uuid}-{name}` and read back via short-lived signed URLs after permission checks. Nothing in the bucket is public.
