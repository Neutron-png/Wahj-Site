import { Hono } from 'hono';
import { z } from 'zod';
import type { AppEnv } from './env';
import { handleApiError, errorBody, success, Errors } from './lib/errors';
import { serviceClient } from './lib/supabase';
import { runMeetingReminders } from './lib/reminders';
import { renderSiteHtml, readPublishedContent, filterPublished } from './lib/site-serve';
import { parseBody } from './lib/validate';
import { audit as auditLog } from './lib/audit';
import { authMiddleware } from './middleware/auth';

import site from './routes/site';
import profile from './routes/profile';
import bootstrap from './routes/bootstrap';
import dashboard from './routes/dashboard';
import employees from './routes/employees';
import departments from './routes/departments';
import roles from './routes/roles';
import projects from './routes/projects';
import tasks from './routes/tasks';
import clients from './routes/clients';
import attendance from './routes/attendance';
import leave from './routes/leave';
import documents from './routes/documents';
import announcements from './routes/announcements';
import notifications from './routes/notifications';
import calendar from './routes/calendar';
import integrations from './routes/integrations';
import settings from './routes/settings';
import audit from './routes/audit';

const app = new Hono<AppEnv>();

// ---------------------------------------------------------- security headers ---
// Applied to every response (API + SPA assets).
app.use('*', async (c, next) => {
  await next();
  c.header('X-Content-Type-Options', 'nosniff');
  c.header('X-Frame-Options', 'DENY');
  c.header('Referrer-Policy', 'strict-origin-when-cross-origin');
  c.header('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  if (c.env.ENVIRONMENT === 'production') {
    c.header('Strict-Transport-Security', 'max-age=63072000; includeSubDomains; preload');
  }
  // Content-Security-Policy — built from the deployment's own Supabase origin.
  const sbx = (() => {
    try {
      return new URL(c.env.SUPABASE_URL).origin;
    } catch {
      return 'https://supabase.co';
    }
  })();
  c.header(
    'Content-Security-Policy',
    [
      "default-src 'self'",
      "script-src 'self'",
      "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
      "font-src 'self' https://fonts.gstatic.com",
      "img-src 'self' data: blob: https:",
      "media-src 'self' https:",
      `connect-src 'self' ${sbx} wss://${sbx.replace('https://', '')}`,
      "frame-ancestors 'none'",
      "base-uri 'self'",
      "form-action 'self'",
      'upgrade-insecure-requests',
    ].join('; '),
  );
});

// -------------------------------------------------------------- explicit CORS ---
app.use('/api/*', async (c, next) => {
  const origin = c.req.header('Origin');
  const allowed = (c.env.ALLOWED_ORIGINS ?? '').split(',').map((s) => s.trim()).filter(Boolean);
  if (origin && allowed.includes(origin)) {
    c.header('Access-Control-Allow-Origin', origin);
    c.header('Vary', 'Origin');
    c.header('Access-Control-Allow-Credentials', 'true');
    c.header('Access-Control-Allow-Methods', 'GET,POST,PATCH,PUT,DELETE,OPTIONS');
    c.header('Access-Control-Allow-Headers', 'Authorization, Content-Type');
    c.header('Access-Control-Max-Age', '86400');
  }
  if (c.req.method === 'OPTIONS') return c.body(null, 204);
  await next();
});

// ----------------------------------------------------------- public endpoints ---
// Registered BEFORE the route mounts so module-wide auth middleware never
// applies to them.
app.get('/api/health', (c) => c.json({ ok: true, env: c.env.ENVIRONMENT }));
app.get('/api/site', async (c) => {
  const content = filterPublished(await readPublishedContent(c.env));
  c.header('Cache-Control', 'public, max-age=60');
  return c.json({ success: true, data: content });
});
app.get('/api/site-url', (c) => c.json({ success: true, data: { siteUrl: c.env.SITE_URL ?? c.env.APP_URL } }));

// ------------------------------------------------------------ route mounting ---
// NOTE: route modules define their paths WITH the /api prefix (e.g. '/api/me'),
// so they are mounted at '/' — mounting them at '/api' would double the prefix.
// site must be mounted first: it registers the public, unauthenticated
// GET /api/site before any module-wide auth middleware.
app.route('/', site);
// integrations first: its Google OAuth callback is a public endpoint reached by
// browser redirect (no Authorization header), so it must be registered before
// any module-wide `use('/api/*', authMiddleware)` guard. The module itself
// enforces auth per-route.
app.route('/', integrations);
app.route('/', profile);
app.route('/', bootstrap);
app.route('/', dashboard);
app.route('/', employees);
app.route('/', departments);
app.route('/', roles);
app.route('/', projects);
app.route('/', tasks);
app.route('/', clients);
app.route('/', attendance);
app.route('/', leave);
app.route('/', documents);
app.route('/', announcements);
app.route('/', notifications);
app.route('/', calendar);
app.route('/', settings);
app.route('/', audit);

// ------------------------------------------------------ CMS: site media library ---
// Files for the public website live in the public `site-media` bucket so the
// site can reference stable public URLs. Managed with site.manage permission.
app.get('/api/admin/media', authMiddleware, async (c) => {
  const auth = c.get('auth');
  if (!auth.permissions.has('site.manage')) throw Errors.forbidden();
  const db = serviceClient(c.env);
  const { data, error } = await db.storage.from('site-media').list('', { limit: 500, sortBy: { column: 'created_at', order: 'desc' } });
  if (error) throw Errors.internal();
  const items = (data ?? [])
    .filter((f) => f.name !== '.emptyFolderPlaceholder')
    .map((f) => ({
      name: f.name,
      size: f.metadata?.size ?? 0,
      mimeType: f.metadata?.mimetype ?? '',
      url: db.storage.from('site-media').getPublicUrl(f.name).data.publicUrl,
    }));
  return success(c, items);
});

app.post('/api/admin/media/upload', authMiddleware, async (c) => {
  const auth = c.get('auth');
  if (!auth.permissions.has('site.manage')) throw Errors.forbidden();
  const body = await parseBody(
    c,
    z.object({
      name: z.string().min(1).max(180),
      mimeType: z.string().regex(/^(image|video)\//),
      sizeBytes: z.number().int().min(1).max(100 * 1024 * 1024),
      dataBase64: z.string().min(1).max(140 * 1024 * 1024),
    }),
  );
  const safeName = body.name.replace(/[\\/]/g, '').trim();
  const bytes = Uint8Array.from(atob(body.dataBase64), (ch) => ch.charCodeAt(0));
  const db = serviceClient(c.env);
  const path = `${crypto.randomUUID()}-${safeName}`;
  const { error } = await db.storage.from('site-media').upload(path, bytes, { contentType: body.mimeType, upsert: false });
  if (error) throw Errors.conflict('Upload failed: ' + error.message);
  const url = db.storage.from('site-media').getPublicUrl(path).data.publicUrl;
  await auditLog(db, auth, 'media.upload', 'site_media', path, null, { name: safeName, size: bytes.byteLength });
  return success(c, { path, url, name: safeName }, 201);
});

app.delete('/api/admin/media/:name', authMiddleware, async (c) => {
  const auth = c.get('auth');
  if (!auth.permissions.has('site.manage')) throw Errors.forbidden();
  const name = c.req.param('name') ?? '';
  const db = serviceClient(c.env);
  const { error } = await db.storage.from('site-media').remove([decodeURIComponent(name)]);
  if (error) throw Errors.internal('Delete failed.');
  await auditLog(db, auth, 'media.delete', 'site_media', String(name), null, null);
  return success(c, { deleted: true });
});

// ------------------------------------------------------ CMS: draft preview ---
// Stores a draft snapshot (site_previews) and returns a public-site URL that
// renders it — works across the public/admin domain separation.
app.post('/api/admin/site/preview', authMiddleware, async (c) => {
  const auth = c.get('auth');
  if (!auth.permissions.has('site.manage')) throw Errors.forbidden();
  const body = await parseBody(
    c,
    z.object({
      content: z.record(z.unknown()),
      slug: z.string().trim().max(120).optional(),
    }),
  );
  const db = serviceClient(c.env);
  const { data: row, error } = await db
    .from('site_previews')
    .insert({ content: body.content, created_by: auth.userId })
    .select('id')
    .single();
  if (error) throw Errors.internal('Could not create preview.');
  const base = c.env.SITE_URL ?? c.env.APP_URL;
  const url = `${base}/preview/${row.id}${body.slug ? `#/work/${encodeURIComponent(body.slug)}` : ''}`;
  await auditLog(db, auth, 'site_content.preview', 'site_content', row.id, null, { slug: body.slug ?? null });
  return success(c, { url, expiresInSeconds: 1800 });
});

// ------------------------------------------------ public website (role-gated) ---
// The public website is served by worker/site.ts on its own deployment. This
// admin deployment only serves it when DEPLOYMENT_ROLE is 'all' (local dev),
// so the production admin domain never exposes the public site or its routes.
app.get('/', async (c) => {
  if (c.env.DEPLOYMENT_ROLE !== 'all') return c.redirect('/login', 302);
  const html = await renderSiteHtml(c.env, new URL(c.req.url).origin);
  c.header('Cache-Control', 'no-cache');
  return c.html(html);
});

// Draft preview (local combined-dev only; production serves it on the public
// deployment via worker/site.ts /preview/:id).
app.get('/preview/:id', async (c) => {
  if (c.env.DEPLOYMENT_ROLE !== 'all') return c.redirect('/login', 302);
  const { readPreviewContent } = await import('./lib/site-serve');
  const draft = await readPreviewContent(c.env, c.req.param('id') ?? '');
  const html = await renderSiteHtml(c.env, new URL(c.req.url).origin, draft ?? undefined);
  c.header('Cache-Control', 'no-store');
  return c.html(html);
});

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
  app.get(path, (c) => {
    if (c.env.DEPLOYMENT_ROLE !== 'all') return c.redirect('/login', 302);
    return c.redirect(`/${hash}`, 302);
  });
}

// Static assets are served by Cloudflare's asset layer; any non-API path that
// reaches the worker (SPA deep links) is delegated to the assets binding.
app.all('*', (c) => c.env.ASSETS.fetch(c.req.raw));

// 404 for unknown API paths
app.notFound((c) => {
  if (c.req.path.startsWith('/api')) {
    return c.json(errorBody('NOT_FOUND', 'Unknown API endpoint.'), 404);
  }
  return c.notFound();
});

// ------------------------------------------------------- global error handler ---
app.onError((err, c) => {
  const apiErr = handleApiError(err);
  return c.json(errorBody(apiErr.code, apiErr.message, apiErr.details), apiErr.status as 400);
});

export default {
  fetch: app.fetch,
  // Meeting reminder scheduler - Cron Trigger (every 5 minutes).
  scheduled: (_event: unknown, env: AppEnv['Bindings'], ctx: { waitUntil: (p: Promise<unknown>) => void }) => {
    ctx.waitUntil(runMeetingReminders(env));
  },
};
