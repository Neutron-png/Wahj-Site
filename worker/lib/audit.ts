import type { SupabaseClient } from '@supabase/supabase-js';
type AuditActor = { userId: string; email: string | null; ip: string | null; userAgent: string | null };

/** By-append el security audit record el immutable. 3atan ma by-throw lel caller. */
export async function audit(
  db: SupabaseClient,
  auth: AuditActor,
  action: string,
  entity: string,
  entityId?: string | null,
  before?: unknown,
  after?: unknown,
): Promise<void> {
  try {
    await db.from('audit_logs').insert({
      actor_id: auth.userId,
      actor_email: auth.email,
      action,
      entity,
      entity_id: entityId ?? null,
      ip: auth.ip,
      user_agent: auth.userAgent ? auth.userAgent.slice(0, 400) : null,
      before: sanitize(before) ?? null,
      after: sanitize(after) ?? null,
    });
  } catch (err) {
    console.error('[audit:write-failed]', action, entity, err);
  }
}

/** Entry khafifa fel activity feed (dashboard "recent activity"). */
export async function activity(
  db: SupabaseClient,
  actorId: string | null,
  action: string,
  entity: string,
  entityId?: string | null,
  metadata?: Record<string, unknown>,
): Promise<void> {
  try {
    await db.from('activity_logs').insert({
      actor_id: actorId,
      action,
      entity,
      entity_id: entityId ?? null,
      metadata: metadata ?? {},
    });
  } catch (err) {
    console.error('[activity:write-failed]', action, entity, err);
  }
}

/** By-create in-app notification. 3atan ma by-throw. */
export async function notify(
  db: SupabaseClient,
  userId: string,
  type: string,
  title: string,
  body?: string,
  link?: string,
): Promise<void> {
  try {
    await db.from('notifications').insert({ user_id: userId, type, title, body: body ?? null, link: link ?? null });
  } catch (err) {
    console.error('[notify:write-failed]', type, userId, err);
  }
}

export async function notifyMany(
  db: SupabaseClient,
  userIds: string[],
  type: string,
  title: string,
  body?: string,
  link?: string,
): Promise<void> {
  await Promise.all(userIds.map((id) => notify(db, id, type, title, body, link)));
}

/** By-strip el sensitive fields el bayna 3abel ma el before/after snapshots yet-persist-o. */
function sanitize(value: unknown): Record<string, unknown> | unknown[] | null {
  if (value === null || typeof value !== 'object') return value as Record<string, unknown> | null;
  const clone: Record<string, unknown> = { ...(value as Record<string, unknown>) };
  const banned = /^(password|token|access_token|refresh_token|secret|authorization|cookie)/i;
  for (const key of Object.keys(clone)) {
    if (banned.test(key)) clone[key] = '[redacted]';
  }
  return clone;
}

export async function logLoginEvent(
  db: SupabaseClient,
  userId: string | null,
  email: string | null,
  event: 'login' | 'logout' | 'failed' | 'password_reset',
  ip: string | null,
  userAgent: string | null,
  note?: string,
): Promise<void> {
  try {
    await db.from('login_events').insert({
      user_id: userId,
      email,
      event,
      ip,
      user_agent: userAgent ? userAgent.slice(0, 400) : null,
    });
    if (note) console.info('[login-event]', event, note);
  } catch (err) {
    console.error('[login-event:write-failed]', event, err);
  }
}

