import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { get, post, patch } from '../../lib/api';
import { useAuth } from '../../hooks/AuthContext';
import { useToast } from '../../hooks/useToast';
import { Badge, Button, Card, CardContent, CardHeader, CardTitle, Dialog, EmptyState, ErrorState, Field, Input, LoadingBlock, Select, Table, TD, TH, THead, TR, Textarea, Label } from '../../components/ui';
import { formatDate, formatTime, titleCase } from '../../lib/utils';
import { usePageTitle } from '../../hooks/usePageTitle';

type AttendanceRow = {
  id: string;
  employee_id: string;
  work_date: string;
  clock_in: string | null;
  clock_out: string | null;
  status: string;
  minutes_late: number;
  notes: string | null;
  employee?: { id: string; employee_code: string; profiles: { full_name: string } | null };
};

const statusVariant: Record<string, 'success' | 'warning' | 'destructive' | 'accent' | 'default'> = {
  present: 'success',
  late: 'warning',
  absent: 'destructive',
  leave: 'accent',
  holiday: 'default',
};

export default function AttendancePage() {
  usePageTitle('Attendance');
  const { me, hasPermission, hasAnyPermission } = useAuth();
  const qc = useQueryClient();
  const { toast } = useToast();
  const canViewAll = hasPermission('attendance.view_all');
  const [month, setMonth] = useState(() => new Date().toISOString().slice(0, 7));
  const [correcting, setCorrecting] = useState<AttendanceRow | null>(null);

  const todayQuery = useQuery({
    queryKey: ['attendance-today'],
    queryFn: () => get<{ record: AttendanceRow | null; workStart: string; lateGrace: number; workingDays: number[] }>('/api/attendance/today'),
  });

  const historyQuery = useQuery({
    queryKey: ['attendance-me', month],
    queryFn: () => get<{ items: AttendanceRow[] }>(`/api/attendance?from=${month}-01&to=${month}-31&employeeId=${me?.employee?.id ?? ''}&perPage=31`).catch(() => ({ items: [] as AttendanceRow[] })),
    enabled: !!me?.employee?.id,
  });

  const allQuery = useQuery({
    queryKey: ['attendance-all', month],
    queryFn: () => get<{ items: AttendanceRow[]; total: number }>(`/api/attendance?from=${month}-01&to=${month}-31&perPage=100`),
    enabled: canViewAll,
  });

  const reportQuery = useQuery({
    queryKey: ['attendance-report', month],
    queryFn: () => get<{ employee: unknown; present: number; late: number; absent: number; leave: number; totalMinutesLate: number }[]>(`/api/attendance/report?month=${month}`),
    enabled: canViewAll,
  });

  const clockIn = useMutation({
    mutationFn: () => post('/api/attendance/clock-in'),
    onSuccess: () => {
      toast({ title: 'Clocked in', variant: 'success' });
      void qc.invalidateQueries({ queryKey: ['attendance-today'] });
      void qc.invalidateQueries({ queryKey: ['attendance-me'] });
    },
    onError: (err) => toast({ title: 'Clock-in failed', description: err instanceof Error ? err.message : undefined, variant: 'error' }),
  });

  const clockOut = useMutation({
    mutationFn: () => post('/api/attendance/clock-out'),
    onSuccess: () => {
      toast({ title: 'Clocked out. Have a good evening!', variant: 'success' });
      void qc.invalidateQueries({ queryKey: ['attendance-today'] });
    },
    onError: (err) => toast({ title: 'Clock-out failed', description: err instanceof Error ? err.message : undefined, variant: 'error' }),
  });

  const correct = useMutation({
    mutationFn: (payload: Record<string, unknown>) => patch(`/api/attendance/${correcting?.id}`, payload),
    onSuccess: () => {
      toast({ title: 'Attendance corrected', description: 'The change was recorded in the audit log.', variant: 'success' });
      void qc.invalidateQueries({ queryKey: ['attendance-all'] });
      void qc.invalidateQueries({ queryKey: ['attendance-report'] });
      setCorrecting(null);
    },
    onError: (err) => toast({ title: 'Correction failed', description: err instanceof Error ? err.message : undefined, variant: 'error' }),
  });

  if (todayQuery.isLoading) return <LoadingBlock />;
  if (todayQuery.error) return <ErrorState message={todayQuery.error instanceof Error ? todayQuery.error.message : 'Failed to load attendance.'} onRetry={() => void todayQuery.refetch()} />;
  if (!todayQuery.data) return null;

  const rec = todayQuery.data.record;
  const clockedIn = rec?.clock_in && !rec?.clock_out;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-xl font-semibold tracking-tight">Attendance</h1>
        <Input type="month" value={month} onChange={(e) => setMonth(e.target.value)} className="w-44" aria-label="Month" />
      </div>

      <Card>
        <CardHeader><CardTitle>Today</CardTitle></CardHeader>
        <CardContent className="flex flex-wrap items-center gap-4">
          <div className="min-w-40">
            <p className="text-xs text-muted-foreground">Status</p>
            <p className="mt-0.5 font-semibold">{rec ? <Badge variant={statusVariant[rec.status] ?? 'default'}>{titleCase(rec.status)}{rec.minutes_late > 0 ? ` (+${rec.minutes_late}m)` : ''}</Badge> : <Badge variant="outline">Not clocked in</Badge>}</p>
          </div>
          <div>
            <p className="text-xs text-muted-foreground">Clock in</p>
            <p className="mt-0.5 font-medium">{rec?.clock_in ? formatTime(rec.clock_in) : '—'}</p>
          </div>
          <div>
            <p className="text-xs text-muted-foreground">Clock out</p>
            <p className="mt-0.5 font-medium">{rec?.clock_out ? formatTime(rec.clock_out) : '—'}</p>
          </div>
          <div className="ml-auto flex gap-2">
            {!rec && (
              <Button onClick={() => clockIn.mutate()} loading={clockIn.isPending}>
                Clock In
              </Button>
            )}
            {clockedIn && (
              <Button variant="outline" onClick={() => clockOut.mutate()} loading={clockOut.isPending}>
                Clock Out
              </Button>
            )}
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle>My Records — {month}</CardTitle></CardHeader>
        <CardContent>
          {(historyQuery.data?.items.length ?? 0) === 0 ? (
            <EmptyState title="No records this month" description="Clock in to start building your attendance history." />
          ) : (
            <Table>
              <THead>
                <TR>
                  <TH>Date</TH>
                  <TH>In</TH>
                  <TH>Out</TH>
                  <TH>Status</TH>
                  <TH>Late</TH>
                </TR>
              </THead>
              <tbody>
                {historyQuery.data!.items.map((r) => (
                  <TR key={r.id}>
                    <TD>{formatDate(r.work_date)}</TD>
                    <TD>{r.clock_in ? formatTime(r.clock_in) : '—'}</TD>
                    <TD>{r.clock_out ? formatTime(r.clock_out) : '—'}</TD>
                    <TD><Badge variant={statusVariant[r.status] ?? 'default'}>{titleCase(r.status)}</Badge></TD>
                    <TD>{r.minutes_late ? `${r.minutes_late} min` : '—'}</TD>
                  </TR>
                ))}
              </tbody>
            </Table>
          )}
        </CardContent>
      </Card>

      {canViewAll && (
        <>
          <Card>
            <CardHeader><CardTitle>Monthly Report — {month}</CardTitle></CardHeader>
            <CardContent>
              {(reportQuery.data?.length ?? 0) === 0 ? (
                <EmptyState title="No data" />
              ) : (
                <Table>
                  <THead>
                    <TR>
                      <TH>Employee</TH>
                      <TH>Present</TH>
                      <TH>Late</TH>
                      <TH>Absent</TH>
                      <TH>Leave</TH>
                      <TH>Late total</TH>
                    </TR>
                  </THead>
                  <tbody>
                    {reportQuery.data!.map((r, i) => {
                      const emp = r.employee as { profiles?: { full_name?: string } } | null;
                      return (
                        <TR key={i}>
                          <TD className="font-medium">{emp?.profiles?.full_name ?? '—'}</TD>
                          <TD>{r.present}</TD>
                          <TD>{r.late}</TD>
                          <TD>{r.absent}</TD>
                          <TD>{r.leave}</TD>
                          <TD>{r.totalMinutesLate} min</TD>
                        </TR>
                      );
                    })}
                  </tbody>
                </Table>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader><CardTitle>All Records — {month}</CardTitle></CardHeader>
            <CardContent>
              {(allQuery.data?.items.length ?? 0) === 0 ? (
                <EmptyState title="No records" />
              ) : (
                <Table>
                  <THead>
                    <TR>
                      <TH>Employee</TH>
                      <TH>Date</TH>
                      <TH>In</TH>
                      <TH>Out</TH>
                      <TH>Status</TH>
                      <TH>Notes</TH>
                      <TH></TH>
                    </TR>
                  </THead>
                  <tbody>
                    {allQuery.data!.items.map((r) => (
                      <TR key={r.id}>
                        <TD className="font-medium">{r.employee?.profiles?.full_name ?? '—'}</TD>
                        <TD>{formatDate(r.work_date)}</TD>
                        <TD>{r.clock_in ? formatTime(r.clock_in) : '—'}</TD>
                        <TD>{r.clock_out ? formatTime(r.clock_out) : '—'}</TD>
                        <TD><Badge variant={statusVariant[r.status] ?? 'default'}>{titleCase(r.status)}</Badge></TD>
                        <TD className="max-w-40 truncate text-xs text-muted-foreground">{r.notes ?? ''}</TD>
                        <TD>
                          {hasPermission('attendance.manage') && (
                            <Button size="sm" variant="ghost" onClick={() => setCorrecting(r)}>
                              Correct
                            </Button>
                          )}
                        </TD>
                      </TR>
                    ))}
                  </tbody>
                </Table>
              )}
            </CardContent>
          </Card>
        </>
      )}
      {!canViewAll && hasAnyPermission('attendance.view_own') && (
        <p className="text-xs text-muted-foreground">You can see your own attendance. Ask an administrator for corrections — every correction is audit-logged.</p>
      )}

      <Dialog open={!!correcting} onClose={() => setCorrecting(null)} title="Correct Attendance">
        {correcting && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const f = new FormData(e.currentTarget);
              const payload: Record<string, unknown> = {
                status: String(f.get('status')),
                notes: String(f.get('notes')) || null,
              };
              const cin = String(f.get('clockIn'));
              const cout = String(f.get('clockOut'));
              if (cin) payload.clockIn = new Date(`${correcting.work_date}T${cin}`).toISOString();
              if (cout) payload.clockOut = new Date(`${correcting.work_date}T${cout}`).toISOString();
              correct.mutate(payload);
            }}
            className="space-y-4"
          >
            <p className="text-xs text-muted-foreground">
              {correcting.employee?.profiles?.full_name} · {formatDate(correcting.work_date)}. This correction is audit-logged with before/after values.
            </p>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Clock In (company time)"><Input name="clockIn" type="time" defaultValue={correcting.clock_in ? new Date(correcting.clock_in).toTimeString().slice(0, 5) : ''} /></Field>
              <Field label="Clock Out (company time)"><Input name="clockOut" type="time" defaultValue={correcting.clock_out ? new Date(correcting.clock_out).toTimeString().slice(0, 5) : ''} /></Field>
            </div>
            <Field label="Status">
              <Select name="status" defaultValue={correcting.status}>
                {['present', 'late', 'absent', 'leave', 'holiday'].map((s) => <option key={s} value={s}>{titleCase(s)}</option>)}
              </Select>
            </Field>
            <Field label="Notes"><Textarea name="notes" rows={2} maxLength={500} defaultValue={correcting.notes ?? ''} /></Field>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setCorrecting(null)}>Cancel</Button>
              <Button type="submit" loading={correct.isPending}>Save Correction</Button>
            </div>
          </form>
        )}
      </Dialog>
      <Label className="sr-only">attendance</Label>
    </div>
  );
}
