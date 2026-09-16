import { useMemo, useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Plus, Users, Check, X as XIcon } from 'lucide-react';
import { get, post, del } from '../../lib/api';
import { useAuth } from '../../hooks/AuthContext';
import { useToast } from '../../hooks/useToast';
import { usePageTitle } from '../../hooks/usePageTitle';
import { Badge, Button, Card, CardContent, Dialog, ErrorState, Field, Input, LoadingBlock, Select, Textarea } from '../../components/ui';
import { formatDateTime, formatTime, titleCase } from '../../lib/utils';

type CalEvent = {
  id: string;
  title: string;
  description: string | null;
  start_at: string;
  end_at: string | null;
  all_day: boolean;
  location: string | null;
  event_type: string;
  source: string;
  visibility: string;
  project: { name: string } | null;
  creator: { full_name: string } | null;
  google_calendar_id: string | null;
  attendees?: { user_id: string; response: string; profiles: { full_name: string } | null }[] | null;
};

export default function CalendarPage() {
  usePageTitle('Calendar');
  const { hasPermission, me } = useAuth();
  const qc = useQueryClient();
  const { toast } = useToast();
  const [cursor, setCursor] = useState(() => {
    const d = new Date();
    return { year: d.getFullYear(), month: d.getMonth() };
  });
  const [createOpen, setCreateOpen] = useState(false);
  const [selected, setSelected] = useState<CalEvent | null>(null);

  const range = useMemo(() => {
    const from = new Date(Date.UTC(cursor.year, cursor.month - 1, 20)).toISOString();
    const to = new Date(Date.UTC(cursor.year, cursor.month + 1, 10)).toISOString();
    return { from, to };
  }, [cursor]);

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['calendar', range.from, range.to],
    queryFn: () =>
      get<{
        events: CalEvent[];
        leave: { id: string; start_date: string; end_date: string; employee: { profiles: { full_name: string } } | null; leave_types: { name: string; color: string } | null }[];
        holidays: { id: string; title: string; start_at: string }[];
        googleConnection: { sync_enabled: boolean; selected_calendar_name: string | null } | null;
      }>(`/api/calendar?from=${range.from}&to=${range.to}`),
  });

  const remove = useMutation({
    mutationFn: (id: string) => del(`/api/calendar/events/${id}`),
    onSuccess: () => {
      toast({ title: 'Event deleted', variant: 'success' });
      void qc.invalidateQueries({ queryKey: ['calendar'] });
      setSelected(null);
    },
    onError: (err) => toast({ title: 'Delete failed', description: err instanceof Error ? err.message : undefined, variant: 'error' }),
  });

  const respond = useMutation({
    mutationFn: (response: string) => post(`/api/calendar/events/${selected?.id}/respond`, { response }),
    onSuccess: () => {
      toast({ title: 'Response saved', variant: 'success' });
      void qc.invalidateQueries({ queryKey: ['calendar'] });
    },
    onError: (err) => toast({ title: 'Failed', description: err instanceof Error ? err.message : undefined, variant: 'error' }),
  });

  // nebny el month grid
  const grid = useMemo(() => {
    const first = new Date(cursor.year, cursor.month, 1);
    const startDay = first.getDay(); // 0 = el a7ad
    const daysInMonth = new Date(cursor.year, cursor.month + 1, 0).getDate();
    const cells: (Date | null)[] = [];
    for (let i = 0; i < startDay; i++) cells.push(null);
    for (let d = 1; d <= daysInMonth; d++) cells.push(new Date(cursor.year, cursor.month, d));
    return cells;
  }, [cursor]);

  const eventsOn = (d: Date) =>
    (data?.events ?? []).filter((e) => {
      const start = new Date(e.start_at);
      const end = e.end_at ? new Date(e.end_at) : start;
      return d >= new Date(start.getFullYear(), start.getMonth(), start.getDate()) && d <= new Date(end.getFullYear(), end.getMonth(), end.getDate());
    });
  const leaveOn = (d: Date) =>
    (data?.leave ?? []).filter((l) => {
      const s = new Date(l.start_date);
      const e = new Date(l.end_date);
      return d >= new Date(s.getFullYear(), s.getMonth(), s.getDate()) && d <= new Date(e.getFullYear(), e.getMonth(), e.getDate());
    });
  const holidayOn = (d: Date) => (data?.holidays ?? []).filter((h) => new Date(h.start_at).toDateString() === d.toDateString());

  const typeColor: Record<string, string> = {
    meeting: 'bg-sky-500/80',
    deadline: 'bg-destructive/80',
    holiday: 'bg-emerald-600/80',
    leave: 'bg-amber-500/80',
    personal: 'bg-violet-500/80',
    other: 'bg-muted-foreground/60',
  };

  if (isLoading) return <LoadingBlock />;
  if (error) return <ErrorState message={error instanceof Error ? error.message : 'Failed to load calendar.'} onRetry={() => void refetch()} />;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-xl font-semibold tracking-tight">Calendar</h1>
        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" onClick={() => setCursor((c) => (c.month === 0 ? { year: c.year - 1, month: 11 } : { ...c, month: c.month - 1 }))} aria-label="Previous month">
            ←
          </Button>
          <span className="min-w-36 text-center text-sm font-medium">
            {new Date(cursor.year, cursor.month).toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}
          </span>
          <Button variant="outline" size="sm" onClick={() => setCursor((c) => (c.month === 11 ? { year: c.year + 1, month: 0 } : { ...c, month: c.month + 1 }))} aria-label="Next month">
            →
          </Button>
          <Button size="sm" onClick={() => setCreateOpen(true)}>
            <Plus size={14} /> Event
          </Button>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-3 text-[11px] text-muted-foreground">
        <span className="flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-sky-500/80" /> Company meeting</span>
        <span className="flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-destructive/80" /> Deadline</span>
        <span className="flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-emerald-600/80" /> Holiday</span>
        <span className="flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-amber-500/80" /> Leave</span>
        <span className="flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-violet-500/80" /> Personal</span>
        <span className="flex items-center gap-1"><span className="h-2 w-2 rounded-full border border-current" /> Google-synced event</span>
        {data?.googleConnection?.sync_enabled && data.googleConnection.selected_calendar_name && (
          <Badge variant="accent">Google: {data.googleConnection.selected_calendar_name}</Badge>
        )}
      </div>

      <Card>
        <CardContent className="p-2 sm:p-3">
          <div className="grid grid-cols-7 gap-px overflow-hidden rounded-md border text-xs">
            {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d) => (
              <div key={d} className="bg-secondary/60 px-1.5 py-1.5 text-center font-medium text-muted-foreground">
                {d}
              </div>
            ))}
            {grid.map((d, i) => (
              <div key={i} className={`min-h-20 space-y-1 bg-background p-1.5 ${d ? '' : 'opacity-30'} ${d && d.toDateString() === new Date().toDateString() ? 'ring-1 ring-inset ring-accent' : ''}`}>
                {d && <p className="text-[11px] text-muted-foreground">{d.getDate()}</p>}
                {d &&
                  holidayOn(d).map((h) => (
                    <p key={h.id} className={`truncate rounded px-1 py-0.5 text-[10px] text-white ${typeColor.holiday}`}>
                      {h.title}
                    </p>
                  ))}
                {d &&
                  eventsOn(d).map((e) => (
                    <button key={e.id} onClick={() => setSelected(e)} className={`block w-full truncate rounded px-1 py-0.5 text-left text-[10px] text-white ${typeColor[e.event_type] ?? typeColor.other}`}>
                      {e.source === 'google' ? '⇄ ' : ''}
                      {e.all_day ? e.title : `${formatTime(e.start_at)} ${e.title}`}
                    </button>
                  ))}
                {d &&
                  leaveOn(d).map((l) => (
                    <p key={l.id} className="truncate rounded bg-amber-500/15 px-1 py-0.5 text-[10px] text-amber-600 dark:text-amber-400">
                      {l.employee?.profiles?.full_name} — {l.leave_types?.name}
                    </p>
                  ))}
              </div>
            ))}
          </div>
        </CardContent>
      </Card>

      {createOpen && (
        <EventForm
          onClose={() => setCreateOpen(false)}
          canManage={hasPermission('calendar.manage')}
        />
      )}

      <Dialog open={!!selected} onClose={() => setSelected(null)} title={selected?.title ?? 'Event'}>
        {selected && (
          <div className="space-y-3 text-sm">
            <p className="text-muted-foreground">{formatDateTime(selected.start_at)}{selected.end_at ? ` → ${formatDateTime(selected.end_at)}` : ''}</p>
            {selected.location && <p>Location: {selected.location}</p>}
            <div className="flex gap-2">
              <Badge>{titleCase(selected.event_type)}</Badge>
              <Badge variant={selected.source === 'google' ? 'accent' : 'default'}>
                {selected.source === 'google' ? 'Google Calendar' : 'Internal'}
              </Badge>
              {selected.visibility === 'private' && <Badge variant="outline">Private</Badge>}
            </div>
            {selected.description && <p className="whitespace-pre-wrap rounded-md bg-secondary/50 p-3 text-xs">{selected.description}</p>}

            {selected.attendees && selected.attendees.length > 0 && (
              <div>
                <p className="mb-1.5 flex items-center gap-1.5 font-mono text-[11px] uppercase tracking-widest text-muted-foreground">
                  <Users size={12} /> Attendees ({selected.attendees.length})
                </p>
                <ul className="space-y-1">
                  {selected.attendees.map((a) => (
                    <li key={a.user_id} className="flex items-center justify-between text-xs">
                      <span>{a.profiles?.full_name ?? a.user_id}</span>
                      <Badge variant={a.response === 'accepted' ? 'success' : a.response === 'declined' ? 'destructive' : 'outline'}>{a.response}</Badge>
                    </li>
                  ))}
                </ul>
                {selected.source === 'internal' && selected.attendees.some((a) => a.user_id === me?.profile.id) && (
                  <div className="mt-2 flex gap-2">
                    <Button size="sm" variant="outline" onClick={() => respond.mutate('accepted')} loading={respond.isPending}>
                      <Check size={13} /> Accept
                    </Button>
                    <Button size="sm" variant="ghost" className="text-destructive" onClick={() => respond.mutate('declined')} loading={respond.isPending}>
                      <XIcon size={13} /> Decline
                    </Button>
                  </div>
                )}
              </div>
            )}

            {selected.source === 'google' ? (
              <p className="text-xs text-muted-foreground">This event is managed in Google Calendar. Edit it there and re-sync.</p>
            ) : (
              (hasPermission('calendar.manage') || selected.visibility === 'private') && (
                <div className="flex justify-end gap-2 border-t pt-3">
                  {selected.google_calendar_id && <p className="mr-auto self-center text-[11px] text-muted-foreground">In Google Calendar ✓</p>}
                  <Button variant="destructive" size="sm" onClick={() => selected && remove.mutate(selected.id)} loading={remove.isPending}>
                    Delete
                  </Button>
                </div>
              )
            )}
          </div>
        )}
      </Dialog>
    </div>
  );
}

function EventForm({ onClose, canManage }: { onClose: () => void; canManage: boolean }) {
  const qc = useQueryClient();
  const { toast } = useToast();
  const { me } = useAuth();
  const [busy, setBusy] = useState(false);
  const [visibility, setVisibility] = useState('company');
  const [reminder, setReminder] = useState(60);
  const { data: projects } = useQuery({ queryKey: ['projects-all'], queryFn: () => get<{ items: { id: string; name: string }[] }>('/api/projects?perPage=100') });
  const { data: employees } = useQuery({ queryKey: ['employees-all'], queryFn: () => get<{ items: { id: string; profile: { id: string; full_name: string; email: string } }[] }>('/api/employees?perPage=100') });
  const [attendeeIds, setAttendeeIds] = useState<string[]>([]);

  const submit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setBusy(true);
    const f = new FormData(e.currentTarget);
    const endAt = String(f.get('endAt'));
    // el event el by3ady nos el lel: law el end 2abl el start (nafs el yom)
    // ben3tbareh tany yom - w e7na 3amleen check fel DB end_at > start_at
    const start = new Date(String(f.get('startAt')));
    let end = endAt ? new Date(endAt) : null;
    if (end && end.getTime() <= start.getTime()) end = new Date(end.getTime() + 24 * 60 * 60 * 1000);
    try {
      await post('/api/calendar/events', {
        title: String(f.get('title')),
        description: String(f.get('description')) || null,
        startAt: start.toISOString(),
        endAt: end ? end.toISOString() : null,
        allDay: f.get('allDay') === 'on',
        location: String(f.get('location')) || null,
        eventType: String(f.get('eventType')),
        visibility: canManage ? String(f.get('visibility')) : 'private',
        projectId: String(f.get('projectId')) || null,
        attendeeIds,
        reminderMinutes: reminder,
      });
      toast({
        title: 'Event created',
        description: attendeeIds.length > 0 ? 'Invitations sent and synced to connected Google Calendars.' : 'Synced to your Google Calendar if connected.',
        variant: 'success',
      });
      void qc.invalidateQueries({ queryKey: ['calendar'] });
      onClose();
    } catch (err) {
      toast({ title: 'Could not create event', description: err instanceof Error ? err.message : undefined, variant: 'error' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open onClose={onClose} title="New Calendar Event" wide>
      <form onSubmit={submit} className="space-y-4">
        <Field label="Title" required><Input name="title" required maxLength={300} /></Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Starts" required><Input name="startAt" type="datetime-local" required /></Field>
          <Field label="Ends"><Input name="endAt" type="datetime-local" /></Field>
          <Field label="Type">
            <Select name="eventType" defaultValue="meeting">
              {['meeting', 'deadline', 'holiday', 'personal', 'other'].map((t) => <option key={t} value={t}>{titleCase(t)}</option>)}
            </Select>
          </Field>
          <Field label="Location"><Input name="location" maxLength={300} /></Field>
          {canManage && (
            <Field label="Visibility" hint="Private events are only visible to you">
              <Select name="visibility" value={visibility} onChange={(e) => setVisibility(e.target.value)}>
                <option value="company">Company</option>
                <option value="private">Private</option>
              </Select>
            </Field>
          )}
          <Field label="Linked Project">
            <Select name="projectId" defaultValue="">
              <option value="">— none —</option>
              {(projects?.items ?? []).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </Select>
          </Field>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Attendees" hint="They get a notification and a Google Calendar invite">
            <div className="max-h-36 space-y-1 overflow-y-auto rounded-md border border-[var(--line)] p-2">
              {(employees?.items ?? []).filter((e) => e.profile?.id !== me?.profile.id).map((e) => (
                <label key={e.id} className="flex items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    checked={attendeeIds.includes(e.profile.id)}
                    onChange={(ev) => setAttendeeIds((prev) => (ev.target.checked ? [...prev, e.profile.id] : prev.filter((x) => x !== e.profile.id)))}
                  />
                  {e.profile?.full_name ?? e.profile?.email}
                </label>
              ))}
            </div>
          </Field>
          <Field label="Reminder" hint="In-app notification + email + Google Calendar reminder">
            <Select value={String(reminder)} onChange={(e) => setReminder(Number(e.target.value))}>
              <option value="30">30 minutes before</option>
              <option value="60">1 hour before</option>
              <option value="120">2 hours before</option>
              <option value="1440">1 day before</option>
            </Select>
          </Field>
        </div>

        <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="allDay" /> All day</label>
        <Field label="Description"><Textarea name="description" rows={2} maxLength={5000} /></Field>
        <div className="flex justify-end gap-2">
          <Button type="button" variant="outline" onClick={onClose}>Cancel</Button>
          <Button type="submit" loading={busy}>Create Event</Button>
        </div>
      </form>
    </Dialog>
  );
}
