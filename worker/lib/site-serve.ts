import type { Env } from '../env';
import { serviceClient } from './supabase';

/**
 * El serving logic el moshtarak beta3et el public-website.
 *
 * By-esto3mlo:
 *  - worker/site.ts   (public deployment - el 7aga el wa7eeda el by-serve-ha)
 *  - worker/index.ts  (admin deployment - bas lamma DEPLOYMENT_ROLE tkoon 'all',
 *                      ya3ni local development, 3ashan / yefdol by-weray el website)
 *
 * El static site el asly bet3 WAHJ 3ayesh 3and /site/* gowa el asset bundle. El
 * public document paths by-serve-o bel site_content el published injected 3abel
 * ma app.js y-run — el site by-render el content beta3 el database w el source
 * beta3to byefdol 3ala ma howa. `?preview=<id>` by-serve el draft snapshot
 * el stored badal keda.
 */

const SITE_REDIRECTS: Record<string, string> = {
  '/work': '#/work',
  '/services': '#/services',
  '/about': '#/about',
  '/process': '#/process',
  '/contact': '#/contact',
  '/portfolio': '#/work',
  '/careers': '#/about',
  '/privacy': '#/about',
  '/terms': '#/about',
};

export function siteRedirect(path: string): string | null {
  return SITE_REDIRECTS[path] ?? null;
}

// ---------------------------------------------------------------- content ---
let contentCache: { data: Record<string, unknown>; expires: number } | null = null;
let failureBackoffUntil = 0;
const CONTENT_TTL = 5_000; // staleness ceiling ba3d el publish 3ashan el serving

/** By-call-ha el admin API ba3d ay write 3ala site_content 3ashan el taghyeer
 *  yeban foran (nafs el isolate). El staleness 3abra el isolates ≤ CONTENT_TTL. */
export function invalidateContentCache(): void {
  contentCache = null;
  failureBackoffUntil = 0;
}

export async function readPublishedContent(env: Env): Promise<Record<string, unknown>> {
  const now = Date.now();
  if (contentCache && contentCache.expires > now) return contentCache.data;
  if (now < failureBackoffUntil) return contentCache?.data ?? {};
  const { data, error } = await serviceClient(env).from('site_content').select('key, value');
  if (error) {
    console.error('[site:db-unreachable]', error.message);
    failureBackoffUntil = now + 60_000;
    return contentCache?.data ?? {};
  }
  const content = Object.fromEntries((data ?? []).map((r) => [r.key, r.value]));
  contentCache = { data: content, expires: now + CONTENT_TTL };
  failureBackoffUntil = 0;
  return content;
}

/** El draft projects (status: 'Draft') 3atan ma yet-injecto gowa el public site. */
export function filterPublished(content: Record<string, unknown>): Record<string, unknown> {
  if (!Array.isArray(content.projects)) return content;
  return {
    ...content,
    projects: (content.projects as unknown[]).filter(
      (p) => (p as { status?: string }).status !== 'Draft',
    ),
  };
}

export async function readPreviewContent(env: Env, previewId: string): Promise<Record<string, unknown> | null> {
  if (!/^[0-9a-f-]{36}$/i.test(previewId)) return null;
  const { data, error } = await serviceClient(env)
    .from('site_previews')
    .select('content, expires_at')
    .eq('id', previewId)
    .maybeSingle();
  if (error || !data) return null;
  const row = data as unknown as { content: Record<string, unknown>; expires_at: string };
  if (new Date(row.expires_at).getTime() < Date.now()) return null;
  return row.content;
}

// --------------------------------------------------------------- rendering ---
export async function renderSiteHtml(env: Env, origin: string, contentOverride?: Record<string, unknown>): Promise<string> {
  const asset = await env.ASSETS.fetch(new URL('/site/', origin).toString());
  let html = await asset.text();
  if (!html.includes('loader') || html.length < 20000) {
    const direct = await env.ASSETS.fetch(new URL('/site/index.html', origin).toString(), { redirect: 'manual' });
    if (direct.status === 200) html = await direct.text();
  }
  let content: Record<string, unknown>;
  try {
    content = contentOverride ?? filterPublished(await readPublishedContent(env));
  } catch (err) {
    console.error('[site:inject-failed]', err);
    content = {};
  }
  // El data.js beta3et el site bt3ardel UPPERCASE keys (PROJECTS, SERVICES, …) w app.js
  // by-destructure-hom 3and el boot — fa el CMS content (lowercase keys) lazem
  // yet-map 3ala el uppercase keys 3ABEL ma app.js y-execute.
  const inject = `<script>window.CMS_CONTENT=${JSON.stringify(content).replace(/</g, '\\u003c')};
(function(){if(!window.CMS_CONTENT||!window.WAHJ_DATA)return;
var M={company:'COMPANY',services:'SERVICES',capabilities:'CAPABILITIES',nav:'NAV',mega:'MEGA',clients:'CLIENTS',projects:'PROJECTS',categories:'CATEGORIES',process:'PROCESS',team:'TEAM',testimonials:'TESTIMONIALS'};
Object.keys(M).forEach(function(k){if(window.CMS_CONTENT[k]!==undefined)window.WAHJ_DATA[M[k]]=window.CMS_CONTENT[k];});
})();</script>`;
  // el function replacer 3amad: string replacement by-interpret el $& / $' el
  // gowa el CMS JSON — el function replacer by-inject el string verbatim
  if (html.includes('<!--CMS_INJECT-->')) html = html.replace('<!--CMS_INJECT-->', () => inject);
  else html = html.replace('<script src="/site/visuals.js">', () => `${inject}<script src="/site/visuals.js">`);
  return html;
}
