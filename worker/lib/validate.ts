import type { Context } from 'hono';
import { z } from 'zod';
import { Errors } from './errors';

/** By-parse + by-validate el JSON body. By-throw structured BAD_REQUEST errors.
 *  Body size cap default 5MB — el routes el large (media/documents) by-pass el cap
 *  el own beta3hom, bas el cap da by-mna3 memory spikes 3ala ay POST tany. */
export async function parseBody<S extends z.ZodTypeAny>(c: Context, schema: S, maxBytes = 5 * 1024 * 1024): Promise<z.infer<S>> {
  const len = Number(c.req.header('Content-Length') ?? '0');
  if (len > maxBytes) throw Errors.badRequest('Request body too large.');
  let json: unknown;
  try {
    json = await c.req.json();
  } catch {
    throw Errors.badRequest('Request body must be valid JSON.');
  }
  const result = schema.safeParse(json);
  if (!result.success) {
    throw Errors.badRequest(
      'Validation failed.',
      result.error.issues.map((i) => ({ path: i.path.join('.'), message: i.message })),
    );
  }
  return result.data;
}

export function parseQuery<S extends z.ZodTypeAny>(c: Context, schema: S): z.infer<S> {
  const raw = Object.fromEntries(new URL(c.req.url).searchParams.entries());
  const result = schema.safeParse(raw);
  if (!result.success) {
    throw Errors.badRequest(
      'Invalid query parameters.',
      result.error.issues.map((i) => ({ path: i.path.join('.'), message: i.message })),
    );
  }
  return result.data;
}

export const uuidSchema = z.string().uuid('Must be a valid UUID');

export function sanitizeFilename(name: string): string {
  const cleaned = name
    .normalize('NFKD')
    .replace(/[\\/]/g, '')
    .replace(/[\u0000-\u001f<>:"|?*]/g, '')
    .replace(/\.{2,}/g, '')
    .replace(/^\.+/, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 200);
  if (!cleaned || cleaned === '.' || cleaned === '..') throw Errors.badRequest('Invalid filename.');
  return cleaned;
}

export const paginationSchema = z.object({
  page: z.coerce
    .number()
    .int()
    .transform((n) => Math.max(1, n))
    .default(1),
  perPage: z.coerce
    .number()
    .int()
    .transform((n) => Math.min(100, Math.max(1, n)))
    .default(20),
  search: z.string().trim().max(100).optional(),
});

export type Pagination = z.infer<typeof paginationSchema>;
