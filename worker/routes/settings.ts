import { Hono } from 'hono';
import { z } from 'zod';
import type { AppEnv } from '../env';
import { success, Errors } from '../lib/errors';
import { serviceClient } from '../lib/supabase';
import { authMiddleware } from '../middleware/auth';
import { requirePermission } from '../middleware/rbac';
import { parseBody } from '../lib/validate';
import { audit } from '../lib/audit';

const app = new Hono<AppEnv>();
app.use('/api/*', authMiddleware);

app.get('/api/settings', requirePermission('settings.view'), async (c) => {
  const db = serviceClient(c.env);
  const { data } = await db.from('company_settings').select('*, updated_by_profile:profiles!company_settings_updated_by_fkey(full_name)').eq('id', 1).maybeSingle();
  if (!data) throw Errors.internal('Company settings missing - run migrations.');
  return success(c, data);
});

app.put('/api/settings', requirePermission('settings.update'), async (c) => {
  const auth = c.get('auth');
  const body = await parseBody(
    c,
    z.object({
      companyName: z.string().trim().min(1).max(120).optional(),
      logoUrl: z.string().url().max(500).optional().nullable().or(z.literal('')),
      website: z.string().url().max(300).optional().nullable().or(z.literal('')),
      email: z.string().email().max(200).optional().nullable().or(z.literal('')),
      phone: z.string().trim().max(40).optional().nullable(),
      address: z.string().trim().max(500).optional().nullable(),
      timezone: z.string().trim().max(60).optional(),
      currency: z.string().trim().min(3).max(3).optional(),
      workingDays: z.array(z.number().int().min(0).max(6)).max(7).optional(),
      workStartTime: z.string().regex(/^\d{2}:\d{2}$/).optional(),
      workEndTime: z.string().regex(/^\d{2}:\d{2}$/).optional(),
      lateGraceMinutes: z.number().int().min(0).max(120).optional(),
      leaveYearStartMonth: z.number().int().min(1).max(12).optional(),
      notificationSettings: z
        .object({ email_enabled: z.boolean(), in_app_enabled: z.boolean() })
        .optional(),
      googleCalendarEnabled: z.boolean().optional(),
    }),
  );
  const db = serviceClient(c.env);
  const { data: before } = await db.from('company_settings').select('*').eq('id', 1).single();
  const patch: Record<string, unknown> = { updated_by: auth.userId };
  const map: Record<string, string> = {
    companyName: 'company_name',
    logoUrl: 'logo_url',
    workingDays: 'working_days',
    workStartTime: 'work_start_time',
    workEndTime: 'work_end_time',
    lateGraceMinutes: 'late_grace_minutes',
    leaveYearStartMonth: 'leave_year_start_month',
    notificationSettings: 'notification_settings',
    googleCalendarEnabled: 'google_calendar_enabled',
  };
  for (const [k, v] of Object.entries(body)) {
    if (v === undefined) continue;
    patch[map[k] ?? k] = v === '' ? null : v;
  }
  const { data: after, error } = await db.from('company_settings').update(patch).eq('id', 1).select('*').single();
  if (error) throw Errors.internal('Settings update failed.');
  await audit(db, auth, 'settings.update', 'company_settings', '1', before, after);
  return success(c, after);
});

export default app;
