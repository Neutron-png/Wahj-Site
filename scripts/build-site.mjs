#!/usr/bin/env node
/**
 * Builds the PUBLIC WEBSITE bundle (dist-site/):
 *   - the original WAHJ static site (public/site) + public-safe assets
 * No admin code, no React portal bundle, no auth surfaces.
 */
import { cpSync, mkdirSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const root = process.cwd();
const out = join(root, 'dist-site');
mkdirSync(out, { recursive: true });

// the original website bundle
cpSync(join(root, 'public', 'site'), join(out, 'site'), { recursive: true });

// public-safe assets shared with the site (favicon, robots, sitemap)
for (const f of ['favicon.svg', 'robots.txt', 'sitemap.xml']) {
  const src = join(root, 'public', f);
  if (existsSync(src)) cpSync(src, join(out, f));
}

// ensure the SPA fallback file exists (single-page-application handling needs
// an index.html at the root) — we point it at the site itself so unknown paths
// still render the website.
const siteIndex = readFileSync(join(out, 'site', 'index.html'), 'utf8');
writeFileSync(join(out, 'index.html'), siteIndex);

console.log('dist-site/ ready (public website bundle).');
