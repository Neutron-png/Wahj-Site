import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Shield, UserCog } from 'lucide-react';
import { get, post, put } from '../../lib/api';import { useAuth } from '../../hooks/AuthContext';
import { useToast } from '../../hooks/useToast';
import { Badge, Button, Dialog, ErrorState, Field, LoadingBlock, Table, TD, TH, THead, TR, Tabs } from '../../components/ui';
import { titleCase } from '../../lib/utils';
import { usePageTitle } from '../../hooks/usePageTitle';

type RolesData = {
  roles: { id: string; key: string; name: string; description: string | null; is_system: boolean }[];
  permissions: { id: string; key: string; description: string | null }[];
  rolePermissions: string[];
  holders: Record<string, { userId: string; email: string; fullName: string; isActive: boolean; employeeId: string | null }[]>;
};

export default function RolesPage() {
  usePageTitle('Roles & Permissions');
  const { hasPermission } = useAuth();
  const [tab, setTab] = useState('matrix');
  const { data, isLoading, error, refetch } = useQuery({ queryKey: ['roles'], queryFn: () => get<RolesData>('/api/roles') });
  const [editRole, setEditRole] = useState<RolesData['roles'][number] | null>(null);
  const [assignRole, setAssignRole] = useState<RolesData['roles'][number] | null>(null);

  if (isLoading) return <LoadingBlock />;
  if (error) return <ErrorState message={error instanceof Error ? error.message : 'Failed to load roles.'} onRetry={() => void refetch()} />;
  if (!data) return null;

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-xl font-semibold tracking-tight">Roles & Permissions</h1>
        <p className="text-xs text-muted-foreground">Database-backed RBAC. The Super Admin role always has full access and cannot be edited.</p>
      </div>

      <Tabs
        tabs={[
          { key: 'matrix', label: 'Permission Matrix' },
          { key: 'holders', label: 'Role Holders' },
        ]}
        active={tab}
        onChange={setTab}
      />

      {tab === 'matrix' && <PermissionMatrix data={data} canManage={hasPermission('roles.manage')} onEdit={setEditRole} />}
      {tab === 'holders' && (
        <Table>
          <THead>
            <TR>
              <TH>Role</TH>
              <TH>Holders</TH>
              {hasPermission('roles.assign') && <TH></TH>}
            </TR>
          </THead>
          <tbody>
            {data.roles.map((r) => (
              <TR key={r.id}>
                <TD>
                  <p className="font-medium">{r.name} {r.key === 'super_admin' && <Badge variant="destructive">system</Badge>}</p>
                  <p className="font-mono text-[11px] text-muted-foreground">{r.key}</p>
                </TD>
                <TD>
                  {(data.holders[r.id] ?? []).length === 0 ? (
                    <span className="text-xs text-muted-foreground">None</span>
                  ) : (
                    <div className="flex flex-wrap gap-1">
                      {(data.holders[r.id] ?? []).map((h) => (
                        <span key={h.userId} className={`rounded px-1.5 py-0.5 text-xs ${h.isActive ? 'bg-secondary' : 'bg-secondary/50 line-through opacity-60'}`} title={h.email}>
                          {h.fullName}
                        </span>
                      ))}
                    </div>
                  )}
                </TD>
                {hasPermission('roles.assign') && (
                  <TD>
                    <div className="flex justify-end">
                      <Button size="sm" variant="outline" onClick={() => setAssignRole(r)}>
                        <UserCog size={13} /> Assign / Revoke
                      </Button>
                    </div>
                  </TD>
                )}
              </TR>
            ))}
          </tbody>
        </Table>
      )}

      {editRole && <RolePermissionEditor role={editRole} data={data} onClose={() => setEditRole(null)} />}
      {assignRole && <AssignRoleDialog role={assignRole} data={data} onClose={() => setAssignRole(null)} />}
    </div>
  );
}

function PermissionMatrix({ data, canManage, onEdit }: { data: RolesData; canManage: boolean; onEdit: (r: RolesData['roles'][number]) => void }) {
  const grouped: Record<string, typeof data.permissions> = {};
  for (const p of data.permissions) {
    const group = p.key.split('.')[0];
    (grouped[group] ??= []).push(p);
  }
  return (
    <div className="space-y-4">
      {Object.entries(grouped).map(([group, perms]) => (
        <div key={group}>
          <h2 className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">{titleCase(group)}</h2>
          <Table>
            <THead>
              <TR>
                <TH>Permission</TH>
                {data.roles.map((r) => (
                  <TH key={r.id} className="text-center">
                    {r.name}
                  </TH>
                ))}
              </TR>
            </THead>
            <tbody>
              {perms.map((p) => (
                <TR key={p.id}>
                  <TD>
                    <span className="font-mono text-xs">{p.key}</span>
                  </TD>
                  {data.roles.map((r) => {
                    const has = r.key === 'super_admin' || data.rolePermissions.includes(`${r.id}:${p.id}`);
                    return (
                      <TD key={r.id} className="text-center">
                        {has ? <Badge variant="success">✓</Badge> : <span className="text-muted-foreground">·</span>}
                      </TD>
                    );
                  })}
                </TR>
              ))}
            </tbody>
          </Table>
        </div>
      ))}
      {canManage && (
        <div className="flex flex-wrap gap-2 pt-2">
          {data.roles.filter((r) => r.key !== 'super_admin').map((r) => (
            <Button key={r.id} size="sm" variant="outline" onClick={() => onEdit(r)}>
              <Shield size={13} /> Edit {r.name}
            </Button>
          ))}
        </div>
      )}
    </div>
  );
}

function RolePermissionEditor({ role, data, onClose }: { role: RolesData['roles'][number]; data: RolesData; onClose: () => void }) {
  const qc = useQueryClient();
  const { toast } = useToast();
  const [selected, setSelected] = useState<Set<string>>(
    new Set(data.permissions.filter((p) => data.rolePermissions.includes(`${role.id}:${p.id}`)).map((p) => p.id)),
  );
  const [busy, setBusy] = useState(false);

  const save = async () => {
    setBusy(true);
    try {
      await put(`/api/roles/${role.id}/permissions`, { permissionIds: [...selected] });
      toast({ title: 'Permissions saved', variant: 'success' });
      void qc.invalidateQueries({ queryKey: ['roles'] });
      onClose();
    } catch (err) {
      toast({ title: 'Save failed', description: err instanceof Error ? err.message : undefined, variant: 'error' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open onClose={onClose} title={`Edit Permissions — ${role.name}`} wide>
      <div className="space-y-3">
        {Object.entries(
          data.permissions.reduce<Record<string, typeof data.permissions>>((acc, p) => {
            const g = p.key.split('.')[0];
            (acc[g] ??= []).push(p);
            return acc;
          }, {}),
        ).map(([group, perms]) => (
          <div key={group}>
            <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">{titleCase(group)}</p>
            <div className="grid gap-1 sm:grid-cols-2">
              {perms.map((p) => (
                <label key={p.id} className="flex items-center gap-2 rounded px-1 py-0.5 text-sm hover:bg-secondary/50">
                  <input
                    type="checkbox"
                    checked={selected.has(p.id)}
                    onChange={(e) =>
                      setSelected((prev) => {
                        const next = new Set(prev);
                        if (e.target.checked) next.add(p.id);
                        else next.delete(p.id);
                        return next;
                      })
                    }
                  />
                  <span className="font-mono text-xs">{p.key}</span>
                </label>
              ))}
            </div>
          </div>
        ))}
        <div className="flex justify-end gap-2 border-t pt-3">
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button onClick={save} loading={busy}>Save Permissions</Button>
        </div>
      </div>
    </Dialog>
  );
}

function AssignRoleDialog({ role, data, onClose }: { role: RolesData['roles'][number]; data: RolesData; onClose: () => void }) {
  const qc = useQueryClient();
  const { toast } = useToast();
  const [busy, setBusy] = useState(false);
  const holders = data.holders[role.id] ?? [];

  const revoke = async (employeeId: string | null) => {
    if (!employeeId) return;
    setBusy(true);
    try {
      await post(`/api/employees/${employeeId}/roles`, { roleKey: role.key, action: 'revoke' });
      toast({ title: 'Role revoked', variant: 'success' });
      void qc.invalidateQueries({ queryKey: ['roles'] });
    } catch (err) {
      toast({ title: 'Revoke failed', description: err instanceof Error ? err.message : undefined, variant: 'error' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open onClose={onClose} title={`Assign / Revoke — ${role.name}`}>
      <div className="space-y-4">
        {holders.length > 0 && (
          <div>
            <p className="mb-1.5 text-xs font-medium text-muted-foreground">Current holders</p>
            <ul className="space-y-1.5">
              {holders.map((h) => (
                <li key={h.userId} className="flex items-center justify-between text-sm">
                  <span>{h.fullName} <span className="text-xs text-muted-foreground">{h.email}</span></span>
                  <Button size="sm" variant="ghost" className="text-destructive" disabled={busy} onClick={() => revoke(h.employeeId)}>
                    Revoke
                  </Button>
                </li>
              ))}
            </ul>
          </div>
        )}
        <EmployeeGrant roleKey={role.key} onDone={() => void qc.invalidateQueries({ queryKey: ['roles'] })} />
      </div>
    </Dialog>
  );
}

function EmployeeGrant({ roleKey, onDone }: { roleKey: string; onDone: () => void }) {
  const { toast } = useToast();
  const [employeeId, setEmployeeId] = useState('');
  const [busy, setBusy] = useState(false);
  const { data: employees } = useQuery({ queryKey: ['employees-grant'], queryFn: () => get<{ items: { id: string; profile: { full_name: string; email: string } }[] }>('/api/employees?perPage=100&includeDisabled=true') });

  const grant = async () => {
    if (!employeeId) return;
    setBusy(true);
    try {
      await post(`/api/employees/${employeeId}/roles`, { roleKey, action: 'grant' });
      toast({ title: 'Role granted', variant: 'success' });
      onDone();
    } catch (err) {
      toast({ title: 'Grant failed', description: err instanceof Error ? err.message : undefined, variant: 'error' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-3 border-t pt-4">
      <Field label="Grant to employee">
        <div className="flex gap-2">
          <select
            value={employeeId}
            onChange={(e) => setEmployeeId(e.target.value)}
            className="flex h-9 w-full rounded-md border border-input bg-background px-3 text-sm"
            aria-label="Employee"
          >
            <option value="">Select employee…</option>
            {(employees?.items ?? []).map((e) => (
              <option key={e.id} value={e.id}>{e.profile?.full_name ?? e.profile?.email}</option>
            ))}
          </select>
          <Button onClick={grant} loading={busy} disabled={!employeeId}>Grant</Button>
        </div>
      </Field>
    </div>
  );
}
