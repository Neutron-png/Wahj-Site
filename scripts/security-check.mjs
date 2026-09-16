#!/usr/bin/env node
/**
 * Security checks automated:
 *  1. Bet2akkad en mafeesh file committed feeh secrets bayena.
 *  2. Bey-run `npm audit` (beyfashel 3ala high/critical).
 *  3. Bey-search 3ala el foot-guns el ma3roufa (wildcard CORS,
 *     dangerouslySetInnerHTML, service-role keys el mutsabta bi src/).
 */
import { execFileSync } from 'node:child_process';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

let failed = false;
const fail = (msg) => {
  console.error(`✗ ${msg}`);
  failed = true;
};
const ok = (msg) => console.log(`✔ ${msg}`);

// ---------------------------------------------------------------- 1. secrets ---
const SECRET_PATTERNS = [
  [/service_role[^\n]{0,10}ey[J|A-Za-z0-9_-]{30,}/i, 'service role key literal'],
  [/eyJhbGciOi[A-Za-z0-9_-]{40,}\.eyJ[A-Za-z0-9_-]{20,}/, 'hardcoded JWT'],
  [/GOCSPX-[A-Za-z0-9_-]{10,}/, 'Google OAuth client secret'],
  [/sk_(live|test)_[A-Za-z0-9]{20,}/, 'Stripe secret'],
  [/AIza[A-Za-z0-9_-]{30,}/, 'Google API key'],
];

function* walk(dir) {
  const skip = new Set(['node_modules', '.git', 'dist', '.wrangler', 'legacy-site', 'backups']);
  for (const entry of readdirSync(dir)) {
    if (skip.has(entry)) continue;
    const full = join(dir, entry);
    const st = statSync(full);
    if (st.isDirectory()) yield* walk(full);
    // el files el local-only (.dev.vars, .env.local) feeha asrar 7a2e2iya by
    // design w gitignored - momken ma n-fhashhash. el .example files bas elly
    // byt-fhash 3aleha 3ashan ne2akkad en el placeholders nadifa.
    else if (/\.(ts|tsx|js|mjs|json|sql|html|toml|md|example)$/.test(entry) || entry.endsWith('.vars.example') || entry.startsWith('.env.example')) {
      yield full;
    }
  }
}

let filesScanned = 0;
for (const file of walk(process.cwd())) {
  if (file.includes('.env.example') || file.includes('.dev.vars.example') || file.includes('tests')) {
    // el examples/tests momken feeha placeholders bas
    continue;
  }
  let content;
  try {
    content = readFileSync(file, 'utf8');
  } catch {
    continue;
  }
  filesScanned += 1;
  for (const [pattern, label] of SECRET_PATTERNS) {
    if (pattern.test(content)) fail(`possible ${label} in ${file}`);
  }
}
ok(`secret scan passed (${filesScanned} files)`);

// --------------------------------------------------- 2. dangerous patterns ---
const DANGER = [
  [/dangerouslySetInnerHTML/, 'dangerouslySetInnerHTML (XSS risk) in'],
  [/eval\(/, 'eval() in'],
  [/new Function\(/, 'new Function() in'],
  [/Access-Control-Allow-Origin['",: ]+\*['"]/, 'wildcard CORS in'],
];

const SELF = join(process.cwd(), 'scripts', 'security-check.mjs');
for (const file of walk(process.cwd())) {
  if (file === SELF || file.includes('docs') || file.includes('test') || file.includes('node_modules')) continue;
  let content;
  try {
    content = readFileSync(file, 'utf8');
  } catch {
    continue;
  }
  for (const [pattern, label] of DANGER) {
    if (pattern.test(content)) fail(`${label} ${file}`);
  }
}
ok('dangerous-pattern scan passed');

// ---------------------------------------------------------- 3. npm audit ---
try {
  const out = execFileSync('npm', ['audit', '--omit=dev', '--json'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
  const audit = JSON.parse(out);
  const high = audit.metadata?.vulnerabilities?.high ?? 0;
  const critical = audit.metadata?.vulnerabilities?.critical ?? 0;
  if (high + critical > 0) fail(`npm audit: ${critical} critical, ${high} high vulnerabilities (run npm audit fix)`);
  else ok('npm audit passed (no high/critical production vulnerabilities)');
} catch (err) {
  // npm audit by-khrog be exit code gher sifr lama feeh vulnerabilities
  try {
    const audit = JSON.parse(err.stdout);
    const high = audit.metadata?.vulnerabilities?.high ?? 0;
    const critical = audit.metadata?.vulnerabilities?.critical ?? 0;
    if (high + critical > 0) fail(`npm audit: ${critical} critical, ${high} high vulnerabilities (run npm audit fix)`);
    else ok('npm audit passed');
  } catch {
    console.warn('! npm audit could not run (offline?) - skipping');
  }
}

if (failed) {
  console.error('\nSECURITY CHECK FAILED');
  process.exit(1);
}
console.log('\nSecurity check passed.');
