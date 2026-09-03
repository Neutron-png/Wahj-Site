import { useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { get } from '../../lib/api';
import { Badge, Input, LoadingBlock, Pagination, Select, Table, TD, TH, THead, TR, Tabs } from '../../components/ui';
import { formatDateTime, titleCase } from '../../lib/utils';
import { usePageTitle } from '../../hooks/usePageTitle';

type AuditRow = {
  id: number;
  action: string;
  entity: string;
  entity_id: string | null;
  actor_email: string | null;
  actor: { full_name: string; email: string } | null;
  ip: string | null;
  user_agent: string | null;
  before: Record<string, unknown> | null;
  after: Record<string, unknown> | null;
  created_at: string;
};

export default function AuditLogsPage() {
  usePageTitle('Audit Logs');
  const [searchParams, setSearchParams] = useSearchParams();
  const tab = searchParams.get('tab') ?? 'audit';
  const page = Number(searchParams.get('page') ?? 1);
  const search = searchParams.get('q') ?? '';
  const entity = searchParams.get('entity') ?? '';

  const setParam = (key: string, value: string) => {
    const next = new URLSearchParams(searchParams);
    if (value) next.set(key, value);
    else next.delete(key);
    if (key !== 'page') next.delete('page');
    setSearchParams(next);
  };

  const auditQuery = useQuery({
    queryKey: ['audit-logs', page, search, entity],
    queryFn: () => get<{ items: AuditRow[]; page: number; perPage: number; total: number }>(`/api/audit-logs?page=${page}&perPage=20${search ? `&search=${encodeURIComponent(search)}` : ''}${entity ? `&entity=${entity}` : ''}`),
    enabled: tab === 'audit',
  });

  const loginQuery = useQuery({
    queryKey: ['login-events-admin', page, search],
    queryFn: () => get<{ items: { id: number; email: string | null; event: string; ip: string | null; user_agent: string | null; created_at: string }[]; page: number; perPage: number; total: number }>(`/api/login-events?page=${page}&perPage=25${search ? `&search=${encodeURIComponent(search)}` : ''}`),
    enabled: tab === 'logins',
  });

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-xl font-semibold tracking-tight">Security Logs</h1>
        <p className="text-xs text-muted-foreground">Immutable audit trail of every sensitive action, plus authentication events.</p>
      </div>

      <Tabs
        tabs={[
          { key: 'audit', label: 'Audit Trail' },
          { key: 'logins', label: 'Authentication Events' },
        ]}
        active={tab}
        onChange={(k) => setParam('tab', k)}
      />

      <div className="flex flex-wrap gap-2">
        {tab === 'audit' ? (
          <>
            <Input placeholder="Search action / actor…" defaultValue={search} onKeyDown={(e) => e.key === 'Enter' && setParam('q', (e.target as HTMLInputElement).value)} className="max-w-64" aria-label="Search audit logs" />
            <Select value={entity} onChange={(e) => setParam('entity', e.target.value)} className="max-w-48" aria-label="Entity">
              <option value="">All entities</option>
              {['employee', 'project', 'task', 'client', 'attendance', 'leave_request', 'document', 'announcement', 'calendar_event', 'company_settings', 'profile', 'role', 'google_calendar_connection', 'leave_type', 'department'].map((e) => (
                <option key={e} value={e}>{titleCase(e)}</option>
              ))}
            </Select>
          </>
        ) : (
          <Input placeholder="Search email…" defaultValue={search} onKeyDown={(e) => e.key === 'Enter' && setParam('q', (e.target as HTMLInputElement).value)} className="max-w-64" aria-label="Search login events" />
        )}
      </div>

      {tab === 'audit' && (
        auditQuery.isLoading ? <LoadingBlock /> : auditQuery.error ? <div className="text-xs text-destructive">{(auditQuery.error as Error).message}</div> : (
          <>
            <Table>
              <THead>
                <TR>
                  <TH>When</TH>
                  <TH>Actor</TH>
                  <TH>Action</TH>
                  <TH>Entity</TH>
                  <TH>IP</TH>
                  <TH>Change</TH>
                </TR>
              </THead>
              <tbody>
                {(auditQuery.data?.items ?? []).map((r) => (
                  <TR key={r.id}>
                    <TD className="whitespace-nowrap text-xs">{formatDateTime(r.created_at)}</TD>
                    <TD>
                      <p className="text-xs font-medium">{r.actor?.full_name ?? 'System'}</p>
                      <p className="text-[11px] text-muted-foreground">{r.actor_email ?? '—'}</p>
                    </TD>
                    <TD><span className="font-mono text-xs">{r.action}</span></TD>
                    <TD>
                      <Badge variant="outline">{r.entity}</Badge>
                    </TD>
                    <TD className="font-mono text-[11px]">{r.ip ?? '—'}</TD>
                    <TD>
                      <details>
                        <summary className="cursor-pointer text-[11px] text-muted-foreground">before / after</summary>
                        <pre className="mt-1 max-w-md overflow-x-auto rounded bg-secondary/60 p-2 text-[10px]">{JSON.stringify({ before: r.before, after: r.after }, null, 1)}</pre>
                      </details>
                    </TD>
                  </TR>
                ))}
                {(auditQuery.data?.items.length ?? 0) === 0 && <TR><TD colSpan={6} className="py-8 text-center text-xs text-muted-foreground">No audit entries match.</TD></TR>}
              </tbody>
            </Table>
            {auditQuery.data && <Pagination page={auditQuery.data.page} perPage={auditQuery.data.perPage} total={auditQuery.data.total} onPage={(p) => setParam('page', String(p))} />}
          </>
        )
      )}

      {tab === 'logins' && (
        loginQuery.isLoading ? <LoadingBlock /> : (
          <>
            <Table>
              <THead>
                <TR>
                  <TH>When</TH>
                  <TH>Email</TH>
                  <TH>Event</TH>
                  <TH>IP</TH>
                  <TH>Device</TH>
                </TR>
              </THead>
              <tbody>
                {(loginQuery.data?.items ?? []).map((r) => (
                  <TR key={r.id}>
                    <TD className="whitespace-nowrap text-xs">{formatDateTime(r.created_at)}</TD>
                    <TD className="text-xs">{r.email ?? '—'}</TD>
                    <TD>
                      <Badge variant={r.event === 'failed' ? 'destructive' : r.event === 'login' ? 'success' : 'default'}>{titleCase(r.event)}</Badge>
                    </TD>
                    <TD className="font-mono text-[11px]">{r.ip ?? '—'}</TD>
                    <TD className="max-w-64 truncate text-[11px] text-muted-foreground" title={r.user_agent ?? ''}>{r.user_agent ?? '—'}</TD>
                  </TR>
                ))}
              </tbody>
            </Table>
            {loginQuery.data && <Pagination page={loginQuery.data.page} perPage={loginQuery.data.perPage} total={loginQuery.data.total} onPage={(p) => setParam('page', String(p))} />}
          </>
        )
      )}
    </div>
  );
}
