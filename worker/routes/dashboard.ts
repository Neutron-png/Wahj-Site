import { Hono } from 'hono';
import type { AppEnv } from '../env';
import { success } from '../lib/errors';
import { serviceClient } from '../lib/supabase';
import { authMiddleware } from '../middleware/auth';
import { requirePermission } from '../middleware/rbac';

const app = new Hono<AppEnv>();
app.use('/api/*', authMiddleware);

app.get('/api/dashboard', requirePermission('dashboard.view'), async (c) => {
  const auth = c.get('auth');
  const db = serviceClient(c.env);
  const today = new Date().toISOString().slice(0, 10);

  const [employeeCount, activeEmployees, projectCount, activeProjects, openTasks, overdueTasks, pendingLeaves, attendanceToday, announcements, upcomingEvents, recentActivity, unreadNotifications] =
    await Promise.all([
      db.from('employees').select('id', { count: 'exact', head: true }).is('deleted_at', null),
      db.from('employees').select('id', { count: 'exact', head: true }).eq('status', 'active').is('deleted_at', null),
      db.from('projects').select('id', { count: 'exact', head: true }).is('deleted_at', null),
      db.from('projects').select('id', { count: 'exact', head: true }).eq('status', 'active').is('deleted_at', null),
      db.from('tasks').select('id', { count: 'exact', head: true }).in('status', ['todo', 'in_progress', 'review']).is('deleted_at', null),
      db
        .from('tasks')
        .select('id', { count: 'exact', head: true })
        .in('status', ['todo', 'in_progress', 'review'])
        .lt('due_date', today)
        .is('deleted_at', null),
      db.from('leave_requests').select('id', { count: 'exact', head: true }).eq('status', 'pending'),
      db.from('attendance').select('status').eq('work_date', today),
      db
        .from('announcements')
        .select('id, title, body, published_at, pinned, profiles!announcements_author_id_fkey(full_name)')
        .order('pinned', { ascending: false })
        .order('published_at', { ascending: false })
        .limit(5),
      db
        .from('calendar_events')
        .select('id, title, start_at, end_at, event_type, location')
        .gte('start_at', new Date().toISOString())
        .order('start_at', { ascending: true })
        .limit(6),
      db
        .from('activity_logs')
        .select('id, action, entity, entity_id, created_at, profiles!activity_logs_actor_id_fkey(full_name)')
        .order('created_at', { ascending: false })
        .limit(10),
      db.from('notifications').select('id', { count: 'exact', head: true }).eq('user_id', auth.userId).is('read_at', null),
    ]);

  const attendanceCounts = { present: 0, late: 0, absent: 0, leave: 0, holiday: 0 } as Record<string, number>;
  for (const row of attendanceToday.data ?? []) {
    const r = row as unknown as { status: string };
    attendanceCounts[r.status] = (attendanceCounts[r.status] ?? 0) + 1;
  }

  // el open tasks beta3ty
  const myTasks = auth.employeeId
    ? await db
        .from('tasks')
        .select('id, title, status, priority, due_date, projects(name)')
        .eq('assignee_id', auth.employeeId)
        .in('status', ['todo', 'in_progress', 'review'])
        .is('deleted_at', null)
        .order('due_date', { ascending: true, nullsFirst: false })
        .limit(6)
    : { data: [] };

  return success(c, {
    stats: {
      employees: employeeCount.count ?? 0,
      activeEmployees: activeEmployees.count ?? 0,
      projects: projectCount.count ?? 0,
      activeProjects: activeProjects.count ?? 0,
      openTasks: openTasks.count ?? 0,
      overdueTasks: overdueTasks.count ?? 0,
      pendingLeaveRequests: pendingLeaves.count ?? 0,
      unreadNotifications: unreadNotifications.count ?? 0,
    },
    attendanceToday: attendanceCounts,
    announcements: announcements.data ?? [],
    upcomingEvents: upcomingEvents.data ?? [],
    myTasks: myTasks.data ?? [],
    recentActivity: recentActivity.data ?? [],
  });
});

export default app;
