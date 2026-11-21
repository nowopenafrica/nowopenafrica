/**
 * One spotlight: facts and copy on the left, the live layout in the middle,
 * media, design, quality, export and approval on the right.
 *
 * Autosave writes at the version this tab last saw; a stale write is refused
 * by the database and autosave stops rather than overwrite somebody else.
 * Changing an approved spotlight sends it back to draft: an approval covers
 * what the approver saw, not what came after.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import toast from 'react-hot-toast';
import { ArrowLeft, Loader2, Play, Redo2, Square, Undo2 } from 'lucide-react';
import { generateQr } from '../../../lib/studio';
import { isClaimed, profileUrlFor, sameName, type ListingRow } from '../../../lib/spotlight/facts';
import { FORMAT_ORDER, SPOTLIGHT_FORMATS, type FormatKey } from '../../../lib/spotlight/formats';
import { scoreSpotlight } from '../../../lib/spotlight/quality';
import { loadListing } from '../../../lib/spotlight/research';
import { resolveLiveInstagramFull, type LiveSource } from '../../../lib/spotlight/liveInstagram';
import { hasContact } from '../../../lib/spotlight/facts';
import { refreshContacts } from './contactRefresh';
import { isConflict, loadProject, saveProject, urlForMedia, type EditableFields } from '../../../lib/spotlight/store';
import { heroOf, STATUS_LABEL, type MediaItem, type SpotlightProject } from '../../../lib/spotlight/types';
import CopyPanel from './CopyPanel';
import DesignPanel from './DesignPanel';
import ExportPanel from './ExportPanel';
import FactsPanel from './FactsPanel';
import MediaPanel from './MediaPanel';
import SpotlightCanvas, { SpotlightPreview, type CanvasReport } from './SpotlightCanvas';
import WorkflowPanel from './WorkflowPanel';
import StillCallout from './StillCallout';
import { btnSmall, hint, STATUS_TONE } from './ui';

type SaveState = 'saved' | 'pending' | 'saving' | 'error' | 'conflict';
type LeftTab = 'facts' | 'copy';
type RightTab = 'media' | 'design' | 'export' | 'review';

const CONTENT_KEYS: Array<keyof EditableFields> = ['facts', 'copy', 'media', 'design', 'title'];

export type Patch = Partial<EditableFields> | ((cur: SpotlightProject) => Partial<EditableFields>);

export interface WorkspaceContext {
  project: SpotlightProject;
  /** A patch, or a function of the CURRENT project (use that after an await, so edits made meanwhile survive). */
  update: (patch: Patch, opts?: { coalesce?: string; silent?: boolean }) => void;
  listing: ListingRow | null;
  profileUrl: string | null;
  claimed: boolean;
  qr: string | null;
  urlFor: (m: MediaItem) => string;
  /** The off-screen, full-size canvas node for a format (and PDF page). */
  nodeFor: (format: FormatKey, page?: number) => HTMLElement | null;
  flushSave: () => Promise<boolean>;
  reloadListing: () => Promise<void>;
  /** Called after the spotlight was deleted: leave the workspace. */
  onDeleted: () => void;
  /** Playable files behind Instagram posts (memory only), by media id. */
  liveSources?: Record<string, LiveSource>;
  /** The account's other playable videos, for the MP4 when the featured post has no file. */
  liveAlternates?: LiveSource[];
}


export default function SpotlightWorkspace({ id, onClose }: { id: string; onClose: () => void; onOpen: (id: string) => void }) {
  const [project, setProject] = useState<SpotlightProject | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [listing, setListing] = useState<ListingRow | null>(null);
  const [qr, setQr] = useState<string | null>(null);
  const [format, setFormat] = useState<FormatKey>('portrait');
  const [pdfPage, setPdfPage] = useState(0);
  const [left, setLeft] = useState<LeftTab>('facts');
  const [right, setRight] = useState<RightTab>('media');
  const [saveState, setSaveState] = useState<SaveState>('saved');
  const [saveNote, setSaveNote] = useState('');
  const [reports, setReports] = useState<Record<string, CanvasReport>>({});
  const [previewWidth, setPreviewWidth] = useState(560);
  const [playing, setPlaying] = useState(false);
  const [liveSources, setLiveSources] = useState<Record<string, LiveSource>>({});
  const [liveAlternates, setLiveAlternates] = useState<LiveSource[]>([]);

  const versionRef = useRef(1);
  const dirtyRef = useRef(false);
  const inFlight = useRef(false);
  const projectRef = useRef<SpotlightProject | null>(null);
  const past = useRef<SpotlightProject[]>([]);
  const future = useRef<SpotlightProject[]>([]);
  const lastCoalesce = useRef<{ key: string; at: number } | null>(null);
  const [, bump] = useState(0);
  const nodes = useRef<Record<string, HTMLElement | null>>({});
  const stage = useRef<HTMLDivElement>(null);
  const qualityRef = useRef<SpotlightProject['quality'] | null>(null);
  const saveRef = useRef<() => Promise<boolean>>(async () => false);
  const retryTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // ── load ──
  useEffect(() => {
    let alive = true;
    void (async () => {
      const r = await loadProject(id);
      if (!alive) return;
      if (r.error || !r.project) { setLoadError(r.error?.message ?? 'This spotlight does not exist or you cannot open it.'); return; }
      versionRef.current = r.project.version;
      projectRef.current = r.project;
      setProject(r.project);
      if (r.project.businessId) {
        const l = await loadListing(r.project.businessId);
        if (alive) setListing(l.listing);
        if (l.error) toast.error(`The listing could not be read: ${l.error}`);
      }
    })();
    return () => { alive = false; };
  }, [id]);

  const reloadListing = useCallback(async () => {
    const bid = projectRef.current?.businessId;
    if (!bid) { setListing(null); return; }
    const l = await loadListing(bid);
    if (l.error) toast.error(`The listing could not be read: ${l.error}`);
    setListing(l.listing);
  }, []);

  const profileUrl = useMemo(() => profileUrlFor(listing), [listing]);
  const claimed = isClaimed(listing);

  useEffect(() => {
    let alive = true;
    if (!profileUrl) { setQr(null); return; }
    void generateQr(profileUrl, { size: 640, dark: '#111827' }).then((d) => { if (alive) setQr(d); }).catch(() => { if (alive) setQr(null); });
    return () => { alive = false; };
  }, [profileUrl]);

  // Instagram posts play as their own files in the preview (addresses held in memory only).
  const igKey = (project?.media ?? []).filter((m) => m.embed?.platform === 'instagram').map((m) => m.id + m.embed!.id).join('|');
  useEffect(() => {
    const cur = projectRef.current;
    if (!igKey || !cur?.instagramHandle) { setLiveSources({}); setLiveAlternates([]); return; }
    let alive = true;
    void resolveLiveInstagramFull(cur.instagramHandle, cur.media).then((r) => { if (alive) { setLiveSources(r.matched); setLiveAlternates(r.alternates); } });
    return () => { alive = false; };
  }, [igKey]);

  const loaded = project !== null;
  // Contact details fetched by themselves: once, when a spotlight opens with none.
  const autoFetched = useRef<string | null>(null);
  useEffect(() => {
    const cur = projectRef.current;
    if (!cur || autoFetched.current === cur.id) return;
    autoFetched.current = cur.id;
    // Only drafts and spotlights waiting for review: any change to an approved one sends it back to draft,
    // and nobody asked for that by opening it. "Fetch contact details" in Facts still works on any spotlight.
    if (hasContact(cur.facts) || cur.design.contactsFetchedAt) return;
    if (cur.status !== 'draft' && cur.status !== 'needs_review' && cur.status !== 'researching') return;
    void refreshContacts(cur, update).then((r) => {
      if (r.filled.length) toast.success(`Contact details found and added: ${r.filled.join(', ')}.`, { duration: 6000 });
    });
  }, [loaded]); // eslint-disable-line react-hooks/exhaustive-deps
  // ── preview width follows the column ──
  useEffect(() => {
    const el = stage.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(([e]) => setPreviewWidth(Math.max(240, Math.floor(e.contentRect.width))));
    ro.observe(el);
    return () => ro.disconnect();
  }, [loaded]);

  // ── save ──
  const save = useCallback(async (): Promise<boolean> => {
    const p = projectRef.current;
    if (!p) return false;
    if (inFlight.current) return false;
    if (!dirtyRef.current) return true;
    inFlight.current = true;
    dirtyRef.current = false;
    setSaveState('saving');
    const r = await saveProject(p.id, versionRef.current, {
      title: p.title, status: p.status, facts: p.facts, copy: p.copy, media: p.media, design: p.design, quality: qualityRef.current ?? p.quality,
      businessId: p.businessId, instagramHandle: p.instagramHandle, websiteUrl: p.websiteUrl,
      approvedBy: p.approvedBy, approvedAt: p.approvedAt, approvalNote: p.approvalNote,
    });
    inFlight.current = false;
    if (isConflict(r)) {
      dirtyRef.current = true;
      setSaveState('conflict');
      setSaveNote('Someone else saved this spotlight in another tab or window. Autosave has stopped so their version is not overwritten. Your edits are still on screen: copy anything you need before reloading.');
      return false;
    }
    if (r.error || r.version === null) {
      dirtyRef.current = true;
      setSaveState('error');
      setSaveNote(r.error?.message ?? 'The save did not complete.');
      return false;
    }
    versionRef.current = r.version;
    if (dirtyRef.current) {
      // Edited while this save was in flight: the pending timer may already have fired and found us busy.
      setSaveState('pending');
      if (retryTimer.current) clearTimeout(retryTimer.current);
      retryTimer.current = setTimeout(() => { void saveRef.current(); }, 800);
      return true;
    }
    setSaveState('saved');
    setSaveNote('');
    return true;
  }, []);

  saveRef.current = save;
  useEffect(() => () => { if (retryTimer.current) clearTimeout(retryTimer.current); }, []);

  useEffect(() => {
    if (saveState !== 'pending') return;
    const t = setTimeout(() => { void save(); }, 1500);
    return () => clearTimeout(t);
  }, [saveState, project, save]);

  const update = useCallback((patchOrFn: Patch, opts: { coalesce?: string; silent?: boolean } = {}) => {
    const cur = projectRef.current;
    if (!cur) return;
    if (saveState === 'conflict') { toast.error('Reload first: this spotlight was changed elsewhere.'); return; }
    const patch = typeof patchOrFn === 'function' ? patchOrFn(cur) : patchOrFn;
    let next: SpotlightProject = { ...cur, ...patch };
    const touchesContent = CONTENT_KEYS.some((k) => k in patch);
    if (touchesContent && (cur.status === 'approved' || cur.status === 'exported' || cur.status === 'sent') && !('status' in patch)) {
      next = { ...next, status: 'draft', approvedBy: null, approvedAt: null, approvalNote: null };
      toast('Changed after approval, so it is back to draft. Approve it again when ready.', { icon: '↩️' });
    }
    if (!opts.silent) {
      const now = Date.now();
      const same = opts.coalesce && lastCoalesce.current?.key === opts.coalesce && now - lastCoalesce.current.at < 1200;
      if (!same) { past.current.push(cur); if (past.current.length > 100) past.current.shift(); }
      lastCoalesce.current = opts.coalesce ? { key: opts.coalesce, at: now } : null;
      future.current = [];
    }
    projectRef.current = next;
    dirtyRef.current = true;
    setProject(next);
    setSaveState((s) => (s === 'conflict' ? s : 'pending'));
  }, [saveState]);

  const undo = () => {
    const prev = past.current.pop();
    const cur = projectRef.current;
    if (!prev || !cur) return;
    future.current.push(cur);
    // Undo restores content, never an approval: an undone edit is re-approved by a person.
    const approvedish = prev.status === 'approved' || prev.status === 'exported' || prev.status === 'sent';
    projectRef.current = approvedish && prev !== cur
      ? { ...prev, status: 'draft', approvedBy: null, approvedAt: null, approvalNote: null }
      : prev;
    dirtyRef.current = true;
    setProject(projectRef.current);
    setSaveState('pending');
    bump((n) => n + 1);
  };
  const redo = () => {
    const nxt = future.current.pop();
    const cur = projectRef.current;
    if (!nxt || !cur) return;
    past.current.push(cur);
    const approvedish = nxt.status === 'approved' || nxt.status === 'exported' || nxt.status === 'sent';
    projectRef.current = approvedish ? { ...nxt, status: 'draft', approvedBy: null, approvedAt: null, approvalNote: null } : nxt;
    dirtyRef.current = true;
    setProject(projectRef.current);
    setSaveState('pending');
    bump((n) => n + 1);
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); if (e.shiftKey) redo(); else undo(); }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') { e.preventDefault(); redo(); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => { if (dirtyRef.current) { e.preventDefault(); e.returnValue = ''; } };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, []);

  // ── quality, from every format's report ──
  const onReport = useCallback((key: string) => (r: CanvasReport) => {
    setReports((prev) => {
      const a = prev[key];
      if (a && a.overflow.join('|') === r.overflow.join('|') && a.mediaErrors.join('|') === r.mediaErrors.join('|')) return prev;
      return { ...prev, [key]: r };
    });
  }, []);
  const reportFns = useMemo(() => {
    const out: Record<string, (r: CanvasReport) => void> = {};
    for (const f of FORMAT_ORDER) {
      if (f === 'pdf') { out['pdf-0'] = onReport('pdf-0'); out['pdf-1'] = onReport('pdf-1'); } else out[f] = onReport(f);
    }
    return out;
  }, [onReport]);

  const quality = useMemo(() => {
    if (!project) return null;
    const all = Object.values(reports);
    return scoreSpotlight(project, {
      overflow: [...new Set(all.flatMap((r) => r.overflow))],
      mediaErrors: [...new Set(all.flatMap((r) => r.mediaErrors))],
      profileLive: !!profileUrl,
      nameMismatch: !!(listing && project.design.igName && !sameName(project.design.igName, listing.name)),
      formats: ['portrait', 'square', 'story', 'landscape', 'pdf'],
    });
  }, [project, reports, profileUrl, listing]);

  // Quality is saved WITH the next real write, never on its own: opening a
  // spotlight must not write to it (that would collide with a second viewer).
  useEffect(() => {
    if (!quality) return;
    qualityRef.current = {
      score: quality.score, blocking: quality.blocking.map((i) => i.message), warnings: quality.warnings.map((i) => i.message),
      checkedAt: new Date().toISOString(),
    };
  }, [quality]);

  if (loadError) {
    return (
      <div className="space-y-4">
        <button type="button" className={btnSmall} onClick={onClose}><ArrowLeft className="w-3.5 h-3.5" /> All spotlights</button>
        <p className="text-sm text-red-600">{loadError}</p>
      </div>
    );
  }
  if (!project || !quality) return <div className="flex justify-center py-20"><Loader2 className="w-6 h-6 animate-spin text-blue-600" /></div>;

  const ctx: WorkspaceContext = {
    project, update, listing, profileUrl, claimed, qr, urlFor: urlForMedia,
    nodeFor: (f, page = 0) => nodes.current[f === 'pdf' ? `pdf-${page}` : f] ?? null,
    flushSave: save,
    reloadListing,
    onDeleted: () => { dirtyRef.current = false; onClose(); },
    liveSources,
    liveAlternates,
  };

  const saveLabel: Record<SaveState, string> = {
    saved: 'All changes saved', pending: 'Unsaved changes', saving: 'Saving…', error: 'Not saved', conflict: 'Changed elsewhere',
  };
  const spec = SPOTLIGHT_FORMATS[format];
  const hasVideo = project.media.some((m) => m.kind === 'video' && (m.embed || m.storagePath || m.url));
  const maxH = typeof window !== 'undefined' ? Math.max(420, window.innerHeight - 260) : 900;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <button type="button" className={btnSmall} onClick={() => { void save(); onClose(); }}><ArrowLeft className="w-3.5 h-3.5" /> All spotlights</button>
        <input
          aria-label="Spotlight title"
          className="flex-1 min-w-[180px] bg-transparent text-lg font-bold text-gray-900 dark:text-white border-b border-transparent focus:border-blue-500 outline-none py-1"
          value={project.title}
          onChange={(e) => update({ title: e.target.value }, { coalesce: 'title' })}
        />
        <span className={`text-xs font-semibold px-2.5 py-1 rounded-full ${STATUS_TONE[project.status]}`}>{STATUS_LABEL[project.status]}</span>
        <span className={`text-xs ${saveState === 'error' || saveState === 'conflict' ? 'text-red-600' : 'text-gray-500'}`} title={saveNote || undefined}>{saveLabel[saveState]}</span>
        {(saveState === 'error') && <button type="button" className={btnSmall} onClick={() => { dirtyRef.current = true; void save(); }}>Retry</button>}
        {saveState === 'conflict' && <button type="button" className={btnSmall} onClick={() => window.location.reload()}>Reload</button>}
        <button type="button" className={btnSmall} onClick={undo} disabled={!past.current.length} aria-label="Undo"><Undo2 className="w-3.5 h-3.5" /></button>
        <button type="button" className={btnSmall} onClick={redo} disabled={!future.current.length} aria-label="Redo"><Redo2 className="w-3.5 h-3.5" /></button>
      </div>
      {saveNote && <p className="text-xs text-red-600">{saveNote}</p>}

      <div className="grid gap-4 xl:grid-cols-[minmax(300px,360px)_minmax(0,1fr)_minmax(300px,360px)] lg:grid-cols-[minmax(280px,340px)_minmax(0,1fr)]">
        {/* left */}
        <div className="space-y-3 min-w-0 order-2 lg:order-1">
          <Tabs value={left} onChange={setLeft} items={[['facts', 'Facts'], ['copy', 'Copy']]} />
          {left === 'facts' ? <FactsPanel ctx={ctx} /> : <CopyPanel ctx={ctx} />}
        </div>

        {/* centre */}
        <div className="min-w-0 order-1 lg:order-2">
          <div className="flex flex-wrap items-center gap-2 mb-3">
            {FORMAT_ORDER.map((f) => (
              <button key={f} type="button" onClick={() => setFormat(f)}
                className={`px-3 min-h-[36px] rounded-full text-xs font-semibold border transition ${format === f ? 'bg-blue-600 border-blue-600 text-white' : 'border-gray-300 dark:border-gray-600 text-gray-700 dark:text-gray-200 hover:border-blue-400'}`}>
                {SPOTLIGHT_FORMATS[f].label}
              </button>
            ))}
            {format === 'pdf' && (
              <div className="flex gap-1 ml-1">
                {[0, 1].map((pg) => (
                  <button key={pg} type="button" onClick={() => setPdfPage(pg)} className={`${btnSmall} ${pdfPage === pg ? 'border-blue-500 text-blue-700' : ''}`}>Page {pg + 1}</button>
                ))}
              </div>
            )}
            {hasVideo && (
              <button type="button" onClick={() => setPlaying((v) => !v)} aria-pressed={playing}
                className={`inline-flex items-center gap-1.5 px-3 min-h-[36px] rounded-full text-xs font-semibold border transition ${playing ? 'bg-gray-900 border-gray-900 text-white dark:bg-white dark:text-gray-900' : 'border-gray-300 dark:border-gray-600 text-gray-700 dark:text-gray-200 hover:border-blue-400'}`}>
                {playing ? <Square className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />} {playing ? 'Stop' : 'Play preview'}
              </button>
            )}
            <span className={`${hint} ml-auto`}>{spec.width}×{spec.height} · {spec.note}</span>
          </div>
          <div ref={stage} className="w-full flex justify-center rounded-2xl bg-gray-100 dark:bg-gray-900/60 p-4 sm:p-6">
            <SpotlightPreview
              project={project} format={format} page={pdfPage} qr={qr} profileUrl={profileUrl} claimed={claimed}
              urlFor={urlForMedia} hints live playing={playing} liveSources={liveSources} maxWidth={Math.max(200, previewWidth - 48)} maxHeight={maxH}
            />
          </div>
          <p className={`${hint} mt-2`}>
            Quality {quality.score}/100
            {quality.blocking.length ? ` · ${quality.blocking.length} to fix before approval` : ' · nothing blocking'}
            {quality.warnings.length ? ` · ${quality.warnings.length} to check` : ''}
          </p>
          {!heroOf(project.media) && <StillCallout ctx={ctx} onOpenMedia={() => setRight('media')} />}
        </div>

        {/* right */}
        <div className="space-y-3 min-w-0 order-3 lg:col-span-2 xl:col-span-1">
          <Tabs value={right} onChange={setRight} items={[['media', 'Media'], ['design', 'Design'], ['export', 'Export'], ['review', 'Review']]} />
          {right === 'media' && <MediaPanel ctx={ctx} />}
          {right === 'design' && <DesignPanel ctx={ctx} />}
          {right === 'export' && <ExportPanel ctx={ctx} />}
          {right === 'review' && <WorkflowPanel ctx={ctx} quality={quality} />}
        </div>
      </div>

      {/* Full-size copies of every format, off screen: the quality check reads them and the exporter captures them. */}
      <div aria-hidden style={{ position: 'fixed', left: -30000, top: 0, pointerEvents: 'none' }}>
        {FORMAT_ORDER.flatMap((f) => (f === 'pdf' ? [0, 1] : [0]).map((pg) => {
          const key = f === 'pdf' ? `pdf-${pg}` : f;
          return (
            <div key={key} ref={(el) => { nodes.current[key] = el?.firstElementChild as HTMLElement | null; }} style={{ marginBottom: 40 }}>
              <SpotlightCanvas project={project} format={f} page={pg} qr={qr} profileUrl={profileUrl} claimed={claimed} urlFor={urlForMedia} onReport={reportFns[key]} />
            </div>
          );
        }))}
      </div>
    </div>
  );
}

function Tabs<T extends string>({ value, onChange, items }: { value: T; onChange: (v: T) => void; items: Array<[T, string]> }) {
  return (
    <div role="tablist" className="flex gap-1 rounded-lg bg-gray-100 dark:bg-gray-800 p-1">
      {items.map(([v, l]) => (
        <button key={v} role="tab" aria-selected={value === v} type="button" onClick={() => onChange(v)}
          className={`flex-1 min-h-[36px] rounded-md text-xs font-semibold transition ${value === v ? 'bg-white dark:bg-gray-700 text-gray-900 dark:text-white shadow-sm' : 'text-gray-600 dark:text-gray-300 hover:text-gray-900'}`}>
          {l}
        </button>
      ))}
    </div>
  );
}
