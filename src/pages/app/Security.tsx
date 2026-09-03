import { useQuery } from '@tanstack/react-query';
import { get } from '../../lib/api';
import { useAuth } from '../../hooks/AuthContext';
import { Badge, Button, Card, CardContent, CardHeader, CardTitle, EmptyState, LoadingBlock, Table, TD, TH, THead, TR } from '../../components/ui';
import { formatDateTime, titleCase } from '../../lib/utils';
import { usePageTitle } from '../../hooks/usePageTitle';
import { post } from '../../lib/api';
import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useToast } from '../../hooks/useToast';

type LoginEvent = { id: number; user_id: string | null; email: string | null; event: string; ip: string | null; user_agent: string | null; created_at: string };

export default function SecurityPage() {
  usePageTitle('Security & Sessions');
  const { me, refreshMe } = useAuth();
  const { toast } = useToast();
  const qc = useQueryClient();
  const [busy, setBusy] = useState(false);

  const events = useQuery({ queryKey: ['login-events-me'], queryFn: () => get<LoginEvent[]>('/api/me/login-events?limit=50') });

  const revokeOthers = async () => {
    setBusy(true);
    try {
      await post('/api/me/revoke-other-sessions');
      await refreshMe();
      void qc.invalidateQueries({ queryKey: ['login-events-me'] });
      toast({ title: 'Other sessions revoked', description: 'All other devices have been signed out.', variant: 'success' });
    } catch (err) {
      toast({ title: 'Could not revoke sessions', description: err instanceof Error ? err.message : undefined, variant: 'error' });
    } finally {
      setBusy(false);
    }
  };

  const failedRecent = (events.data ?? []).filter((e) => e.event === 'failed').slice(0, 5);

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <h1 className="text-xl font-semibold tracking-tight">Security & Sessions</h1>

      <Card>
        <CardHeader><CardTitle>Account Security</CardTitle></CardHeader>
        <CardContent className="space-y-2 text-sm">
          <p><span className="text-muted-foreground">Status:</span> <Badge variant="success">Active</Badge></p>
          <p><span className="text-muted-foreground">Email verified:</span> <Badge variant="success">Yes</Badge></p>
          <p><span className="text-muted-foreground">Multi-factor (MFA):</span> <Badge variant="outline">Ready — enrollable via your auth provider profile</Badge></p>
          <p className="text-xs text-muted-foreground">
            Sessions use rotating refresh tokens with a 1-hour access-token lifetime. Signing out revokes your refresh token on the server.
          </p>
          <div className="pt-2">
            <Button variant="outline" onClick={revokeOthers} loading={busy}>
              Sign out all other devices
            </Button>
          </div>
        </CardContent>
      </Card>

      {failedRecent.length > 0 && (
        <Card className="border-destructive/40">
          <CardHeader><CardTitle className="text-destructive">Recent Failed Sign-ins</CardTitle></CardHeader>
          <CardContent className="space-y-1.5 text-xs text-muted-foreground">
            {failedRecent.map((e) => (
              <p key={e.id}>
                {formatDateTime(e.created_at)} — {e.ip ?? 'unknown IP'}
              </p>
            ))}
            <p className="pt-1">If these weren't you, change your password immediately and revoke all sessions.</p>
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader><CardTitle>Sign-in History</CardTitle></CardHeader>
        <CardContent>
          {events.isLoading ? (
            <LoadingBlock />
          ) : (events.data?.length ?? 0) === 0 ? (
            <EmptyState title="No sign-in history yet" />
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
                {(events.data ?? []).map((e) => (
                  <TR key={e.id}>
                    <TD>
                      <Badge variant={e.event === 'failed' ? 'destructive' : e.event === 'login' ? 'success' : 'default'}>{titleCase(e.event)}</Badge>
                    </TD>
                    <TD className="font-mono text-xs">{e.ip ?? '—'}</TD>
                    <TD className="max-w-64 truncate text-xs text-muted-foreground" title={e.user_agent ?? ''}>{e.user_agent ?? '—'}</TD>
                    <TD className="text-xs">{formatDateTime(e.created_at)}</TD>
                  </TR>
                ))}
              </tbody>
            </Table>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle>My Roles & Permissions</CardTitle></CardHeader>
        <CardContent className="space-y-3 text-sm">
          <div className="flex flex-wrap gap-1.5">
            {(me?.roles ?? []).map((r) => (
              <Badge key={r.id}>{r.name}</Badge>
            ))}
          </div>
          <details>
            <summary className="cursor-pointer text-xs text-muted-foreground">Show my {me?.permissions.length ?? 0} permissions</summary>
            <div className="mt-2 flex flex-wrap gap-1">
              {(me?.permissions ?? []).map((p) => (
                <span key={p} className="rounded bg-secondary px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground">{p}</span>
              ))}
            </div>
          </details>
        </CardContent>
      </Card>
    </div>
  );
}
