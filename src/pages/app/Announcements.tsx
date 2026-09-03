import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Megaphone, Pin } from 'lucide-react';
import { get, post, patch, del } from '../../lib/api';
import { useAuth } from '../../hooks/AuthContext';
import { useToast } from '../../hooks/useToast';
import { Badge, Button, Card, CardContent, ConfirmDialog, Dialog, EmptyState, ErrorState, Field, Input, LoadingBlock, Pagination, Select, Switch, Label, Textarea } from '../../components/ui';
import { formatDateTime } from '../../lib/utils';
import { usePageTitle } from '../../hooks/usePageTitle';

type Announcement = {
  id: string;
  title: string;
  body: string;
  pinned: boolean;
  published_at: string;
  expires_at: string | null;
  audience_department_id: string | null;
  departments: { name: string } | null;
  author: { id: string; full_name: string; avatar_url: string | null } | null;
};

export default function AnnouncementsPage() {
  usePageTitle('Announcements');
  const { hasPermission, me } = useAuth();
  const qc = useQueryClient();
  const { toast } = useToast();
  const canManage = hasPermission('announcements.manage');
  const [page, setPage] = useState(1);
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Announcement | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Announcement | null>(null);

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['announcements', page, canManage],
    queryFn: () => get<{ items: Announcement[]; page: number; perPage: number; total: number }>(`/api/announcements?page=${page}&perPage=10&includeExpired=${canManage}`),
  });

  const remove = useMutation({
    mutationFn: (id: string) => del(`/api/announcements/${id}`),
    onSuccess: () => {
      toast({ title: 'Announcement deleted', variant: 'success' });
      void qc.invalidateQueries({ queryKey: ['announcements'] });
      setDeleteTarget(null);
    },
    onError: (err) => toast({ title: 'Delete failed', description: err instanceof Error ? err.message : undefined, variant: 'error' }),
  });

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-xl font-semibold tracking-tight">Announcements</h1>
        {canManage && <Button onClick={() => setFormOpen(true)}><Megaphone size={15} /> New Announcement</Button>}
      </div>

      {isLoading ? (
        <LoadingBlock />
      ) : error ? (
        <ErrorState message={error instanceof Error ? error.message : 'Failed to load announcements.'} onRetry={() => void refetch()} />
      ) : (data?.items.length ?? 0) === 0 ? (
        <EmptyState icon={<Megaphone size={28} />} title="No announcements" description="Company and department updates will appear here." />
      ) : (
        <>
          <div className="space-y-3">
            {data!.items.map((a) => (
              <Card key={a.id}>
                <CardContent className="pt-5">
                  <div className="flex flex-wrap items-center gap-2">
                    {a.pinned && <Badge variant="accent"><Pin size={10} className="mr-1" />Pinned</Badge>}
                    {a.departments && <Badge>Department: {a.departments.name}</Badge>}
                    {a.expires_at && new Date(a.expires_at) < new Date() && <Badge variant="outline">Expired</Badge>}
                    <h2 className="text-sm font-semibold">{a.title}</h2>
                  </div>
                  <p className="mt-2 whitespace-pre-wrap text-sm text-muted-foreground">{a.body}</p>
                  <div className="mt-3 flex items-center justify-between">
                    <p className="text-[11px] text-muted-foreground">
                      {a.author?.full_name ?? 'Unknown'} · {formatDateTime(a.published_at)}
                    </p>
                    {canManage && (
                      <div className="flex gap-1">
                        <Button size="sm" variant="ghost" onClick={() => setEditing(a)}>Edit</Button>
                        <Button size="sm" variant="ghost" className="text-destructive" onClick={() => setDeleteTarget(a)}>Delete</Button>
                      </div>
                    )}
                  </div>
                  {me && null}
                </CardContent>
              </Card>
            ))}
          </div>
          <Pagination page={data!.page} perPage={data!.perPage} total={data!.total} onPage={setPage} />
        </>
      )}

      {(formOpen || editing) && (
        <AnnouncementForm
          announcement={editing}
          onClose={() => {
            setFormOpen(false);
            setEditing(null);
          }}
        />
      )}
      <ConfirmDialog open={!!deleteTarget} onClose={() => setDeleteTarget(null)} onConfirm={() => deleteTarget && remove.mutate(deleteTarget.id)} title="Delete announcement?" message="This cannot be undone." loading={remove.isPending} />
    </div>
  );
}

function AnnouncementForm({ announcement, onClose }: { announcement: Announcement | null; onClose: () => void }) {
  const qc = useQueryClient();
  const { toast } = useToast();
  const [busy, setBusy] = useState(false);
  const [pinned, setPinned] = useState(announcement?.pinned ?? false);
  const [email, setEmail] = useState(false);
  const { data: depts } = useQuery({ queryKey: ['departments-all'], queryFn: () => get<{ id: string; name: string }[]>('/api/departments'), enabled: !announcement });

  const submit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setBusy(true);
    const f = new FormData(e.currentTarget);
    const payload: Record<string, unknown> = {
      title: String(f.get('title')),
      body: String(f.get('body')),
      pinned,
      audienceDepartmentId: String(f.get('audienceDepartmentId')) || null,
      sendEmail: email,
    };
    try {
      if (announcement) await patch(`/api/announcements/${announcement.id}`, payload);
      else await post('/api/announcements', payload);
      toast({ title: announcement ? 'Announcement updated' : 'Announcement published', variant: 'success' });
      void qc.invalidateQueries({ queryKey: ['announcements'] });
      onClose();
    } catch (err) {
      toast({ title: 'Save failed', description: err instanceof Error ? err.message : undefined, variant: 'error' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open onClose={onClose} title={announcement ? 'Edit Announcement' : 'New Announcement'} wide>
      <form onSubmit={submit} className="space-y-4">
        <Field label="Title" required><Input name="title" required maxLength={200} defaultValue={announcement?.title} /></Field>
        <Field label="Body" required><Textarea name="body" rows={6} required maxLength={10000} defaultValue={announcement?.body} /></Field>
        {!announcement && (
          <Field label="Audience" hint="Leave empty for company-wide">
            <Select name="audienceDepartmentId" defaultValue="">
              <option value="">Entire company</option>
              {(depts ?? []).map((d) => <option key={d.id} value={d.id}>Department: {d.name}</option>)}
            </Select>
          </Field>
        )}
        <div className="flex flex-wrap gap-6">
          <span className="flex items-center gap-2 text-sm"><Switch checked={pinned} onChange={setPinned} label="Pinned" /> Pinned to top</span>
          {!announcement && (
            <span className="flex items-center gap-2 text-sm"><Switch checked={email} onChange={setEmail} label="Send email" /> Also send by email</span>
          )}
          <Label className="sr-only">announcement options</Label>
        </div>
        <div className="flex justify-end gap-2">
          <Button type="button" variant="outline" onClick={onClose}>Cancel</Button>
          <Button type="submit" loading={busy}>{announcement ? 'Save Changes' : 'Publish'}</Button>
        </div>
      </form>
    </Dialog>
  );
}
