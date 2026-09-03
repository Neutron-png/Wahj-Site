# Backup & Disaster Recovery

## What to back up

1. **Postgres data** — all company tables (people, projects, clients, time, documents metadata, audit logs).
2. **Storage bucket `documents`** — the actual files.
3. **Configuration** — Supabase auth settings, Cloudflare worker config, and your secrets are *not* in Git by design: store them in a password manager.

## Manual backup

```bash
npm run backup
```

Prefers `supabase db dump` (full SQL, requires `supabase login` + `supabase link`); falls back to a JSON export of every table through the service key. Output goes to `./backups/` (git-ignored).

Storage files: dashboard → Storage → `documents` → download, or scripted via `supabase storage cp`.

## Automated backups (recommended)

Example GitHub Action (nightly, uploads to S3/R2):

```yaml
name: backup
on:
  schedule: [{ cron: "0 2 * * *" }]
jobs:
  backup:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with: { node-version: 20, cache: npm }
      - run: npm ci
      - run: node scripts/backup.mjs
        env:
          SUPABASE_URL: ${{ secrets.SUPABASE_URL }}
          SUPABASE_SERVICE_ROLE_KEY: ${{ secrets.SUPABASE_SERVICE_ROLE_KEY }}
      - run: aws s3 cp backups/ s3://wahj-backups/ --recursive   # or wrangler r2 object put
        env:
          AWS_ACCESS_KEY_ID: ${{ secrets.AWS_KEY }}
          AWS_SECRET_ACCESS_KEY: ${{ secrets.AWS_SECRET }}
```

## Retention recommendation

- 30 daily, 12 monthly, 7 yearly copies.
- Keep at least one copy **off-site** and one **immutable/locked** (R2 object lock or S3 Object Lock) against ransomware/admin error.
- Test a restore quarterly.

## Restore procedure

1. Provision/reuse a Supabase project; apply migrations to an empty DB:
   ```bash
   DATABASE_URL=... npm run db:migrate
   ```
2. Restore data:
   - SQL dump: `psql "$DATABASE_URL" -f backups/wahj-db-<stamp>.sql`
   - JSON export: `node scripts/restore-json.mjs backups/wahj-json-<stamp>.json` (inserts table-by-table in FK-safe order; see scripts/ folder)
3. Re-upload `documents` bucket files preserving the `storage_path` values from the `documents` table.
4. Reconfigure Auth (SMTP, redirect URLs) and Cloudflare secrets; verify with `npm run test:rls` and a manual login.

## RPO / RTO target

- RPO: ≤ 24 h with nightly backups (≤ 5 min with Supabase PITR add-on enabled).
- RTO: ≤ 2 h (project + migrations + restore + DNS check).
