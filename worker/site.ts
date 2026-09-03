import { Hono } from 'hono';
import type { AppEnv } from './env';
import { errorBody } from './lib/errors';
import { renderSiteHtml, readPublishedContent, readPreviewContent } from './lib/site-serve';

/**
 * PUBLIC WEBSITE deployment entry point.
 *
 * This worker serves ONLY the public website:
 *   - the original WAHJ static site at / (with CMS content injected)
 *   - GET /api/site  (public, read-only content endpoint)
 *   - GET /preview/:id (draft preview, time-limited snapshot)
 *
 * It deliberately does NOT expose:
 *   - the React admin/portal application (explicitly denied below)
 *   - any /api/admin/*, /api/auth/* or authenticated endpoints
 *   - the Supabase service-role capabilities beyond reading site_content
 *
 * Deploy with: wrangler deploy -c wrangler.site.jsonc
 */
const app = new Hono<AppEnv>();

// ── security headers ──
app.use('*', async (c, next) => {
  await next();
  c.header('X-Content-Type-Options', 'nosniff');
  c.header('X-Frame-Options', 'SAMEORIGIN');
  c.header('Referrer-Policy', 'strict-origin-when-cross-origin');
  if (c.env.ENVIRONMENT === 'production') {
    c.header('Strict-Transport-Security', 'max-age=63072000; includeSubDomains; preload');
  }
  c.header(
    'Content-Security-Policy',
    [
      "default-src 'self'",
      "script-src 'self' 'unsafe-inline'",
      "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
      "font-src 'self' https://fonts.gstatic.com",
      "img-src 'self' data: https:",
      "media-src 'self' https:",
      "connect-src 'self'",
      "frame-ancestors 'none'",
      "base-uri 'self'",
      'upgrade-insecure-requests',
    ].join('; '),
  );
});

// ── EXPLICIT DENY: admin / portal / auth routes ──
// Defense-in-depth: even though the dist-site/ bundle doesn't contain the
// admin React SPA, we block these paths at the worker level so the SPA
// fallback can never accidentally serve a stale admin build.
const DENIED_PREFIXES = [
  '/admin', '/app/', '/app', '/login', '/setup', '/forgot-password',
  '/reset-password', '/dashboard', '/api/admin', '/api/auth',
  '/api/me', '/api/employees', '/api/projects', '/api/tasks',
  '/api/clients', '/api/attendance', '/api/leave', '/api/documents',
  '/api/calendar', '/api/notifications', '/api/announcements',
  '/api/departments', '/api/roles', '/api/audit-logs', '/api/settings',
  '/api/integrations', '/api/bootstrap', '/api/leave-types',
  '/api/attendance/today', '/api/leave-requests', '/api/document-folders',
];

app.on(['GET', 'POST', 'PUT', 'PATCH', 'DELETE'], '/api/*', async (c, next) => {
  // only /api/site is allowed on the public deployment
  if (c.req.path === '/api/site') return next();
  return c.json(errorBody('FORBIDDEN', 'Not available on the public deployment.'), 403);
});

for (const prefix of DENIED_PREFIXES) {
  if (prefix.startsWith('/api')) continue; // handled above
  app.all(prefix + '/*', (c) => c.json(errorBody('FORBIDDEN', 'Not available on the public deployment.'), 403));
  app.all(prefix, (c) => c.json(errorBody('FORBIDDEN', 'Not available on the public deployment.'), 403));
}

// ── public content endpoint ──
app.get('/api/site', async (c) => {
  const content = await readPublishedContent(c.env);
  c.header('Cache-Control', 'public, max-age=60');
  return c.json({ success: true, data: content });
});

// ── legacy path redirects into the hash router ──
for (const [path, hash] of Object.entries({
  '/work': '#/work',
  '/services': '#/services',
  '/about': '#/about',
  '/process': '#/process',
  '/contact': '#/contact',
  '/portfolio': '#/work',
  '/careers': '#/about',
  '/privacy': '#/about',
  '/terms': '#/about',
})) {
  app.get(path, (c) => c.redirect(`/${hash}`, 302));
}

// ── homepage ──
app.get('/', async (c) => {
  const html = await renderSiteHtml(c.env, new URL(c.req.url).origin);
  c.header('Cache-Control', 'no-cache');
  return c.html(html);
});
app.get('/site', (c) => c.redirect('/'));

// ── draft preview ──
app.get('/preview/:id', async (c) => {
  const draft = await readPreviewContent(c.env, c.req.param('id') ?? '');
  const html = await renderSiteHtml(c.env, new URL(c.req.url).origin, draft ?? undefined);
  c.header('Cache-Control', 'no-store');
  return c.html(html);
});

// ── static assets ──
app.all('*', (c) => c.env.ASSETS.fetch(c.req.raw));

// ── 404 fallback ──
app.notFound((c) => {
  if (c.req.path.startsWith('/api')) {
    return c.json(errorBody('NOT_FOUND', 'Unknown API endpoint.'), 404);
  }
  return c.env.ASSETS.fetch(c.req.raw);
});

export default app;
