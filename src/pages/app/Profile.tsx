import { useState, type FormEvent } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useAuth } from '../../hooks/AuthContext';
import { patch, post, get } from '../../lib/api';
import { useToast } from '../../hooks/useToast';
import { Avatar, Badge, Button, Card, CardContent, CardHeader, CardTitle, Field, Input, Table, TD, TH, THead, TR } from '../../components/ui';
import { formatDateTime, titleCase } from '../../lib/utils';
import { usePageTitle } from '../../hooks/usePageTitle';

type LoginEvent = { id: number; event: string; ip: string | null; user_agent: string | null; created_at: string };

export default function ProfilePage() {
  usePageTitle('My Profile');
  const { me, refreshMe } = useAuth();
  const { toast } = useToast();
  const [busy, setBusy] = useState(false);
  const loginEvents = useQuery({ queryKey: ['login-events-me'], queryFn: () => get<LoginEvent[]>('/api/me/login-events') });

  const saveProfile = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setBusy(true);
    const f = new FormData(e.currentTarget);
    try {
      await patch('/api/me', { fullName: String(f.get('fullName')), avatarUrl: String(f.get('avatarUrl')) || null });
      await refreshMe();
      toast({ title: 'Profile updated', variant: 'success' });
    } catch (err) {
      toast({ title: 'Update failed', description: err instanceof Error ? err.message : undefined, variant: 'error' });
    } finally {
      setBusy(false);
    }
  };

  const changePassword = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    setBusy(true);
    try {
      await post('/api/me/change-password', { currentPassword: String(f.get('current')), newPassword: String(f.get('next')) });
      (e.target as HTMLFormElement).reset();
      toast({ title: 'Password changed', description: 'Other sessions may need to sign in again.', variant: 'success' });
    } catch (err) {
      toast({ title: 'Password change failed', description: err instanceof Error ? err.message : undefined, variant: 'error' });
    } finally {
      setBusy(false);
    }
  };

  if (!me) return null;

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div className="flex items-center gap-4">
        <Avatar name={me.profile.full_name} url={me.profile.avatar_url} size={64} />
        <div>
          <h1 className="text-xl font-semibold tracking-tight">{me.profile.full_name}</h1>
          <p className="text-xs text-muted-foreground">{me.profile.email}</p>
          <div className="mt-1.5 flex flex-wrap gap-1.5">
            {me.roles.map((r) => (
              <Badge key={r.id} variant={r.key === 'super_admin' ? 'destructive' : 'default'}>{r.name}</Badge>
            ))}
            {me.employee && <Badge variant="outline">{me.employee.employee_code}</Badge>}
          </div>
        </div>
      </div>

      <Card>
        <CardHeader><CardTitle>Profile</CardTitle></CardHeader>
        <CardContent>
          <form onSubmit={saveProfile} className="grid gap-4 sm:grid-cols-2">
            <Field label="Full Name" required><Input name="fullName" required maxLength={120} defaultValue={me.profile.full_name} /></Field>
            <Field label="Avatar URL" hint="Link to your profile picture"><Input name="avatarUrl" type="url" defaultValue={me.profile.avatar_url ?? ''} /></Field>
            <div className="sm:col-span-2">
              <Button type="submit" loading={busy}>Save Profile</Button>
            </div>
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle>Change Password</CardTitle></CardHeader>
        <CardContent>
          <form onSubmit={changePassword} className="grid gap-4 sm:grid-cols-2">
            <Field label="Current Password" required><Input name="current" type="password" required autoComplete="current-password" /></Field>
            <Field label="New Password" required hint="Minimum 12 characters"><Input name="next" type="password" required minLength={12} autoComplete="new-password" /></Field>
            <div className="sm:col-span-2">
              <Button type="submit" variant="outline" loading={busy}>Update Password</Button>
            </div>
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle>My Employment</CardTitle></CardHeader>
        <CardContent className="grid gap-2 text-sm sm:grid-cols-2">
          <p><span className="text-muted-foreground">Employee code:</span> {me.employee?.employee_code ?? '—'}</p>
          <p><span className="text-muted-foreground">Department:</span> {me.employee?.departments?.name ?? '—'}</p>
          <p><span className="text-muted-foreground">Status:</span> {me.employee ? titleCase(me.employee.status) : '—'}</p>
          <p><span className="text-muted-foreground">MFA:</span> {me.profile.mfa_enrolled ? 'Enabled' : 'Not enrolled'}</p>
          <p><span className="text-muted-foreground">Last sign-in:</span> {me.profile.last_login_at ? formatDateTime(me.profile.last_login_at) : '—'}</p>
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle>Recent Sign-in Activity</CardTitle></CardHeader>
        <CardContent>
          {(loginEvents.data?.length ?? 0) === 0 ? (
            <p className="text-xs text-muted-foreground">No sign-in history yet.</p>
          ) : (
            <Table>
              <THead>
                <TR>
                  <TH>Event</TH>
                  <TH>IP</TH>
                  <TH>Device</TH>
                  <TH>When</TH>
                </TR>
              </THead>
              <tbody>
                {(loginEvents.data ?? []).map((ev) => (
                  <TR key={ev.id}>
                    <TD>
                      <Badge variant={ev.event === 'failed' ? 'destructive' : ev.event === 'login' ? 'success' : 'default'}>{titleCase(ev.event)}</Badge>
                    </TD>
                    <TD className="font-mono text-xs">{ev.ip ?? '—'}</TD>
                    <TD className="max-w-56 truncate text-xs text-muted-foreground">{ev.user_agent ?? '—'}</TD>
                    <TD className="text-xs">{formatDateTime(ev.created_at)}</TD>
                  </TR>
                ))}
              </tbody>
            </Table>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
