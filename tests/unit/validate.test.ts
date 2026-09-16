import { describe, it, expect } from 'vitest';
import { z } from 'zod';

// Mirror lel sanitization rules el fel worker/lib/validate.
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
  if (!cleaned || cleaned === '.' || cleaned === '..') throw new Error('Invalid filename.');
  return cleaned;
}

describe('sanitizeFilename (file upload hardening)', () => {
  it('strips path traversal', () => {
    expect(sanitizeFilename('../../etc/passwd')).toBe('etcpasswd');
    expect(sanitizeFilename('..\\..\\win\\system32')).toBe('winsystem32');
  });
  it('strips control characters and dangerous chars', () => {
    expect(sanitizeFilename('report\x00\x1f.pdf')).toBe('report.pdf');
    expect(sanitizeFilename('a<b>:"|?*.txt')).toBe('ab.txt');
  });
  it('rejects empty and dot-only names', () => {
    expect(() => sanitizeFilename('   ')).toThrow();
    expect(() => sanitizeFilename('.')).toThrow();
    expect(() => sanitizeFilename('..')).toThrow();
  });
  it('caps length at 200', () => {
    expect(sanitizeFilename('a'.repeat(500)).length).toBe(200);
  });
});

// Clamps lel pagination (worker/lib/validate paginationSchema)
const paginationSchema = z.object({
  page: z.coerce.number().int().transform((n) => Math.max(1, n)).default(1),
  perPage: z.coerce.number().int().transform((n) => Math.min(100, Math.max(1, n))).default(20),
  search: z.string().trim().max(100).optional(),
});

describe('pagination validation', () => {
  it('defaults and clamps page size to 100', () => {
    const r = paginationSchema.parse({ perPage: '5000' });
    expect(r.perPage).toBe(100);
    expect(r.page).toBe(1);
  });
  it('clamps negative pages to 1', () => {
    expect(paginationSchema.parse({ page: '-3' }).page).toBe(1);
  });
  it('coerces numeric strings from query params', () => {
    expect(paginationSchema.parse({ page: '2', perPage: '50' })).toEqual({ page: 2, perPage: 50 });
  });
});

// Hesab el dakay2 el talat (worker/routes/attendance)
function computeMinutesLate(now: Date, workStart: string, graceMinutes: number, tzOffsetHours: number): number {
  const local = new Date(now.getTime() + tzOffsetHours * 3600_000);
  const [h, m] = workStart.split(':').map(Number);
  const startLocal = new Date(local);
  startLocal.setUTCHours(h, m, 0, 0);
  const late = Math.round((local.getTime() - startLocal.getTime()) / 60_000);
  return late > graceMinutes ? late : 0;
}

describe('attendance late calculation', () => {
  it('on time → 0 late minutes', () => {
    // 08:50 UTC+3 == 05:50 UTC
    const now = new Date('2026-09-01T05:50:00Z');
    expect(computeMinutesLate(now, '09:00', 15, 3)).toBe(0);
  });
  it('within grace → 0 late minutes', () => {
    const now = new Date('2026-09-01T06:10:00Z'); // 09:10 wa2t el sherkha
    expect(computeMinutesLate(now, '09:00', 15, 3)).toBe(0);
  });
  it('beyond grace → late minutes counted', () => {
    const now = new Date('2026-09-01T06:40:00Z'); // 09:40 wa2t el sherkha
    expect(computeMinutesLate(now, '09:00', 15, 3)).toBe(40);
  });
});
