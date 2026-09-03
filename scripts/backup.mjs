#!/usr/bin/env node
/**
 * Database + storage backup export.
 *
 * Creates a timestamped backup under ./backups/:
 *  - via Supabase CLI if available (`supabase db dump`) - preferred
 *  - otherwise writes a JSON export of all tables through the service key
 *
 * Usage:
 *   node scripts/backup.mjs            # full backup
 *   node scripts/backup.mjs --json     # force JSON export
 */
import { mkdirSync, writeFileSync, existsSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { createClient } from '@supabase/supabase-js';
import { config } from 'dotenv';

config({ path: '.env.local' });
config();

const SUPABASE_URL = process.env.SUPABASE_URL;
const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!SUPABASE_URL || !SERVICE_KEY) {
  console.error('Missing SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY in .env.local');
  process.exit(1);
}

const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
const dir = join(process.cwd(), 'backups');
mkdirSync(dir, { recursive: true });

// Preferred: supabase CLI dump (requires `supabase login` + project link)
if (!process.argv.includes('--json')) {
  try {
    const out = join(dir, `wahj-db-${stamp}.sql`);
    execFileSync('supabase', ['db', 'dump', '-f', out, '--data-only', '--use-copy', '--dry-run'], { stdio: 'ignore' });
    execFileSync('supabase', ['db', 'dump', '-f', out, '--data-only', '--use-copy']);
    console.log(`✔ SQL dump written: ${out}`);
    console.log('Storage bucket: use `supabase storage cp` or download the bucket via the dashboard for file backups.');
    process.exit(0);
  } catch {
    console.log('supabase CLI not available/linked - falling back to JSON export.');
  }
}

const TABLES = [
  'profiles', 'departments', 'employees', 'clients', 'client_contacts', 'client_notes',
  'projects', 'project_members', 'tasks', 'task_comments', 'attendance',
  'leave_types', 'leave_requests', 'document_folders', 'documents',
  'announcements', 'notifications', 'calendar_events', 'company_settings',
  'roles', 'permissions', 'role_permissions', 'user_roles',
  'audit_logs', 'activity_logs', 'login_events',
];

const db = createClient(SUPABASE_URL, SERVICE_KEY, { auth: { persistSession: false } });
const dump = { exportedAt: new Date().toISOString(), tables: {} };
for (const table of TABLES) {
  const { data, error } = await db.from(table).select('*').limit(1_000_000);
  if (error) {
    console.error(`✗ ${table}: ${error.message}`);
    continue;
  }
  dump.tables[table] = data;
  console.log(`  ${table}: ${data?.length ?? 0} rows`);
}

const out = join(dir, `wahj-json-${stamp}.json`);
writeFileSync(out, JSON.stringify(dump, null, 1));
console.log(`\n✔ JSON export written: ${out}`);
if (!existsSync(join(process.cwd(), 'backups'))) console.warn('! backups directory missing');
console.log('\nRetention recommendation: keep 30 daily, 12 monthly, 7 yearly copies in off-site storage.');
console.log('Restore procedure: see docs/backup.md');
