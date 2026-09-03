import type { Env } from '../env';
import { serviceClient } from './supabase';

/**
 * Shared public-website serving logic.
 *
 * Used by:
 *  - worker/site.ts   (public deployment - the ONLY thing it serves)
 *  - worker/index.ts  (admin deployment - only when DEPLOYMENT_ROLE is 'all',
 *                      i.e. local development, so / still shows the website)
 *
 * The original WAHJ static site lives at /site/* in the asset bundle. Public
 * document paths serve it with the published site_content injected before
 * app.js runs — the site renders database content while its source stays
 * untouched. `?preview=<id>` serves a stored draft snapshot instead.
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
const CONTENT_TTL = 5_000; // serving staleness ceiling after a publish

/** Called by the admin API after any site_content write so the change is
 *  visible immediately (same isolate). Cross-isolate staleness ≤ CONTENT_TTL. */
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

/** Draft projects (status: 'Draft') are never injected into the public site. */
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
  // The site's data.js exposes UPPERCASE keys (PROJECTS, SERVICES, …) and app.js
  // destructures them at boot — so the CMS content (lowercase keys) must be
  // mapped onto the uppercase keys BEFORE app.js executes.
  const inject = `<script>window.CMS_CONTENT=${JSON.stringify(content).replace(/</g, '\\u003c')};
(function(){if(!window.CMS_CONTENT||!window.WAHJ_DATA)return;
var M={company:'COMPANY',services:'SERVICES',capabilities:'CAPABILITIES',nav:'NAV',mega:'MEGA',clients:'CLIENTS',projects:'PROJECTS',categories:'CATEGORIES',process:'PROCESS',team:'TEAM',testimonials:'TESTIMONIALS'};
Object.keys(M).forEach(function(k){if(window.CMS_CONTENT[k]!==undefined)window.WAHJ_DATA[M[k]]=window.CMS_CONTENT[k];});
})();</script>`;
  if (html.includes('<!--CMS_INJECT-->')) html = html.replace('<!--CMS_INJECT-->', inject);
  else html = html.replace('<script src="/site/visuals.js">', `${inject}<script src="/site/visuals.js">`);
  return html;
}
