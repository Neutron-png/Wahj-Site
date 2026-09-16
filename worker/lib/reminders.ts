import type { Env } from '../env';
import { serviceClient } from './supabase';
import { notify } from './audit';
import { sendEmail } from '../integrations/email';

/**
 * Meeting reminder scheduler (by-est3mel-o el Cloudflare Cron Trigger kol 5
 * minutes). Lel kol attendee elly el reminder window beta3to (default 60 min)
 * et-waslet w ma-tfa66er-sh reminder till now:
 *   - by-create in-app notification
 *   - by-ba3t email (law el email provider m-configured)
 *   - by-mark el reminder en it-ba3t
 */
export async function runMeetingReminders(env: Env): Promise<{ sent: number }> {
  const db = serviceClient(env);
  const now = new Date();
  const horizon = new Date(now.getTime() + 10080 * 60_000).toISOString(); // max reminder window: 7 ayam

  const { data: due, error } = await db
    .from('calendar_event_attendees')
    .select(
      'id, user_id, reminder_minutes, event:calendar_events!inner(id, title, start_at, location, source)'
    )
    .is('reminded_at', null)
    .gte('calendar_events.start_at', now.toISOString())
    .lte('calendar_events.start_at', horizon);

  if (error) {
    console.error('[reminders:query-failed]', error.message);
    return { sent: 0 };
  }

  let sent = 0;
  for (const row of due ?? []) {
    const r = row as unknown as {
      id: string;
      user_id: string;
      reminder_minutes: number;
      event: { id: string; title: string; start_at: string; location: string | null; source: string };
    };
    const minutesUntil = Math.round((new Date(r.event.start_at).getTime() - now.getTime()) / 60_000);
    if (minutesUntil < 0 || minutesUntil > r.reminder_minutes) continue;

    const when =
      minutesUntil === 0 ? 'starting now' : minutesUntil === 1 ? 'in 1 minute' : `in ${minutesUntil} minutes`;

    await notify(
      db,
      r.user_id,
      'calendar.reminder',
      `Reminder: ${r.event.title}`,
      `${when}${r.event.location ? ` — ${r.event.location}` : ''}`,
      '/app/calendar',
    );

    const { data: prof } = await db.from('profiles').select('email, full_name').eq('id', r.user_id).single();
    if (prof) {
      const p = prof as unknown as { email: string; full_name: string };
      await sendEmail(env, {
        to: p.email,
        subject: `Reminder: ${r.event.title} ${when}`,
        html: `<div style="font-family:Arial,sans-serif;max-width:560px;margin:0 auto;padding:24px"><h2 style="font-size:18px">${r.event.title}</h2><p>You have a meeting ${when}.</p><p style="color:#666;font-size:14px">${new Date(r.event.start_at).toLocaleString()}${r.event.location ? ` — ${r.event.location}` : ''}</p></div>`,
        text: `Reminder: ${r.event.title} ${when}. ${new Date(r.event.start_at).toLocaleString()}`,
      });
    }

    await db.from('calendar_event_attendees').update({ reminded_at: new Date().toISOString() }).eq('id', r.id);
    sent += 1;
  }

  if (sent > 0) console.info('[reminders] sent', sent);
  return { sent };
}
