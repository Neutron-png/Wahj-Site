import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import type { ReactNode } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AuthProvider, useAuth } from './hooks/AuthContext';
import { ToastProvider } from './hooks/useToast';
import AppLayout from './layouts/AppLayout';
import Dashboard from './pages/app/Dashboard';
import ProjectsPage, { ProjectDetail } from './pages/app/Projects';
import TasksPage from './pages/app/Tasks';
import ClientsPage, { ClientDetail } from './pages/app/Clients';
import AttendancePage from './pages/app/Attendance';
import LeavePage from './pages/app/Leave';
import CalendarPage from './pages/app/CalendarPage';
import DocumentsPage from './pages/app/Documents';
import AnnouncementsPage from './pages/app/Announcements';
import NotificationsPage from './pages/app/Notifications';
import ProfilePage from './pages/app/Profile';
import IntegrationsPage from './pages/app/Integrations';
import SecurityPage from './pages/app/Security';
import WebmailPage from './pages/app/Webmail';
import EmployeesPage from './pages/admin/Employees';
import DepartmentsPage from './pages/admin/Departments';
import RolesPage from './pages/admin/Roles';
import AuditLogsPage from './pages/admin/AuditLogs';
import CompanySettingsPage from './pages/admin/CompanySettings';
import WebsiteContentPage from './pages/admin/Website';
import MediaLibraryPage from './pages/admin/MediaLibrary';
import { LoginPage, ForgotPasswordPage, ResetPasswordPage, SetupPage } from './pages/auth/AuthPages';
import { Card } from './components/ui';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: { retry: 1, staleTime: 15_000, refetchOnWindowFocus: false },
  },
});

/** el route guard bta3 el frontend - lel UI bas. kol API call w kol el data
 *  access by-et-enforce men el Worker + Supabase RLS bel esteqlal. */
function RequirePermission({ children, anyPerm }: { children: ReactNode; anyPerm?: string[] }) {
  const { session, me, loading, hasAnyPermission } = useAuth();
  const location = useLocation();
  if (loading) return null;
  if (!session) return <Navigate to="/login" state={{ from: location.pathname }} replace />;
  if (me && anyPerm && !hasAnyPermission(...anyPerm)) {
    return (
      <Card className="mx-auto max-w-md p-8 text-center">
        <h1 className="text-lg font-semibold">Access denied</h1>
        <p className="mt-2 text-sm text-muted-foreground">Your role does not include permission for this section.</p>
      </Card>
    );
  }
  return <>{children}</>;
}

function NotFound() {
  return (
    <div className="container-page py-24 text-center">
      <p className="font-mono text-6xl text-warm">404</p>
      <p className="mt-3 text-sm text-muted-foreground">The page you're looking for doesn't exist.</p>
    </div>
  );
}

export default function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <ToastProvider>
        <AuthProvider>
          <BrowserRouter>
            <Routes>
              {/* el website el 3am howa site WAHJ el asly el by-serving-ha el Worker
                  3ala `/` (ma3 el CMS content da5el feha). Fel `vite dev` betkon 3ala /site/.

              Auth */}
              <Route path="/login" element={<LoginPage />} />
              <Route path="/forgot-password" element={<ForgotPasswordPage />} />
              <Route path="/reset-password" element={<ResetPasswordPage />} />
              <Route path="/setup" element={<SetupPage />} />

              {/* el portal bta3 el employees */}
              <Route path="/dashboard" element={<Navigate to="/app" replace />} />
              <Route path="/app" element={<AppLayout />}>
                <Route index element={<RequirePermission anyPerm={['dashboard.view']}><Dashboard /></RequirePermission>} />
                <Route path="projects" element={<RequirePermission anyPerm={['projects.view']}><ProjectsPage /></RequirePermission>} />
                <Route path="projects/:id" element={<RequirePermission anyPerm={['projects.view']}><ProjectDetail /></RequirePermission>} />
                <Route path="tasks" element={<RequirePermission anyPerm={['tasks.view']}><TasksPage /></RequirePermission>} />
                <Route path="clients" element={<RequirePermission anyPerm={['clients.view']}><ClientsPage /></RequirePermission>} />
                <Route path="clients/:id" element={<RequirePermission anyPerm={['clients.view']}><ClientDetail /></RequirePermission>} />
                <Route path="calendar" element={<RequirePermission anyPerm={['calendar.view']}><CalendarPage /></RequirePermission>} />
                <Route path="attendance" element={<RequirePermission anyPerm={['attendance.view_own', 'attendance.view_all']}><AttendancePage /></RequirePermission>} />
                <Route path="leave" element={<RequirePermission anyPerm={['leave.view_own', 'leave.view_all']}><LeavePage /></RequirePermission>} />
                <Route path="documents" element={<RequirePermission anyPerm={['documents.view', 'documents.upload']}><DocumentsPage /></RequirePermission>} />
                <Route path="announcements" element={<RequirePermission anyPerm={['announcements.view']}><AnnouncementsPage /></RequirePermission>} />
                <Route path="notifications" element={<RequirePermission anyPerm={['notifications.view']}><NotificationsPage /></RequirePermission>} />
                <Route path="profile" element={<ProfilePage />} />
                <Route path="integrations" element={<IntegrationsPage />} />
                <Route path="security" element={<SecurityPage />} />
                <Route path="webmail" element={<WebmailPage />} />
                <Route path="*" element={<NotFound />} />
              </Route>

              {/* el admin panel */}
              <Route path="/admin" element={<AppLayout />}>
                <Route path="employees" element={<RequirePermission anyPerm={['employees.view']}><EmployeesPage /></RequirePermission>} />
                <Route path="departments" element={<RequirePermission anyPerm={['departments.view']}><DepartmentsPage /></RequirePermission>} />
                <Route path="roles" element={<RequirePermission anyPerm={['roles.view']}><RolesPage /></RequirePermission>} />
                <Route path="audit" element={<RequirePermission anyPerm={['audit_logs.view']}><AuditLogsPage /></RequirePermission>} />
                <Route path="settings" element={<RequirePermission anyPerm={['settings.view', 'settings.update']}><CompanySettingsPage /></RequirePermission>} />
                <Route path="website" element={<RequirePermission anyPerm={['site.manage']}><WebsiteContentPage /></RequirePermission>} />
                <Route path="media" element={<RequirePermission anyPerm={['site.manage']}><MediaLibraryPage /></RequirePermission>} />
                <Route path="*" element={<NotFound />} />
              </Route>

              {/* `/` howa site WAHJ el 3am (el Worker el by-serving-ha). law el React app
                  yet-fata7 3ala `/` 3ala tool (3an taree2 fel vite dev), by-baat el users 3ala el login. */}
              <Route path="/" element={<Navigate to="/login" replace />} />
              <Route path="*" element={<NotFound />} />
            </Routes>
          </BrowserRouter>
        </AuthProvider>
      </ToastProvider>
    </QueryClientProvider>
  );
}
