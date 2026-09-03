import { useRef, useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Upload, Copy, Check, Trash2, Image as ImageIcon, ExternalLink } from 'lucide-react';
import { get, post, del } from '../../lib/api';
import { fileToUploadPayload } from '../../lib/upload';
import { usePageTitle } from '../../hooks/usePageTitle';
import { useToast } from '../../hooks/useToast';
import { Badge, Button, Card, CardContent, ConfirmDialog, EmptyState, ErrorState, LoadingBlock } from '../../components/ui';
import { formatBytes } from '../../lib/utils';

type MediaItem = { name: string; size: number; mimeType: string; url: string };

export default function MediaLibraryPage() {
  usePageTitle('Media Library');
  const qc = useQueryClient();
  const { toast } = useToast();
  const fileRef = useRef<HTMLInputElement>(null);
  const [copied, setCopied] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<MediaItem | null>(null);

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['media-library'],
    queryFn: () => get<MediaItem[]>('/api/admin/media'),
  });

  const upload = useMutation({
    mutationFn: async (files: FileList) => {
      const results = [];
      for (const f of Array.from(files)) {
        const payload = await fileToUploadPayload(f);
        results.push(await post<MediaItem>('/api/admin/media/upload', { ...payload, sizeBytes: payload.sizeBytes }));
      }
      return results;
    },
    onSuccess: (res) => {
      toast({ title: `${res.length} file(s) uploaded`, description: 'Copy a URL and paste it into any content image field.', variant: 'success' });
      void qc.invalidateQueries({ queryKey: ['media-library'] });
    },
    onError: (err) => toast({ title: 'Upload failed', description: err instanceof Error ? err.message : undefined, variant: 'error' }),
  });

  const remove = useMutation({
    mutationFn: (name: string) => del(`/api/admin/media/${encodeURIComponent(name)}`),
    onSuccess: () => {
      toast({ title: 'Deleted', variant: 'success' });
      void qc.invalidateQueries({ queryKey: ['media-library'] });
      setDeleteTarget(null);
    },
    onError: (err) => toast({ title: 'Delete failed', description: err instanceof Error ? err.message : undefined, variant: 'error' }),
  });

  const copy = async (url: string) => {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(url);
      setTimeout(() => setCopied(null), 1500);
    } catch {
      toast({ title: 'Could not copy', variant: 'error' });
    }
  };

  return (
    <div className="mx-auto max-w-5xl space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight">Media Library</h1>
          <p className="text-xs text-muted-foreground">
            Public assets for the website. Copy a URL and paste it into any image/video field in the CMS.
          </p>
        </div>
        <Button onClick={() => fileRef.current?.click()} loading={upload.isPending}>
          <Upload size={15} /> Upload
        </Button>
        <input
          ref={fileRef}
          type="file"
          multiple
          accept="image/*,video/*"
          className="hidden"
          onChange={(e) => {
            if (e.target.files?.length) upload.mutate(e.target.files);
            e.target.value = '';
          }}
          aria-label="Upload media"
        />
      </div>

      {isLoading ? (
        <LoadingBlock />
      ) : error ? (
        <ErrorState message={(error as Error).message} onRetry={() => void refetch()} />
      ) : (data?.length ?? 0) === 0 ? (
        <EmptyState
          icon={<ImageIcon size={28} />}
          title="Media library is empty"
          description="Upload project images and videos here, or upload directly from any CMS image field."
          action={<Button variant="accent" onClick={() => fileRef.current?.click()}><Upload size={15} /> Upload</Button>}
        />
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {(data ?? []).map((m) => (
            <Card key={m.name} className="overflow-hidden">
              <a href={m.url} target="_blank" rel="noopener noreferrer" className="block aspect-video bg-secondary/50" aria-label={`Open ${m.name}`}>
                {m.mimeType.startsWith('video/') ? (
                  <span className="flex h-full items-center justify-center text-muted-foreground">▶</span>
                ) : (
                  <img src={m.url} alt={m.name} className="h-full w-full object-cover" loading="lazy" />
                )}
              </a>
              <CardContent className="space-y-2 pt-3">
                <p className="truncate text-xs font-medium" title={m.name}>{m.name}</p>
                <div className="flex items-center justify-between">
                  <Badge variant="outline">{formatBytes(m.size)}</Badge>
                  <div className="flex gap-1">
                    <Button size="icon" variant="ghost" aria-label="Copy URL" title="Copy URL" onClick={() => copy(m.url)}>
                      {copied === m.url ? <Check size={13} className="text-success" /> : <Copy size={13} />}
                    </Button>
                    <a href={m.url} target="_blank" rel="noopener noreferrer" aria-label="Open" className="grid h-9 w-9 place-items-center rounded-md text-muted-foreground hover:bg-secondary hover:text-foreground">
                      <ExternalLink size={13} />
                    </a>
                    <Button size="icon" variant="ghost" className="text-destructive" aria-label="Delete" onClick={() => setDeleteTarget(m)}>
                      <Trash2 size={13} />
                    </Button>
                  </div>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      <ConfirmDialog
        open={!!deleteTarget}
        onClose={() => setDeleteTarget(null)}
        onConfirm={() => deleteTarget && remove.mutate(deleteTarget.name)}
        title="Delete media file?"
        message={`"${deleteTarget?.name}" will be removed. Any project still referencing this URL will lose the image — remove the reference first if unsure.`}
        loading={remove.isPending}
      />
    </div>
  );
}
