#!/usr/bin/env node
/**
 * Bey-biny bundle el website el PUBLIC (dist-site/):
 *   - el site el static el asli betaa3 WAHJ (public/site) + assets public-safe
 * Mafeesh code admin, mafeesh bundle lel React portal, mafeesh surfaces auth.
 */
import { cpSync, mkdirSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const root = process.cwd();
const out = join(root, 'dist-site');
mkdirSync(out, { recursive: true });

// bundle el website el asli
cpSync(join(root, 'public', 'site'), join(out, 'site'), { recursive: true });

// assets public-safe el mashroota m3a el site (favicon, robots, sitemap)
for (const f of ['favicon.svg', 'robots.txt', 'sitemap.xml']) {
  const src = join(root, 'public', f);
  if (existsSync(src)) cpSync(src, join(out, f));
}

// net2akkad en file el SPA fallback mawgood (el single-page-application
// mehtag index.html fel root) — benawwaro 3ala el site nafso 3ashan el paths
// el maghoola tefdall t-render el website.
const siteIndex = readFileSync(join(out, 'site', 'index.html'), 'utf8');
writeFileSync(join(out, 'index.html'), siteIndex);

console.log('dist-site/ ready (public website bundle).');
