import { useEffect, useState } from 'react';
import { Link, NavLink, Outlet, Navigate, useLocation } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { get } from '../lib/api';
import { useAuth } from '../hooks/AuthContext';
import { isSupabaseConfigured } from '../lib/supabase';
import MfaSetup from '../pages/auth/MfaSetup';
import { Wordmark } from '../components/Wordmark';
import { Avatar, Badge, Button, Spinner } from '../components/ui';
import { useToast } from '../hooks/useToast';
import { cn } from '../lib/utils';
import { Bell, Calendar, ClipboardList, FileText, FolderKanban, LayoutDashboard, LogOut, Megaphone, Building2, Briefcase, Clock, Shield, Settings, Users, Plug, Menu, X, User, Globe, Mail, Image, ExternalLink } from 'lucide-react';

type NavItem = { to: string; label: string; icon: React.ElementType; perm?: string; anyPerm?: string[]; end?: boolean };

const NAV: { section: string; items: NavItem[] }[] = [
  {
    section: 'Workspace',
    items: [
      { to: '/app', label: 'Dashboard', icon: LayoutDashboard, perm: 'dashboard.view', end: true },
      { to: '/app/projects', label: 'Projects', icon: FolderKanban, perm: 'projects.view' },
      { to: '/app/tasks', label: 'Tasks', icon: ClipboardList, perm: 'tasks.view' },
      { to: '/app/clients', label: 'Clients', icon: Briefcase, perm: 'clients.view' },
      { to: '/app/calendar', label: 'Calendar', icon: Calendar, perm: 'calendar.view' },
      { to: '/app/webmail', label: 'Webmail', icon: Mail },
    ],
  },
  {
    section: 'People & Time',
    items: [
      { to: '/app/attendance', label: 'Attendance', icon: Clock, anyPerm: ['attendance.view_own', 'attendance.view_all'] },
      { to: '/app/leave', label: 'Leave', icon: Building2, anyPerm: ['leave.view_own', 'leave.view_all'] },
      { to: '/app/documents', label: 'Documents', icon: FileText, anyPerm: ['documents.view', 'documents.upload'] },
      { to: '/app/announcements', label: 'Announcements', icon: Megaphone, perm: 'announcements.view' },
      { to: '/app/notifications', label: 'Notifications', icon: Bell, perm: 'notifications.view' },
    ],
  },
  {
    section: 'Administration',
    items: [
      { to: '/admin/employees', label: 'Employees', icon: Users, perm: 'employees.view' },
      { to: '/admin/departments', label: 'Departments', icon: Building2, perm: 'departments.view' },
      { to: '/admin/roles', label: 'Roles & Permissions', icon: Shield, perm: 'roles.view' },
      { to: '/admin/audit', label: 'Audit Logs', icon: Shield, perm: 'audit_logs.view' },
      { to: '/admin/settings', label: 'Company Settings', icon: Settings, anyPerm: ['settings.view', 'settings.update'] },
      { to: '/admin/website', label: 'Website Content', icon: Globe, perm: 'site.manage' },
      { to: '/admin/media', label: 'Media Library', icon: Image, perm: 'site.manage' },
    ],
  },
  {
    section: 'Account',
    items: [
      { to: '/app/profile', label: 'My Profile', icon: User, end: true },
      { to: '/app/integrations', label: 'Integrations', icon: Plug, end: true },
      { to: '/app/security', label: 'Security & Sessions', icon: Shield, end: true },
    ],
  },
];

function LiveSiteLink() {
  const { data } = useQuery({
    queryKey: ['site-url'],
    queryFn: () => get<{ siteUrl: string }>('/api/site-url'),
    staleTime: 5 * 60_000,
    retry: false,
  });
  const url = data?.siteUrl;
  if (!url) return null;
  return (
    <a href={url} target="_blank" rel="noopener noreferrer" title="View Live Site" aria-label="View Live Site" className="flex items-center gap-1.5 rounded-md px-2 py-1.5 text-xs text-muted-foreground hover:bg-secondary hover:text-foreground">
      <ExternalLink size={14} /> <span className="hidden sm:inline">Live Site</span>
    </a>
  );
}

function UnreadBadge() {
  const [count, setCount] = useState(0);
  const location = useLocation();
  useEffect(() => {
    let active = true;
    const tick = async () => {
      try {
        const d = await get<{ count: number }>('/api/notifications/unread-count');
        if (active) setCount(d.count);
      } catch { /* 3ade, me4 mohem */ }
    };
    void tick();
    const interval = setInterval(tick, 30_000);
    return () => {
      active = false;
      clearInterval(interval);
    };
  }, [location.pathname]);
  return count > 0 ? <span className="ml-auto rounded-full bg-accent px-1.5 text-[10px] font-semibold text-accent-foreground">{count}</span> : null;
}

export default function AppLayout() {
  const { session, me, loading, mfaRequired, signOut } = useAuth();
  const location = useLocation();
  const [mobileOpen, setMobileOpen] = useState(false);
  const { toast } = useToast();

  useEffect(() => setMobileOpen(false), [location.pathname]);

  if (mfaRequired) return <MfaSetup />;

  if (loading) {
    if (!isSupabaseConfigured) {
      return (
        <div className="flex min-h-screen flex-col items-center justify-center gap-4 p-6 text-center">
          <Wordmark />
          <p className="mono-label mt-4">Preview mode</p>
          <p className="max-w-md text-sm text-muted-foreground">
            Supabase is not configured, so the portal cannot load. Add your project URL + publishable key to{' '}
            <code className="font-mono text-warm">.env.local</code> and server secrets to{' '}
            <code className="font-mono text-warm">.dev.vars</code>, then restart <code className="font-mono">npm run dev</code>.
          </p>
          <a href="/" className="btn-wahj mt-2">
            ← Back to the website
          </a>
        </div>
      );
    }
    return (
      <div className="flex min-h-screen items-center justify-center">
        <Spinner />
      </div>
    );
  }
  if (!session) return <Navigate to="/login" state={{ from: location.pathname }} replace />;

  // el accounts el mo3tala bet-2afal 5olos - el server by-enforce el 7aga dee kaman.
  if (me && !me.profile.is_active) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-4 p-6 text-center">
        <Badge variant="destructive">Account disabled</Badge>
        <p className="max-w-sm text-sm text-muted-foreground">Your account has been deactivated. Please contact your administrator.</p>
        <Button variant="outline" onClick={() => void signOut()}>
          Sign out
        </Button>
      </div>
    );
  }

  const canSee = (item: NavItem) => {
    if (item.perm) return me?.permissions.includes(item.perm) ?? false;
    if (item.anyPerm) return item.anyPerm.some((p) => me?.permissions.includes(p)) ?? false;
    return true;
  };

  const handleSignOut = async () => {
    await signOut();
    toast({ title: 'Signed out', variant: 'info' });
  };

  let n = 0;
  const sidebar = (
    <div className="flex h-full flex-col">
      <div className="flex h-14 items-center justify-between border-b px-4">
        <Wordmark />
        <button className="md:hidden" onClick={() => setMobileOpen(false)} aria-label="Close menu">
          <X size={18} />
        </button>
      </div>
      <nav className="flex-1 space-y-5 overflow-y-auto px-3 py-3" aria-label="Application">
        {NAV.map((group) => {
          const visible = group.items.filter(canSee);
          if (visible.length === 0) return null;
          return (
            <div key={group.section}>
              <p className="px-2 pb-1.5 font-mono text-[9px] uppercase tracking-[.22em] text-ink4">{group.section}</p>
              <div className="space-y-px">
                {visible.map((item) => {
                  n += 1;
                  const num = String(n).padStart(2, '0');
                  return (
                    <NavLink
                      key={item.to}
                      to={item.to}
                      end={item.end}
                      className={({ isActive }) =>
                        cn(
                          'flex items-baseline gap-2.5 border-l-2 py-[.44rem] pl-2.5 pr-2 text-[.88rem] transition-colors',
                          isActive
                            ? 'border-cyan bg-cyan/5 font-medium text-foreground'
                            : 'border-transparent text-muted-foreground hover:bg-secondary/50 hover:text-foreground',
                        )
                      }
                    >
                      <span className={cn('font-mono text-[9px]', n % 2 ? 'text-ink4' : 'text-ink4')}>{num}</span>
                      <span className="truncate">{item.label}</span>
                      {item.to === '/app/notifications' && <UnreadBadge />}
                    </NavLink>
                  );
                })}
              </div>
            </div>
          );
        })}
      </nav>
      <div className="border-t border-[var(--line-2)] px-3 py-3">
        <div className="flex items-center gap-2.5 rounded-[3px] border border-[var(--line)] bg-secondary/50 px-2.5 py-2">
          <Avatar name={me?.profile.full_name} url={me?.profile.avatar_url} size={28} />
          <div className="min-w-0 flex-1">
            <b className="block truncate text-[.8rem] font-medium">{me?.profile.full_name}</b>
            <span className="block truncate font-mono text-[9px] text-muted-foreground">
              {me?.roles[0]?.name ?? 'Member'}
            </span>
          </div>
          <button
            onClick={handleSignOut}
            aria-label="Sign out"
            title="Sign out"
            className="p-1 text-muted-foreground transition-colors hover:text-destructive"
          >
            <LogOut size={14} />
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen">
      <aside className="fixed inset-y-0 left-0 z-40 hidden w-56 border-r bg-background md:block">{sidebar}</aside>
      {mobileOpen && (
        <div className="fixed inset-0 z-50 md:hidden">
          <div className="absolute inset-0 bg-black/70" onClick={() => setMobileOpen(false)} />
          <aside className="absolute inset-y-0 left-0 w-64 border-r bg-background">{sidebar}</aside>
        </div>
      )}
      <div className="flex min-w-0 flex-1 flex-col md:pl-56">
        <header className="sticky top-0 z-30 flex h-14 items-center justify-between border-b bg-background/95 px-4 backdrop-blur md:px-6">
          <div className="flex items-center gap-2">
            <button className="md:hidden" onClick={() => setMobileOpen(true)} aria-label="Open menu">
              <Menu size={18} />
            </button>
            <LiveSiteLink />
            <Link to="/app/notifications" className="relative rounded-[3px] p-2 text-muted-foreground transition-colors hover:text-foreground" aria-label="Notifications">
              <Bell size={16} />
              <UnreadBadge />
            </Link>
          </div>
          <div className="flex items-center gap-3">
            <Link to="/app/profile" className="flex items-center gap-2.5 rounded-[3px] px-1.5 py-1 transition-colors hover:bg-secondary" aria-label="Profile">
              <Avatar name={me?.profile.full_name} url={me?.profile.avatar_url} size={26} />
              <span className="hidden text-xs font-medium sm:block">{me?.profile.full_name}</span>
              <span className="hidden font-mono text-[9px] uppercase tracking-[.18em] text-ink4 md:block">
                {me?.roles[0]?.key ?? 'member'}
              </span>
            </Link>
            <Button variant="ghost" size="icon" onClick={handleSignOut} aria-label="Sign out" title="Sign out">
              <LogOut size={15} />
            </Button>
          </div>
        </header>
        <main className="mx-auto w-full max-w-[1400px] flex-1 px-4 py-6 md:px-8">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
