import { Hono } from 'hono';
import { z } from 'zod';
import type { AppEnv } from '../env';
import { success, Errors } from '../lib/errors';
import { serviceClient } from '../lib/supabase';
import { authMiddleware } from '../middleware/auth';
import { requirePermission } from '../middleware/rbac';
import { parseBody, parseQuery, paginationSchema } from '../lib/validate';
import { audit, activity } from '../lib/audit';

const app = new Hono<AppEnv>();
app.use('/api/*', authMiddleware);

const clientSelect =
  '*, contacts:client_contacts(*), created_by_profile:profiles!clients_created_by_fkey(full_name)';

// ------------------------------------------------------------------ list ---
app.get('/api/clients', requirePermission('clients.view'), async (c) => {
  const q = parseQuery(c, paginationSchema.extend({ status: z.string().optional() }));
  const db = serviceClient(c.env);
  let query = db.from('clients').select(clientSelect, { count: 'exact' }).is('deleted_at', null);
  if (q.status) query = query.eq('status', q.status);
  if (q.search) { const _s = sanitizeSearch(q.search); if (_s) query = query.ilike('name', `%${_s}%`); }
  const from = (q.page - 1) * q.perPage;
  const { data, error, count } = await query.order('name').range(from, from + q.perPage - 1);
  if (error) throw Errors.internal();
  return success(c, { items: data ?? [], page: q.page, perPage: q.perPage, total: count ?? 0 });
});

// ------------------------------------------------------------------- get ---
app.get('/api/clients/:id', requirePermission('clients.view'), async (c) => {
  const id = c.req.param('id');
  const db = serviceClient(c.env);
  const { data: client } = await db.from('clients').select(clientSelect).eq('id', id).is('deleted_at', null).maybeSingle();
  if (!client) throw Errors.notFound();
  const [projects, notes, docs] = await Promise.all([
    db.from('projects').select('id, name, status, due_date').eq('client_id', id).is('deleted_at', null).order('created_at', { ascending: false }),
    db.from('client_notes').select('*, author:profiles!client_notes_author_id_fkey(full_name)').eq('client_id', id).order('created_at', { ascending: false }).limit(50),
    db.from('documents').select('id, name, mime_type, size_bytes, created_at').eq('client_id', id).is('deleted_at', null).limit(20),
  ]);
  return success(c, { client, projects: projects.data ?? [], notes: notes.data ?? [], documents: docs.data ?? [] });
});

const clientSchema = z.object({
  name: z.string().trim().min(1).max(200),
  industry: z.string().trim().max(120).optional().nullable(),
  website: z.string().trim().url().max(300).optional().nullable().or(z.literal('')),
  email: z.string().trim().email().max(200).optional().nullable().or(z.literal('')),
  phone: z.string().trim().max(40).optional().nullable(),
  address: z.string().trim().max(500).optional().nullable(),
  notes: z.string().trim().max(5000).optional().nullable(),
  status: z.enum(['lead', 'active', 'inactive']).optional(),
});

app.post('/api/clients', requirePermission('clients.create'), async (c) => {
  const auth = c.get('auth');
  const body = await parseBody(c, clientSchema);
  const db = serviceClient(c.env);
  const { data, error } = await db
    .from('clients')
    .insert({ ...clean(body), created_by: auth.userId })
    .select(clientSelect)
    .single();
  if (error) throw Errors.internal('Could not create client.');
  await audit(db, auth, 'client.create', 'client', data.id, null, { name: body.name });
  await activity(db, auth.userId, 'client.created', 'client', data.id, { name: body.name });
  return success(c, data, 201);
});

app.patch('/api/clients/:id', requirePermission('clients.update'), async (c) => {
  const auth = c.get('auth');
  const id = c.req.param('id');
  const body = await parseBody(c, clientSchema.partial());
  const db = serviceClient(c.env);
  const { data: before } = await db.from('clients').select('*').eq('id', id).maybeSingle();
  if (!before) throw Errors.notFound();
  const { data, error } = await db.from('clients').update(clean(body)).eq('id', id).select(clientSelect).single();
  if (error) throw Errors.internal('Update failed.');
  await audit(db, auth, 'client.update', 'client', id, before, data);
  return success(c, data);
});

app.delete('/api/clients/:id', requirePermission('clients.delete'), async (c) => {
  const auth = c.get('auth');
  const id = c.req.param('id');
  const db = serviceClient(c.env);
  const { data: before } = await db.from('clients').select('id, name').eq('id', id).maybeSingle();
  if (!before) throw Errors.notFound();
  await db.from('clients').update({ deleted_at: new Date().toISOString(), status: 'inactive' }).eq('id', id);
  await audit(db, auth, 'client.delete', 'client', id, before, null);
  return success(c, { deleted: true });
});

// -------------------------------------------------------------- contacts ---
const contactSchema = z.object({
  name: z.string().trim().min(1).max(120),
  email: z.string().trim().email().max(200).optional().nullable().or(z.literal('')),
  phone: z.string().trim().max(40).optional().nullable(),
  position: z.string().trim().max(120).optional().nullable(),
  isPrimary: z.boolean().optional(),
});

app.post('/api/clients/:id/contacts', requirePermission('clients.update'), async (c) => {
  const auth = c.get('auth');
  const clientId = c.req.param('id');
  const body = await parseBody(c, contactSchema);
  const db = serviceClient(c.env);
  const { data, error } = await db
    .from('client_contacts')
    .insert({
      client_id: clientId,
      name: body.name,
      email: body.email || null,
      phone: body.phone ?? null,
      position: body.position ?? null,
      is_primary: body.isPrimary ?? false,
    })
    .select()
    .single();
  if (error) throw Errors.internal();
  await audit(db, auth, 'client.contact_create', 'client', clientId, null, body);
  return success(c, data, 201);
});

app.delete('/api/clients/:id/contacts/:contactId', requirePermission('clients.update'), async (c) => {
  const auth = c.get('auth');
  const { id, contactId } = c.req.param();
  const db = serviceClient(c.env);
  await db.from('client_contacts').delete().eq('id', contactId).eq('client_id', id);
  await audit(db, auth, 'client.contact_delete', 'client', id, { contactId }, null);
  return success(c, { deleted: true });
});

// ----------------------------------------------------------------- notes ---
app.post('/api/clients/:id/notes', requirePermission('clients.notes'), async (c) => {
  const auth = c.get('auth');
  const clientId = c.req.param('id');
  const body = await parseBody(c, z.object({ body: z.string().trim().min(1).max(5000) }));
  const db = serviceClient(c.env);
  const { data, error } = await db
    .from('client_notes')
    .insert({ client_id: clientId, author_id: auth.userId, body: body.body })
    .select('*, author:profiles!client_notes_author_id_fkey(full_name)')
    .single();
  if (error) throw Errors.internal();
  await activity(db, auth.userId, 'client.note_added', 'client', clientId);
  return success(c, data, 201);
});

function clean(body: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(body)) {
    if (v === undefined) continue;
    out[k] = v === '' ? null : v;
  }
  return out;
}


/** By-sanitize el search terms el user-supplied 3abel el PostgREST filter interpolation. */
function sanitizeSearch(raw: string): string {
  return raw
    .replace(/[^a-zA-Z0-9\u0600-\u06FF\s@-]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 100);
}

export default app;
