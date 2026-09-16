#!/usr/bin/env node
/**
 * Bootstrap lel admin el awal (taree2 el offline/CLI).
 *
 * Usage:
 *   node scripts/bootstrap-admin.mjs you@wahj.studio [--password "S3cure..."]
 *
 * Mehtageen SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY fel .env.local (server-side
 * bas - key el service lazem omran matewselsh lel browser).
 *
 * Behavior:
 *  - Beye3mel el user law mafeesh (email confirmed) aw bey-esta3melo el mawgood.
 *  - Beye3ty el role `super_admin`.
 *  - Bey-segel audit + activity entry.
 *  - Bey-ard yeshghal law feeh super admin mawgood ba2 (fail closed).
 */
import { createClient } from '@supabase/supabase-js';
import { config } from 'dotenv';
import { randomBytes } from 'node:crypto';

config({ path: '.env.local' });
config();

const SUPABASE_URL = process.env.SUPABASE_URL;
const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!SUPABASE_URL || !SERVICE_KEY) {
  console.error('Missing SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY. Add them to .env.local (never commit it).');
  process.exit(1);
}

const email = process.argv[2];
if (!email || !email.includes('@')) {
  console.error('Usage: node scripts/bootstrap-admin.mjs <admin-email> [--password "<min-12-chars>"]');
  process.exit(1);
}
const passwordArgIdx = process.argv.indexOf('--password');
const password = passwordArgIdx > -1 ? process.argv[passwordArgIdx + 1] : null;
const PW_MIN = 12;
if (password && password.length < PW_MIN) {
  console.error(`Password must be at least ${PW_MIN} characters.`);
  process.exit(1);
}

const db = createClient(SUPABASE_URL, SERVICE_KEY, { auth: { persistSession: false, autoRefreshToken: false } });

const { count: superCount } = await db
  .from('user_roles')
  .select('user_id', { count: 'exact', head: true })
  .eq('roles.key', 'super_admin');

if ((superCount ?? 0) > 0) {
  console.error(`Refusing: ${superCount} super admin(s) already exist. Use the Roles UI for further grants.`);
  process.exit(1);
}

const { data: role, error: roleErr } = await db.from('roles').select('id').eq('key', 'super_admin').single();
if (roleErr || !role) {
  console.error('super_admin role missing - did you run migrations? (npm run db:migrate)');
  process.exit(1);
}

// dawwar 3ala el user aw e3melo
let userId;
const { data: listData } = await db.auth.admin.listUsers({ perPage: 1000 });
const existing = listData?.users?.find((u) => u.email?.toLowerCase() === email.toLowerCase());
if (existing) {
  userId = existing.id;
  console.log(`Found existing user: ${email}`);
  if (password) {
    const { error } = await db.auth.admin.updateUserById(userId, { password });
    if (error) {
      console.error('Could not set password:', error.message);
      process.exit(1);
    }
    console.log('Password updated.');
  }
} else {
  const finalPassword = password ?? randomBytes(18).toString('base64url');
  const { data: created, error } = await db.auth.admin.createUser({
    email,
    password: finalPassword,
    email_confirm: true,
    user_metadata: { full_name: email.split('@')[0] },
  });
  if (error) {
    console.error('Could not create user:', error.message);
    process.exit(1);
  }
  userId = created.user.id;
  console.log(`Created user: ${email}`);
  if (!password) console.log(`Temporary password: ${finalPassword}\n(Change it after first sign-in.)`);
}

const { error: grantErr } = await db.from('user_roles').insert({ user_id: userId, role_id: role.id });
if (grantErr && grantErr.code !== '23505') {
  console.error('Could not grant role:', grantErr.message);
  process.exit(1);
}

await db.from('audit_logs').insert({
  actor_id: userId,
  actor_email: email,
  action: 'bootstrap.super_admin_granted',
  entity: 'profile',
  entity_id: userId,
  after: { role: 'super_admin', via: 'cli' },
});
await db.from('activity_logs').insert({
  actor_id: userId,
  action: 'bootstrap.super_admin_granted',
  entity: 'profile',
  entity_id: userId,
});

console.log(`\nDone. ${email} is now a Super Admin.`);
console.log('The /setup claim flow and this script are now permanently inert for new grants.');
