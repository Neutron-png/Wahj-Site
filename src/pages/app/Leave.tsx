import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { CalendarClock } from 'lucide-react';
import { get, post } from '../../lib/api';
import { useAuth } from '../../hooks/AuthContext';
import { useToast } from '../../hooks/useToast';
import { Badge, Button, Card, CardContent, CardHeader, CardTitle, Dialog, EmptyState, ErrorState, Field, Input, LoadingBlock, Pagination, Progress, Select, Table, TD, TH, THead, TR, Tabs, Textarea } from '../../components/ui';
import { formatDate, titleCase } from '../../lib/utils';
import { usePageTitle } from '../../hooks/usePageTitle';

type LeaveType = { id: string; name: string; days_per_year: number; color: string; is_paid: boolean; is_active: boolean };
type Balance = LeaveType & { used: number; remaining: number };
type LeaveRow = {
  id: string;
  start_date: string;
  end_date: string;
  days: number;
  reason: string;
  status: string;
  review_note: string | null;
  employee: { id: string; employee_code: string; profiles: { full_name: string } } | null;
  leave_types: { name: string; color: string } | null;
  reviewer: { full_name: string } | null;
};
type LeaveList = { items: LeaveRow[]; page: number; perPage: number; total: number };

const statusVariant: Record<string, 'warning' | 'success' | 'destructive' | 'default'> = {
  pending: 'warning',
  approved: 'success',
  rejected: 'destructive',
  cancelled: 'default',
};

export default function LeavePage() {
  usePageTitle('Leave');
  const { me, hasPermission } = useAuth();
  const qc = useQueryClient();
  const { toast } = useToast();
  const canViewAll = hasPermission('leave.view_all');
  const canReview = hasPermission('leave.approve') || hasPermission('leave.reject');
  const [tab, setTab] = useState('mine');
  const [page, setPage] = useState(1);
  const [requestOpen, setRequestOpen] = useState(false);

  const scope = tab === 'all' && canViewAll ? 'all' : 'mine';
  const listQuery = useQuery({
    queryKey: ['leave', scope, page],
    queryFn: () => get<LeaveList>(`/api/leave-requests?scope=${scope}&page=${page}&perPage=15`),
  });

  const balancesQuery = useQuery({
    queryKey: ['leave-balances'],
    queryFn: () => get<Balance[]>('/api/leave-requests/balances'),
  });

  const review = useMutation({
    mutationFn: ({ id, decision, note }: { id: string; decision: 'approved' | 'rejected'; note?: string }) =>
      post(`/api/leave-requests/${id}/review`, { decision, note }),
    onSuccess: (_, vars) => {
      toast({ title: `Request ${vars.decision}`, variant: 'success' });
      void qc.invalidateQueries({ queryKey: ['leave'] });
      void qc.invalidateQueries({ queryKey: ['dashboard'] });
    },
    onError: (err) => toast({ title: 'Review failed', description: err instanceof Error ? err.message : undefined, variant: 'error' }),
  });

  const cancel = useMutation({
    mutationFn: (id: string) => post(`/api/leave-requests/${id}/cancel`),
    onSuccess: () => {
      toast({ title: 'Request cancelled', variant: 'success' });
      void qc.invalidateQueries({ queryKey: ['leave'] });
    },
  });

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-xl font-semibold tracking-tight">Leave Management</h1>
        {hasPermission('leave.create') && <Button onClick={() => setRequestOpen(true)}><CalendarClock size={15} /> Request Leave</Button>}
      </div>

      <Card>
        <CardHeader><CardTitle>My Balances ({new Date().getFullYear()})</CardTitle></CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {(balancesQuery.data ?? []).map((b) => (
            <div key={b.id}>
              <div className="flex items-baseline justify-between">
                <p className="text-sm font-medium">{b.name}</p>
                <p className="text-xs text-muted-foreground">{b.remaining}/{b.days_per_year} days</p>
              </div>
              <Progress value={b.days_per_year ? (b.used / b.days_per_year) * 100 : 0} className="mt-1.5" />
              <p className="mt-1 text-[11px] text-muted-foreground">{b.used} used · {b.is_paid ? 'paid' : 'unpaid'}</p>
            </div>
          ))}
        </CardContent>
      </Card>

      <div className="flex items-center gap-3">
        <Tabs
          tabs={canViewAll ? [{ key: 'mine', label: 'My Requests' }, { key: 'all', label: 'All Requests' }] : [{ key: 'mine', label: 'My Requests' }]}
          active={tab}
          onChange={(k) => { setTab(k); setPage(1); }}
        />
      </div>

      {listQuery.isLoading ? (
        <LoadingBlock />
      ) : listQuery.error ? (
        <ErrorState message={listQuery.error instanceof Error ? listQuery.error.message : 'Failed to load requests.'} onRetry={() => void listQuery.refetch()} />
      ) : (listQuery.data?.items.length ?? 0) === 0 ? (
        <EmptyState title="No leave requests" description={scope === 'mine' ? 'Submit a request to see it here.' : 'Nothing to review.'} />
      ) : (
        <>
          <Table>
            <THead>
              <TR>
                {scope === 'all' && <TH>Employee</TH>}
                <TH>Type</TH>
                <TH>Dates</TH>
                <TH>Days</TH>
                <TH>Status</TH>
                <TH>Reason / Note</TH>
                <TH>Actions</TH>
              </TR>
            </THead>
            <tbody>
              {listQuery.data!.items.map((r) => {
                const selfView = r.employee?.id === me?.employee?.id;
                return (
                  <TR key={r.id}>
                    {scope === 'all' && <TD className="font-medium">{r.employee?.profiles?.full_name ?? '—'}</TD>}
                    <TD>
                      <span className="inline-flex items-center gap-1.5">
                        <span className="h-2 w-2 rounded-full" style={{ background: r.leave_types?.color ?? '#6b7280' }} aria-hidden />
                        {r.leave_types?.name ?? '—'}
                      </span>
                    </TD>
                    <TD className="text-muted-foreground">{formatDate(r.start_date)} → {formatDate(r.end_date)}</TD>
                    <TD>{r.days}</TD>
                    <TD><Badge variant={statusVariant[r.status] ?? 'default'}>{titleCase(r.status)}</Badge></TD>
                    <TD className="max-w-56">
                      <p className="truncate text-xs">{r.reason}</p>
                      {r.review_note && <p className="truncate text-[11px] text-muted-foreground">Review: {r.review_note}</p>}
                    </TD>
                    <TD>
                      <div className="flex flex-wrap gap-1">
                        {canReview && r.status === 'pending' && !(selfView && !['super_admin', 'ceo'].some((x) => me?.roles.some((rr) => rr.key === x))) && (
                          <>
                            {hasPermission('leave.approve') && (
                              <Button size="sm" variant="outline" onClick={() => review.mutate({ id: r.id, decision: 'approved' })} disabled={review.isPending}>
                                Approve
                              </Button>
                            )}
                            {hasPermission('leave.reject') && (
                              <Button size="sm" variant="outline" className="text-destructive" onClick={() => {
                                const note = window.prompt('Rejection note (optional):') ?? undefined;
                                review.mutate({ id: r.id, decision: 'rejected', note });
                              }} disabled={review.isPending}>
                                Reject
                              </Button>
                            )}
                          </>
                        )}
                        {selfView && r.status === 'pending' && (
                          <Button size="sm" variant="ghost" onClick={() => cancel.mutate(r.id)} disabled={cancel.isPending}>
                            Cancel
                          </Button>
                        )}
                      </div>
                    </TD>
                  </TR>
                );
              })}
            </tbody>
          </Table>
          <Pagination page={listQuery.data!.page} perPage={listQuery.data!.perPage} total={listQuery.data!.total} onPage={setPage} />
        </>
      )}

      {requestOpen && <RequestForm onClose={() => setRequestOpen(false)} />}
      {hasPermission('leave.manage_types') && <LeaveTypesAdmin />}
    </div>
  );
}

function LeaveTypesAdmin() {
  const qc = useQueryClient();
  const { toast } = useToast();
  const [open, setOpen] = useState(false);
  const { data: types } = useQuery({ queryKey: ['leave-types'], queryFn: () => get<LeaveType[]>('/api/leave-types') });

  const save = useMutation({
    mutationFn: (payload: Record<string, unknown>) => post('/api/leave-types', payload),
    onSuccess: () => {
      toast({ title: 'Leave type created', variant: 'success' });
      void qc.invalidateQueries({ queryKey: ['leave-types'] });
      setOpen(false);
    },
    onError: (err) => toast({ title: 'Create failed', description: err instanceof Error ? err.message : undefined, variant: 'error' }),
  });

  return (
    <Card>
      <CardHeader className="flex-row items-center justify-between">
        <CardTitle>Leave Types</CardTitle>
        <Button size="sm" variant="outline" onClick={() => setOpen(true)}>Add Type</Button>
      </CardHeader>
      <CardContent>
        <Table>
          <THead>
            <TR>
              <TH>Name</TH>
              <TH>Days / Year</TH>
              <TH>Paid</TH>
              <TH>Active</TH>
            </TR>
          </THead>
          <tbody>
            {(types ?? []).map((t) => (
              <TR key={t.id}>
                <TD className="font-medium">{t.name}</TD>
                <TD>{t.days_per_year}</TD>
                <TD>{t.is_paid ? 'Yes' : 'No'}</TD>
                <TD>{t.is_active ? <Badge variant="success">Active</Badge> : <Badge variant="outline">Inactive</Badge>}</TD>
              </TR>
            ))}
          </tbody>
        </Table>
      </CardContent>
      {open && (
        <Dialog open onClose={() => setOpen(false)} title="New Leave Type">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const f = new FormData(e.currentTarget);
              save.mutate({
                name: String(f.get('name')),
                daysPerYear: Number(f.get('daysPerYear')) || 0,
                isPaid: f.get('isPaid') === 'on',
                requiresNote: f.get('requiresNote') === 'on',
              });
            }}
            className="space-y-4"
          >
            <Field label="Name" required><Input name="name" required maxLength={80} /></Field>
            <Field label="Days per Year" required><Input name="daysPerYear" type="number" min={0} max={365} required defaultValue={0} /></Field>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="isPaid" defaultChecked /> Paid leave</label>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="requiresNote" /> Requires a note/document</label>
            <div className="flex justify-end"><Button type="submit" loading={save.isPending}>Create</Button></div>
          </form>
        </Dialog>
      )}
    </Card>
  );
}

function RequestForm({ onClose }: { onClose: () => void }) {
  const qc = useQueryClient();
  const { toast } = useToast();
  const [busy, setBusy] = useState(false);
  const { data: types } = useQuery({ queryKey: ['leave-types'], queryFn: () => get<LeaveType[]>('/api/leave-types') });

  const submit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setBusy(true);
    const f = new FormData(e.currentTarget);
    try {
      await post('/api/leave-requests', {
        leaveTypeId: String(f.get('leaveTypeId')),
        startDate: String(f.get('startDate')),
        endDate: String(f.get('endDate')),
        reason: String(f.get('reason')),
      });
      toast({ title: 'Request submitted', description: 'Approvers have been notified.', variant: 'success' });
      void qc.invalidateQueries({ queryKey: ['leave'] });
      onClose();
    } catch (err) {
      toast({ title: 'Could not submit', description: err instanceof Error ? err.message : undefined, variant: 'error' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open onClose={onClose} title="Request Leave">
      <form onSubmit={submit} className="space-y-4">
        <Field label="Leave Type" required>
          <Select name="leaveTypeId" required>
            <option value="" disabled>Select…</option>
            {(types ?? []).map((t) => (
              <option key={t.id} value={t.id}>{t.name} ({t.days_per_year} days/year)</option>
            ))}
          </Select>
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Start Date" required><Input name="startDate" type="date" required /></Field>
          <Field label="End Date" required><Input name="endDate" type="date" required /></Field>
        </div>
        <Field label="Reason" required><Textarea name="reason" rows={3} required maxLength={2000} /></Field>
        <div className="flex justify-end gap-2">
          <Button type="button" variant="outline" onClick={onClose}>Cancel</Button>
          <Button type="submit" loading={busy}>Submit Request</Button>
        </div>
      </form>
    </Dialog>
  );
}
