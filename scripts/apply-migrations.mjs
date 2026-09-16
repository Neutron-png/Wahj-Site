#!/usr/bin/env node
/**
 * Bey-apply el SQL migrations el fe supabase/migrations betarteeb asamy el files,
 * w bey-track el files el applied fel table `schema_migrations`.
 *
 * Usage: npm run db:migrate
 * Mehtageen DATABASE_URL (Postgres connection string) fel .env.local.
 *
 * Bedeel: estekhdem el Supabase CLI - `supabase db push` - be nafs el files.
 */
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { Client } from 'pg';
import { config } from 'dotenv';

config({ path: '.env.local' });
config();

const DATABASE_URL = process.env.DATABASE_URL;
if (!DATABASE_URL) {
  console.error('Missing DATABASE_URL in .env.local (Supabase → Project Settings → Database → Connection string → Session pooler).');
  process.exit(1);
}

const dir = join(process.cwd(), 'supabase', 'migrations');
const files = readdirSync(dir).filter((f) => f.endsWith('.sql')).sort();

const client = new Client({
  connectionString: DATABASE_URL,
  ssl: DATABASE_URL.includes('localhost') ? false : { rejectUnauthorized: false },
});

await client.connect();
await client.query(`create table if not exists schema_migrations (filename text primary key, applied_at timestamptz not null default now())`);

const { rows } = await client.query('select filename from schema_migrations');
const applied = new Set(rows.map((r) => r.filename));

let ran = 0;
for (const file of files) {
  if (applied.has(file)) {
    console.log(`= ${file} (already applied)`);
    continue;
  }
  const sql = readFileSync(join(dir, file), 'utf8');
  console.log(`→ applying ${file} ...`);
  try {
    await client.query('begin');
    await client.query(sql);
    await client.query('insert into schema_migrations (filename) values ($1)', [file]);
    await client.query('commit');
    ran += 1;
  } catch (err) {
    await client.query('rollback');
    console.error(`✗ ${file} failed:`, err.message);
    process.exit(1);
  }
}

console.log(`\nMigrations complete. ${ran} new file(s) applied.`);
await client.end();
