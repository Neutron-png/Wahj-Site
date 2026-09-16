import { useMemo, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Globe, Plus, Save, Trash2, Eye, ExternalLink, ArrowUp, ArrowDown, Upload, Pencil, Users, Layers, Image as ImageIcon, Activity } from 'lucide-react';
import { get, post, put } from '../../lib/api';
import { usePageTitle } from '../../hooks/usePageTitle';
import { useToast } from '../../hooks/useToast';
import { fileToUploadPayload } from '../../lib/upload';
import { Badge, Button, Card, CardContent, CardHeader, CardTitle, EmptyState, ErrorState, Field, Input, LoadingBlock, Select, Textarea } from '../../components/ui';

/**
 * Website Content (CMS) — et-3adet da3ha ba3d el reference prototype:
 *   el Dashboard → el Collections → editor el entry → el Preview → el Publish.
 * El edits by-nashr-ha live 3ala el website el 3am; el Preview by-render snapshot
 * bta3 draft 3ala el site el 3am 2abl el publishing.
 */

type Json = Record<string, unknown>;

type FieldSpec = {
  path: string;
  label: string;
  type?: 'text' | 'textarea' | 'bool' | 'select' | 'textlist' | 'objlist' | 'image' | 'imagelist';
  options?: string[];
  fields?: FieldSpec[];
  help?: string;
};

const LABELS: Record<string, { label: string; description: string; icon: 'globe' | 'layers' | 'users' | 'activity' | 'image' }> = {
  company: { label: 'Company & About', description: 'Identity, vision, mission, contact', icon: 'globe' },
  services: { label: 'Services', description: 'Service pages', icon: 'layers' },
  capabilities: { label: 'Capabilities', description: 'Broader capabilities list', icon: 'layers' },
  nav: { label: 'Navigation', description: 'Main menu items', icon: 'globe' },
  mega: { label: 'Services Menu', description: 'Mega menu groups', icon: 'globe' },
  clients: { label: 'Clients', description: 'Client logo wall', icon: 'users' },
  projects: { label: 'Work (Projects)', description: 'Portfolio projects with media', icon: 'image' },
  categories: { label: 'Portfolio Filters', description: 'Work filter chips', icon: 'globe' },
  process: { label: 'Process', description: 'Process steps', icon: 'activity' },
  team: { label: 'Team', description: 'Team members', icon: 'users' },
  testimonials: { label: 'Testimonials', description: 'Client quotes', icon: 'users' },
};

const SOCIAL_FIELDS: FieldSpec[] = [
  { path: 'label', label: 'Label' },
  { path: 'handle', label: 'Handle' },
  { path: 'url', label: 'URL' },
];

const SCHEMAS: Record<string, FieldSpec[]> = {
  company: [
    { path: 'name', label: 'Name' },
    { path: 'nameAr', label: 'Name (Arabic)' },
    { path: 'tagline', label: 'Tagline' },
    { path: 'intro', label: 'Intro', type: 'textarea' },
    { path: 'whoWeAre', label: 'Who We Are', type: 'textlist' },
    { path: 'vision.title', label: 'Vision — Title' },
    { path: 'vision.body', label: 'Vision — Body', type: 'textlist' },
    { path: 'mission.title', label: 'Mission — Title' },
    { path: 'mission.body', label: 'Mission — Body', type: 'textlist' },
    { path: 'goals.title', label: 'Goals — Title' },
    { path: 'goals.items', label: 'Goals', type: 'textlist' },
    { path: 'contact.city', label: 'City' },
    { path: 'contact.email', label: 'Email' },
    { path: 'contact.phone', label: 'Phone' },
    { path: 'contact.address', label: 'Address' },
    { path: 'contact.social', label: 'Social Links', type: 'objlist', fields: SOCIAL_FIELDS },
  ],
  services: [
    { path: 'num', label: 'No.' },
    { path: 'id', label: 'ID (slug)' },
    { path: 'group', label: 'Group', type: 'select', options: ['Creative Production', 'Experiences', 'Real Estate'] },
    { path: 'title', label: 'Title' },
    { path: 'short', label: 'Short Description', type: 'textarea' },
    { path: 'lede', label: 'Lede', type: 'textarea' },
    { path: 'visual', label: 'Visual', type: 'select', options: ['film', 'motion', 'cgi', 'model', 'stage', 'booth', 'architecture'] },
    { path: 'capabilities', label: 'Capabilities', type: 'textlist' },
  ],
  capabilities: [
    { path: 'title', label: 'Title' },
    { path: 'desc', label: 'Description', type: 'textarea' },
  ],
  nav: [
    { path: 'label', label: 'Label' },
    { path: 'href', label: 'Href (hash route)' },
  ],
  mega: [
    { path: 'group', label: 'Group' },
    { path: 'items', label: 'Service IDs', type: 'textlist' },
  ],
  clients: [
    { path: 'name', label: 'Name' },
    { path: 'nameAr', label: 'Name (Arabic)' },
    { path: 'logoKey', label: 'Logo Key' },
  ],
  projects: [
    { path: 'title', label: 'Title', help: 'Shown in the work grid and case study headline' },
    { path: 'slug', label: 'Slug', help: 'URL: #/work/<slug>' },
    { path: 'client', label: 'Client' },
    { path: 'category', label: 'Category' },
    { path: 'service', label: 'Linked Service', type: 'select', options: ['video-editing', 'motion-graphics', '3d-visuals', '3d-modeling', 'events', 'booths', 'real-estate'], help: 'Drives the Related Projects section on the case study page' },
    { path: 'year', label: 'Year' },
    { path: 'featured', label: 'Featured on home', type: 'bool' },
    { path: 'description', label: 'Summary', type: 'textarea' },
    { path: 'services', label: 'Services Provided', type: 'textlist', help: 'Shown in the case study facts panel' },
    { path: 'tags', label: 'Tags', type: 'textlist' },
    { path: 'thumbnail', label: 'Thumbnail (work grid)', type: 'image' },
    { path: 'heroMedia', label: 'Hero Image', type: 'image', help: 'Top banner. Falls back to the placeholder visual' },
    { path: 'video', label: 'Video URL / File', help: "Used by the 'video' layout hero play button" },
    { path: 'gallery', label: 'Gallery', type: 'imagelist', help: 'Images & videos — rendered as an auto-playing, swipeable slider on the site' },
    { path: 'compare.concept', label: 'Compare — Concept Image', type: 'image' },
    { path: 'compare.reality', label: 'Compare — Reality Image', type: 'image' },
    { path: 'compare.conceptLabel', label: 'Compare — Left Label' },
    { path: 'compare.realityLabel', label: 'Compare — Right Label' },
    { path: 'layout', label: 'Case Study Layout', type: 'select', options: ['video', 'gallery', 'wide', 'portrait', 'compare'], help: 'video = 16/9 hero + play · portrait = 4/5 hero + 3-image gallery · compare = concept/reality slider' },
    { path: 'span', label: 'Grid Size', type: 'select', options: ['lg', 'md', 'sm'] },
    { path: 'visual', label: 'Placeholder Visual', type: 'select', options: ['film', 'motion', 'cgi', 'model', 'stage', 'booth', 'architecture'], help: 'Rendered for any image slot left empty' },
    { path: 'placeholder', label: 'Mark as placeholder', type: 'bool' },
    { path: 'status', label: 'Status', type: 'select', options: ['Published', 'Draft'], help: 'Draft projects are hidden from the public website' },
  ],
  process: [
    { path: 'num', label: 'No.' },
    { path: 'title', label: 'Step Title' },
    { path: 'desc', label: 'Short Description', type: 'textarea' },
    { path: 'detail', label: 'Detail', type: 'textarea' },
  ],
  categories: [{ path: '', label: 'Categories', type: 'textlist' }],
  team: [
    { path: 'placeholder', label: 'Still a placeholder', type: 'bool' },
    { path: 'members', label: 'Members', type: 'objlist', fields: [
      { path: 'name', label: 'Name' },
      { path: 'role', label: 'Role' },
      { path: 'photo', label: 'Photo URL', type: 'image' },
    ] },
  ],
  testimonials: [
    { path: 'placeholder', label: 'Still a placeholder', type: 'bool' },
    { path: 'items', label: 'Items', type: 'objlist', fields: [
      { path: 'quote', label: 'Quote', type: 'textarea' },
      { path: 'author', label: 'Author' },
      { path: 'role', label: 'Role / Company' },
    ] },
  ],
};

type Item = { key: string; value: Json; updatedAt?: string; updatedBy?: string | null };

type View = { name: 'dashboard' } | { name: 'collection'; key: string } | { name: 'editor'; key: string; index: number | null };

export default function WebsiteContentPage() {
  usePageTitle('Website Content');
  const [view, setView] = useState<View>({ name: 'dashboard' });

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      {view.name === 'dashboard' && <DashboardView onOpen={(key) => setView({ name: 'collection', key })} />}
      {view.name === 'collection' && (
        <CollectionView
          collectionKey={view.key}
          onBack={() => setView({ name: 'dashboard' })}
          onEdit={(index) => setView({ name: 'editor', key: view.key, index })}
        />
      )}
      {view.name === 'editor' && (
        <EditorView
          collectionKey={view.key}
          index={view.index}
          onBack={() => setView({ name: 'collection', key: view.key })}
        />
      )}
    </div>
  );
}

/* ================================================================ el dashboard */
function DashboardView({ onOpen }: { onOpen: (key: string) => void }) {
  const { data, isLoading, error } = useQuery({
    queryKey: ['site-content-admin'],
    queryFn: () => get<{ items: Item[]; keys: string[] }>('/api/admin/site'),
  });
  const activityQuery = useQuery({
    queryKey: ['cms-activity'],
    queryFn: () => get<{ items: { id: number; action: string; actor_email: string | null; created_at: string }[] }>('/api/audit-logs?page=1&perPage=6&action=site_content'),
  });

  if (isLoading) return <LoadingBlock />;
  if (error) return <ErrorState message={(error as Error).message} />;
  if (!data) return null;

  const items = data.items;
  const entries = items.reduce((n, i) => n + (Array.isArray(i.value) ? i.value.length : 1), 0);
  const drafts = ((items.find((i) => i.key === 'projects')?.value ?? []) as unknown as { status?: string }[]).filter((p) => p.status === 'Draft').length;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="mono-label mb-2">Dashboard</p>
          <h1 className="text-2xl font-bold tracking-tight">Website Content</h1>
          <p className="mt-1 text-sm text-muted-foreground">Overview of your website content</p>
        </div>
        <div className="flex gap-2">
          <LiveSiteButton />
          <Button variant="accent" onClick={() => onOpen('projects')}>
            <Plus size={15} /> New Project
          </Button>
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {[
          { n: items.length, l: 'Collections', s: 'Content types' },
          { n: entries, l: 'Entries', s: `${drafts} draft project${drafts === 1 ? '' : 's'}` },
          { n: items.find((i) => i.key === 'clients')?.value ? (items.find((i) => i.key === 'clients')!.value as unknown as unknown[]).length : 0, l: 'Clients', s: 'Logo wall' },
          { n: items.find((i) => i.key === 'projects')?.value ? (items.find((i) => i.key === 'projects')!.value as unknown as unknown[]).length : 0, l: 'Projects', s: 'Portfolio entries' },
        ].map((s) => (
          <Card key={s.l}>
            <CardContent className="pt-5">
              <p className="text-2xl font-bold">{s.n}</p>
              <p className="text-sm font-medium text-muted-foreground">{s.l}</p>
              <p className="text-xs text-ink4">{s.s}</p>
            </CardContent>
          </Card>
        ))}
      </div>

      <Card>
        <CardHeader className="border-b border-[var(--line-2)]">
          <CardTitle className="flex items-center gap-2"><Layers size={14} /> Collections</CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          {items.map((i) => {
            const meta = LABELS[i.key];
            if (!meta) return null;
            const count = Array.isArray(i.value) ? i.value.length : 1;
            return (
              <div key={i.key} className="flex items-center justify-between border-b border-[var(--line-2)] px-5 py-3.5 last:border-0">
                <div className="flex items-center gap-3">
                  <span className="grid h-9 w-9 place-items-center rounded-md border border-[var(--line)] bg-secondary text-muted-foreground">
                    {meta.icon === 'image' ? <ImageIcon size={16} /> : meta.icon === 'users' ? <Users size={16} /> : <Globe size={16} />}
                  </span>
                  <div>
                    <p className="text-sm font-medium">{meta.label}</p>
                    <p className="text-xs text-ink4">{meta.description}</p>
                  </div>
                </div>
                <div className="flex items-center gap-4">
                  <p className="text-sm text-muted-foreground">{count} entr{count === 1 ? 'y' : 'ies'}</p>
                  <Button size="sm" variant="outline" onClick={() => onOpen(i.key)}>Edit</Button>
                </div>
              </div>
            );
          })}
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="border-b border-[var(--line-2)]">
          <CardTitle className="flex items-center gap-2"><Activity size={14} /> Recent Content Activity</CardTitle>
        </CardHeader>
        <CardContent>
          {(activityQuery.data?.items.length ?? 0) === 0 ? (
            <p className="text-xs text-muted-foreground">No content changes yet.</p>
          ) : (
            <ul className="space-y-1.5">
              {(activityQuery.data?.items ?? []).map((a) => (
                <li key={a.id} className="flex items-center justify-between text-xs">
                  <span className="font-mono">{a.action}</span>
                  <span className="text-muted-foreground">{a.actor_email ?? 'system'} · {new Date(a.created_at).toLocaleString()}</span>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

function LiveSiteButton() {
  const { data } = useQuery({
    queryKey: ['site-url'],
    queryFn: () => get<{ siteUrl: string }>('/api/site-url'),
    staleTime: 5 * 60_000,
  });
  const url = data?.siteUrl ?? (import.meta.env.DEV ? 'http://127.0.0.1:8787' : '/');
  return (
    <a href={url} target="_blank" rel="noopener noreferrer">
      <Button variant="outline"><ExternalLink size={14} /> View Live Site</Button>
    </a>
  );
}

/* ============================================================== el collection */
function CollectionView({ collectionKey, onBack, onEdit }: { collectionKey: string; onBack: () => void; onEdit: (index: number | null) => void }) {
  const meta = LABELS[collectionKey];
  const { data, isLoading, error } = useQuery({
    queryKey: ['site-content-admin'],
    queryFn: () => get<{ items: Item[] }>('/api/admin/site'),
  });

  if (isLoading) return <LoadingBlock />;
  if (error) return <ErrorState message={(error as Error).message} />;
  const item = data?.items.find((i) => i.key === collectionKey);
  if (!item) return <ErrorState message="Unknown collection." onRetry={onBack} />;

  const entries = Array.isArray(item.value) ? ((item.value as unknown as unknown[]) as Json[]) : null;

  return (
    <div className="space-y-4">
      <button onClick={onBack} className="text-xs text-muted-foreground hover:text-foreground">← Back to Dashboard</button>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="mono-label mb-2">Collection</p>
          <h1 className="text-2xl font-bold tracking-tight">{meta?.label ?? collectionKey}</h1>
          <p className="mt-1 text-sm text-muted-foreground">{meta?.description}</p>
        </div>
        <div className="flex gap-2">
          {entries && (
            <Button variant="accent" onClick={() => onEdit(entries.length)}>
              <Plus size={15} /> New Entry
            </Button>
          )}
          {!entries && (
            <Button variant="accent" onClick={() => onEdit(null)}>
              <Pencil size={15} /> Edit Content
            </Button>
          )}
        </div>
      </div>

      {!entries ? (
        <Card>
          <CardContent className="pt-5">
            <p className="text-sm text-muted-foreground">
              This collection is a single content object — click "Edit Content" to open the editor.
            </p>
          </CardContent>
        </Card>
      ) : entries.length === 0 ? (
        <EmptyState
          icon={<Layers size={26} />}
          title="No entries yet"
          description="Create the first entry — it goes live when saved."
          action={<Button variant="accent" onClick={() => onEdit(0)}><Plus size={15} /> New Entry</Button>}
        />
      ) : (
        <Card>
          <CardContent className="p-0">
            {entries.map((entry, i) => {
              const r = entry as Record<string, unknown>;
              const isProject = collectionKey === 'projects';
              return (
                <button
                  key={i}
                  onClick={() => onEdit(i)}
                  className="flex w-full items-center gap-3 border-b border-[var(--line-2)] px-5 py-3 text-left last:border-0 hover:bg-secondary/40"
                >
                  {isProject && typeof r.thumbnail === 'string' && r.thumbnail ? (
                    <img src={String(r.thumbnail)} alt="" className="h-10 w-16 rounded-sm object-cover" />
                  ) : (
                    <span className="grid h-10 w-16 place-items-center rounded-sm border border-[var(--line)] bg-secondary font-mono text-[10px] text-ink4">
                      {String(i + 1).padStart(2, '0')}
                    </span>
                  )}
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">
                      {String(r.title ?? r.name ?? r.label ?? r.group ?? '(entry)')}
                      {r.placeholder === true && <span className="ml-2 rounded-full border border-dashed border-[var(--line-hi)] px-1.5 py-0.5 font-mono text-[9px] uppercase text-ink4">placeholder</span>}
                    </p>
                    <p className="truncate text-xs text-muted-foreground">
                      {[r.client, r.category, r.status].filter(Boolean).map(String).join(' · ')}
                    </p>
                  </div>
                  {isProject && (
                    <Badge variant={r.status === 'Draft' ? 'warning' : 'success'}>{String(r.status ?? 'Published')}</Badge>
                  )}
                  <Pencil size={14} className="text-ink4" />
                </button>
              );
            })}
          </CardContent>
        </Card>
      )}
    </div>
  );
}

/* ================================================================== el editor */
function EditorView({ collectionKey, index, onBack }: { collectionKey: string; index: number | null; onBack: () => void }) {
  const qc = useQueryClient();
  const { toast } = useToast();
  const [saving, setSaving] = useState(false);
  const [previewBusy, setPreviewBusy] = useState(false);
  const [draft, setDraft] = useState<Json | null>(null);

  const { data, isLoading, error } = useQuery({
    queryKey: ['site-content-admin'],
    queryFn: () => get<{ items: Item[] }>('/api/admin/site'),
  });

  const item = data?.items.find((i) => i.key === collectionKey);
  const original = useMemo<Json>(() => {
    if (!item) return {};
    if (index === null) return item.value;
    const arr = (item.value as unknown as unknown[]) ?? [];
    const existing = arr[index] as Json | undefined;
    if (existing) return existing;
    // entry gedid: ben-mala shape kamla w momken ten-shar 3ashan el validation t3addi
    if (collectionKey === 'projects') {
      return {
        id: crypto.randomUUID().slice(0, 8),
        slug: '',
        title: '',
        client: '',
        category: '',
        service: '',
        year: String(new Date().getFullYear()),
        featured: false,
        description: '',
        services: [],
        tags: [],
        thumbnail: '',
        heroMedia: '',
        video: '',
        gallery: [],
        layout: 'gallery',
        span: 'md',
        visual: 'cgi',
        placeholder: false,
        status: 'Published',
      };
    }
    return {};
  }, [item, index, collectionKey]);

  const value = draft ?? original;
  const isProject = collectionKey === 'projects';
  const slug = isProject ? String((value as { slug?: string }).slug ?? '') : undefined;

  const save = async () => {
    setSaving(true);
    try {
      if (index === null) {
        await put(`/api/admin/site/${collectionKey}`, { value });
      } else {
        const current = data!.items.find((i) => i.key === collectionKey)!.value as unknown as unknown[];
        const next = [...current];
        next[index] = value;
        await put(`/api/admin/site/${collectionKey}`, { value: next });
      }
      toast({ title: 'Published', description: 'The change is live on the website.', variant: 'success' });
      void qc.invalidateQueries({ queryKey: ['site-content-admin'] });
      onBack();
    } catch (err) {
      toast({
        title: 'Save failed',
        description: thisValidationMessage(err),
        variant: 'error',
      });
    } finally {
      setSaving(false);
    }
  };

  // bn-geb el message el wasfa: el path el khaw (value.8.slug) bt-targeem le
  // "el project el 9: slug" + geyar el entry el 2olani lel slug/validation
  const thisValidationMessage = (err: unknown): string => {
    const details = err instanceof Error && 'details' in err
      ? (err as { details?: { path: string; message: string }[] }).details
      : undefined;
    if (err instanceof Error && Array.isArray(details)) {
      return details
        .map((d) => {
          const parts = d.path.split('.').filter(Boolean);
          const field = parts[parts.length - 1] ?? d.path;
          const entryIdx = collectionKey === 'projects' && parts.length >= 2 ? Number(parts[1]) + 1 : null;
          const where = entryIdx ? `Project #${entryIdx}: ` : parts.length > 1 ? `${parts.slice(0, -1).join(' → ')}: ` : '';
          const hint = field === 'slug'
            ? `${where}the slug must be lowercase letters, numbers and dashes only (e.g. my-project-name)`
            : `${where}${field}: ${d.message}`;
          return hint;
        })
        .join(' · ');
    }
    return err instanceof Error ? err.message : 'Check the fields and try again.';
  };

  const preview = async () => {
    setPreviewBusy(true);
    try {
      const current = index !== null && data
        ? (() => { const arr = (data.items.find((i) => i.key === collectionKey)!.value as unknown as unknown[]).slice(); arr[index!] = value; return arr; })()
        : value;
      // preview lel published set ma3 el entry/el section dee ma3-2ooda makan-ha
      const full = data!.items.reduce<Record<string, unknown>>((acc, i) => ({ ...acc, [i.key]: i.value }), {});
      const content = index !== null
        ? { ...full, [collectionKey]: current }
        : { ...full, [collectionKey]: value };
      const res = await post<{ url: string }>('/api/admin/site/preview', { content, slug });
      window.open(res.url, '_blank', 'noopener');
    } catch (err) {
      toast({ title: 'Preview failed', description: err instanceof Error ? err.message : undefined, variant: 'error' });
    } finally {
      setPreviewBusy(false);
    }
  };

  if (isLoading || !data) return <LoadingBlock />;
  if (error) return <ErrorState message={(error as Error).message} />;
  if (!item || !(collectionKey in SCHEMAS)) return <ErrorState message="Unknown collection." onRetry={onBack} />;

  return (
    <div className="space-y-4">
      <button onClick={onBack} className="text-xs text-muted-foreground hover:text-foreground">
        ← Back to {LABELS[collectionKey]?.label ?? collectionKey}
      </button>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="mono-label mb-2">{index !== null ? `Entry ${index + 1}` : 'Editor'}</p>
          <h1 className="text-2xl font-bold tracking-tight">{LABELS[collectionKey]?.label}</h1>
        </div>
        <div className="flex gap-2">
          {isProject && (
            <Button variant="outline" onClick={preview} loading={previewBusy}>
              <Eye size={14} /> Preview on Site
            </Button>
          )}
          <Button variant="accent" onClick={save} loading={saving}>
            <Save size={14} /> Publish Changes
          </Button>
        </div>
      </div>

      <Card>
        <CardContent className="space-y-5 pt-5">
          <SchemaFields
            fields={SCHEMAS[collectionKey]}
            value={value}
            onChange={(next) => setDraft(next)}
          />
        </CardContent>
      </Card>
    </div>
  );
}

/* ------------------------------------------------------------ el path helpers */
function getPath(obj: Json, path: string): unknown {
  if (!path) return obj;
  return path.split('.').reduce<unknown>((acc, k) => (acc == null ? acc : (acc as Json)[k]), obj);
}
function setPath(obj: Json, path: string, value: unknown): Json {
  if (!path) return value as Json;
  const parts = path.split('.');
  const clone: Json = Array.isArray(obj) ? ([...obj] as unknown as Json) : { ...obj };
  let cur: Json = clone;
  for (let i = 0; i < parts.length - 1; i++) {
    const k = parts[i];
    cur[k] = Array.isArray(cur[k]) ? ([...(cur[k] as unknown as unknown[])] as unknown as Json) : { ...(cur[k] as Json) };
    cur = cur[k] as Json;
  }
  cur[parts[parts.length - 1]] = value;
  return clone;
}

/* ------------------------------------------------------------- el field views */
function SchemaFields({ fields, value, onChange }: { fields: FieldSpec[]; value: Json; onChange: (v: Json) => void }) {
  return (
    <div className="grid gap-5 md:grid-cols-2">
      {fields.map((f) => (
        <div key={f.path} className={f.type === 'textlist' || f.type === 'objlist' || f.type === 'textarea' || f.type === 'image' || f.type === 'imagelist' ? 'md:col-span-2' : ''}>
          <FieldBuilder spec={f} value={getPath(value, f.path)} onChange={(v) => onChange(setPath(value, f.path, v))} />
        </div>
      ))}
    </div>
  );
}

function FieldBuilder({ spec, value, onChange }: { spec: FieldSpec; value: unknown; onChange: (v: unknown) => void }) {
  switch (spec.type) {
    case 'textarea':
      return (
        <Field label={spec.label} hint={spec.help}>
          <Textarea rows={3} value={String(value ?? '')} onChange={(e) => onChange(e.target.value)} />
        </Field>
      );
    case 'bool':
      return (
        <label className="flex cursor-pointer items-center gap-2 text-sm">
          <input type="checkbox" checked={!!value} onChange={(e) => onChange(e.target.checked)} />
          {spec.label}
        </label>
      );
    case 'select': {
      const current = String(value ?? spec.options?.[0] ?? '');
      const options = spec.options ?? [];
      return (
        <Field label={spec.label} hint={spec.help}>
          <Select value={current} onChange={(e) => onChange(e.target.value)}>
            {!options.includes(current) && current !== '' && <option value={current}>{current}</option>}
            {options.map((o) => (
              <option key={o} value={o}>{o}</option>
            ))}
          </Select>
        </Field>
      );
    }
    case 'image':
      return <ImageField label={spec.label} help={spec.help} url={String(value ?? '')} onChange={onChange} />;
    case 'imagelist':
      return <ImageListField label={spec.label} help={spec.help} items={(value as string[]) ?? []} onChange={onChange} />;
    case 'textlist':
      return <TextListEditor label={spec.label} help={spec.help} items={(value as string[]) ?? []} onChange={onChange} />;
    case 'objlist':
      return <ObjectListEditor label={spec.label} fields={spec.fields ?? []} items={(value as Json[]) ?? []} onChange={onChange} />;
    default:
      return (
        <Field label={spec.label} hint={spec.help}>
          <Input value={String(value ?? '')} onChange={(e) => onChange(e.target.value)} />
        </Field>
      );
  }
}

/* --------------------------------------------------------------- el media UI */
function ImageField({ label, help, url, onChange }: { label: string; help?: string; url: string; onChange: (v: string) => void }) {
  const { toast } = useToast();
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const { data: library } = useQuery({
    queryKey: ['media-library'],
    queryFn: () => get<{ name: string; url: string; mimeType: string }[]>('/api/admin/media'),
  });

  const upload = async (file: File) => {
    setBusy(true);
    try {
      const payload = await fileToUploadPayload(file);
      const res = await post<{ url: string }>('/api/admin/media/upload', payload);
      onChange(res.url);
      toast({ title: 'Uploaded', variant: 'success' });
    } catch (err) {
      toast({ title: 'Upload failed', description: err instanceof Error ? err.message : undefined, variant: 'error' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between">
        <p className="font-mono text-[11px] uppercase tracking-widest text-muted-foreground">{label}</p>
        {help && <p className="text-[10px] text-ink4">{help}</p>}
      </div>
      <div className="flex gap-3">
        <div className="grid h-24 w-40 shrink-0 place-items-center overflow-hidden rounded-md border border-[var(--line)] bg-secondary/40">
          {url ? (
            <img src={url} alt="" className="h-full w-full object-cover" />
          ) : (
            <ImageIcon size={20} className="text-ink4" />
          )}
        </div>
        <div className="flex-1 space-y-1.5">
          <Input value={url} placeholder="https://… (paste URL or upload)" onChange={(e) => onChange(e.target.value)} />
          <div className="flex gap-1.5">
            <Button size="sm" variant="outline" onClick={() => fileRef.current?.click()} loading={busy}>
              <Upload size={12} /> Upload
            </Button>
            <input
              ref={fileRef}
              type="file"
              accept="image/*,video/*"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void upload(f);
                e.target.value = '';
              }}
            />
            {url && (
              <Button size="sm" variant="ghost" onClick={() => onChange('')}>Clear</Button>
            )}
          </div>
          {library && (
            <div className="flex flex-wrap gap-1">
              {(library ?? []).slice(0, 6).map((m) => (
                <button
                  key={m.name}
                  onClick={() => onChange(m.url)}
                  className="h-9 w-14 overflow-hidden rounded border border-[var(--line)]"
                  title={m.name}
                >
                  {m.mimeType?.startsWith('video/') ? (
                    <span className="grid h-full w-full place-items-center text-ink4">▶</span>
                  ) : (
                    <img src={m.url} alt="" className="h-full w-full object-cover" />
                  )}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function ImageListField({ label, help, items, onChange }: { label: string; help?: string; items: string[]; onChange: (v: string[]) => void }) {
  const { toast } = useToast();
  const fileRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);

  const uploadMany = async (files: FileList) => {
    setBusy(true);
    try {
      const urls: string[] = [];
      for (const f of Array.from(files)) {
        const payload = await fileToUploadPayload(f);
        const res = await post<{ url: string }>('/api/admin/media/upload', payload);
        urls.push(res.url);
      }
      onChange([...items, ...urls]);
      toast({ title: `${urls.length} file(s) added`, variant: 'success' });
    } catch (err) {
      toast({ title: 'Upload failed', description: err instanceof Error ? err.message : undefined, variant: 'error' });
    } finally {
      setBusy(false);
    }
  };

  const move = (i: number, dir: -1 | 1) => {
    const next = [...items];
    const j = i + dir;
    if (j < 0 || j >= next.length) return;
    [next[i], next[j]] = [next[j], next[i]];
    onChange(next);
  };

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <div>
          <p className="font-mono text-[11px] uppercase tracking-widest text-muted-foreground">{label} ({items.length})</p>
          {help && <p className="text-[10px] text-ink4">{help}</p>}
        </div>
        <Button size="sm" variant="outline" onClick={() => fileRef.current?.click()} loading={busy}>
          <Upload size={12} /> Add images / videos
        </Button>
        <input
          ref={fileRef}
          type="file"
          multiple
          accept="image/*,video/*"
          className="hidden"
          onChange={(e) => {
            if (e.target.files?.length) void uploadMany(e.target.files);
            e.target.value = '';
          }}
        />
      </div>
      {items.length === 0 ? (
        <div className="rounded-md border border-dashed border-[var(--line-hi)] p-4 text-center text-xs text-muted-foreground">
          No images yet — add stills so the case study shows real media instead of the placeholder visual.
        </div>
      ) : (
        <ul className="space-y-1.5">
          {items.map((url, i) => (
            <li key={`${url}-${i}`} className="flex items-center gap-2 rounded-sm border border-[var(--line-2)] p-2">
              <span className="font-mono text-[10px] text-ink4">{String(i + 1).padStart(2, '0')}</span>
              <img
                src={url}
                alt=""
                className="h-10 w-16 rounded-sm object-cover"
                onError={(e) => {
                  const el = e.currentTarget;
                  if (!el.dataset.video) {
                    el.dataset.video = '1';
                    el.removeAttribute('src');
                    el.style.display = 'grid';
                    el.style.placeItems = 'center';
                    el.textContent = '▶';
                  }
                }}
              />
              <Input value={url} onChange={(e) => onChange(items.map((x, j) => (j === i ? e.target.value : x)))} className="flex-1" />
              <Button size="icon" variant="ghost" aria-label="Move up" onClick={() => move(i, -1)}><ArrowUp size={13} /></Button>
              <Button size="icon" variant="ghost" aria-label="Move down" onClick={() => move(i, 1)}><ArrowDown size={13} /></Button>
              <Button size="icon" variant="ghost" className="text-destructive" aria-label="Remove" onClick={() => onChange(items.filter((_, j) => j !== i))}>
                <Trash2 size={13} />
              </Button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function TextListEditor({ label, help, items, onChange }: { label: string; help?: string; items: string[]; onChange: (v: string[]) => void }) {
  return (
    <div className="space-y-1.5">
      <p className="font-mono text-[11px] uppercase tracking-widest text-muted-foreground">{label}</p>
      {help && <p className="text-[10px] text-ink4">{help}</p>}
      <div className="space-y-1.5">
        {items.map((item, i) => (
          <div key={i} className="flex gap-1.5">
            <Input value={item} onChange={(e) => onChange(items.map((x, j) => (j === i ? e.target.value : x)))} />
            <Button size="icon" variant="ghost" className="text-muted-foreground" aria-label="Remove" onClick={() => onChange(items.filter((_, j) => j !== i))}>
              <Trash2 size={13} />
            </Button>
          </div>
        ))}
      </div>
      <Button size="sm" variant="ghost" onClick={() => onChange([...items, ''])}>
        <Plus size={13} /> Add
      </Button>
    </div>
  );
}

function ObjectListEditor({ label, fields, items, onChange }: { label: string; fields: FieldSpec[]; items: Json[]; onChange: (v: Json[]) => void }) {
  const [openIdx, setOpenIdx] = useState<number | null>(null);
  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <p className="font-mono text-[11px] uppercase tracking-widest text-muted-foreground">{label} ({items.length})</p>
        <Button size="sm" variant="ghost" onClick={() => { onChange([...items, {}]); setOpenIdx(items.length); }}>
          <Plus size={13} /> Add
        </Button>
      </div>
      <div className="space-y-1.5">
        {items.map((item, i) => (
          <div key={i} className="rounded-sm border border-[var(--line-2)] bg-secondary/30">
            <button
              className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm"
              onClick={() => setOpenIdx(openIdx === i ? null : i)}
              aria-expanded={openIdx === i}
            >
              <span className="font-mono text-[10px] text-ink4">{String(i + 1).padStart(2, '0')}</span>
              <span className="min-w-0 flex-1 truncate">
                {String(item.title ?? item.name ?? item.label ?? item.group ?? item.num ?? '(item)')}
              </span>
              {item.placeholder === true && <span className="rounded-full border border-dashed border-[var(--line-hi)] px-1.5 py-0.5 font-mono text-[9px] uppercase text-ink4">placeholder</span>}
              {typeof item.status === 'string' && <Badge variant={item.status === 'Draft' ? 'warning' : 'success'}>{item.status}</Badge>}
            </button>
            {openIdx === i && (
              <div className="border-t border-[var(--line-2)] p-3">
                <SchemaFields fields={fields} value={item} onChange={(next) => onChange(items.map((x, j) => (j === i ? next : x)))} />
                <div className="mt-3 flex justify-end">
                  <Button size="sm" variant="ghost" className="text-destructive" onClick={() => { onChange(items.filter((_, j) => j !== i)); setOpenIdx(null); }}>
                    <Trash2 size={12} /> Remove
                  </Button>
                </div>
              </div>
            )}
          </div>
        ))}
      </div>
      {openIdx === null && items.length === 0 && <p className="text-xs text-muted-foreground">Nothing here yet — add the first one.</p>}
    </div>
  );
}

