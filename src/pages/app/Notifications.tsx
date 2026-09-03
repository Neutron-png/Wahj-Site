import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Bell, CheckCheck, Trash2 } from 'lucide-react';
import { get, post, del } from '../../lib/api';
import { useToast } from '../../hooks/useToast';
import { Badge, Button, Card, EmptyState, ErrorState, LoadingBlock, Pagination } from '../../components/ui';
import { formatDateTime } from '../../lib/utils';
import { usePageTitle } from '../../hooks/usePageTitle';

type Notification = { id: string; type: string; title: string; body: string | null; link: string | null; read_at: string | null; created_at: string };

export default function NotificationsPage() {
  usePageTitle('Notifications');
  const navigate = useNavigate();
  const qc = useQueryClient();
  const { toast } = useToast();
  const [page, setPage] = useState(1);
  const [unreadOnly, setUnreadOnly] = useState(false);

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['notifications', page, unreadOnly],
    queryFn: () => get<{ items: Notification[]; page: number; perPage: number; total: number }>(`/api/notifications?page=${page}&perPage=20${unreadOnly ? '&unreadOnly=true' : ''}`),
  });

  const markRead = useMutation({
    mutationFn: (id: string) => post(`/api/notifications/${id}/read`),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['notifications'] }),
  });
  const markAll = useMutation({
    mutationFn: () => post('/api/notifications/read-all'),
    onSuccess: () => {
      toast({ title: 'All marked as read', variant: 'success' });
      void qc.invalidateQueries({ queryKey: ['notifications'] });
    },
  });
  const remove = useMutation({
    mutationFn: (id: string) => del(`/api/notifications/${id}`),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['notifications'] }),
  });

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-xl font-semibold tracking-tight">Notifications</h1>
        <div className="flex items-center gap-2">
          <label className="flex items-center gap-1.5 text-xs text-muted-foreground">
            <input type="checkbox" checked={unreadOnly} onChange={(e) => { setUnreadOnly(e.target.checked); setPage(1); }} /> Unread only
          </label>
          <Button variant="outline" size="sm" onClick={() => markAll.mutate()} loading={markAll.isPending}>
            <CheckCheck size={14} /> Mark all read
          </Button>
        </div>
      </div>

      {isLoading ? (
        <LoadingBlock />
      ) : error ? (
        <ErrorState message={error instanceof Error ? error.message : 'Failed to load notifications.'} onRetry={() => void refetch()} />
      ) : (data?.items.length ?? 0) === 0 ? (
        <Card>
          <EmptyState icon={<Bell size={28} />} title="No notifications" description="Task assignments, approvals and announcements will appear here." />
        </Card>
      ) : (
        <>
          <div className="space-y-2">
            {data!.items.map((n) => (
              <Card key={n.id} className={n.read_at ? 'opacity-70' : 'border-accent/40'}>
                <button
                  className="flex w-full items-start gap-3 p-4 text-left"
                  onClick={() => {
                    if (!n.read_at) markRead.mutate(n.id);
                    if (n.link) navigate(n.link);
                  }}
                >
                  {!n.read_at && <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-accent" aria-hidden />}
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="text-sm font-medium">{n.title}</p>
                      <Badge variant="outline">{n.type}</Badge>
                    </div>
                    {n.body && <p className="mt-0.5 text-xs text-muted-foreground">{n.body}</p>}
                    <p className="mt-1 text-[11px] text-muted-foreground">{formatDateTime(n.created_at)}</p>
                  </div>
                  <span
                    role="button"
                    tabIndex={0}
                    aria-label="Delete notification"
                    onClick={(e) => {
                      e.stopPropagation();
                      remove.mutate(n.id);
                    }}
                    onKeyDown={(e) => e.key === 'Enter' && remove.mutate(n.id)}
                    className="text-muted-foreground hover:text-destructive"
                  >
                    <Trash2 size={14} />
                  </span>
                </button>
              </Card>
            ))}
          </div>
          <Pagination page={data!.page} perPage={data!.perPage} total={data!.total} onPage={setPage} />
        </>
      )}
    </div>
  );
}
