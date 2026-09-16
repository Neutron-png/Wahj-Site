import { Hono } from 'hono';
import { z } from 'zod';
import type { AppEnv } from '../env';
import { success, Errors } from '../lib/errors';
import { serviceClient } from '../lib/supabase';
import { authMiddleware } from '../middleware/auth';
import { requirePermission } from '../middleware/rbac';
import { parseBody } from '../lib/validate';
import { audit } from '../lib/audit';
import { invalidateContentCache } from '../lib/site-serve';

/**
 * Website content (CMS).
 *
 * GET  /api/site              public  - el content map el kolo (by-serve lel public site)
 * GET  /api/admin/site        authed  - content + edit metadata (site.manage)
 * PUT  /api/admin/site/:key   authed  - update key wa7ed beta3 el content (site.manage, audit-logged)
 */
const app = new Hono<AppEnv>();

const ALLOWED_KEYS = new Set([
  'company', 'services', 'capabilities', 'nav', 'mega', 'clients',
  'projects', 'categories', 'process', 'team', 'testimonials',
]);

async function readAll(db: ReturnType<typeof serviceClient>): Promise<Record<string, unknown>> {
  const { data, error } = await db.from('site_content').select('key, value');
  if (error) {
    console.error('[site:read-failed]', error.message);
    return {};
  }
  return Object.fromEntries(((data ?? []) as { key: string; value: unknown }[]).map((r) => [r.key, r.value]));
}

// ------------------------------------------------------------- GET /api/site ---
// Public, unauthenticated. El site el asly by-est3mel el route da 3an tareek el
// Worker-injected `window.CMS_CONTENT` (w el admin editor by-est3mel el authed route).
app.get('/api/site', async (c) => {
  const content = await readAll(serviceClient(c.env));
  c.header('Cache-Control', 'public, max-age=60');
  return success(c, content);
});

app.use('/api/admin/site/*', authMiddleware);

app.get('/api/admin/site', requirePermission('site.manage'), async (c) => {
  const db = serviceClient(c.env);
  const { data, error } = await db.from('site_content').select('key, value, updated_at, updated_by, profiles!site_content_updated_by_fkey(full_name)');
  if (error) throw Errors.internal();
  return success(c, {
    items: (data ?? []).map((r) => {
      const row = r as unknown as { key: string; value: unknown; updated_at: string; updated_by: string | null; profiles: { full_name: string } | null };
      return { key: row.key, value: row.value, updatedAt: row.updated_at, updatedBy: row.profiles?.full_name ?? null };
    }),
    keys: [...ALLOWED_KEYS],
  });
});

// Key-specific validation 3ashan el CMS 3atan ma yktob shapes kharab en teksr
// el renderer beta3et el public site.
const strList = z.array(z.string().max(500)).max(100);
// el URL fields el CMS by-mergehom fel public site fa lazem net-2akkad en el
// scheme http(s) bas — javascript:/data:/vbscript: by-mna3o3a (stored XSS
// لو حسّاب site.manage et-compromise aw insider ghalat)
const httpUrl = (max: number) =>
  z.string().max(max).refine((u) => u === '' || /^https?:\/\//i.test(u), 'Must be an http(s) URL or empty');
// nav links: hash-router paths (#/work) aw http(s) URLs bas
const navHref = z
  .string()
  .max(200)
  .refine((u) => /^#\/[a-z0-9\-/]*$/i.test(u) || /^https?:\/\//i.test(u), 'Must be a hash-router path (#/...) or an http(s) URL');
const socialSchema = z.object({ label: z.string().max(80), handle: z.string().max(120).optional().default(''), url: httpUrl(400).optional().default('') });

const validators: Record<string, z.ZodTypeAny> = {
  company: z.object({
    name: z.string().min(1).max(80),
    nameAr: z.string().max(80),
    tagline: z.string().max(200),
    intro: z.string().max(600),
    whoWeAre: strList,
    vision: z.object({ title: z.string().max(80), titleAr: z.string().max(80), body: strList }),
    mission: z.object({ title: z.string().max(80), titleAr: z.string().max(80), body: strList }),
    goals: z.object({ title: z.string().max(80), titleAr: z.string().max(80), items: strList }),
    contact: z.object({
      placeholder: z.boolean().optional(),
      email: z.union([z.string().email().max(200), z.literal('')]),
      phone: z.union([z.string().max(40), z.literal('')]),
      address: z.union([z.string().max(300), z.literal('')]),
      city: z.string().max(160),
      social: z.array(socialSchema).max(10),
    }),
  }),
  services: z.array(
    z.object({
      id: z.string().regex(/^[a-z0-9-]{2,40}$/),
      num: z.string().max(6).optional().default(''),
      group: z.string().max(80),
      title: z.string().min(1).max(120),
      titleLines: z.array(z.string().max(60)).max(4).optional().default([]),
      short: z.string().max(300),
      lede: z.string().max(800),
      visual: z.string().max(40),
      capabilities: strList,
      stages: strList.optional(),
      coverage: strList.optional(),
      pillars: z.array(z.object({ k: z.string().max(80), d: z.string().max(300) })).max(10).optional(),
      media: z.object({ hero: httpUrl(500), reel: httpUrl(500) }).optional(),
    }),
  ).max(30),
  capabilities: z.array(z.object({ title: z.string().min(1).max(120), desc: z.string().max(500) })).max(30),
  nav: z.array(z.object({ label: z.string().min(1).max(60), href: navHref })).max(12),
  mega: z.array(z.object({ group: z.string().max(80), items: z.array(z.string().max(60)).max(12) })).max(6),
  clients: z.array(z.object({ name: z.string().min(1).max(120), nameAr: z.string().max(120), logoKey: z.string().max(60) })).max(60),
  projects: z.array(
    z.object({
      id: z.string().max(60).optional().default(''),
      slug: z.string().regex(/^[a-z0-9-]{2,80}$/),
      title: z.string().min(1).max(160),
      client: z.string().max(120).optional().default(''),
      category: z.string().max(80).optional().default(''),
      service: z.string().max(60).optional().default(''),
      year: z.string().max(10).optional().default(''),
      featured: z.boolean().optional().default(false),
      span: z.enum(['lg', 'tall', 'wide', 'md', 'half', 'sm', 'full']).optional().default('md'),
      ratio: z.string().max(10).optional().default('16/10'),
      layout: z.enum(['video', 'gallery', 'wide', 'portrait', 'compare']).optional().default('gallery'),
      visual: z.string().max(40).optional().default('cgi'),
      description: z.string().max(3000).optional().default(''),
      services: strList.optional().default([]),
      tags: strList.optional().default([]),
      thumbnail: httpUrl(500).optional().default(''),
      heroMedia: httpUrl(500).optional().default(''),
      video: httpUrl(500).optional().default(''),
      gallery: z.array(httpUrl(500)).max(20).optional().default([]),
      placeholder: z.boolean().optional().default(false),
      status: z.enum(['Published', 'Draft']).optional().default('Published'),
      compare: z.object({
        conceptLabel: z.string().max(40).optional().default(''),
        realityLabel: z.string().max(40).optional().default(''),
        concept: httpUrl(500).optional().default(''),
        reality: httpUrl(500).optional().default(''),
      }).optional(),
    }),
  ).max(60),
  categories: strList,
  process: z.array(z.object({ num: z.string().max(6).optional().default(''), title: z.string().min(1).max(80), desc: z.string().max(400), detail: z.string().max(600) })).max(10),
  team: z.object({ placeholder: z.boolean(), members: z.array(z.object({ name: z.string().max(120), role: z.string().max(120), photo: httpUrl(500) })).max(50) }),
  testimonials: z.object({ placeholder: z.boolean(), items: z.array(z.object({ quote: z.string().max(1000), author: z.string().max(120), role: z.string().max(160) })).max(20) }),
};

app.put('/api/admin/site/:key', requirePermission('site.manage'), async (c) => {
  const auth = c.get('auth');
  const key = c.req.param('key') ?? '';
  if (!key || !ALLOWED_KEYS.has(key) || !validators[key]) throw Errors.notFound('Unknown content key.');
  const body = await parseBody(c, z.object({ value: validators[key] }));

  const db = serviceClient(c.env);
  const { data: before } = await db.from('site_content').select('value').eq('key', key).maybeSingle();
  const { error } = await db
    .from('site_content')
    .upsert({ key, value: body.value, updated_by: auth.userId, updated_at: new Date().toISOString() }, { onConflict: 'key' });
  if (error) throw Errors.internal('Could not save content.');
  invalidateContentCache();
  await audit(db, auth, 'site_content.update', 'site_content', key, before, { keys: Object.keys(body.value as object).slice(0, 20) });
  return success(c, { key, saved: true });
});

export default app;
