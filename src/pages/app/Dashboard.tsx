import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { get } from '../../lib/api';
import { useAuth } from '../../hooks/AuthContext';
import { usePageTitle } from '../../hooks/usePageTitle';
import { Badge, Card, CardContent, CardHeader, CardTitle, EmptyState, ErrorState, LoadingBlock, Progress } from '../../components/ui';
import { formatDate, formatDateTime, titleCase, initials } from '../../lib/utils';

type DashboardData = {
  stats: { employees: number; activeEmployees: number; projects: number; activeProjects: number; openTasks: number; overdueTasks: number; pendingLeaveRequests: number; unreadNotifications: number };
  attendanceToday: Record<string, number>;
  announcements: { id: string; title: string; body: string; published_at: string; pinned: boolean; profiles: { full_name: string } | null }[];
  upcomingEvents: { id: string; title: string; start_at: string; end_at: string | null; event_type: string; location: string | null }[];
  myTasks: { id: string; title: string; status: string; priority: string; due_date: string | null; projects: { name: string } | null }[];
  recentActivity: { id: number; action: string; entity: string; entity_id: string | null; created_at: string; profiles: { full_name: string } | null }[];
};

type ProjectRow = { id: string; name: string; client?: { name: string } | null; category?: string; status: string; due_date?: string | null };

const CAT_INK: Record<string, string> = {
  'Video Editing': 'text-cyan',
  'Motion Graphics': 'text-[#c3a6ff]',
  '3D Visuals': 'text-[#8fd6c0]',
  '3D Modeling': 'text-[#8fd6c0]',
  Events: 'text-[#e8c078]',
  Booths: 'text-[#e8c078]',
  'Real Estate': 'text-[#8fd6a8]',
};

const STATUS_STATE: Record<string, { label: string; cls: string }> = {
  planning: { label: 'Planning', cls: 'text-muted-foreground' },
  active: { label: 'Delivering', cls: 'text-cyan' },
  on_hold: { label: 'On hold', cls: 'text-warning' },
  completed: { label: 'Handover', cls: 'text-success' },
  archived: { label: 'Archived', cls: 'text-muted-foreground' },
};

export default function Dashboard() {
  usePageTitle('Dashboard');
  const { me, hasPermission } = useAuth();
  const { data, isLoading, error, refetch } = useQuery({ queryKey: ['dashboard'], queryFn: () => get<DashboardData>('/api/dashboard') });

  const projectsQuery = useQuery({
    queryKey: ['dashboard-projects'],
    queryFn: () => get<{ items: ProjectRow[] }>('/api/projects?perPage=5'),
    enabled: hasPermission('projects.view'),
  });

  if (isLoading) return <LoadingBlock />;
  if (error) return <ErrorState message={error instanceof Error ? error.message : 'Failed to load dashboard.'} onRetry={() => void refetch()} />;
  if (!data) return null;

  const s = data.stats;
  const presentToday = (data.attendanceToday.present ?? 0) + (data.attendanceToday.late ?? 0);

  const strip = [
    { v: s.projects, em: ' proj', l: 'Projects on file', sub: `${s.activeProjects} active` },
    { v: s.openTasks, em: ' open', l: 'Tasks in motion', sub: `${s.overdueTasks} overdue` },
    { v: s.activeEmployees, em: ` / ${s.employees}`, l: 'Employees active', sub: 'staff on file' },
    { v: s.pendingLeaveRequests, em: ' pending', l: 'Leave reviews', sub: 'awaiting decision' },
  ];

  return (
    <div className="space-y-6">
      {/* header el sheet */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="mono-label">Sheet 01 — Studio Status</p>
          <h1 className="mt-2 text-2xl font-semibold tracking-tight">
            Production <span className="text-cyan">overview.</span>
          </h1>
        </div>
        <div className="text-right">
          <p className="font-mono text-[10px] tracking-[.18em] text-muted-foreground">
            DWG <b className="font-medium text-foreground">WAHJ-2026-05</b> · REV <b className="font-medium text-foreground">14</b>
          </p>
          <p className="font-mono text-[10px] tracking-[.18em] text-muted-foreground">
            {formatDate(new Date())} · {me?.profile.full_name}
          </p>
        </div>
      </div>
      <div className="rule" />

      {/* el stat strip */}
      <div className="grid grid-cols-2 border-b border-[var(--line)] lg:grid-cols-4">
        {strip.map((st, i) => (
          <div key={st.l} className={`py-5 ${i > 0 ? 'border-l border-[var(--line)] pl-6' : ''}`}>
            <div className="text-[2rem] font-semibold leading-none tracking-tight tabular-nums">
              {st.v}
              <em className="not-italic text-[.85rem] text-muted-foreground">{st.em}</em>
            </div>
            <div className="mt-2 font-mono text-[9px] uppercase tracking-[.22em] text-muted-foreground">{st.l}</div>
            <div className="mt-0.5 text-[11px] text-ink4">{st.sub}</div>
          </div>
        ))}
      </div>

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1.55fr)_minmax(0,1fr)]">
        {/* el column el shemal */}
        <div className="space-y-5">
          {hasPermission('projects.view') && (
            <Card>
              <CardHeader className="border-b border-[var(--line-2)]">
                <CardTitle className="flex items-center justify-between">
                  Projects Ledger
                  <Link to="/app/projects" className="font-mono text-[10px] uppercase tracking-[.16em] text-cyan hover:underline">
                    Open all →
                  </Link>
                </CardTitle>
              </CardHeader>
              <CardContent className="p-0">
                {projectsQuery.isLoading ? (
                  <LoadingBlock />
                ) : (projectsQuery.data?.items.length ?? 0) === 0 ? (
                  <EmptyState title="No projects on file" />
                ) : (
                  <ul>
                    {(projectsQuery.data?.items ?? []).map((p, i) => {
                      const state = STATUS_STATE[p.status] ?? { label: titleCase(p.status), cls: 'text-muted-foreground' };
                      return (
                        <li key={p.id} className="border-b border-[var(--line-2)] transition-colors last:border-0 hover:bg-secondary/30">
                          <Link to={`/app/projects/${p.id}`} className="flex items-center gap-4 px-5 py-3.5">
                            <span className="font-mono text-[10px] text-ink4">P—{String(i + 1).padStart(2, '0')}</span>
                            <span className={`h-1.5 w-1.5 flex-none rounded-full ${p.status === 'active' ? 'bg-cyan animate-pulse' : 'bg-ink4'}`} />
                            <span className="min-w-0 flex-1">
                              <b className="block truncate text-[.92rem] font-medium">{p.name}</b>
                              <span className="block truncate font-mono text-[9.5px] text-muted-foreground">
                                {p.client?.name ?? '—'} · {p.category ?? ''}
                              </span>
                            </span>
                            <span className={`hidden font-mono text-[9px] uppercase tracking-[.14em] sm:block ${CAT_INK[p.category ?? ''] ?? 'text-muted-foreground'}`}>
                              {p.category ?? ''}
                            </span>
                            <span className={`hidden font-mono text-[9px] uppercase tracking-[.14em] sm:block ${state.cls}`}>{state.label}</span>
                            <span className="hidden text-right font-mono text-[10px] text-muted-foreground md:block">{formatDate(p.due_date)}</span>
                          </Link>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </CardContent>
            </Card>
          )}

          <Card>
            <CardHeader className="border-b border-[var(--line-2)]">
              <CardTitle className="flex items-center justify-between">
                My Tasks
                <Link to="/app/tasks" className="font-mono text-[10px] uppercase tracking-[.16em] text-cyan hover:underline">
                  Open board →
                </Link>
              </CardTitle>
            </CardHeader>
            <CardContent className="p-0">
              {data.myTasks.length === 0 ? (
                <EmptyState title="Nothing assigned" description="Tasks assigned to you will show up here." />
              ) : (
                <ul>
                  {data.myTasks.map((t) => (
                    <li key={t.id} className="flex items-center gap-4 border-b border-[var(--line-2)] px-5 py-3 last:border-0">
                      <span className="font-mono text-[9px] text-ink4">{t.status === 'completed' ? '☑' : '☐'}</span>
                      <span className="min-w-0 flex-1">
                        <b className={`block truncate text-[.88rem] font-medium ${t.status === 'completed' ? 'text-muted-foreground line-through' : ''}`}>{t.title}</b>
                        <span className="block truncate font-mono text-[9.5px] text-muted-foreground">{t.projects?.name ?? '—'} · due {formatDate(t.due_date)}</span>
                      </span>
                      <Badge variant={t.priority === 'urgent' ? 'destructive' : t.priority === 'high' ? 'warning' : 'outline'}>{t.priority}</Badge>
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>
        </div>

        {/* el column el yameen */}
        <div className="space-y-5">
          <Card>
            <CardHeader className="border-b border-[var(--line-2)]">
              <CardTitle className="flex items-center justify-between">
                Attendance Today
                <Link to="/app/attendance" className="font-mono text-[10px] uppercase tracking-[.16em] text-cyan hover:underline">
                  Log →
                </Link>
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-3 pt-4">
              <div className="text-[1.6rem] font-semibold leading-none tabular-nums">
                {presentToday}
                <em className="not-italic text-[.8rem] text-muted-foreground"> / {s.employees} present</em>
              </div>
              <Progress value={s.employees ? (presentToday / s.employees) * 100 : 0} />
              <div className="flex flex-wrap gap-1.5 pt-1">
                <Badge variant="success">present {data.attendanceToday.present ?? 0}</Badge>
                <Badge variant="warning">late {data.attendanceToday.late ?? 0}</Badge>
                <Badge variant="accent">leave {data.attendanceToday.leave ?? 0}</Badge>
                <Badge variant="destructive">absent {data.attendanceToday.absent ?? 0}</Badge>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="border-b border-[var(--line-2)]">
              <CardTitle className="flex items-center justify-between">
                Agenda
                <Link to="/app/calendar" className="font-mono text-[10px] uppercase tracking-[.16em] text-cyan hover:underline">
                  Calendar →
                </Link>
              </CardTitle>
            </CardHeader>
            <CardContent className="p-0">
              {data.upcomingEvents.length === 0 ? (
                <EmptyState title="No upcoming events" />
              ) : (
                <ul>
                  {data.upcomingEvents.map((ev) => (
                    <li key={ev.id} className="flex items-baseline gap-3 border-b border-[var(--line-2)] px-5 py-2.5 text-[.86rem] last:border-0">
                      <span className="font-mono text-[9.5px] text-muted-foreground">{formatDateTime(ev.start_at).split(',')[0]}</span>
                      <span className="min-w-0 flex-1 truncate">{ev.title}</span>
                      <span className="font-mono text-[9px] uppercase tracking-[.12em] text-ink4">{titleCase(ev.event_type)}</span>
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="border-b border-[var(--line-2)]">
              <CardTitle className="flex items-center justify-between">
                Announcements
                <Link to="/app/announcements" className="font-mono text-[10px] uppercase tracking-[.16em] text-cyan hover:underline">
                  All →
                </Link>
              </CardTitle>
            </CardHeader>
            <CardContent className="p-0">
              {data.announcements.length === 0 ? (
                <EmptyState title="No announcements" />
              ) : (
                <ul>
                  {data.announcements.map((a) => (
                    <li key={a.id} className="border-b border-[var(--line-2)] px-5 py-3 last:border-0">
                      <div className="flex items-center gap-2">
                        {a.pinned && <Badge variant="accent">Pinned</Badge>}
                        <p className="truncate text-[.86rem] font-medium">{a.title}</p>
                      </div>
                      <p className="mt-0.5 line-clamp-1 text-xs text-muted-foreground">{a.body}</p>
                      <p className="mt-0.5 font-mono text-[9px] text-ink4">
                        {a.profiles?.full_name} · {formatDate(a.published_at)}
                      </p>
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>
        </div>
      </div>

      {/* el activity ledger */}
      <Card>
        <CardHeader className="border-b border-[var(--line-2)]">
          <CardTitle className="flex items-center justify-between">
            Activity Ledger
            {hasPermission('audit_logs.view') && (
              <Link to="/admin/audit" className="font-mono text-[10px] uppercase tracking-[.16em] text-cyan hover:underline">
                Full audit →
              </Link>
            )}
          </CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          {data.recentActivity.length === 0 ? (
            <EmptyState title="No activity yet" />
          ) : (
            <ul>
              {data.recentActivity.map((a) => (
                <li key={a.id} className="flex items-center gap-4 border-b border-[var(--line-2)] px-5 py-2.5 last:border-0">
                  <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-[var(--line)] bg-secondary font-mono text-[9px] font-semibold text-muted-foreground">
                    {initials(a.profiles?.full_name)}
                  </span>
                  <p className="min-w-0 flex-1 truncate text-xs">
                    <span className="font-medium">{a.profiles?.full_name ?? 'System'}</span>
                    <span className="text-muted-foreground"> · {titleCase(a.action)}</span>
                  </p>
                  <span className="shrink-0 font-mono text-[9.5px] text-ink4">{formatDateTime(a.created_at)}</span>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      <p className="pb-2 font-mono text-[9px] uppercase tracking-[.22em] text-ink4">
        Unread notifications: {s.unreadNotifications} · <Link className="hover:text-foreground" to="/app/notifications">open center →</Link>
      </p>
    </div>
  );
}
