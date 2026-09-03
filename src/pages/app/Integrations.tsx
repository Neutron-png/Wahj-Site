import { useEffect, useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Calendar, CheckCircle2, RefreshCw, Unplug, XCircle } from 'lucide-react';
import { get, post } from '../../lib/api';
import { useToast } from '../../hooks/useToast';
import { Badge, Button, Card, CardContent, CardHeader, CardTitle, Dialog, EmptyState, ErrorState, Field, LoadingBlock, Select, Switch, Table, TD, TH, THead, TR } from '../../components/ui';
import { formatDateTime } from '../../lib/utils';
import { usePageTitle } from '../../hooks/usePageTitle';

type Status = {
  configured: boolean;
  connected: boolean;
  scopes: string[];
  connection: {
    google_email: string;
    scope: string;
    sync_enabled: boolean;
    selected_calendar_id: string | null;
    selected_calendar_name: string | null;
    last_sync_at: string | null;
    last_sync_error: string | null;
    created_at: string;
  } | null;
};
type GCal = { id: string; summary: string; primary: boolean; accessRole: string };

export default function IntegrationsPage() {
  usePageTitle('Integrations');
  const qc = useQueryClient();
  const { toast } = useToast();
  const [searchParams] = useState(() => new URL(window.location.href).searchParams);
  const [calPickerOpen, setCalPickerOpen] = useState(false);
  const [connecting, setConnecting] = useState(false);

  const connect = useMutation({
    mutationFn: () => get<{ url: string }>('/api/integrations/google/authorize'),
    onSuccess: ({ url }) => {
      window.location.href = url;
    },
    onError: (err) => {
      setConnecting(false);
      toast({ title: 'Could not start Google connection', description: err instanceof Error ? err.message : undefined, variant: 'error' });
    },
  });

  useEffect(() => {
    if (searchParams.get('google_connected')) {
      toast({ title: 'Google Calendar connected', variant: 'success' });
      window.history.replaceState({}, '', '/app/integrations');
      void qc.invalidateQueries({ queryKey: ['google-status'] });
    }
    const err = searchParams.get('google_error');
    if (err) {
      toast({ title: 'Google connection failed', description: err, variant: 'error' });
      window.history.replaceState({}, '', '/app/integrations');
    }
  }, []);

  const statusQuery = useQuery({ queryKey: ['google-status'], queryFn: () => get<Status>('/api/integrations/google/status') });

  const disconnect = useMutation({
    mutationFn: () => post('/api/integrations/google/disconnect'),
    onSuccess: () => {
      toast({ title: 'Disconnected from Google', variant: 'success' });
      void qc.invalidateQueries({ queryKey: ['google-status'] });
      void qc.invalidateQueries({ queryKey: ['calendar'] });
    },
    onError: (err) => toast({ title: 'Disconnect failed', description: err instanceof Error ? err.message : undefined, variant: 'error' }),
  });

  const sync = useMutation({
    mutationFn: () => post<{ imported: number; pruned: number }>('/api/integrations/google/sync'),
    onSuccess: (d) => {
      toast({ title: 'Sync complete', description: `${d.imported} events imported, ${d.pruned} removed.`, variant: 'success' });
      void qc.invalidateQueries({ queryKey: ['google-status'] });
      void qc.invalidateQueries({ queryKey: ['calendar'] });
    },
    onError: (err) => toast({ title: 'Sync failed', description: err instanceof Error ? err.message : undefined, variant: 'error' }),
  });

  if (statusQuery.isLoading) return <LoadingBlock />;
  if (statusQuery.error) return <ErrorState message={statusQuery.error instanceof Error ? statusQuery.error.message : 'Failed to load integration status.'} onRetry={() => void statusQuery.refetch()} />;
  const status = statusQuery.data!;
  const conn = status.connection;

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <h1 className="text-xl font-semibold tracking-tight">Integrations</h1>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Calendar size={16} /> Google Calendar
            {status.connected ? <Badge variant="success"><CheckCircle2 size={10} className="mr-1" />Connected</Badge> : <Badge variant="outline">Not connected</Badge>}
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          {!status.configured ? (
            <EmptyState
              title="Google Calendar OAuth is not configured on this deployment"
              description="The server needs GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET and GOOGLE_REDIRECT_URI secrets. See docs/google-calendar-setup.md for the exact setup steps."
            />
          ) : !conn ? (
            <div className="space-y-3">
              <p className="text-sm text-muted-foreground">
                Connect your Google account to see your calendar events alongside company events, and mirror company meetings to your Google Calendar.
              </p>
              <p className="text-xs text-muted-foreground">
                Requested permissions: view and manage events on your calendars, see your email address. No Gmail or Drive access is requested.
              </p>
              <Button variant="accent" onClick={() => { setConnecting(true); connect.mutate(); }} loading={connecting}>
                Connect Google Calendar
              </Button>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="grid gap-2 text-sm sm:grid-cols-2">
                <p><span className="text-muted-foreground">Google account:</span> {conn.google_email}</p>
                <p><span className="text-muted-foreground">Connected since:</span> {formatDateTime(conn.created_at)}</p>
                <p><span className="text-muted-foreground">Calendar:</span> {conn.selected_calendar_name ?? 'Not selected'}</p>
                <p><span className="text-muted-foreground">Last sync:</span> {conn.last_sync_at ? formatDateTime(conn.last_sync_at) : 'Never'}</p>
              </div>
              {conn.last_sync_error && (
                <p className="flex items-center gap-2 rounded-md bg-destructive/10 px-3 py-2 text-xs text-destructive">
                  <XCircle size={14} /> {conn.last_sync_error}
                </p>
              )}
              <div className="flex flex-wrap gap-2">
                {!conn.selected_calendar_id && (
                  <Button size="sm" onClick={() => setCalPickerOpen(true)}>Select Calendar</Button>
                )}
                <Button size="sm" variant="outline" onClick={() => sync.mutate()} loading={sync.isPending} disabled={!conn.selected_calendar_id || !conn.sync_enabled}>
                  <RefreshCw size={14} /> Sync Now
                </Button>
                <Button size="sm" variant="ghost" onClick={() => setCalPickerOpen(true)}>Change Calendar</Button>
                <Button size="sm" variant="destructive" onClick={() => disconnect.mutate()} loading={disconnect.isPending}>
                  <Unplug size={14} /> Disconnect
                </Button>
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle>Scopes Requested</CardTitle></CardHeader>
        <CardContent>
          <ul className="list-inside list-disc space-y-1 text-xs text-muted-foreground">
            {status.scopes.map((s) => (
              <li key={s} className="font-mono">{s}</li>
            ))}
          </ul>
          <p className="mt-3 text-xs text-muted-foreground">Access tokens are encrypted (AES-256-GCM) at rest. Disconnecting revokes the grant with Google and deletes stored tokens.</p>
        </CardContent>
      </Card>

      {calPickerOpen && conn && <CalendarPicker onClose={() => setCalPickerOpen(false)} />}
    </div>
  );
}

function CalendarPicker({ onClose }: { onClose: () => void }) {
  const qc = useQueryClient();
  const { toast } = useToast();
  const [selected, setSelected] = useState<string>('');
  const [enabled, setEnabled] = useState(true);
  const { data, isLoading, error } = useQuery({ queryKey: ['google-calendars'], queryFn: () => get<GCal[]>('/api/integrations/google/calendars') });

  const save = useMutation({
    mutationFn: () => {
      const cal = (data ?? []).find((c) => c.id === selected);
      return post('/api/integrations/google/select-calendar', { calendarId: selected, calendarName: cal?.summary ?? selected, enabled });
    },
    onSuccess: () => {
      toast({ title: 'Calendar selected', variant: 'success' });
      void qc.invalidateQueries({ queryKey: ['google-status'] });
      onClose();
    },
    onError: (err) => toast({ title: 'Save failed', description: err instanceof Error ? err.message : undefined, variant: 'error' }),
  });

  return (
    <Dialog open onClose={onClose} title="Select Your Google Calendar">
      {isLoading ? (
        <LoadingBlock />
      ) : error ? (
        <ErrorState message={error instanceof Error ? error.message : 'Could not list calendars.'} />
      ) : (
        <div className="space-y-4">
          <Field label="Calendar" required>
            <Select value={selected} onChange={(e) => setSelected(e.target.value)}>
              <option value="" disabled>Select…</option>
              {(data ?? []).map((c) => (
                <option key={c.id} value={c.id}>
                  {c.summary} {c.primary ? '(primary)' : ''}
                </option>
              ))}
            </Select>
          </Field>
          <span className="flex items-center gap-2 text-sm">
            <Switch checked={enabled} onChange={setEnabled} label="Enable sync" /> Enable two-way event sync
          </span>
          <Table>
            <THead>
              <TR>
                <TH>Calendar</TH>
                <TH>Access</TH>
              </TR>
            </THead>
            <tbody>
              {(data ?? []).slice(0, 5).map((c) => (
                <TR key={c.id}>
                  <TD>{c.summary}</TD>
                  <TD className="text-muted-foreground">{c.accessRole}</TD>
                </TR>
              ))}
            </tbody>
          </Table>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={onClose}>Cancel</Button>
            <Button onClick={() => save.mutate()} loading={save.isPending} disabled={!selected}>Save</Button>
          </div>
        </div>
      )}
    </Dialog>
  );
}
