import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { UserPlus, Users } from 'lucide-react';
import { get, post, patch } from '../../lib/api';
import { useAuth } from '../../hooks/AuthContext';
import { useToast } from '../../hooks/useToast';
import { Avatar, Badge, Button, ConfirmDialog, Dialog, EmptyState, ErrorState, Field, Input, LoadingBlock, Pagination, Select, Table, TD, TH, THead, TR, Tabs } from '../../components/ui';
import { formatDate, formatDateTime, titleCase } from '../../lib/utils';
import { usePageTitle } from '../../hooks/usePageTitle';

type EmployeeRow = {
  id: string;
  employee_code: string;
  job_title: string | null;
  employment_type: string;
  status: string;
  joined_at: string | null;
  phone: string | null;
  emergency_contact: { name: string; relationship: string; phone: string } | null;
  department_id: string | null;
  manager_id: string | null;
  created_at: string;
  profile: { id: string; email: string; full_name: string; avatar_url: string | null; is_active: boolean; last_login_at: string | null };
  departments: { id: string; name: string } | null;
  manager: { id: string; profile_id: string; profiles: { full_name: string } | null } | null;
};
type EmpList = { items: EmployeeRow[]; page: number; perPage: number; total: number };

const statusVariant: Record<string, 'success' | 'warning' | 'destructive' | 'default'> = {
  active: 'success',
  on_leave: 'warning',
  terminated: 'destructive',
};

export default function EmployeesPage() {
  usePageTitle('Employees');
  const { hasPermission } = useAuth();
  const qc = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();
  const page = Number(searchParams.get('page') ?? 1);
  const search = searchParams.get('q') ?? '';
  const dept = searchParams.get('dept') ?? '';
  const [createOpen, setCreateOpen] = useState(false);
  const [editing, setEditing] = useState<EmployeeRow | null>(null);
  const [detailId, setDetailId] = useState<string | null>(null);
  const [disableTarget, setDisableTarget] = useState<EmployeeRow | null>(null);
  const [disable, setDisable] = useState(true);

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['employees', page, search, dept],
    queryFn: () => get<EmpList>(`/api/employees?page=${page}&perPage=20&includeDisabled=true${search ? `&search=${encodeURIComponent(search)}` : ''}${dept ? `&departmentId=${dept}` : ''}`),
  });
  const { data: departments } = useQuery({ queryKey: ['departments-all'], queryFn: () => get<{ id: string; name: string }[]>('/api/departments') });

  const setParam = (key: string, value: string) => {
    const next = new URLSearchParams(searchParams);
    if (value) next.set(key, value);
    else next.delete(key);
    if (key !== 'page') next.delete('page');
    setSearchParams(next);
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight">Employees</h1>
          <p className="text-xs text-muted-foreground">{data?.total ?? 0} records</p>
        </div>
        {hasPermission('employees.create') && <Button onClick={() => setCreateOpen(true)}><UserPlus size={15} /> Add Employee</Button>}
      </div>

      <div className="flex flex-wrap gap-2">
        <Input placeholder="Search name, email or code…" defaultValue={search} onKeyDown={(e) => e.key === 'Enter' && setParam('q', (e.target as HTMLInputElement).value)} className="max-w-64" aria-label="Search employees" />
        <Select value={dept} onChange={(e) => setParam('dept', e.target.value)} className="max-w-48" aria-label="Department">
          <option value="">All departments</option>
          {(departments ?? []).map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
        </Select>
      </div>

      {isLoading ? (
        <LoadingBlock />
      ) : error ? (
        <ErrorState message={error instanceof Error ? error.message : 'Failed to load employees.'} onRetry={() => void refetch()} />
      ) : (data?.items.length ?? 0) === 0 ? (
        <EmptyState icon={<Users size={28} />} title="No employees" description="Add your first team member to get started." />
      ) : (
        <>
          <Table>
            <THead>
              <TR>
                <TH>Employee</TH>
                <TH>Department</TH>
                <TH>Role</TH>
                <TH>Status</TH>
                <TH>Account</TH>
                <TH>Last sign-in</TH>
                <TH></TH>
              </TR>
            </THead>
            <tbody>
              {data!.items.map((e) => (
                <TR key={e.id}>
                  <TD>
                    <div className="flex items-center gap-2.5">
                      <Avatar name={e.profile.full_name} url={e.profile.avatar_url} size={28} />
                      <div>
                        <button className="font-medium hover:underline" onClick={() => setDetailId(e.id)}>{e.profile.full_name}</button>
                        <p className="text-[11px] text-muted-foreground">{e.profile.email} · {e.employee_code}</p>
                      </div>
                    </div>
                  </TD>
                  <TD className="text-muted-foreground">{e.departments?.name ?? '—'}</TD>
                  <TD className="text-muted-foreground">{e.job_title ?? '—'}</TD>
                  <TD><Badge variant={statusVariant[e.status] ?? 'default'}>{titleCase(e.status)}</Badge></TD>
                  <TD>
                    {e.profile.is_active ? <Badge variant="success">Enabled</Badge> : <Badge variant="destructive">Disabled</Badge>}
                  </TD>
                  <TD className="text-xs text-muted-foreground">{e.profile.last_login_at ? formatDateTime(e.profile.last_login_at) : 'Never'}</TD>
                  <TD>
                    <div className="flex justify-end gap-1">
                      {hasPermission('employees.update') && <Button size="sm" variant="ghost" onClick={() => setEditing(e)}>Edit</Button>}
                      {hasPermission('employees.deactivate') && (
                        <Button
                          size="sm"
                          variant="ghost"
                          className={e.profile.is_active ? 'text-destructive' : 'text-success'}
                          onClick={() => {
                            setDisable(!e.profile.is_active);
                            setDisableTarget(e);
                          }}
                        >
                          {e.profile.is_active ? 'Disable' : 'Enable'}
                        </Button>
                      )}
                    </div>
                  </TD>
                </TR>
              ))}
            </tbody>
          </Table>
          <Pagination page={data!.page} perPage={data!.perPage} total={data!.total} onPage={(p) => setParam('page', String(p))} />
        </>
      )}

      {createOpen && <EmployeeForm onClose={() => setCreateOpen(false)} />}
      {editing && <EmployeeForm employee={editing} onClose={() => setEditing(null)} />}
      {detailId && <EmployeeDetail id={detailId} onClose={() => setDetailId(null)} />}
      <DisableDialog
        target={disableTarget}
        disable={disable}
        onClose={() => setDisableTarget(null)}
        onDone={() => {
          setDisableTarget(null);
          void qc.invalidateQueries({ queryKey: ['employees'] });
        }}
      />
    </div>
  );
}

function DisableDialog({ target, disable, onClose, onDone }: { target: EmployeeRow | null; disable: boolean; onClose: () => void; onDone: () => void }) {
  const { toast } = useToast();
  const [busy, setBusy] = useState(false);
  if (!target) return null;
  return (
    <ConfirmDialog
      open
      onClose={onClose}
      loading={busy}
      title={disable ? 'Disable account?' : 'Re-enable account?'}
      confirmLabel={disable ? 'Disable' : 'Enable'}
      message={
        disable
          ? `${target.profile.full_name} will be signed out everywhere and blocked from logging in. All historical records and audit logs are preserved.`
          : `${target.profile.full_name} will regain access with their previous role and permissions.`
      }
      onConfirm={async () => {
        setBusy(true);
        try {
          await post(`/api/employees/${target.id}/${disable ? 'disable' : 'enable'}`);
          toast({ title: disable ? 'Account disabled' : 'Account enabled', variant: 'success' });
          onDone();
        } catch (err) {
          toast({ title: 'Action failed', description: err instanceof Error ? err.message : undefined, variant: 'error' });
        } finally {
          setBusy(false);
        }
      }}
    />
  );
}

function EmployeeForm({ employee, onClose }: { employee?: EmployeeRow | null; onClose: () => void }) {
  const qc = useQueryClient();
  const { toast } = useToast();
  const [busy, setBusy] = useState(false);
  const isEdit = !!employee;
  const { data: departments } = useQuery({ queryKey: ['departments-all'], queryFn: () => get<{ id: string; name: string }[]>('/api/departments') });
  const { data: employees } = useQuery({ queryKey: ['employees-all'], queryFn: () => get<EmpList>('/api/employees?perPage=100'), enabled: isEdit });
  const { data: roles } = useQuery({ queryKey: ['roles-all'], queryFn: () => get<{ roles: { id: string; key: string; name: string }[] }>('/api/roles'), enabled: !isEdit });

  const submit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setBusy(true);
    const f = new FormData(e.currentTarget);
    try {
      if (isEdit && employee) {
        await patch(`/api/employees/${employee.id}`, {
          jobTitle: String(f.get('jobTitle')) || null,
          departmentId: String(f.get('departmentId')) || null,
          managerId: String(f.get('managerId')) || null,
          employmentType: String(f.get('employmentType')),
          status: String(f.get('status')),
          joinedAt: String(f.get('joinedAt')) || null,
          phone: String(f.get('phone')) || null,
          fullName: String(f.get('fullName')),
        });
      } else {
        await post('/api/employees', {
          email: String(f.get('email')),
          fullName: String(f.get('fullName')),
          employeeCode: String(f.get('employeeCode')),
          jobTitle: String(f.get('jobTitle')) || null,
          departmentId: String(f.get('departmentId')) || null,
          managerId: String(f.get('managerId')) || null,
          employmentType: String(f.get('employmentType')),
          joinedAt: String(f.get('joinedAt')) || null,
          phone: String(f.get('phone')) || null,
          roleKeys: f.getAll('roleKeys').map(String),
          sendWelcomeEmail: true,
        });
      }
      toast({ title: isEdit ? 'Employee updated' : 'Invitation sent', description: isEdit ? undefined : 'A welcome email with sign-in instructions is on its way.', variant: 'success' });
      void qc.invalidateQueries({ queryKey: ['employees'] });
      void qc.invalidateQueries({ queryKey: ['dashboard'] });
      onClose();
    } catch (err) {
      toast({ title: 'Save failed', description: err instanceof Error ? err.message : undefined, variant: 'error' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open onClose={onClose} title={isEdit ? 'Edit Employee' : 'Add Employee'} wide>
      <form onSubmit={submit} className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Full Name" required><Input name="fullName" required maxLength={120} defaultValue={employee?.profile.full_name} /></Field>
          {!isEdit && <Field label="Work Email" required hint="A Supabase invite will be sent"><Input name="email" type="email" required /></Field>}
          <Field label="Employee Code" required hint="e.g. WAHJ-001"><Input name="employeeCode" required maxLength={32} defaultValue={employee?.employee_code} disabled={isEdit} /></Field>
          <Field label="Job Title"><Input name="jobTitle" maxLength={120} defaultValue={employee?.job_title ?? ''} /></Field>
          <Field label="Department">
            <Select name="departmentId" defaultValue={employee?.department_id ?? ''}>
              <option value="">— none —</option>
              {(departments ?? []).map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
            </Select>
          </Field>
          <Field label="Reports To">
            <Select name="managerId" defaultValue={employee?.manager_id ?? ''}>
              <option value="">— none —</option>
              {(employees?.items ?? []).filter((x) => x.id !== employee?.id).map((x) => (
                <option key={x.id} value={x.id}>{x.profile.full_name}</option>
              ))}
            </Select>
          </Field>
          <Field label="Employment Type">
            <Select name="employmentType" defaultValue={employee?.employment_type ?? 'full_time'}>
              {['full_time', 'part_time', 'contract', 'intern'].map((t) => <option key={t} value={t}>{titleCase(t)}</option>)}
            </Select>
          </Field>
          {isEdit && (
            <Field label="Employment Status">
              <Select name="status" defaultValue={employee.status}>
                {['active', 'on_leave', 'terminated'].map((t) => <option key={t} value={t}>{titleCase(t)}</option>)}
              </Select>
            </Field>
          )}
          <Field label="Joined At"><Input name="joinedAt" type="date" defaultValue={employee?.joined_at ?? ''} /></Field>
          <Field label="Phone"><Input name="phone" maxLength={40} defaultValue={employee?.phone ?? ''} /></Field>
        </div>
        {!isEdit && (
          <Field label="Roles" required hint="At least one role; 'employee' is the baseline">
            <div className="max-h-36 space-y-1 overflow-y-auto rounded-md border p-2">
              {(roles?.roles ?? []).map((r) => (
                <label key={r.id} className="flex items-center gap-2 text-sm">
                  <input type="checkbox" name="roleKeys" value={r.key} defaultChecked={r.key === 'employee'} />
                  {r.name} <span className="text-[11px] text-muted-foreground">({r.key})</span>
                </label>
              ))}
            </div>
          </Field>
        )}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="outline" onClick={onClose}>Cancel</Button>
          <Button type="submit" loading={busy}>{isEdit ? 'Save Changes' : 'Create & Invite'}</Button>
        </div>
      </form>
    </Dialog>
  );
}

function EmployeeDetail({ id, onClose }: { id: string; onClose: () => void }) {
  const [tab, setTab] = useState('overview');
  const { data, isLoading } = useQuery({
    queryKey: ['employee', id],
    queryFn: () =>
      get<{
        employee: EmployeeRow;
        attendance: { id: string; work_date: string; status: string; minutes_late: number }[];
        leaveRequests: { id: string; start_date: string; end_date: string; status: string; leave_types: { name: string } | null }[];
        projects: { id: string; name: string; status: string }[] | unknown[];
        activity: { id: number; action: string; created_at: string }[];
      }>(`/api/employees/${id}`),
  });

  return (
    <Dialog open onClose={onClose} title="Employee Detail" wide>
      {isLoading || !data ? (
        <LoadingBlock />
      ) : (
        <div className="space-y-4">
          <div className="flex items-center gap-3">
            <Avatar name={data.employee.profile.full_name} url={data.employee.profile.avatar_url} size={48} />
            <div>
              <p className="font-semibold">{data.employee.profile.full_name}</p>
              <p className="text-xs text-muted-foreground">{data.employee.profile.email} · {data.employee.employee_code}</p>
              <div className="mt-1 flex gap-1.5">
                <Badge variant={statusVariant[data.employee.status] ?? 'default'}>{titleCase(data.employee.status)}</Badge>
                {data.employee.departments && <Badge>{data.employee.departments.name}</Badge>}
                {data.employee.job_title && <Badge variant="outline">{data.employee.job_title}</Badge>}
              </div>
            </div>
          </div>
          <Tabs
            tabs={[
              { key: 'overview', label: 'Overview' },
              { key: 'attendance', label: 'Attendance' },
              { key: 'leave', label: 'Leave' },
              { key: 'activity', label: 'Activity' },
            ]}
            active={tab}
            onChange={setTab}
          />
          {tab === 'overview' && (
            <div className="grid gap-2 text-sm sm:grid-cols-2">
              <p><span className="text-muted-foreground">Manager:</span> {data.employee.manager?.profiles?.full_name ?? '—'}</p>
              <p><span className="text-muted-foreground">Joined:</span> {formatDate(data.employee.joined_at)}</p>
              <p><span className="text-muted-foreground">Employment:</span> {titleCase(data.employee.employment_type)}</p>
              <p><span className="text-muted-foreground">Phone:</span> {data.employee.phone ?? '—'}</p>
              <p><span className="text-muted-foreground">Emergency:</span> {data.employee.emergency_contact ? `${data.employee.emergency_contact.name} (${data.employee.emergency_contact.relationship}) ${data.employee.emergency_contact.phone}` : '—'}</p>
            </div>
          )}
          {tab === 'attendance' && (
            <Table>
              <THead><TR><TH>Date</TH><TH>Status</TH><TH>Late</TH></TR></THead>
              <tbody>
                {data.attendance.map((a) => (
                  <TR key={a.id}>
                    <TD>{formatDate(a.work_date)}</TD>
                    <TD><Badge variant={a.status === 'present' ? 'success' : a.status === 'late' ? 'warning' : 'default'}>{titleCase(a.status)}</Badge></TD>
                    <TD>{a.minutes_late ? `${a.minutes_late} min` : '—'}</TD>
                  </TR>
                ))}
                {data.attendance.length === 0 && <TR><TD colSpan={3} className="text-center text-xs text-muted-foreground">No records</TD></TR>}
              </tbody>
            </Table>
          )}
          {tab === 'leave' && (
            <Table>
              <THead><TR><TH>Type</TH><TH>Dates</TH><TH>Status</TH></TR></THead>
              <tbody>
                {data.leaveRequests.map((l) => (
                  <TR key={l.id}>
                    <TD>{l.leave_types?.name ?? '—'}</TD>
                    <TD>{formatDate(l.start_date)} → {formatDate(l.end_date)}</TD>
                    <TD><Badge variant={l.status === 'approved' ? 'success' : l.status === 'rejected' ? 'destructive' : 'warning'}>{titleCase(l.status)}</Badge></TD>
                  </TR>
                ))}
                {data.leaveRequests.length === 0 && <TR><TD colSpan={3} className="text-center text-xs text-muted-foreground">No requests</TD></TR>}
              </tbody>
            </Table>
          )}
          {tab === 'activity' && (
            <ul className="space-y-1.5 text-xs">
              {(data.projects as { id: string; name: string }[]).length > 0 && (
                <li className="pb-1"><span className="font-medium">Projects:</span> {(data.projects as { id: string; name: string }[]).map((p) => p.name).join(', ')}</li>
              )}
              {data.activity.map((a) => (
                <li key={a.id} className="flex justify-between border-b pb-1 last:border-0">
                  <span className="font-mono">{a.action}</span>
                  <span className="text-muted-foreground">{formatDateTime(a.created_at)}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </Dialog>
  );
}
