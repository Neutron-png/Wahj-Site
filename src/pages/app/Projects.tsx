import { useRef, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { FolderKanban, Plus, Trash2, Download, Film as FilmIcon, Image as ImageIcon } from 'lucide-react';
import { get, post, patch, del } from '../../lib/api';
import { uploadProjectFile } from '../../lib/upload';
import { useAuth } from '../../hooks/AuthContext';
import { useToast } from '../../hooks/useToast';
import { Badge, Button, Card, CardContent, CardHeader, CardTitle, ConfirmDialog, Dialog, EmptyState, ErrorState, Field, Input, LoadingBlock, Pagination, Select, Spinner, Table, TD, TH, THead, TR, Tabs, Textarea, Progress } from '../../components/ui';
import { formatDate, formatBytes, titleCase } from '../../lib/utils';
import { usePageTitle } from '../../hooks/usePageTitle';

export type ProjectRow = {
  id: string;
  name: string;
  code: string | null;
  description: string | null;
  status: string;
  priority: string;
  start_date: string | null;
  due_date: string | null;
  budget: number | null;
  client_id: string | null;
  client: { id: string; name: string } | null;
  manager: { id: string; profile_id: string; profiles: { full_name: string } | null } | null;
  members: { employee_id: string; role_on_project: string; employees: { id: string; profile_id: string; profiles: { full_name: string; avatar_url: string | null } } | null }[];
};

type ListResp = { items: ProjectRow[]; page: number; perPage: number; total: number };
type EmployeeLite = { items: { id: string; profile: { full_name: string; email: string } }[] };

const statusVariant: Record<string, 'default' | 'success' | 'warning' | 'destructive' | 'accent'> = {
  planning: 'default',
  active: 'success',
  on_hold: 'warning',
  completed: 'accent',
  archived: 'default',
};

export function ProjectForm({ open, onClose, project, onSaved }: { open: boolean; onClose: () => void; project?: ProjectRow | null; onSaved?: () => void }) {
  const { data: clients } = useQuery({ queryKey: ['clients-all'], queryFn: () => get<ListResp>('/api/clients?perPage=100'), enabled: open });
  const { data: employees } = useQuery({ queryKey: ['employees-all'], queryFn: () => get<EmployeeLite>('/api/employees?perPage=100&includeDisabled=false'), enabled: open });
  const qc = useQueryClient();
  const { toast } = useToast();
  const [busy, setBusy] = useState(false);
  const isEdit = !!project;

  const save = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setBusy(true);
    const f = new FormData(e.currentTarget);
    const memberIds = f.getAll('members').map(String);
    const payload = {
      name: String(f.get('name')),
      code: String(f.get('code')) || null,
      description: String(f.get('description')) || null,
      clientId: String(f.get('clientId')) || null,
      status: String(f.get('status')),
      priority: String(f.get('priority')),
      startDate: String(f.get('startDate')) || null,
      dueDate: String(f.get('dueDate')) || null,
      budget: f.get('budget') ? Number(f.get('budget')) : null,
      managerId: String(f.get('managerId')) || null,
      ...(memberIds.length > 0 || isEdit ? { memberIds } : {}),
    };
    try {
      if (isEdit && project) await patch(`/api/projects/${project.id}`, payload);
      else await post('/api/projects', payload);
      toast({ title: isEdit ? 'Project updated' : 'Project created', variant: 'success' });
      void qc.invalidateQueries({ queryKey: ['projects'] });
      void qc.invalidateQueries({ queryKey: ['project'] });
      onSaved?.();
      onClose();
    } catch (err) {
      toast({ title: 'Save failed', description: err instanceof Error ? err.message : undefined, variant: 'error' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onClose={onClose} title={isEdit ? 'Edit Project' : 'New Project'} wide>
      <form onSubmit={save} className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Name" required>
            <Input name="name" required maxLength={200} defaultValue={project?.name} />
          </Field>
          <Field label="Code" hint="Short reference, e.g. WAHJ-24">
            <Input name="code" maxLength={20} defaultValue={project?.code ?? ''} />
          </Field>
          <Field label="Client">
            <Select name="clientId" defaultValue={project?.client_id ?? ''}>
              <option value="">— none —</option>
              {(clients?.items ?? []).map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Project Manager">
            <Select name="managerId" defaultValue={project?.manager?.id ?? ''}>
              <option value="">— none —</option>
              {(employees?.items ?? []).map((e) => (
                <option key={e.id} value={e.id}>
                  {e.profile?.full_name ?? e.profile?.email}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Status">
            <Select name="status" defaultValue={project?.status ?? 'planning'}>
              {['planning', 'active', 'on_hold', 'completed', 'archived'].map((s) => (
                <option key={s} value={s}>{titleCase(s)}</option>
              ))}
            </Select>
          </Field>
          <Field label="Priority">
            <Select name="priority" defaultValue={project?.priority ?? 'medium'}>
              {['low', 'medium', 'high', 'urgent'].map((s) => (
                <option key={s} value={s}>{titleCase(s)}</option>
              ))}
            </Select>
          </Field>
          <Field label="Start Date">
            <Input name="startDate" type="date" defaultValue={project?.start_date ?? ''} />
          </Field>
          <Field label="Due Date">
            <Input name="dueDate" type="date" defaultValue={project?.due_date ?? ''} />
          </Field>
          <Field label="Budget" hint="Hidden unless you have finance.view">
            <Input name="budget" type="number" min={0} step="0.01" defaultValue={project?.budget ?? ''} />
          </Field>
        </div>
        <Field label="Description">
          <Textarea name="description" rows={3} maxLength={5000} defaultValue={project?.description ?? ''} />
        </Field>
        <Field label="Members">
          <div className="max-h-40 space-y-1 overflow-y-auto rounded-md border p-2">
            {(employees?.items ?? []).map((e) => (
              <label key={e.id} className="flex items-center gap-2 text-sm">
                <input type="checkbox" name="members" value={e.id} defaultChecked={project?.members?.some((m) => m.employee_id === e.id)} className="accent-current" />
                {e.profile?.full_name ?? e.profile?.email}
              </label>
            ))}
          </div>
        </Field>
        <div className="flex justify-end gap-2">
          <Button type="button" variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" loading={busy}>
            {isEdit ? 'Save Changes' : 'Create Project'}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

export default function ProjectsPage() {
  usePageTitle('Projects');
  const { hasPermission } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const page = Number(searchParams.get('page') ?? 1);
  const status = searchParams.get('status') ?? '';
  const search = searchParams.get('q') ?? '';
  const [createOpen, setCreateOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<ProjectRow | null>(null);
  const qc = useQueryClient();
  const { toast } = useToast();

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['projects', page, status, search],
    queryFn: () => get<ListResp>(`/api/projects?page=${page}&perPage=20${status ? `&status=${status}` : ''}${search ? `&search=${encodeURIComponent(search)}` : ''}`),
  });

  const remove = useMutation({
    mutationFn: (id: string) => del(`/api/projects/${id}`),
    onSuccess: () => {
      toast({ title: 'Project archived', variant: 'success' });
      void qc.invalidateQueries({ queryKey: ['projects'] });
      setDeleteTarget(null);
    },
    onError: (err) => toast({ title: 'Delete failed', description: err instanceof Error ? err.message : undefined, variant: 'error' }),
  });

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
          <h1 className="text-xl font-semibold tracking-tight">Projects</h1>
          <p className="text-xs text-muted-foreground">{data?.total ?? 0} total</p>
        </div>
        {hasPermission('projects.create') && (
          <Button onClick={() => setCreateOpen(true)}>
            <Plus size={15} /> New Project
          </Button>
        )}
      </div>

      <div className="flex flex-wrap gap-2">
        <Input placeholder="Search projects…" value={search} onChange={(e) => setParam('q', e.target.value)} className="max-w-64" aria-label="Search projects" />
        <Select value={status} onChange={(e) => setParam('status', e.target.value)} className="max-w-40" aria-label="Filter by status">
          <option value="">All statuses</option>
          {['planning', 'active', 'on_hold', 'completed', 'archived'].map((s) => (
            <option key={s} value={s}>{titleCase(s)}</option>
          ))}
        </Select>
      </div>

      {isLoading ? (
        <LoadingBlock />
      ) : error ? (
        <ErrorState message={error instanceof Error ? error.message : 'Failed to load projects.'} onRetry={() => void refetch()} />
      ) : (data?.items.length ?? 0) === 0 ? (
        <EmptyState
          icon={<FolderKanban size={28} />}
          title="No projects"
          description={search || status ? 'No projects match your filters.' : 'Create your first project to start tracking work.'}
          action={hasPermission('projects.create') && !search && !status ? <Button onClick={() => setCreateOpen(true)}><Plus size={15} /> New Project</Button> : undefined}
        />
      ) : (
        <>
          <Table>
            <THead>
              <TR>
                <TH>Project</TH>
                <TH>Client</TH>
                <TH>Manager</TH>
                <TH>Members</TH>
                <TH>Due</TH>
                <TH>Status</TH>
              </TR>
            </THead>
            <tbody>
              {data!.items.map((p) => (
                <TR key={p.id}>
                  <TD>
                    <Link to={`/app/projects/${p.id}`} className="font-medium hover:underline">
                      {p.name}
                    </Link>
                    {p.code && <span className="ml-2 font-mono text-[11px] text-muted-foreground">{p.code}</span>}
                  </TD>
                  <TD className="text-muted-foreground">{p.client?.name ?? '—'}</TD>
                  <TD className="text-muted-foreground">{p.manager?.profiles?.full_name ?? '—'}</TD>
                  <TD className="text-muted-foreground">{p.members?.length ?? 0}</TD>
                  <TD className="text-muted-foreground">{formatDate(p.due_date)}</TD>
                  <TD>
                    <Badge variant={statusVariant[p.status] ?? 'default'}>{titleCase(p.status)}</Badge>
                  </TD>
                </TR>
              ))}
            </tbody>
          </Table>
          <Pagination page={data!.page} perPage={data!.perPage} total={data!.total} onPage={(p) => setParam('page', String(p))} />
        </>
      )}

      {createOpen && <ProjectForm open onClose={() => setCreateOpen(false)} />}
      <ConfirmDialog
        open={!!deleteTarget}
        onClose={() => setDeleteTarget(null)}
        onConfirm={() => deleteTarget && remove.mutate(deleteTarget.id)}
        title="Archive project?"
        message={`"${deleteTarget?.name}" will be archived and hidden from active lists. Historical data is preserved.`}
        loading={remove.isPending}
      />
    </div>
  );
}

export function ProjectDetail() {
  usePageTitle('Project');
  const { id } = useParams<{ id: string }>();
  return <ProjectDetailById id={id ?? null} />;
}

function ProjectDetailById({ id }: { id: string | null }) {
  const { hasPermission } = useAuth();
  const qc = useQueryClient();
  const { toast } = useToast();
  const [tab, setTab] = useState('overview');
  const [editOpen, setEditOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);

  const { data: project, isLoading, error } = useQuery({
    queryKey: ['project', id],
    queryFn: () => get<{ project: ProjectRow; taskCounts: Record<string, number>; upcomingEvents: unknown[] }>(`/api/projects/${id}`),
    enabled: !!id,
  });

  const { data: tasks } = useQuery({
    queryKey: ['project-tasks', id],
    queryFn: () => get<ListRespT>(`/api/tasks?projectId=${id}&perPage=100`),
    enabled: !!id,
  });

  const remove = useMutation({
    mutationFn: () => del(`/api/projects/${id}`),
    onSuccess: () => {
      toast({ title: 'Project archived', variant: 'success' });
      void qc.invalidateQueries({ queryKey: ['projects'] });
    },
    onError: (err) => toast({ title: 'Delete failed', description: err instanceof Error ? err.message : undefined, variant: 'error' }),
  });

  if (!id) return <ErrorState message="Missing project id." />;
  if (isLoading) return <LoadingBlock />;
  if (error) return <ErrorState message={error instanceof Error ? error.message : 'Failed to load project.'} />;
  if (!project) return null;

  const p = project.project;
  const totalTasks = Object.values(project.taskCounts).reduce((a, b) => a + b, 0);
  const doneTasks = project.taskCounts['completed'] ?? 0;
  const canEdit = hasPermission('projects.update') || p.manager?.id === id;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-xl font-semibold tracking-tight">{p.name}</h1>
            <Badge variant={statusVariant[p.status] ?? 'default'}>{titleCase(p.status)}</Badge>
          </div>
          <p className="text-xs text-muted-foreground">
            {p.client?.name ? `Client: ${p.client.name} · ` : ''}
            {p.manager?.profiles?.full_name ? `Manager: ${p.manager.profiles.full_name} · ` : ''}
            {p.due_date ? `Due ${formatDate(p.due_date)}` : 'No due date'}
          </p>
        </div>
        <div className="flex gap-2">
          {canEdit && (
            <Button variant="outline" onClick={() => setEditOpen(true)}>
              Edit
            </Button>
          )}
          {hasPermission('projects.delete') && (
            <Button variant="destructive" onClick={() => setDeleteOpen(true)}>
              Archive
            </Button>
          )}
        </div>
      </div>

      {p.description && <Card><CardContent className="pt-5 text-sm text-muted-foreground">{p.description}</CardContent></Card>}

      <Tabs
        tabs={[
          { key: 'overview', label: 'Overview' },
          { key: 'deliverables', label: 'Deliverables' },
          { key: 'media', label: 'Photos & Videos' },
        ]}
        active={tab}
        onChange={setTab}
      />

      {tab === 'overview' && (
        <div className="space-y-4">
          <div className="grid gap-4 lg:grid-cols-3">
            <Card>
              <CardHeader><CardTitle>Progress</CardTitle></CardHeader>
              <CardContent>
                <p className="text-2xl font-semibold">{totalTasks ? Math.round((doneTasks / totalTasks) * 100) : 0}%</p>
                <Progress value={totalTasks ? (doneTasks / totalTasks) * 100 : 0} className="mt-2" />
                <p className="mt-2 text-xs text-muted-foreground">{doneTasks} of {totalTasks} tasks completed</p>
              </CardContent>
            </Card>
            <Card>
              <CardHeader><CardTitle>Team</CardTitle></CardHeader>
              <CardContent>
                <ul className="space-y-1.5 text-sm">
                  {p.members?.map((m) => (
                    <li key={m.employee_id}>{m.employees?.profiles?.full_name ?? '—'}</li>
                  ))}
                  {(p.members?.length ?? 0) === 0 && <li className="text-xs text-muted-foreground">No members assigned.</li>}
                </ul>
              </CardContent>
            </Card>
            <Card>
              <CardHeader><CardTitle>Task Status</CardTitle></CardHeader>
              <CardContent className="flex flex-wrap gap-2">
                {Object.entries(project.taskCounts).map(([k, v]) => (
                  <Badge key={k}>{titleCase(k)}: {v}</Badge>
                ))}
                {totalTasks === 0 && <p className="text-xs text-muted-foreground">No tasks yet.</p>}
              </CardContent>
            </Card>
          </div>

          <Card>
            <CardHeader className="flex-row items-center justify-between">
              <CardTitle>Tasks</CardTitle>
              <Link to={`/app/tasks?projectId=${p.id}`} className="link text-xs">Open board →</Link>
            </CardHeader>
            <CardContent>
              {(tasks?.items.length ?? 0) === 0 ? (
                <EmptyState title="No tasks" description="Create tasks from the tasks board." />
              ) : (
                <ul className="space-y-2">
                  {tasks!.items.slice(0, 8).map((t) => (
                    <li key={t.id} className="flex items-center justify-between text-sm">
                      <span className={t.status === 'completed' ? 'text-muted-foreground line-through' : ''}>{t.title}</span>
                      <Badge>{titleCase(t.status)}</Badge>
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>
        </div>
      )}

      {tab === 'deliverables' && <DeliverablesTab projectId={id} canManage={canEdit} />}
      {tab === 'media' && <MediaTab projectId={id} canUpload={hasPermission('documents.upload')} canDelete={hasPermission('documents.delete')} />}

      {editOpen && <ProjectForm open onClose={() => setEditOpen(false)} project={p} />}
      <ConfirmDialog open={deleteOpen} onClose={() => setDeleteOpen(false)} onConfirm={() => remove.mutate()} title="Archive project?" message={`"${p.name}" will be archived.`} loading={remove.isPending} />
    </div>
  );
}

/* ---------------------------------------------------------- el deliverables --- */
type Deliverable = { id: string; title: string; description: string | null; status: string; due_date: string | null; notes: string | null };

const DELIV_STATUS: Record<string, { label: string; variant: 'default' | 'warning' | 'success' | 'destructive' | 'accent' }> = {
  not_started: { label: 'Not Started', variant: 'default' },
  in_progress: { label: 'In Progress', variant: 'warning' },
  delivered: { label: 'Delivered', variant: 'accent' },
  approved: { label: 'Approved', variant: 'success' },
  rejected: { label: 'Rejected', variant: 'destructive' },
};

function DeliverablesTab({ projectId, canManage }: { projectId: string; canManage: boolean }) {
  const qc = useQueryClient();
  const { toast } = useToast();
  const [title, setTitle] = useState('');
  const [due, setDue] = useState('');

  const { data, isLoading, error } = useQuery({
    queryKey: ['deliverables', projectId],
    queryFn: () => get<Deliverable[]>(`/api/projects/${projectId}/deliverables`),
  });

  const add = useMutation({
    mutationFn: () => post(`/api/projects/${projectId}/deliverables`, { title, dueDate: due || null }),
    onSuccess: () => {
      setTitle('');
      setDue('');
      void qc.invalidateQueries({ queryKey: ['deliverables', projectId] });
      toast({ title: 'Deliverable added', variant: 'success' });
    },
    onError: (err) => toast({ title: 'Failed', description: err instanceof Error ? err.message : undefined, variant: 'error' }),
  });

  const setStatus = useMutation({
    mutationFn: ({ id, status }: { id: string; status: string }) => patch(`/api/projects/${projectId}/deliverables/${id}`, { status }),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['deliverables', projectId] }),
    onError: (err) => toast({ title: 'Failed', description: err instanceof Error ? err.message : undefined, variant: 'error' }),
  });

  const remove = useMutation({
    mutationFn: (did: string) => del(`/api/projects/${projectId}/deliverables/${did}`),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['deliverables', projectId] }),
  });

  const items = data ?? [];
  const counts: Record<string, number> = {};
  for (const d of items) counts[d.status] = (counts[d.status] ?? 0) + 1;
  const done = (counts['delivered'] ?? 0) + (counts['approved'] ?? 0);

  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-5">
        <Card><CardContent className="pt-4 text-center"><p className="text-xl font-semibold">{items.length}</p><p className="text-[11px] text-muted-foreground">Total</p></CardContent></Card>
        <Card><CardContent className="pt-4 text-center"><p className="text-xl font-semibold">{counts['not_started'] ?? 0}</p><p className="text-[11px] text-muted-foreground">Not started</p></CardContent></Card>
        <Card><CardContent className="pt-4 text-center"><p className="text-xl font-semibold text-warning">{counts['in_progress'] ?? 0}</p><p className="text-[11px] text-muted-foreground">In progress</p></CardContent></Card>
        <Card><CardContent className="pt-4 text-center"><p className="text-xl font-semibold text-warm">{counts['delivered'] ?? 0}</p><p className="text-[11px] text-muted-foreground">Delivered (awaiting)</p></CardContent></Card>
        <Card><CardContent className="pt-4 text-center"><p className="text-xl font-semibold text-success">{counts['approved'] ?? 0}</p><p className="text-[11px] text-muted-foreground">Approved</p></CardContent></Card>
      </div>

      <Card>
        <CardHeader><CardTitle>Handover Progress</CardTitle></CardHeader>
        <CardContent>
          <p className="text-sm font-medium">{items.length ? Math.round((done / items.length) * 100) : 0}% handed over</p>
          <Progress value={items.length ? (done / items.length) * 100 : 0} className="mt-2" />
          <p className="mt-1.5 text-[11px] text-muted-foreground">{done} of {items.length} delivered & approved</p>
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle>Checklist</CardTitle></CardHeader>
        <CardContent>
          {canManage && (
            <form
              className="mb-4 flex flex-wrap items-end gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                if (title.trim() && !add.isPending) add.mutate();
              }}
            >
              <div className="min-w-48 flex-1">
                <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="New deliverable — e.g. Final master video" aria-label="Deliverable title" maxLength={300} />
              </div>
              <Input type="date" value={due} onChange={(e) => setDue(e.target.value)} className="w-40" aria-label="Due date" />
              <Button type="submit" loading={add.isPending} disabled={!title.trim()}>Add</Button>
            </form>
          )}

          {isLoading ? (
            <LoadingBlock />
          ) : error ? (
            <ErrorState message={(error as Error).message} />
          ) : items.length === 0 ? (
            <EmptyState title="No deliverables yet" description="Break the project into deliverables: masters, cuts, renders, files…" />
          ) : (
            <ul className="space-y-1.5">
              {items.map((d) => {
                const sv = DELIV_STATUS[d.status] ?? DELIV_STATUS.not_started;
                return (
                  <li key={d.id} className="flex items-center gap-3 rounded-sm border border-[var(--line-2)] px-3 py-2">
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium">{d.title}</p>
                      {d.due_date && <p className="text-[11px] text-muted-foreground">Due {formatDate(d.due_date)}</p>}
                    </div>
                    <Badge variant={sv.variant}>{sv.label}</Badge>
                    {canManage && (
                      <>
                        <Select
                          value={d.status}
                          onChange={(e) => setStatus.mutate({ id: d.id, status: e.target.value })}
                          className="w-36"
                          aria-label={`Status for ${d.title}`}
                        >
                          {Object.entries(DELIV_STATUS).map(([k, v]) => (
                            <option key={k} value={k}>{v.label}</option>
                          ))}
                        </Select>
                        <Button size="icon" variant="ghost" className="text-destructive" aria-label="Delete" onClick={() => remove.mutate(d.id)}>
                          <Trash2 size={13} />
                        </Button>
                      </>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

/* ---------------------------------------------------------------- el media --- */
type DocRow = { id: string; name: string; mime_type: string; size_bytes: number; created_at: string };

function MediaTab({ projectId, canUpload, canDelete }: { projectId: string; canUpload: boolean; canDelete: boolean }) {
  const qc = useQueryClient();
  const { toast } = useToast();
  const fileInput = useRef<HTMLInputElement>(null);

  const { data, isLoading, error } = useQuery({
    queryKey: ['project-media', projectId],
    queryFn: () => get<{ items: DocRow[] }>(`/api/documents?projectId=${projectId}&perPage=100`),
  });

  const upload = useMutation({
    mutationFn: (files: FileList) =>
      Promise.all(Array.from(files).map((f) => uploadProjectFile(f, projectId))),
    onSuccess: () => {
      toast({ title: 'Uploaded', variant: 'success' });
      void qc.invalidateQueries({ queryKey: ['project-media', projectId] });
    },
    onError: (err) => toast({ title: 'Upload failed', description: err instanceof Error ? err.message : undefined, variant: 'error' }),
  });

  const remove = useMutation({
    mutationFn: (id: string) => del(`/api/documents/${id}`),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['project-media', projectId] }),
    onError: (err) => toast({ title: 'Delete failed', description: err instanceof Error ? err.message : undefined, variant: 'error' }),
  });

  const download = useMutation({
    mutationFn: (id: string) => get<{ url: string }>(`/api/documents/${id}/download`),
    onSuccess: (d) => window.open(d.url, '_blank', 'noopener'),
    onError: (err) => toast({ title: 'Download failed', description: err instanceof Error ? err.message : undefined, variant: 'error' }),
  });

  const media = (data?.items ?? []).filter((d) => d.mime_type.startsWith('image/') || d.mime_type.startsWith('video/'));
  const others = (data?.items ?? []).filter((d) => !d.mime_type.startsWith('image/') && !d.mime_type.startsWith('video/'));

  return (
    <div className="space-y-4">
      {canUpload && (
        <div className="flex gap-2">
          <Button onClick={() => fileInput.current?.click()} loading={upload.isPending}>
            <ImageIcon size={15} /> Upload Photos / Videos
          </Button>
          <input
            ref={fileInput}
            type="file"
            multiple
            accept="image/*,video/*"
            className="hidden"
            onChange={(e) => {
              if (e.target.files?.length) upload.mutate(e.target.files);
              e.target.value = '';
            }}
            aria-label="Upload media files"
          />
        </div>
      )}

      {isLoading ? (
        <LoadingBlock />
      ) : error ? (
        <ErrorState message={(error as Error).message} />
      ) : (
        <>
          {media.length === 0 && others.length === 0 ? (
            <EmptyState icon={<ImageIcon size={28} />} title="No media yet" description="Upload project photos and videos — visible to everyone on the project." />
          ) : (
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {media.map((m) => (
                <Card key={m.id} className="overflow-hidden">
                  <button
                    className="block aspect-video w-full bg-secondary/50"
                    onClick={() => download.mutate(m.id)}
                    aria-label={`Open ${m.name}`}
                  >
                    {m.mime_type.startsWith('image/') ? (
                      <MediaThumb id={m.id} />
                    ) : (
                      <span className="flex h-full items-center justify-center text-muted-foreground">
                        <FilmIcon size={30} />
                      </span>
                    )}
                  </button>
                  <CardContent className="flex items-center gap-2 pt-3">
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-xs font-medium">{m.name}</p>
                      <p className="text-[10px] text-muted-foreground">{formatBytes(m.size_bytes)} · {formatDate(m.created_at)}</p>
                    </div>
                    <Button size="icon" variant="ghost" aria-label="Download" onClick={() => download.mutate(m.id)}>
                      <Download size={13} />
                    </Button>
                    {canDelete && (
                      <Button size="icon" variant="ghost" className="text-destructive" aria-label="Delete" onClick={() => remove.mutate(m.id)}>
                        <Trash2 size={13} />
                      </Button>
                    )}
                  </CardContent>
                </Card>
              ))}
            </div>
          )}

          {others.length > 0 && (
            <Card>
              <CardHeader><CardTitle>Other files</CardTitle></CardHeader>
              <CardContent>
                <ul className="space-y-1.5">
                  {others.map((o) => (
                    <li key={o.id} className="flex items-center gap-2 text-sm">
                      <button className="min-w-0 flex-1 truncate text-left hover:underline" onClick={() => download.mutate(o.id)}>{o.name}</button>
                      <span className="text-[11px] text-muted-foreground">{formatBytes(o.size_bytes)}</span>
                      {canDelete && (
                        <Button size="icon" variant="ghost" className="text-destructive" aria-label="Delete" onClick={() => remove.mutate(o.id)}>
                          <Trash2 size={12} />
                        </Button>
                      )}
                    </li>
                  ))}
                </ul>
              </CardContent>
            </Card>
          )}
        </>
      )}
    </div>
  );
}

/** by-geeb el signed URL el 2aseer el 3omr lel image preview 3and el lazem (lazily). */
function MediaThumb({ id }: { id: string }) {
  const { data } = useQuery({
    queryKey: ['media-thumb', id],
    queryFn: () => get<{ url: string }>(`/api/documents/${id}/download`),
    staleTime: 4 * 60 * 1000,
  });
  if (!data) return <span className="flex h-full items-center justify-center"><Spinner /></span>;
  return <img src={data.url} alt="" className="h-full w-full object-cover" loading="lazy" />;
}

type ListRespT = { items: { id: string; title: string; status: string; priority: string; due_date: string | null; assignee: { profiles: { full_name: string } | null } | null }[]; total: number };
