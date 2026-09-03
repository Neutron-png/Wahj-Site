# Local Development

## Prerequisites

- Node.js 20+ (tested on 24)
- A Supabase project (free tier is sufficient)
- Optional: Supabase CLI for `db push` and storage ops

## Setup

```bash
npm install
cp .env.example .env.local      # browser + CLI config (Supabase URL/keys, DATABASE_URL)
cp .dev.vars.example .dev.vars  # worker secrets (service key, Google, crypto keys)
```

Generate crypto keys:

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"
```

Apply migrations and (optionally) seed:

```bash
npm run db:migrate
npm run db:seed        # DEVELOPMENT ONLY - demo users/projects
npm run bootstrap:admin admin@company.local --password "ChangeMe-2026!"
```

## Run

```bash
npm run dev            # worker :8787 + vite :5173 (vite proxies /api)
```

- Public site: http://localhost:5173
- Login: http://localhost:5173/login (seed: admin@company.local / ChangeMe-2026!)

The Worker reloads on change (wrangler dev); Vite hot-reloads the UI.

## Quality gates

```bash
npm run typecheck
npm run lint
npm run test            # unit
npm run test:api        # needs worker running
npm run test:rls        # needs DATABASE_URL
npm run security:check
```

## Notes

- The Vite proxy forwards `/api/*` to the Worker, so the frontend code is identical in dev and production (`VITE_API_URL` stays empty in both).
- Emails: without `RESEND_API_KEY`, emails are logged to the worker console (`[email:console]`).
- Google Calendar locally: use redirect URI `http://127.0.0.1:8787/api/integrations/google/callback` (localhost works for authorized redirect URIs too, but 127.0.0.1 avoids Google's loopback nuance).
- Never commit `.env.local` / `.dev.vars` — both are git-ignored and checked by `npm run security:check`.
