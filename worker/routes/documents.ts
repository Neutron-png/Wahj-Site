import { Hono } from 'hono';
import { z } from 'zod';
import type { AppEnv } from '../env';
import { success, Errors } from '../lib/errors';
import { serviceClient } from '../lib/supabase';
import { authMiddleware } from '../middleware/auth';
import { requirePermission } from '../middleware/rbac';
import { parseBody, parseQuery, paginationSchema, uuidSchema, sanitizeFilename } from '../lib/validate';
import { audit, activity } from '../lib/audit';

const app = new Hono<AppEnv>();
app.use('/api/*', authMiddleware);

const ALLOWED_MIME = new Set([
  'image/png', 'image/jpeg', 'image/gif', 'image/webp', 'image/svg+xml',
  'application/pdf', 'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-excel',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.ms-powerpoint',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  'application/zip', 'text/plain', 'text/csv', 'text/markdown',
  'video/mp4', 'video/quicktime', 'application/json',
]);

const MAX_SIZE = 25 * 1024 * 1024; // 25 MB (matching el DB constraint)

const docSelect =
  '*, owner:profiles!documents_owner_id_fkey(id, full_name), departments(id, name), projects(id, name)';

// ------------------------------------------------------------------ list ---
app.get('/api/documents', requirePermission('documents.view'), async (c) => {
  const q = parseQuery(
    c,
    paginationSchema.extend({
      folderId: uuidSchema.optional(),
      projectId: uuidSchema.optional(),
      mimeType: z.string().max(100).optional(),
    }),
  );
  const auth = c.get('auth');
  const db = serviceClient(c.env);
  let query = db.from('documents').select(docSelect, { count: 'exact' });
  if (q.folderId) query = query.eq('folder_id', q.folderId);
  if (q.projectId) query = query.eq('project_id', q.projectId);
  if (q.mimeType) query = query.eq('mime_type', q.mimeType);
  if (q.search) query = query.ilike('name', `%${q.search}%`);
  const from = (q.page - 1) * q.perPage;
  const { data, error, count } = await query.order('created_at', { ascending: false }).range(from, from + q.perPage - 1);
  if (error) throw Errors.internal();

  const items = (data ?? []).filter((d) => {
    const row = d as unknown as { owner_id: string; audience: string; department_id: string | null; project_id: string | null };
    return filterByAudience(row, auth);
  });
  return success(c, { items, page: q.page, perPage: q.perPage, total: count ?? 0 });
});

function filterByAudience(
  row: { owner_id: string; audience: string; department_id: string | null; project_id: string | null },
  auth: { userId: string; permissions: Set<string>; employeeId: string | null },
): boolean {
  if (row.owner_id === auth.userId || auth.permissions.has('documents.delete')) return true;
  if (!auth.permissions.has('documents.view')) return false;
  if (row.audience === 'company') return true;
  if (row.audience === 'department') return row.department_id !== null; // el dept matching byet3mel be RLS kaman; el worker by-narrow t7t
  if (row.audience === 'project') return row.project_id !== null;
  return false;
}

// ----------------------------------------------------------------- upload ---
app.post('/api/documents/upload', requirePermission('documents.upload'), async (c) => {
  const auth = c.get('auth');
  const body = await parseBody(
    c,
    z.object({
      name: z.string().min(1).max(255),
      mimeType: z.string().min(3).max(100),
      sizeBytes: z.number().int().min(1).max(MAX_SIZE),
      dataBase64: z.string().min(1).max(Math.ceil(MAX_SIZE * 1.4)),
      folderId: uuidSchema.optional().nullable(),
      audience: z.enum(['private', 'department', 'project', 'company']).default('private'),
      departmentId: uuidSchema.optional().nullable(),
      projectId: uuidSchema.optional().nullable(),
      description: z.string().trim().max(1000).optional().nullable(),
    }),
    40 * 1024 * 1024,
  );
  const name = sanitizeFilename(body.name);
  if (!ALLOWED_MIME.has(body.mimeType)) throw Errors.badRequest(`File type ${body.mimeType} is not allowed.`);
  if (body.dataBase64.length > MAX_SIZE * 1.35) throw Errors.badRequest('File exceeds the 25 MB limit.');

  const bytes = base64ToBytes(body.dataBase64);
  if (bytes.byteLength !== body.sizeBytes && Math.abs(bytes.byteLength - body.sizeBytes) > 8) {
    throw Errors.badRequest('File metadata mismatch.');
  }
  if (body.sizeBytes > MAX_SIZE) throw Errors.badRequest('File exceeds the 25 MB limit.');

  const db = serviceClient(c.env);
  const path = `${auth.userId}/${crypto.randomUUID()}-${name}`;
  const { error: uploadErr } = await db.storage.from('documents').upload(path, bytes, {
    contentType: body.mimeType,
    upsert: false,
  });
  if (uploadErr) {
    console.error('[documents:upload-failed]', uploadErr.message);
    throw Errors.internal('File storage failed.');
  }

  const { data: doc, error: dbErr } = await db
    .from('documents')
    .insert({
      name,
      storage_path: path,
      mime_type: body.mimeType,
      size_bytes: bytes.byteLength,
      folder_id: body.folderId ?? null,
      owner_id: auth.userId,
      audience: body.audience,
      department_id: body.departmentId ?? null,
      project_id: body.projectId ?? null,
      description: body.description ?? null,
    })
    .select(docSelect)
    .single();
  if (dbErr) {
    await db.storage.from('documents').remove([path]);
    throw Errors.conflict('Could not register the document.');
  }
  await audit(db, auth, 'document.upload', 'document', doc.id, null, { name, size: bytes.byteLength, audience: body.audience });
  await activity(db, auth.userId, 'document.uploaded', 'document', doc.id, { name });
  return success(c, doc, 201);
});

// --------------------------------------------------------------- download ---
app.get('/api/documents/:id/download', requirePermission('documents.view'), async (c) => {
  const auth = c.get('auth');
  const id = c.req.param('id');
  const db = serviceClient(c.env);
  const { data: doc } = await db.from('documents').select('*').eq('id', id).is('deleted_at', null).maybeSingle();
  if (!doc) throw Errors.notFound();
  const row = doc as unknown as { storage_path: string; owner_id: string; audience: string; department_id: string | null; project_id: string | null; name: string };
  await assertCanAccess(db, row, auth);
  const { data: signed, error } = await db.storage.from('documents').createSignedUrl(row.storage_path, 300, {
    download: row.name,
  });
  if (error || !signed) throw Errors.internal('Could not create a download link.');
  return success(c, { url: signed.signedUrl, expiresIn: 300 });
});

async function assertCanAccess(
  db: ReturnType<typeof serviceClient>,
  row: { owner_id: string; audience: string; department_id: string | null; project_id: string | null },
  auth: { userId: string; permissions: Set<string>; employeeId: string | null },
) {
  if (row.owner_id === auth.userId || auth.permissions.has('documents.delete')) return;
  if (!auth.permissions.has('documents.view')) throw Errors.forbidden();
  if (row.audience === 'company') return;
  if (row.audience === 'department') {
    if (!row.department_id) throw Errors.forbidden();
    const { data: emp } = await db.from('employees').select('department_id').eq('id', auth.employeeId ?? '').maybeSingle();
    if (emp && (emp as { department_id: string | null }).department_id === row.department_id) return;
    throw Errors.forbidden();
  }
  if (row.audience === 'project') {
    if (!row.project_id || !auth.employeeId) throw Errors.forbidden();
    const { data: member } = await db
      .from('project_members')
      .select('employee_id')
      .eq('project_id', row.project_id)
      .eq('employee_id', auth.employeeId)
      .maybeSingle();
    if (member) return;
  }
  throw Errors.forbidden();
}

// ------------------------------------------------------------- update meta ---
app.patch('/api/documents/:id', async (c) => {
  const auth = c.get('auth');
  const id = c.req.param('id');
  const body = await parseBody(
    c,
    z.object({
      name: z.string().trim().min(1).max(255).optional(),
      folderId: uuidSchema.optional().nullable(),
      audience: z.enum(['private', 'department', 'project', 'company']).optional(),
      departmentId: uuidSchema.optional().nullable(),
      projectId: uuidSchema.optional().nullable(),
      description: z.string().trim().max(1000).optional().nullable(),
    }),
  );
  const db = serviceClient(c.env);
  const { data: doc } = await db.from('documents').select('*').eq('id', id).is('deleted_at', null).maybeSingle();
  if (!doc) throw Errors.notFound();
  const row = doc as unknown as { owner_id: string };
  const isOwner = row.owner_id === auth.userId;
  if (!isOwner && !auth.permissions.has('documents.update')) throw Errors.forbidden();

  const patch: Record<string, unknown> = {};
  const map: Record<string, string> = { folderId: 'folder_id', departmentId: 'department_id', projectId: 'project_id' };
  for (const [k, v] of Object.entries(body)) {
    if (v === undefined) continue;
    patch[map[k] ?? k] = k === 'name' ? sanitizeFilename(v as string) : v;
  }
  if (Object.keys(patch).length === 0) throw Errors.badRequest('Nothing to update.');
  const { data: after, error } = await db.from('documents').update(patch).eq('id', id).select(docSelect).single();
  if (error) throw Errors.internal('Update failed.');
  await audit(db, auth, 'document.update', 'document', id, doc, after);
  return success(c, after);
});

// ------------------------------------------------------------------ delete ---
app.delete('/api/documents/:id', async (c) => {
  const auth = c.get('auth');
  const id = c.req.param('id');
  const db = serviceClient(c.env);
  const { data: doc } = await db.from('documents').select('*').eq('id', id).maybeSingle();
  if (!doc) throw Errors.notFound();
  const row = doc as unknown as { owner_id: string; storage_path: string; name: string };
  const isOwner = row.owner_id === auth.userId;
  if (!isOwner && !auth.permissions.has('documents.delete')) throw Errors.forbidden();
  const { error } = await db.from('documents').update({ deleted_at: new Date().toISOString() }).eq('id', id);
  if (error) throw Errors.internal();
  await db.storage.from('documents').remove([row.storage_path]);
  await audit(db, auth, 'document.delete', 'document', id, doc, null);
  await activity(db, auth.userId, 'document.deleted', 'document', id, { name: row.name });
  return success(c, { deleted: true });
});

// ----------------------------------------------------------------- folders ---
app.get('/api/document-folders', requirePermission('documents.view'), async (c) => {
  const db = serviceClient(c.env);
  const { data } = await db.from('document_folders').select('*, created_by_profile:profiles!document_folders_created_by_fkey(full_name)').order('name');
  return success(c, data ?? []);
});

app.post('/api/document-folders', requirePermission('documents.upload'), async (c) => {
  const auth = c.get('auth');
  const body = await parseBody(
    c,
    z.object({
      name: z.string().trim().min(1).max(120),
      parentId: uuidSchema.optional().nullable(),
      departmentId: uuidSchema.optional().nullable(),
    }),
  );
  const db = serviceClient(c.env);
  const { data, error } = await db
    .from('document_folders')
    .insert({ name: body.name, parent_id: body.parentId ?? null, department_id: body.departmentId ?? null, created_by: auth.userId })
    .select()
    .single();
  if (error) throw Errors.conflict('Could not create folder.');
  await audit(db, auth, 'document_folder.create', 'document_folder', data.id, null, body);
  return success(c, data, 201);
});

function base64ToBytes(b64: string): Uint8Array {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes;
}

export default app;
