import { useState } from 'react';
import { useParams, useSearchParams, Link } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Briefcase, Plus } from 'lucide-react';
import { get, post, patch, del } from '../../lib/api';
import { useAuth } from '../../hooks/AuthContext';
import { useToast } from '../../hooks/useToast';
import { Badge, Button, Card, CardContent, CardHeader, CardTitle, ConfirmDialog, Dialog, EmptyState, ErrorState, Field, Input, LoadingBlock, Pagination, Select, Table, TD, TH, THead, TR, Textarea } from '../../components/ui';
import { formatDate, titleCase } from '../../lib/utils';
import { usePageTitle } from '../../hooks/usePageTitle';

type ClientRow = {
  id: string;
  name: string;
  industry: string | null;
  website: string | null;
  email: string | null;
  phone: string | null;
  address: string | null;
  notes: string | null;
  status: string;
  contacts: { id: string; name: string; email: string | null; phone: string | null; position: string | null; is_primary: boolean }[];
};
type ClientList = { items: ClientRow[]; page: number; perPage: number; total: number };
type NoteRow = { id: string; body: string; created_at: string; author: { full_name: string } | null };

const statusVariant: Record<string, 'default' | 'success' | 'warning'> = { lead: 'warning', active: 'success', inactive: 'default' };

function ClientForm({ open, onClose, client }: { open: boolean; onClose: () => void; client?: ClientRow | null }) {
  const qc = useQueryClient();
  const { toast } = useToast();
  const [busy, setBusy] = useState(false);
  const isEdit = !!client;

  const save = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setBusy(true);
    const f = new FormData(e.currentTarget);
    const payload = {
      name: String(f.get('name')),
      industry: String(f.get('industry')) || null,
      website: String(f.get('website')) || null,
      email: String(f.get('email')) || null,
      phone: String(f.get('phone')) || null,
      address: String(f.get('address')) || null,
      notes: String(f.get('notes')) || null,
      status: String(f.get('status')),
    };
    try {
      if (isEdit && client) await patch(`/api/clients/${client.id}`, payload);
      else await post('/api/clients', payload);
      toast({ title: isEdit ? 'Client updated' : 'Client created', variant: 'success' });
      void qc.invalidateQueries({ queryKey: ['clients'] });
      void qc.invalidateQueries({ queryKey: ['client'] });
      onClose();
    } catch (err) {
      toast({ title: 'Save failed', description: err instanceof Error ? err.message : undefined, variant: 'error' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onClose={onClose} title={isEdit ? 'Edit Client' : 'New Client'} wide>
      <form onSubmit={save} className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Name" required><Input name="name" required maxLength={200} defaultValue={client?.name} /></Field>
          <Field label="Industry"><Input name="industry" maxLength={120} defaultValue={client?.industry ?? ''} /></Field>
          <Field label="Website"><Input name="website" type="url" placeholder="https://" defaultValue={client?.website ?? ''} /></Field>
          <Field label="Email"><Input name="email" type="email" defaultValue={client?.email ?? ''} /></Field>
          <Field label="Phone"><Input name="phone" maxLength={40} defaultValue={client?.phone ?? ''} /></Field>
          <Field label="Status">
            <Select name="status" defaultValue={client?.status ?? 'lead'}>
              {['lead', 'active', 'inactive'].map((s) => <option key={s} value={s}>{titleCase(s)}</option>)}
            </Select>
          </Field>
        </div>
        <Field label="Address"><Input name="address" maxLength={500} defaultValue={client?.address ?? ''} /></Field>
        <Field label="Internal Notes" hint="Visible to users with clients.view permission"><Textarea name="notes" rows={3} maxLength={5000} defaultValue={client?.notes ?? ''} /></Field>
        <div className="flex justify-end gap-2">
          <Button type="button" variant="outline" onClick={onClose}>Cancel</Button>
          <Button type="submit" loading={busy}>{isEdit ? 'Save Changes' : 'Create Client'}</Button>
        </div>
      </form>
    </Dialog>
  );
}

export default function ClientsPage() {
  usePageTitle('Clients');
  const { hasPermission } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const page = Number(searchParams.get('page') ?? 1);
  const search = searchParams.get('q') ?? '';
  const [createOpen, setCreateOpen] = useState(false);

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['clients', page, search],
    queryFn: () => get<ClientList>(`/api/clients?page=${page}&perPage=20${search ? `&search=${encodeURIComponent(search)}` : ''}`),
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
          <h1 className="text-xl font-semibold tracking-tight">Clients</h1>
          <p className="text-xs text-muted-foreground">{data?.total ?? 0} total</p>
        </div>
        {hasPermission('clients.create') && <Button onClick={() => setCreateOpen(true)}><Plus size={15} /> New Client</Button>}
      </div>
      <Input placeholder="Search clients…" value={search} onChange={(e) => setParam('q', e.target.value)} className="max-w-64" aria-label="Search clients" />

      {isLoading ? <LoadingBlock /> : error ? <ErrorState message={error instanceof Error ? error.message : 'Failed to load clients.'} onRetry={() => void refetch()} /> : (data?.items.length ?? 0) === 0 ? (
        <EmptyState icon={<Briefcase size={28} />} title="No clients" description="Client companies and their contacts will appear here." />
      ) : (
        <>
          <Table>
            <THead>
              <TR>
                <TH>Client</TH>
                <TH>Industry</TH>
                <TH>Email</TH>
                <TH>Phone</TH>
                <TH>Status</TH>
              </TR>
            </THead>
            <tbody>
              {data!.items.map((c) => (
                <TR key={c.id}>
                  <TD>
                    <Link to={`/app/clients/${c.id}`} className="font-medium hover:underline">{c.name}</Link>
                  </TD>
                  <TD className="text-muted-foreground">{c.industry ?? '—'}</TD>
                  <TD className="text-muted-foreground">{c.email ?? '—'}</TD>
                  <TD className="text-muted-foreground">{c.phone ?? '—'}</TD>
                  <TD><Badge variant={statusVariant[c.status] ?? 'default'}>{titleCase(c.status)}</Badge></TD>
                </TR>
              ))}
            </tbody>
          </Table>
          <Pagination page={data!.page} perPage={data!.perPage} total={data!.total} onPage={(p) => setParam('page', String(p))} />
        </>
      )}

      {createOpen && <ClientForm open onClose={() => setCreateOpen(false)} />}
    </div>
  );
}

export function ClientDetail() {
  usePageTitle('Client');
  const { id } = useParams<{ id: string }>();
  const { hasPermission } = useAuth();
  const qc = useQueryClient();
  const { toast } = useToast();
  const [editOpen, setEditOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [contactOpen, setContactOpen] = useState(false);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);

  const { data, isLoading, error } = useQuery({
    queryKey: ['client', id],
    queryFn: () => get<{ client: ClientRow; projects: { id: string; name: string; status: string; due_date: string | null }[]; notes: NoteRow[]; documents: { id: string; name: string; size_bytes: number }[] }>(`/api/clients/${id}`),
    enabled: !!id,
  });

  const remove = useMutation({
    mutationFn: () => del(`/api/clients/${id}`),
    onSuccess: () => toast({ title: 'Client deleted', variant: 'success' }),
    onError: (err) => toast({ title: 'Delete failed', description: err instanceof Error ? err.message : undefined, variant: 'error' }),
  });

  const addNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!note.trim()) return;
    setBusy(true);
    try {
      await post(`/api/clients/${id}/notes`, { body: note });
      setNote('');
      void qc.invalidateQueries({ queryKey: ['client', id] });
    } catch (err) {
      toast({ title: 'Could not add note', description: err instanceof Error ? err.message : undefined, variant: 'error' });
    } finally {
      setBusy(false);
    }
  };

  const addContact = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    setBusy(true);
    try {
      await post(`/api/clients/${id}/contacts`, {
        name: String(f.get('name')),
        email: String(f.get('email')) || null,
        phone: String(f.get('phone')) || null,
        position: String(f.get('position')) || null,
        isPrimary: f.get('isPrimary') === 'on',
      });
      setContactOpen(false);
      void qc.invalidateQueries({ queryKey: ['client', id] });
      toast({ title: 'Contact added', variant: 'success' });
    } catch (err) {
      toast({ title: 'Could not add contact', description: err instanceof Error ? err.message : undefined, variant: 'error' });
    } finally {
      setBusy(false);
    }
  };

  if (!id) return <ErrorState message="Missing client id." />;
  if (isLoading) return <LoadingBlock />;
  if (error) return <ErrorState message={error instanceof Error ? error.message : 'Failed to load client.'} />;
  if (!data) return null;
  const c = data.client;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-xl font-semibold tracking-tight">{c.name}</h1>
            <Badge variant={statusVariant[c.status] ?? 'default'}>{titleCase(c.status)}</Badge>
          </div>
          <p className="text-xs text-muted-foreground">{c.industry ?? ''}{c.website ? ` · ${c.website}` : ''}</p>
        </div>
        <div className="flex gap-2">
          {hasPermission('clients.update') && <Button variant="outline" onClick={() => setEditOpen(true)}>Edit</Button>}
          {hasPermission('clients.delete') && <Button variant="destructive" onClick={() => setDeleteOpen(true)}>Delete</Button>}
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <Card>
          <CardHeader className="flex-row items-center justify-between">
            <CardTitle>Contacts</CardTitle>
            {hasPermission('clients.update') && <Button size="sm" variant="ghost" onClick={() => setContactOpen(true)}><Plus size={13} /> Add</Button>}
          </CardHeader>
          <CardContent>
            {c.contacts.length === 0 ? (
              <p className="text-xs text-muted-foreground">No contacts yet.</p>
            ) : (
              <ul className="space-y-2 text-sm">
                {c.contacts.map((ct) => (
                  <li key={ct.id}>
                    <p className="font-medium">{ct.name} {ct.is_primary && <Badge variant="accent">Primary</Badge>}</p>
                    <p className="text-[11px] text-muted-foreground">{ct.position ?? ''} {ct.email ?? ''} {ct.phone ?? ''}</p>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle>Projects</CardTitle></CardHeader>
          <CardContent>
            {data.projects.length === 0 ? <p className="text-xs text-muted-foreground">No projects for this client.</p> : (
              <ul className="space-y-1.5 text-sm">
                {data.projects.map((p) => (
                  <li key={p.id} className="flex items-center justify-between">
                    <Link className="hover:underline" to={`/app/projects/${p.id}`}>{p.name}</Link>
                    <Badge>{titleCase(p.status)}</Badge>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle>Details</CardTitle></CardHeader>
          <CardContent className="space-y-1.5 text-sm text-muted-foreground">
            <p>Email: {c.email ?? '—'}</p>
            <p>Phone: {c.phone ?? '—'}</p>
            <p>Address: {c.address ?? '—'}</p>
            {c.notes && <p className="whitespace-pre-wrap border-t pt-2">{c.notes}</p>}
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader><CardTitle>Communication History</CardTitle></CardHeader>
        <CardContent>
          {hasPermission('clients.notes') && (
            <form onSubmit={addNote} className="mb-4 flex gap-2">
              <Input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Log a call, meeting or email…" maxLength={5000} aria-label="New note" />
              <Button type="submit" loading={busy} disabled={!note.trim()}>Log</Button>
            </form>
          )}
          <ul className="space-y-3">
            {data.notes.map((n) => (
              <li key={n.id} className="border-b pb-2.5 last:border-0">
                <p className="text-xs font-medium">{n.author?.full_name ?? 'Unknown'} <span className="ml-2 font-normal text-muted-foreground">{formatDate(n.created_at)}</span></p>
                <p className="mt-0.5 whitespace-pre-wrap text-sm">{n.body}</p>
              </li>
            ))}
            {data.notes.length === 0 && <li className="text-xs text-muted-foreground">No communication logged yet.</li>}
          </ul>
        </CardContent>
      </Card>

      {editOpen && <ClientForm open onClose={() => setEditOpen(false)} client={c} />}
      <ConfirmDialog open={deleteOpen} onClose={() => setDeleteOpen(false)} onConfirm={() => remove.mutate()} title="Delete client?" message={`"${c.name}" will be soft-deleted. Projects keep their records.`} loading={remove.isPending} />
      <Dialog open={contactOpen} onClose={() => setContactOpen(false)} title="Add Contact">
        <form onSubmit={addContact} className="space-y-4">
          <Field label="Name" required><Input name="name" required maxLength={120} /></Field>
          <Field label="Email"><Input name="email" type="email" /></Field>
          <Field label="Phone"><Input name="phone" maxLength={40} /></Field>
          <Field label="Position"><Input name="position" maxLength={120} /></Field>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="isPrimary" /> Primary contact</label>
          <div className="flex justify-end"><Button type="submit" loading={busy}>Add Contact</Button></div>
        </form>
      </Dialog>
    </div>
  );
}
