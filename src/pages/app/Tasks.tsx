import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { ClipboardList, Plus } from 'lucide-react';
import { get, post, patch, del } from '../../lib/api';
import { useAuth } from '../../hooks/AuthContext';
import { useToast } from '../../hooks/useToast';
import { Avatar, Badge, Button, ConfirmDialog, Dialog, EmptyState, ErrorState, Field, Input, LoadingBlock, Pagination, Select, Table, TD, TH, THead, TR, Tabs, Textarea } from '../../components/ui';
import { formatDate, formatDateTime, titleCase } from '../../lib/utils';
import { usePageTitle } from '../../hooks/usePageTitle';

type TaskRow = {
  id: string;
  title: string;
  description: string | null;
  status: string;
  priority: string;
  due_date: string | null;
  tags: string[];
  project_id: string;
  project: { id: string; name: string } | null;
  assignee: { id: string; profile_id: string; profiles: { full_name: string; avatar_url: string | null } } | null;
  comments: number;
};

type TaskList = { items: TaskRow[]; page: number; perPage: number; total: number };
type CommentRow = { id: string; body: string; created_at: string; author: { id: string; full_name: string; avatar_url: string | null } | null };

type EmployeeLite = { items: { id: string; profile: { full_name: string; email: string } }[] };

const COLUMNS = ['todo', 'in_progress', 'review', 'completed'] as const;
const prioVariant: Record<string, 'default' | 'warning' | 'destructive' | 'accent'> = { low: 'default', medium: 'default', high: 'warning', urgent: 'destructive' };

function TaskForm({ open, onClose, task, defaultProjectId }: { open: boolean; onClose: () => void; task?: TaskRow | null; defaultProjectId?: string }) {
  const { data: projects } = useQuery({ queryKey: ['projects-all'], queryFn: () => get<{ items: { id: string; name: string }[] }>('/api/projects?perPage=100'), enabled: open });
  const { data: employees } = useQuery({ queryKey: ['employees-all'], queryFn: () => get<EmployeeLite>('/api/employees?perPage=100'), enabled: open });
  const qc = useQueryClient();
  const { toast } = useToast();
  const [busy, setBusy] = useState(false);

  const isEdit = !!task;

  const save = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setBusy(true);
    const f = new FormData(e.currentTarget);
    const payload = {
      title: String(f.get('title')),
      description: String(f.get('description')) || null,
      assigneeId: String(f.get('assigneeId')) || null,
      status: String(f.get('status')),
      priority: String(f.get('priority')),
      dueDate: String(f.get('dueDate')) || null,
      tags: String(f.get('tags')).split(',').map((t) => t.trim()).filter(Boolean).slice(0, 10),
    };
    try {
      if (isEdit && task) await patch(`/api/tasks/${task.id}`, payload);
      else await post('/api/tasks', { ...payload, projectId: String(f.get('projectId')) });
      toast({ title: isEdit ? 'Task updated' : 'Task created', variant: 'success' });
      void qc.invalidateQueries({ queryKey: ['tasks'] });
      void qc.invalidateQueries({ queryKey: ['task'] });
      void qc.invalidateQueries({ queryKey: ['dashboard'] });
      onClose();
    } catch (err) {
      toast({ title: 'Save failed', description: err instanceof Error ? err.message : undefined, variant: 'error' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onClose={onClose} title={isEdit ? 'Edit Task' : 'New Task'} wide>
      <form onSubmit={save} className="space-y-4">
        <Field label="Title" required>
          <Input name="title" required maxLength={300} defaultValue={task?.title} />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          {!isEdit && (
            <Field label="Project" required>
              <Select name="projectId" required defaultValue={defaultProjectId ?? ''}>
                <option value="" disabled>
                  Select project…
                </option>
                {(projects?.items ?? []).map((p) => (
                  <option key={p.id} value={p.id}>{p.name}</option>
                ))}
              </Select>
            </Field>
          )}
          <Field label="Assignee">
            <Select name="assigneeId" defaultValue={task?.assignee?.id ?? ''}>
              <option value="">— unassigned —</option>
              {(employees?.items ?? []).map((e) => (
                <option key={e.id} value={e.id}>{e.profile?.full_name ?? e.profile?.email}</option>
              ))}
            </Select>
          </Field>
          <Field label="Status">
            <Select name="status" defaultValue={task?.status ?? 'todo'}>
              {['todo', 'in_progress', 'review', 'completed', 'archived'].map((s) => (
                <option key={s} value={s}>{titleCase(s)}</option>
              ))}
            </Select>
          </Field>
          <Field label="Priority">
            <Select name="priority" defaultValue={task?.priority ?? 'medium'}>
              {['low', 'medium', 'high', 'urgent'].map((s) => (
                <option key={s} value={s}>{titleCase(s)}</option>
              ))}
            </Select>
          </Field>
          <Field label="Due Date">
            <Input name="dueDate" type="date" defaultValue={task?.due_date ?? ''} />
          </Field>
          <Field label="Tags" hint="Comma separated, max 10">
            <Input name="tags" defaultValue={task?.tags?.join(', ') ?? ''} />
          </Field>
        </div>
        <Field label="Description">
          <Textarea name="description" rows={3} maxLength={5000} defaultValue={task?.description ?? ''} />
        </Field>
        <div className="flex justify-end gap-2">
          <Button type="button" variant="outline" onClick={onClose}>Cancel</Button>
          <Button type="submit" loading={busy}>{isEdit ? 'Save Changes' : 'Create Task'}</Button>
        </div>
      </form>
    </Dialog>
  );
}

function TaskDetailDialog({ taskId, onClose }: { taskId: string | null; onClose: () => void }) {
  const qc = useQueryClient();
  const { toast } = useToast();
  const { hasPermission } = useAuth();
  const [confirmDelete, setConfirmDelete] = useState(false);
  const { data, isLoading } = useQuery({
    queryKey: ['task', taskId],
    queryFn: () => get<{ task: TaskRow; comments: CommentRow[] }>(`/api/tasks/${taskId}`),
    enabled: !!taskId,
  });
  const [comment, setComment] = useState('');

  const addComment = useMutation({
    mutationFn: async () => {
      await post(`/api/tasks/${taskId}/comments`, { body: comment });
      setComment('');
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['task', taskId] });
      toast({ title: 'Comment added', variant: 'success' });
    },
    onError: (err) => toast({ title: 'Could not comment', description: err instanceof Error ? err.message : undefined, variant: 'error' }),
  });

  const setStatus = useMutation({
    mutationFn: (status: string) => patch(`/api/tasks/${taskId}`, { status }),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['task', taskId] }),
  });

  return (
    <Dialog open={!!taskId} onClose={onClose} title={data?.task.title ?? 'Task'} wide>
      {isLoading || !data ? (
        <LoadingBlock />
      ) : (
        <div className="space-y-4">
          <div className="flex flex-wrap gap-2">
            {COLUMNS.map((s) => (
              <Button key={s} size="sm" variant={data.task.status === s ? 'default' : 'outline'} onClick={() => setStatus.mutate(s)} disabled={setStatus.isPending}>
                {titleCase(s)}
              </Button>
            ))}
          </div>
          <div className="text-xs text-muted-foreground">
            <p>Project: {data.task.project?.name ?? '—'} · Priority: {titleCase(data.task.priority)} · Due: {formatDate(data.task.due_date)}</p>
            <p>Assignee: {data.task.assignee?.profiles?.full_name ?? 'Unassigned'}</p>
          </div>
          {data.task.description && <p className="rounded-md bg-secondary/50 p-3 text-sm">{data.task.description}</p>}
          {data.task.tags.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {data.task.tags.map((t) => (
                <Badge key={t} variant="outline">#{t}</Badge>
              ))}
            </div>
          )}
          <div>
            <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Comments</h3>
            <ul className="space-y-3">
              {data.comments.map((c) => (
                <li key={c.id} className="flex gap-2.5">
                  <Avatar name={c.author?.full_name} url={c.author?.avatar_url} size={26} />
                  <div className="min-w-0">
                    <p className="text-xs">
                      <span className="font-medium">{c.author?.full_name ?? 'Unknown'}</span>
                      <span className="ml-2 text-muted-foreground">{formatDateTime(c.created_at)}</span>
                    </p>
                    <p className="mt-0.5 whitespace-pre-wrap text-sm">{c.body}</p>
                  </div>
                </li>
              ))}
              {data.comments.length === 0 && <li className="text-xs text-muted-foreground">No comments yet.</li>}
            </ul>
          </div>
          <form
            className="flex gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              if (comment.trim()) addComment.mutate();
            }}
          >
            <Input value={comment} onChange={(e) => setComment(e.target.value)} placeholder="Write a comment…" maxLength={5000} aria-label="Comment" />
            <Button type="submit" loading={addComment.isPending} disabled={!comment.trim()}>
              Send
            </Button>
          </form>
          {hasPermission('tasks.delete') && (
            <div className="flex justify-end border-t pt-3">
              <Button variant="destructive" size="sm" onClick={() => setConfirmDelete(true)}>
                Delete Task
              </Button>
            </div>
          )}
        </div>
      )}
      <ConfirmDialog
        open={confirmDelete}
        onClose={() => setConfirmDelete(false)}
        onConfirm={async () => {
          try {
            await del(`/api/tasks/${taskId}`);
            toast({ title: 'Task deleted', variant: 'success' });
            void qc.invalidateQueries({ queryKey: ['tasks'] });
            setConfirmDelete(false);
            onClose();
          } catch (err) {
            toast({ title: 'Delete failed', description: err instanceof Error ? err.message : undefined, variant: 'error' });
          }
        }}
        title="Delete task?"
        message="The task will be soft-deleted."
      />
    </Dialog>
  );
}

export default function TasksPage() {
  usePageTitle('Tasks');
  const { hasPermission } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const qc = useQueryClient();
  const { toast } = useToast();
  const view = searchParams.get('view') ?? 'board';
  const page = Number(searchParams.get('page') ?? 1);
  const projectId = searchParams.get('projectId') ?? '';
  const mine = searchParams.get('mine') === 'true';
  const search = searchParams.get('q') ?? '';
  const statusFilter = searchParams.get('status') ?? '';
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<TaskRow | null>(null);
  const [detailId, setDetailId] = useState<string | null>(searchParams.get('open'));
  const [deleteTarget, setDeleteTarget] = useState<TaskRow | null>(null);

  const query = `/api/tasks?page=${page}&perPage=${view === 'board' ? 100 : 20}${projectId ? `&projectId=${projectId}` : ''}${mine ? '&mine=true' : ''}${search ? `&search=${encodeURIComponent(search)}` : ''}${statusFilter ? `&status=${statusFilter}` : ''}`;
  const { data, isLoading, error, refetch } = useQuery({ queryKey: ['tasks', query], queryFn: () => get<TaskList>(query) });

  const remove = useMutation({
    mutationFn: (id: string) => del(`/api/tasks/${id}`),
    onSuccess: () => {
      toast({ title: 'Task deleted', variant: 'success' });
      void qc.invalidateQueries({ queryKey: ['tasks'] });
      setDeleteTarget(null);
    },
    onError: (err) => toast({ title: 'Delete failed', description: err instanceof Error ? err.message : undefined, variant: 'error' }),
  });

  const reorder = useMutation({
    mutationFn: (updates: { id: string; status: string; position: number }[]) => post('/api/tasks/reorder', { updates }),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['tasks'] }),
    onError: (err) => toast({ title: 'Move failed', description: err instanceof Error ? err.message : undefined, variant: 'error' }),
  });

  const setParam = (key: string, value: string) => {
    const next = new URLSearchParams(searchParams);
    if (value) next.set(key, value);
    else next.delete(key);
    if (!['page', 'open'].includes(key)) next.delete('page');
    setSearchParams(next);
  };

  const onDrop = (e: React.DragEvent, status: string) => {
    e.preventDefault();
    const id = e.dataTransfer.getData('text/task-id');
    const from = e.dataTransfer.getData('text/task-status');
    if (!id || from === status) return;
    reorder.mutate([{ id, status, position: Date.now() % 1e9 }]);
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-xl font-semibold tracking-tight">Tasks</h1>
        <div className="flex gap-2">
          {hasPermission('tasks.create') && (
            <Button onClick={() => { setEditing(null); setFormOpen(true); }}>
              <Plus size={15} /> New Task
            </Button>
          )}
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <Tabs
          tabs={[
            { key: 'board', label: 'Kanban' },
            { key: 'list', label: 'List' },
          ]}
          active={view}
          onChange={(k) => setParam('view', k)}
        />
        <Input placeholder="Search…" value={search} onChange={(e) => setParam('q', e.target.value)} className="max-w-56" aria-label="Search tasks" />
        <Select value={projectId} onChange={(e) => setParam('projectId', e.target.value)} className="max-w-48" aria-label="Filter by project">
          <option value="">All projects</option>
        </Select>
        <label className="flex items-center gap-1.5 text-xs text-muted-foreground">
          <input type="checkbox" checked={mine} onChange={(e) => setParam('mine', e.target.checked ? 'true' : '')} /> Only mine
        </label>
      </div>

      {isLoading ? (
        <LoadingBlock />
      ) : error ? (
        <ErrorState message={error instanceof Error ? error.message : 'Failed to load tasks.'} onRetry={() => void refetch()} />
      ) : (data?.items.length ?? 0) === 0 ? (
        <EmptyState icon={<ClipboardList size={28} />} title="No tasks" description="Tasks you create or are assigned will appear here." />
      ) : view === 'board' ? (
        <div className="grid gap-3 overflow-x-auto md:grid-cols-4">
          {COLUMNS.map((col) => {
            const items = data!.items.filter((t) => t.status === col);
            return (
              <div key={col} className="rounded-lg border bg-card" onDragOver={(e) => e.preventDefault()} onDrop={(e) => onDrop(e, col)}>
                <div className="flex items-center justify-between border-b px-3 py-2">
                  <h2 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{titleCase(col)}</h2>
                  <Badge variant="outline">{items.length}</Badge>
                </div>
                <div className="min-h-[80px] space-y-2 p-2">
                  {items.map((t) => (
                    <div
                      key={t.id}
                      draggable
                      onDragStart={(e) => {
                        e.dataTransfer.setData('text/task-id', t.id);
                        e.dataTransfer.setData('text/task-status', t.status);
                      }}
                      onClick={() => setDetailId(t.id)}
                      className="cursor-pointer rounded-md border bg-background p-2.5 transition-colors hover:border-accent/50"
                    >
                      <p className="text-sm font-medium leading-snug">{t.title}</p>
                      <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[11px] text-muted-foreground">
                        <Badge variant={prioVariant[t.priority] ?? 'default'}>{t.priority}</Badge>
                        {t.due_date && <span className={new Date(t.due_date) < new Date() && t.status !== 'completed' ? 'text-destructive' : ''}>{formatDate(t.due_date)}</span>}
                        {t.assignee && <Avatar name={t.assignee.profiles?.full_name} size={18} />}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <>
          <Table>
            <THead>
              <TR>
                <TH>Task</TH>
                <TH>Project</TH>
                <TH>Assignee</TH>
                <TH>Due</TH>
                <TH>Priority</TH>
                <TH>Status</TH>
              </TR>
            </THead>
            <tbody>
              {data!.items.map((t) => (
                <TR key={t.id} onClick={() => setDetailId(t.id)}>
                  <TD className="font-medium">{t.title}</TD>
                  <TD className="text-muted-foreground">{t.project?.name ?? '—'}</TD>
                  <TD className="text-muted-foreground">{t.assignee?.profiles?.full_name ?? '—'}</TD>
                  <TD className="text-muted-foreground">{formatDate(t.due_date)}</TD>
                  <TD><Badge variant={prioVariant[t.priority] ?? 'default'}>{t.priority}</Badge></TD>
                  <TD><Badge>{titleCase(t.status)}</Badge></TD>
                </TR>
              ))}
            </tbody>
          </Table>
          <Pagination page={data!.page} perPage={data!.perPage} total={data!.total} onPage={(p) => setParam('page', String(p))} />
        </>
      )}

      {(formOpen || editing) && (
        <TaskForm
          open
          task={editing}
          defaultProjectId={projectId || undefined}
          onClose={() => {
            setFormOpen(false);
            setEditing(null);
          }}
        />
      )}
      <TaskDetailDialog taskId={detailId} onClose={() => setDetailId(null)} />
      <ConfirmDialog open={!!deleteTarget} onClose={() => setDeleteTarget(null)} onConfirm={() => deleteTarget && remove.mutate(deleteTarget.id)} title="Delete task?" message="The task will be soft-deleted. This can only be reversed by an administrator." loading={remove.isPending} />
    </div>
  );
}
