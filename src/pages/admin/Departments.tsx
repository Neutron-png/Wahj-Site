import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Building2, Plus } from 'lucide-react';
import { get, post, patch, del } from '../../lib/api';
import { useAuth } from '../../hooks/AuthContext';
import { useToast } from '../../hooks/useToast';
import { Button, ConfirmDialog, Dialog, EmptyState, ErrorState, Field, Input, LoadingBlock, Select, Table, TD, TH, THead, TR, Textarea } from '../../components/ui';
import { usePageTitle } from '../../hooks/usePageTitle';

type Dept = {
  id: string;
  name: string;
  description: string | null;
  head_id: string | null;
  employee_count: number;
  head: { id: string; profile_id: string; profiles: { full_name: string } | null } | null;
};

type EmployeeLite = { items: { id: string; profile: { full_name: string; email: string } }[] };

export default function DepartmentsPage() {
  usePageTitle('Departments');
  const { hasPermission } = useAuth();
  const qc = useQueryClient();
  const { toast } = useToast();
  const canManage = hasPermission('departments.manage');
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Dept | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Dept | null>(null);

  const { data, isLoading, error, refetch } = useQuery({ queryKey: ['departments-all'], queryFn: () => get<Dept[]>('/api/departments') });
  const { data: employees } = useQuery({ queryKey: ['employees-all'], queryFn: () => get<EmployeeLite>('/api/employees?perPage=100'), enabled: canManage });

  const remove = useMutation({
    mutationFn: (id: string) => del(`/api/departments/${id}`),
    onSuccess: () => {
      toast({ title: 'Department deleted', variant: 'success' });
      void qc.invalidateQueries({ queryKey: ['departments-all'] });
      setDeleteTarget(null);
    },
    onError: (err) => toast({ title: 'Delete failed', description: err instanceof Error ? err.message : undefined, variant: 'error' }),
  });

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-xl font-semibold tracking-tight">Departments</h1>
        {canManage && <Button onClick={() => setFormOpen(true)}><Plus size={15} /> New Department</Button>}
      </div>

      {isLoading ? (
        <LoadingBlock />
      ) : error ? (
        <ErrorState message={error instanceof Error ? error.message : 'Failed to load departments.'} onRetry={() => void refetch()} />
      ) : (data?.length ?? 0) === 0 ? (
        <EmptyState icon={<Building2 size={28} />} title="No departments" description="Create departments to organize employees." action={canManage ? <Button onClick={() => setFormOpen(true)}><Plus size={15} /> New Department</Button> : undefined} />
      ) : (
        <Table>
          <THead>
            <TR>
              <TH>Name</TH>
              <TH>Description</TH>
              <TH>Head</TH>
              <TH>Employees</TH>
              {canManage && <TH></TH>}
            </TR>
          </THead>
          <tbody>
            {data!.map((d) => (
              <TR key={d.id}>
                <TD className="font-medium">{d.name}</TD>
                <TD className="max-w-72 truncate text-muted-foreground">{d.description ?? '—'}</TD>
                <TD className="text-muted-foreground">{d.head?.profiles?.full_name ?? '—'}</TD>
                <TD>{d.employee_count}</TD>
                {canManage && (
                  <TD>
                    <div className="flex justify-end gap-1">
                      <Button size="sm" variant="ghost" onClick={() => setEditing(d)}>Edit</Button>
                      <Button size="sm" variant="ghost" className="text-destructive" onClick={() => setDeleteTarget(d)}>Delete</Button>
                    </div>
                  </TD>
                )}
              </TR>
            ))}
          </tbody>
        </Table>
      )}

      {(formOpen || editing) && (
        <DeptForm
          dept={editing}
          employees={employees?.items ?? []}
          onClose={() => {
            setFormOpen(false);
            setEditing(null);
          }}
        />
      )}
      <ConfirmDialog open={!!deleteTarget} onClose={() => setDeleteTarget(null)} onConfirm={() => deleteTarget && remove.mutate(deleteTarget.id)} title="Delete department?" message={`"${deleteTarget?.name}" will be removed. Employees keep their records but lose the department assignment.`} loading={remove.isPending} />
    </div>
  );
}

function DeptForm({ dept, employees, onClose }: { dept: Dept | null; employees: { id: string; profile: { full_name: string; email: string } }[]; onClose: () => void }) {
  const qc = useQueryClient();
  const { toast } = useToast();
  const [busy, setBusy] = useState(false);
  const isEdit = !!dept;

  const submit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setBusy(true);
    const f = new FormData(e.currentTarget);
    const payload = {
      name: String(f.get('name')),
      description: String(f.get('description')) || null,
      headId: String(f.get('headId')) || null,
    };
    try {
      if (isEdit && dept) await patch(`/api/departments/${dept.id}`, payload);
      else await post('/api/departments', payload);
      toast({ title: isEdit ? 'Department updated' : 'Department created', variant: 'success' });
      void qc.invalidateQueries({ queryKey: ['departments-all'] });
      onClose();
    } catch (err) {
      toast({ title: 'Save failed', description: err instanceof Error ? err.message : undefined, variant: 'error' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open onClose={onClose} title={isEdit ? 'Edit Department' : 'New Department'}>
      <form onSubmit={submit} className="space-y-4">
        <Field label="Name" required><Input name="name" required maxLength={120} defaultValue={dept?.name} /></Field>
        <Field label="Description"><Textarea name="description" rows={2} maxLength={1000} defaultValue={dept?.description ?? ''} /></Field>
        <Field label="Department Head">
          <Select name="headId" defaultValue={dept?.head_id ?? ''}>
            <option value="">— none —</option>
            {employees.map((e) => (
              <option key={e.id} value={e.id}>{e.profile?.full_name ?? e.profile?.email}</option>
            ))}
          </Select>
        </Field>
        <div className="flex justify-end gap-2">
          <Button type="button" variant="outline" onClick={onClose}>Cancel</Button>
          <Button type="submit" loading={busy}>{isEdit ? 'Save Changes' : 'Create'}</Button>
        </div>
      </form>
    </Dialog>
  );
}
