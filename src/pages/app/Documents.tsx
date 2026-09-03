import { useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { FileText, FolderPlus, Paperclip, Trash2, Download } from 'lucide-react';
import { get, post, del } from '../../lib/api';
import { useAuth } from '../../hooks/AuthContext';
import { useToast } from '../../hooks/useToast';
import { Badge, Button, ConfirmDialog, Dialog, EmptyState, ErrorState, Field, Input, LoadingBlock, Pagination, Select, Table, TD, TH, THead, TR } from '../../components/ui';
import { formatBytes, formatDate } from '../../lib/utils';
import { usePageTitle } from '../../hooks/usePageTitle';

type DocRow = {
  id: string;
  name: string;
  mime_type: string;
  size_bytes: number;
  audience: string;
  folder_id: string | null;
  owner: { id: string; full_name: string } | null;
  created_at: string;
  description: string | null;
};
type Folder = { id: string; name: string };

const MAX_SIZE = 25 * 1024 * 1024;

export default function DocumentsPage() {
  usePageTitle('Documents');
  const { hasPermission, me } = useAuth();
  const qc = useQueryClient();
  const { toast } = useToast();
  const [searchParams, setSearchParams] = useSearchParams();
  const page = Number(searchParams.get('page') ?? 1);
  const search = searchParams.get('q') ?? '';
  const folderId = searchParams.get('folder') ?? '';
  const fileInput = useRef<HTMLInputElement>(null);
  const [folderOpen, setFolderOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<DocRow | null>(null);

  const setParam = (key: string, value: string) => {
    const next = new URLSearchParams(searchParams);
    if (value) next.set(key, value);
    else next.delete(key);
    if (key !== 'page') next.delete('page');
    setSearchParams(next);
  };

  const docsQuery = useQuery({
    queryKey: ['documents', page, search, folderId],
    queryFn: () => get<{ items: DocRow[]; page: number; perPage: number; total: number }>(`/api/documents?page=${page}&perPage=20${search ? `&search=${encodeURIComponent(search)}` : ''}${folderId ? `&folderId=${folderId}` : ''}`),
  });
  const foldersQuery = useQuery({ queryKey: ['document-folders'], queryFn: () => get<Folder[]>('/api/document-folders') });

  const upload = useMutation({
    mutationFn: async (file: File) => {
      if (file.size > MAX_SIZE) throw new Error('File exceeds the 25 MB limit.');
      const buffer = await file.arrayBuffer();
      const bytes = new Uint8Array(buffer);
      let binary = '';
      for (let i = 0; i < bytes.length; i += 0x8000) {
        binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
      }
      const dataBase64 = btoa(binary);
      return post('/api/documents/upload', {
        name: file.name,
        mimeType: file.type || 'application/octet-stream',
        sizeBytes: file.size,
        dataBase64,
        folderId: folderId || null,
        audience: 'company',
      });
    },
    onSuccess: () => {
      toast({ title: 'File uploaded', variant: 'success' });
      void qc.invalidateQueries({ queryKey: ['documents'] });
    },
    onError: (err) => toast({ title: 'Upload failed', description: err instanceof Error ? err.message : undefined, variant: 'error' }),
  });

  const download = useMutation({
    mutationFn: async (id: string) => get<{ url: string }>(`/api/documents/${id}/download`),
    onSuccess: (d) => window.open(d.url, '_blank', 'noopener'),
    onError: (err) => toast({ title: 'Download failed', description: err instanceof Error ? err.message : undefined, variant: 'error' }),
  });

  const remove = useMutation({
    mutationFn: (id: string) => del(`/api/documents/${id}`),
    onSuccess: () => {
      toast({ title: 'Document deleted', variant: 'success' });
      void qc.invalidateQueries({ queryKey: ['documents'] });
      setDeleteTarget(null);
    },
    onError: (err) => toast({ title: 'Delete failed', description: err instanceof Error ? err.message : undefined, variant: 'error' }),
  });

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight">Documents</h1>
          <p className="text-xs text-muted-foreground">Private storage — files are never publicly accessible; downloads use short-lived signed URLs.</p>
        </div>
        <div className="flex gap-2">
          {hasPermission('documents.upload') && (
            <>
              <Button variant="outline" onClick={() => setFolderOpen(true)}>
                <FolderPlus size={15} /> Folder
              </Button>
              <Button onClick={() => fileInput.current?.click()} loading={upload.isPending}>
                <Paperclip size={15} /> Upload
              </Button>
              <input
                ref={fileInput}
                type="file"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) upload.mutate(f);
                  e.target.value = '';
                }}
                aria-label="Upload file"
              />
            </>
          )}
        </div>
      </div>

      <div className="flex flex-wrap gap-2">
        <Input placeholder="Search documents…" defaultValue={search} onKeyDown={(e) => e.key === 'Enter' && setParam('q', (e.target as HTMLInputElement).value)} className="max-w-64" aria-label="Search documents" />
        <Select value={folderId} onChange={(e) => setParam('folder', e.target.value)} className="max-w-48" aria-label="Folder">
          <option value="">All folders</option>
          {(foldersQuery.data ?? []).map((f) => (
            <option key={f.id} value={f.id}>{f.name}</option>
          ))}
        </Select>
      </div>

      {docsQuery.isLoading ? (
        <LoadingBlock />
      ) : docsQuery.error ? (
        <ErrorState message={docsQuery.error instanceof Error ? docsQuery.error.message : 'Failed to load documents.'} onRetry={() => void docsQuery.refetch()} />
      ) : (docsQuery.data?.items.length ?? 0) === 0 ? (
        <EmptyState icon={<FileText size={28} />} title="No documents" description="Upload contracts, briefs and deliverables. Access follows your role and document audience." />
      ) : (
        <>
          <Table>
            <THead>
              <TR>
                <TH>Name</TH>
                <TH>Owner</TH>
                <TH>Size</TH>
                <TH>Audience</TH>
                <TH>Uploaded</TH>
                <TH></TH>
              </TR>
            </THead>
            <tbody>
              {docsQuery.data!.items.map((d) => (
                <TR key={d.id}>
                  <TD className="font-medium">{d.name}</TD>
                  <TD className="text-muted-foreground">{d.owner?.full_name ?? '—'}</TD>
                  <TD className="text-muted-foreground">{formatBytes(d.size_bytes)}</TD>
                  <TD><Badge variant={d.audience === 'private' ? 'outline' : 'default'}>{d.audience}</Badge></TD>
                  <TD className="text-muted-foreground">{formatDate(d.created_at)}</TD>
                  <TD>
                    <div className="flex justify-end gap-1">
                      <Button size="icon" variant="ghost" onClick={() => download.mutate(d.id)} aria-label="Download" title="Download">
                        <Download size={15} />
                      </Button>
                      {(hasPermission('documents.delete') || d.owner?.id === me?.profile.id) && (
                        <Button size="icon" variant="ghost" className="text-destructive" onClick={() => setDeleteTarget(d)} aria-label="Delete" title="Delete">
                          <Trash2 size={15} />
                        </Button>
                      )}
                    </div>
                  </TD>
                </TR>
              ))}
            </tbody>
          </Table>
          <Pagination page={docsQuery.data!.page} perPage={docsQuery.data!.perPage} total={docsQuery.data!.total} onPage={(p) => setParam('page', String(p))} />
        </>
      )}

      <FolderForm open={folderOpen} onClose={() => setFolderOpen(false)} />
      <ConfirmDialog open={!!deleteTarget} onClose={() => setDeleteTarget(null)} onConfirm={() => deleteTarget && remove.mutate(deleteTarget.id)} title="Delete document?" message={`"${deleteTarget?.name}" will be removed from storage. This is audit-logged.`} loading={remove.isPending} />
    </div>
  );
}

function FolderForm({ open, onClose }: { open: boolean; onClose: () => void }) {
  const qc = useQueryClient();
  const { toast } = useToast();
  const [busy, setBusy] = useState(false);
  return (
    <Dialog open={open} onClose={onClose} title="New Folder">
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          try {
            await post('/api/document-folders', { name: String(new FormData(e.currentTarget).get('name')) });
            void qc.invalidateQueries({ queryKey: ['document-folders'] });
            toast({ title: 'Folder created', variant: 'success' });
            onClose();
          } catch (err) {
            toast({ title: 'Could not create folder', description: err instanceof Error ? err.message : undefined, variant: 'error' });
          } finally {
            setBusy(false);
          }
        }}
        className="space-y-4"
      >
        <Field label="Folder Name" required>
          <Input name="name" required maxLength={120} />
        </Field>
        <div className="flex justify-end">
          <Button type="submit" loading={busy}>Create</Button>
        </div>
      </form>
    </Dialog>
  );
}

