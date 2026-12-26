import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import toast from 'react-hot-toast';
import {
  ArrowLeft, Bot, Captions, Copy, Download, Film, FolderOpen, Group, Hexagon, History as HistoryIcon, Image as ImageIcon, Layers, LayoutTemplate, Loader2, Magnet, Move,
  Music, Palette, PanelRight, Plus, Redo2, Save, Scissors, Search, Smile, Snowflake, Sparkles, Store, Trash2, Type, Undo2, Ungroup, Volume2, Wand2, X, ZoomIn, ZoomOut,
} from 'lucide-react';

import { supabase } from '../lib/supabase';
import { useAuth } from '../contexts/AuthContext';
import { applySeo } from '../lib/seo';
import { downloadBlob } from '../lib/studio';
import { STUDIO_BUCKET } from '../lib/studio/designAssets';
import { decideOpen } from '../lib/studio/projectKind';
import { autosaveDecision, AUTOSAVE_DELAY_MS, SAVE_LABEL, type SaveState } from '../lib/studio/autosave';
import { emptyHistory, record, redo as redoStep, undo as undoStep, canUndo, canRedo, type History } from '../lib/studio/history';
import {
  blankVideoDocument, clipAt, clipEndMs, formatTime, isEmbedAsset, readVideoDocument, stampSchema, TRACK_ACCEPTS, videoDurationMs, videoId,
  type AudioClip, type AssetKind, type Clip, type MediaClip, type MotionTemplateClip, type MotionTemplateInstance, type TrackKind, type TransitionType, type VideoAsset, type VideoDocument, type VideoShapeKind,
} from '../lib/studio/videoDocument';
import { addTrack, findClip, isFree, splitClip, updateClip } from '../lib/studio/videoEdit';
import {
  deleteMany, duplicateMany, freezeAt, groupClips, insertClipAt, joinClips, overwriteClip, pasteClips, pickClips, placeClips, reframe, ungroupClips,
} from '../lib/studio/videoArrange';
import { drawVideoFrame } from '../lib/studio/videoCompositor';
import { assetLabel, checkMediaFile, mediaPath, probeMedia, type MediaFacts } from '../lib/studio/videoAssets';
import { importFromLink, planLink, probeLink, probeMediaUrl, storageBaseUrl, type ReelFile } from '../lib/studio/videoSources';
import {
  addLocalFile, adoptVersions, clearRecovery, isLocalPath, keepVersion, loadLocalFiles, localBlob, localPathsIn, localUrl, markUploaded, pruneLocalFiles, readRecovery,
  CLASHED, recoveryPlan, uploadedPath, withUploads, writeRecovery, type Recovery, type SavedVersion,
} from '../lib/studio/videoLocalStore';
import { MediaPool } from '../lib/studio/videoMediaPool';
import { Playhead } from '../lib/studio/videoPlayhead';
import { soundById, soundUrl } from '../lib/studio/soundLibrary';
import { addSound, type AssistantContext } from '../lib/studio/videoAssistant';
import { decodeMono, detectScenes, findSilences } from '../lib/studio/videoAnalysis';
import { assetBytes } from '../lib/studio/videoThumbs';
import { applyMotion, MOTION_PRESETS, type MotionDirection } from '../lib/studio/videoKeyframes';
import { FILTER_PRESETS, TRANSITION_LABELS } from '../lib/studio/videoEffects';
import { SHAPE_LABELS } from '../lib/studio/videoShapes';
import { BACKGROUNDS, boxOf, TITLE_PRESETS, textStyle, titleClips } from '../lib/studio/videoTitles';
import { SOUNDS } from '../lib/studio/soundLibrary';
import type { QuickMedia } from '../lib/studio/videoQuickEdit';
import type { RemixBrand } from '../lib/create/brandRemix';
import { bankPreview, type BankDesign } from '../lib/create/templateBank';
import { sizeNearest, type ShownMotionTemplate } from '../lib/create/motionTemplates';
import { fromMotionProject } from '../lib/studio/fromMotionProject';
import { clearTemplateStart, docUsesTemplates, documentFromTemplate, ensureMotionKit, motionKitNow, readTemplateStart } from '../lib/studio/motionTemplateClip';
import AddMediaPanel from '../components/video/AddMediaPanel';
import ExportDialog from '../components/video/ExportDialog';
import PreviewStage, { type StageMode } from '../components/video/PreviewStage';
import QuickEditDialog from '../components/video/QuickEditDialog';
import VersionsDialog from '../components/video/VersionsDialog';
import VideoInspector from '../components/video/VideoInspector';
import VideoStart, { FORMATS } from '../components/video/VideoStart';
import VideoTimeline, { assetName } from '../components/video/VideoTimeline';
import {
  AssistantPanel, AudioPanel, BrandPanel, CaptionsPanel, EFFECT_LAYERS, EffectsPanel, ElementsPanel, MediaPanel, MotionPanel, StockPanel, TextPanel, TransitionsPanel, type EditorApi,
} from '../components/video/ToolPanels';
import { chip, field, iconBtn, solid, type DragItem } from '../components/video/studioUi';
import { usePrefs, useScreen } from '../components/video/workspacePrefs';
import CreditBalanceChip from '../components/credits/CreditBalanceChip';

/** A platform video's length is not known without its API; start at 15 s and let the person trim. */
const EMBED_DEFAULT_MS = 15_000;
/** Edits to one setting closer together than this are one undo step. */
const SAME_EDIT_MS = 700;
const AUTO_VERSION_MS = 5 * 60_000;
/* The camera is large and most edits never open it. */
const OpenReelCapture = lazy(() => import('../components/dashboard/OpenReelCapture'));
/* The Create template library: its own chunk, loaded when Templates is pressed. */
const TemplateLibraryPanel = lazy(() => import('../components/templates/TemplateLibraryPanel'));

/*
 * Video Studio: a full-screen timeline editor over a VideoDocument stored in
 * design_projects (kind = 'video'). Quick Edit, the hand editor and the
 * assistant all change the same document through `mutate`.
 *
 * The design editor's rules are kept: version-checked saves, autosave only
 * after a first save, a conflict that stops autosave for good, and the address
 * following the first save so a reload reopens the project.
 *
 * What is not here, and is not pretended: see docs/motion-studio.
 */

const publicUrl = (path: string) => supabase.storage.from(STUDIO_BUCKET).getPublicUrl(path).data.publicUrl;
/** A file's address: from this device while it is held here, else from storage. */
const urlFor = (path: string) => (isLocalPath(path) ? localUrl(path) ?? '' : publicUrl(path));
const resolveAsset = (a: VideoAsset) => {
  if (a.builtin) { const url = soundUrl(a.builtin); return url ? { url, cors: false } : null; }
  const stored = a.proxyPath ?? a.path;
  if (stored) { const url = urlFor(stored); return url ? { url, cors: !isLocalPath(stored) } : null; }
  /* A file still playing from someone else's link: most sites send no CORS headers, and asking would stop it playing at all. */
  return a.link?.url && !a.link.platform ? { url: a.link.url, cors: false } : null;
};

const typingIn = (t: EventTarget | null) => t instanceof HTMLElement
  && (t.isContentEditable || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || (t instanceof HTMLInputElement && !['range', 'checkbox', 'radio', 'button', 'color'].includes(t.type)));

type Tool = { key: string; label: string; icon: typeof Film };
const TOOLS: Tool[] = [
  { key: 'media', label: 'Media', icon: FolderOpen }, { key: 'search', label: 'Search', icon: Search }, { key: 'templates', label: 'Templates', icon: LayoutTemplate }, { key: 'stock', label: 'Stock', icon: Film },
  { key: 'text', label: 'Text', icon: Type }, { key: 'captions', label: 'Captions', icon: Captions }, { key: 'music', label: 'Music', icon: Music }, { key: 'sfx', label: 'Sounds', icon: Volume2 },
  { key: 'transitions', label: 'Transitions', icon: Layers }, { key: 'motion', label: 'Motion', icon: Move }, { key: 'filters', label: 'Filters', icon: Palette }, { key: 'effects', label: 'Effects', icon: Sparkles },
  { key: 'shapes', label: 'Shapes', icon: Hexagon }, { key: 'icons', label: 'Icons', icon: Smile }, { key: 'stickers', label: 'Stickers', icon: Wand2 }, { key: 'backgrounds', label: 'Backdrops', icon: ImageIcon },
  { key: 'brand', label: 'Brand', icon: Store }, { key: 'assistant', label: 'Assistant', icon: Bot },
];

export default function VideoStudio() {
  const { id } = useParams();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const { user } = useAuth();

  const [doc, setDocState] = useState<VideoDocument | null>(null);
  const [history, setHistory] = useState<History<VideoDocument>>(emptyHistory());
  const [projectId, setProjectId] = useState<string | null>(null);
  const [saveState, setSaveState] = useState<SaveState>('idle');
  const [loading, setLoading] = useState(true);
  const [problem, setProblem] = useState<string | null>(null);
  const [selected, setSelected] = useState<string[]>([]);
  const [playing, setPlaying] = useState(false);
  const [busy, setBusy] = useState(false);
  const [uploads, setUploads] = useState(0);
  const [overlay, setOverlay] = useState<null | 'templates' | 'export' | 'versions' | 'quick' | 'record'>(null);
  const [mode, setMode] = useState<StageMode>('layer');
  const [brand, setBrand] = useState<RemixBrand | null>(null);
  const [motion, setMotion] = useState<{ ms: number; direction: MotionDirection; intensity: number }>({ ms: 700, direction: 'left', intensity: 1 });
  const [recovery, setRecovery] = useState<Recovery | null>(null);
  const [online, setOnline] = useState(typeof navigator === 'undefined' ? true : navigator.onLine);
  const [sheet, setSheet] = useState<null | 'tool' | 'inspector'>(null);
  const [prefs, setPrefs] = usePrefs();
  const screen = useScreen();

  const docRef = useRef<VideoDocument | null>(null);
  docRef.current = doc;
  const projectIdRef = useRef<string | null>(null);
  const versionRef = useRef(1);
  const userRef = useRef(user);
  userRef.current = user;
  const [playhead] = useState(() => new Playhead());
  const wake = useRef<() => void>(() => undefined);
  const [pool] = useState(() => new MediaPool(resolveAsset, () => wake.current()));
  const lastEdit = useRef<{ key: string; at: number } | null>(null);
  const clipboard = useRef<{ clip: Clip; trackId: string }[]>([]);
  const keptAt = useRef(Date.now());
  const toldLocal = useRef(false);

  useEffect(() => { applySeo({ title: 'Video Studio — NowOpen Create', description: 'Edit videos on a real timeline.' }); void pruneLocalFiles(); }, []);
  useEffect(() => () => pool.dispose(), [pool]);
  useEffect(() => {
    const up = () => setOnline(true);
    const down = () => setOnline(false);
    window.addEventListener('online', up);
    window.addEventListener('offline', down);
    return () => { window.removeEventListener('online', up); window.removeEventListener('offline', down); };
  }, []);

  const say = useCallback((text: string) => { toast(text, { icon: 'ℹ️' }); }, []);
  const show = useCallback((d: VideoDocument) => { docRef.current = d; setDocState(d); }, []);
  const unsaved = useCallback(() => setSaveState((s) => (s === 'conflict' ? s : 'unsaved')), []);

  /**
   * Every edit that should be undoable goes through here. The same document
   * back means "nothing changed". Edits with the same key in quick succession
   * (one slider being dragged, one word being typed) make one undo step.
   */
  const mutate = useCallback((next: VideoDocument, key?: string) => {
    const cur = docRef.current;
    if (!cur || next === cur) return;
    const now = performance.now();
    const same = !!key && lastEdit.current?.key === key && now - lastEdit.current.at < SAME_EDIT_MS;
    lastEdit.current = key ? { key, at: now } : null;
    if (!same) setHistory((h) => record(h, cur));
    show(next);
    unsaved();
  }, [show, unsaved]);

  const commit = useCallback((base: VideoDocument) => {
    if (!docRef.current || docRef.current === base) return;
    lastEdit.current = null;
    setHistory((h) => record(h, base));
    unsaved();
  }, [unsaved]);

  const travel = useCallback((step: typeof undoStep<VideoDocument>) => {
    const d = docRef.current;
    const r = d && step(history, d);
    if (!r) return;
    lastEdit.current = null;
    setHistory(r.history);
    show(r.present);
    setSelected((s) => s.filter((x) => findClip(r.present, x)));
    unsaved();
  }, [history, show, unsaved]);
  const undo = useCallback(() => travel(undoStep), [travel]);
  const redo = useCallback(() => travel(redoStep), [travel]);

  /** Begin a project that is not in the database yet. An earlier unsaved one is set aside, not lost. */
  const begin = useCallback(async (d: VideoDocument) => {
    const old = await readRecovery(null);
    if (old && old.doc.tracks.some((t) => t.clips.length)) await writeRecovery('previous', old.doc, old.base);
    await clearRecovery(null);
    show(d);
    setHistory(emptyHistory());
    setSelected([]);
    playhead.set(0);
    unsaved();
  }, [show, unsaved, playhead]);

  // ── loading ────────────────────────────────────────────────────────────

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      if (id && id === projectIdRef.current && docRef.current) { setLoading(false); return; }
      setLoading(true);
      setProblem(null);
      setRecovery(null);
      if (!id) { projectIdRef.current = null; setProjectId(null); setDocState(null); setLoading(false); return; }
      const { data, error } = await supabase.from('design_projects').select('id, kind, document, version, title').eq('id', id).maybeSingle();
      if (cancelled) return;
      if (error) { setProblem(`Could not open that project: ${error.message}`); setLoading(false); return; }
      if (!data) { setProblem('That project does not exist, or it is not yours.'); setLoading(false); return; }
      const decision = decideOpen('video', (data as { kind?: unknown }).kind, id);
      if (decision.action === 'redirect') { navigate(decision.path, { replace: true }); return; }
      if (decision.action === 'refuse') { setProblem(decision.reason); setLoading(false); return; }
      const read = readVideoDocument((data as { document: unknown }).document);
      if (!read.ok) { setProblem(read.reason); setLoading(false); return; }
      projectIdRef.current = id;
      versionRef.current = (data as { version: number }).version;
      setProjectId(id);
      show(read.doc);
      setHistory(emptyHistory());
      setSelected([]);
      playhead.set(0);
      setSaveState('saved');
      setLoading(false);
      const r = await readRecovery(id);
      if (cancelled || !r) return;
      const plan = recoveryPlan(r, versionRef.current, read.doc);
      if (plan === 'offer') setRecovery(r);
      if (plan === 'keep') {
        await keepVersion(id, r.doc, CLASHED);
        await clearRecovery(id);
        toast('This video was saved somewhere else after your last changes here. Your changes are in Version history.', { duration: 9000 });
      }
    })();
    return () => { cancelled = true; };
  }, [id, navigate, show, playhead]);

  // ── files ──────────────────────────────────────────────────────────────

  const sending = useRef(new Map<string, Promise<boolean>>());
  /** Copy one held file to the person's storage. Asking twice waits for the same upload. */
  const upload = useCallback((path: string): Promise<boolean> => {
    if (uploadedPath(path)) return Promise.resolve(true);
    const had = sending.current.get(path);
    if (had) return had;
    const uid = userRef.current?.id;
    const blob = localBlob(path);
    if (!uid || !blob) return Promise.resolve(false);
    const job = (async () => {
      setUploads((n) => n + 1);
      try {
        const to = mediaPath(uid, path.split('.').pop() || 'bin');
        const { error } = await supabase.storage.from(STUDIO_BUCKET).upload(to, blob, { cacheControl: '3600', upsert: false, contentType: blob.type });
        if (error) { toast.error(`A file could not be uploaded: ${error.message}`); return false; }
        await markUploaded(path, to);
        return true;
      } catch { toast.error('A file could not be uploaded. Check your connection, then press Save.'); return false; } finally { setUploads((n) => n - 1); sending.current.delete(path); }
    })();
    sending.current.set(path, job);
    return job;
  }, []);

  /** The document as it is stored: every file in storage, the lowest schema that can hold it. */
  const forSaving = useCallback(async (d: VideoDocument): Promise<VideoDocument | null> => {
    const ok = await Promise.all([...new Set(localPathsIn(d))].map(upload));
    return ok.every(Boolean) ? stampSchema(withUploads(d)) : null;
  }, [upload]);

  // ── saving ─────────────────────────────────────────────────────────────

  const settled = useCallback((d: VideoDocument, pid: string) => {
    /* Edits made while the write was in flight are still unsaved. */
    const same = docRef.current === d;
    setSaveState(same ? 'saved' : 'unsaved');
    if (same) void clearRecovery(pid);
  }, []);

  const saveNow = useCallback(async (d: VideoDocument): Promise<boolean> => {
    if (!userRef.current) { toast.error('Sign in to save this video to your account. Until then it is kept on this device.'); return false; }
    setSaveState('saving');
    const ready = await forSaving(d);
    if (!ready) { setSaveState('error'); toast.error('Not saved: a file in this video is still not uploaded.'); return false; }
    if (!projectIdRef.current) {
      const { data, error } = await supabase.from('design_projects')
        .insert({ user_id: userRef.current.id, kind: 'video', title: d.title, document: ready, source_template_key: null })
        .select('id, version').single();
      if (error || !data) { setSaveState('error'); toast.error(`Could not save: ${error?.message ?? 'unknown error'}`); return false; }
      const newId = (data as { id: string }).id;
      projectIdRef.current = newId;
      versionRef.current = (data as { version: number }).version;
      setProjectId(newId);
      await adoptVersions(newId);
      await clearRecovery(null);
      settled(d, newId);
      navigate(`/media/video/${newId}`, { replace: true });
      return true;
    }
    const pid = projectIdRef.current;
    const { data, error } = await supabase.rpc('save_design_project', {
      p_id: pid, p_document: ready, p_expected_version: versionRef.current, p_title: d.title, p_thumbnail_path: null,
    });
    if (error) { setSaveState('error'); toast.error(`Could not save: ${error.message}`); return false; }
    if (data === null) {
      setSaveState('conflict');
      void keepVersion(pid, withUploads(d), CLASHED);
      toast.error('This video was saved somewhere else since you opened it. Reload to get the newer version. Your changes are kept in Version history.', { duration: 9000 });
      return false;
    }
    versionRef.current = data as number;
    settled(d, pid);
    return true;
  }, [forSaving, navigate, settled]);

  /* One write at a time: two with the same expected version would conflict with each other. */
  const inFlight = useRef<Promise<boolean> | null>(null);
  const save = useCallback((byHand = false): Promise<boolean> => {
    const d = docRef.current;
    if (!d) return Promise.resolve(false);
    if (inFlight.current) return inFlight.current;
    if (byHand) { keptAt.current = Date.now(); void keepVersion(projectIdRef.current, withUploads(d), 'Saved'); }
    const job = saveNow(d).finally(() => { inFlight.current = null; });
    inFlight.current = job;
    return job;
  }, [saveNow]);

  const autosave = autosaveDecision({ signedIn: !!user, projectId, state: saveState, online });
  useEffect(() => {
    if (!autosave.save) return;
    const t = window.setTimeout(() => { void save(); }, AUTOSAVE_DELAY_MS);
    return () => window.clearTimeout(t);
  }, [autosave.save, doc, save]);

  /* The device copy: a closed tab or a flat battery costs under a second of work, signed in or not. */
  const keepCopy = useCallback(() => { const d = docRef.current; if (d) void writeRecovery(projectIdRef.current, withUploads(d), versionRef.current); }, []);
  useEffect(() => {
    if (!doc || (saveState !== 'unsaved' && saveState !== 'error' && saveState !== 'conflict')) return;
    const t = window.setTimeout(() => {
      keepCopy();
      if (Date.now() - keptAt.current > AUTO_VERSION_MS) { keptAt.current = Date.now(); void keepVersion(projectIdRef.current, withUploads(doc), 'While you worked'); }
    }, 600);
    window.addEventListener('pagehide', keepCopy);
    return () => { window.clearTimeout(t); window.removeEventListener('pagehide', keepCopy); };
  }, [doc, saveState, keepCopy]);

  /** Bring files back, then the document that needs them. */
  const bringBack = useCallback(async (d: VideoDocument): Promise<VideoDocument> => {
    const gone = await loadLocalFiles(d);
    if (gone.length) toast.error(`${gone.length} file${gone.length === 1 ? ' is' : 's are'} no longer on this device. Swap ${gone.length === 1 ? 'it' : 'them'} in the inspector.`);
    return withUploads(d);
  }, []);
  const resume = async (r: Recovery) => {
    const read = readVideoDocument(r.doc);
    if (!read.ok) { toast.error(read.reason); return; }
    const d = await bringBack(read.doc);
    if (r.id === 'previous') await clearRecovery('previous');
    show(d);
    setHistory(emptyHistory());
    unsaved();
  };
  const restoreVersion = async (v: SavedVersion) => {
    const read = readVideoDocument(v.doc);
    if (!read.ok) { toast.error(read.reason); return; }
    if (docRef.current) await keepVersion(projectIdRef.current, withUploads(docRef.current), 'Before going back');
    mutate(await bringBack(read.doc));
    setOverlay(null);
    say('That version is back. Undo returns to where you were.');
  };

  // ── motion templates ───────────────────────────────────────────────────

  /* Template clips draw from code that loads on demand; the tick re-renders labels and the inspector once it has. */
  const [, setKitTick] = useState(0);
  useEffect(() => {
    if (!doc || motionKitNow() || !docUsesTemplates(doc)) return;
    void ensureMotionKit(doc).then(() => { setKitTick((n) => n + 1); wake.current(); }).catch(() => toast.error('The template could not load. Check your connection and reload.'));
  }, [doc]);

  /* /media/video?template=<id> (from the Create page): a new project holding that template. */
  const templateParam = id ? null : params.get('template');
  const [templateProblem, setTemplateProblem] = useState<string | null>(null);
  useEffect(() => {
    if (!templateParam || docRef.current) return;
    let live = true;
    void ensureMotionKit().then(async (k) => {
      if (!live || !k) return;
      const start = readTemplateStart(templateParam)
        ?? { templateId: templateParam, size: (params.get('size') ?? undefined) as MotionTemplateInstance['size'] | undefined };
      const d = documentFromTemplate(k, start);
      if (!d) { setTemplateProblem('That template does not exist. Pick another on the Create page.'); return; }
      clearTemplateStart();
      await begin(d);
      if (userRef.current) await save();
    }).catch(() => { if (live) setTemplateProblem('The template could not load. Check your connection and try again.'); });
    return () => { live = false; };
  }, [templateParam, params, begin, save]);

  // ── playback ───────────────────────────────────────────────────────────

  const play = useCallback((on: boolean) => {
    const d = docRef.current;
    if (on) {
      if (!d || !videoDurationMs(d)) return;
      pool.unlock();
      if (playhead.ms >= videoDurationMs(d) - 1) playhead.set(0);
    } else pool.pause();
    setPlaying(on);
  }, [pool, playhead]);
  const seek = useCallback((ms: number) => { if (playing) play(false); playhead.set(ms); }, [play, playing, playhead]);
  const wasHidden = useCallback(() => { if (document.hidden) play(false); }, [play]);
  useEffect(() => { document.addEventListener('visibilitychange', wasHidden); return () => document.removeEventListener('visibilitychange', wasHidden); }, [wasHidden]);

  const snapshot = useCallback(async (): Promise<HTMLImageElement | null> => {
    const d = docRef.current;
    if (!d || !videoDurationMs(d)) return null;
    const c = document.createElement('canvas');
    const k = 320 / Math.max(d.width, d.height);
    c.width = Math.round(d.width * k);
    c.height = Math.round(d.height * k);
    drawVideoFrame(c.getContext('2d')!, { ...d, width: c.width, height: c.height }, Math.min(playhead.ms, videoDurationMs(d) - 1), { media: pool.media });
    try {
      const img = new Image();
      img.src = c.toDataURL('image/jpeg', 0.8);
      await img.decode();
      return img;
    } catch { return null; /* a clip still playing from another site's link: its pixels may not be read */ }
  }, [playhead, pool]);

  // ── adding things ──────────────────────────────────────────────────────

  const putClips = useCallback((base: VideoDocument, clips: Clip[], opts?: Parameters<typeof placeClips>[2]) => {
    const next = placeClips(base, clips, opts);
    mutate(next);
    setSelected(clips.map((c) => c.id));
  }, [mutate]);

  const clipFor = useCallback((d: VideoDocument, assetId: string, startMs: number, layer: boolean): Clip => {
    const a = d.assets[assetId];
    const known = a.durationMs && a.durationMs >= 100 ? a.durationMs : a.link?.platform ? EMBED_DEFAULT_MS : 5000;
    if (a.kind === 'audio') return { id: videoId('c'), type: 'audio', assetId, startMs, durationMs: Math.round(known), inMs: 0, volume: 1, fadeInMs: 0, fadeOutMs: 0 } satisfies AudioClip;
    const w = 0.5;
    const h = a.width && a.height ? Math.min(0.8, (w * d.width * a.height) / a.width / d.height) : 0.3;
    return {
      id: videoId('c'), type: 'media', assetId, startMs, durationMs: a.kind === 'image' ? 3000 : Math.round(known), inMs: 0, volume: 1,
      transform: layer ? { x: 0.5 - w / 2, y: 0.5 - h / 2, w, h, rotation: 0, opacity: 1 } : { x: 0, y: 0, w: 1, h: 1, rotation: 0, opacity: 1 }, ...(layer ? { fit: 'contain' as const } : {}),
    } satisfies MediaClip;
  }, []);

  /** Put a clip exactly where it was dropped, the way the drop setting says. */
  const dropClip = useCallback((d: VideoDocument, clip: Clip, trackId: string | null) => {
    const t = d.tracks.find((x) => x.id === trackId);
    if (!t || t.locked || !TRACK_ACCEPTS[t.kind].includes(clip.type)) { putClips(d, [clip], clip.type === 'media' ? { kind: 'overlay' } : {}); return; }
    const next = prefs.dropMode === 'insert' ? insertClipAt(d, t.id, clip) : prefs.dropMode === 'overwrite' ? overwriteClip(d, t.id, clip)
      : isFree(t, clip.startMs, clip.durationMs) ? overwriteClip(d, t.id, clip) : placeClips(d, [clip], { kind: t.kind, after: t.kind === 'video' });
    mutate(next);
    setSelected([clip.id]);
  }, [mutate, prefs.dropMode, putClips]);

  const add = useCallback((item: DragItem, trackId: string | null = null, atMs?: number, onClip: string | null = null) => {
    const d = docRef.current;
    if (!d) return;
    const dropped = atMs !== undefined;
    const at = Math.round(atMs ?? playhead.ms);
    const total = videoDurationMs(d);
    const target = onClip ?? (selected.length === 1 ? selected[0] : null);
    const clip = target ? findClip(d, target)?.clip : undefined;
    switch (item.kind) {
      case 'asset': {
        if (!d.assets[item.id]) return;
        const kind = d.tracks.find((t) => t.id === trackId)?.kind;
        const layer = dropped ? kind !== 'video' : prefs.addAs === 'layer';
        const c = clipFor(d, item.id, at, layer);
        if (dropped) dropClip(d, c, trackId);
        else if (c.type === 'audio') putClips(d, [c]);
        else putClips(d, [c], layer ? { kind: 'overlay' } : { after: true });
        return;
      }
      case 'sound': {
        const s = soundById(item.id);
        if (!s) return;
        const until = s.kind === 'music' ? (total > at + 1000 ? total : at + 30_000) : Infinity;
        const next = addSound(d, s, at, until, s.kind === 'music' ? 0.7 : 0.9, s.kind === 'music' ? 'music' : 'sfx');
        mutate(next);
        setSelected(next.tracks.flatMap((t) => t.clips).filter((c) => !findClip(d, c.id)).map((c) => c.id));
        return;
      }
      case 'title': {
        const p = TITLE_PRESETS.find((x) => x.key === item.id);
        const accent = brand?.accent ?? undefined;
        let clips: Clip[] = p ? titleClips(p, at, d, accent ? { accent } : undefined)
          : [{ id: videoId('c'), type: 'text', text: 'Your words', startMs: at, durationMs: 3000, transform: boxOf([0.08, 0.42, 0.84, 0.16]), style: textStyle({ size: 0.08 * Math.min(1, (d.height / d.width) * 0.95) })}];
        if (clips.length > 1) { const groupId = videoId('g'); clips = clips.map((c) => ({ ...c, groupId })); }
        const next = placeClips(placeClips(d, clips.filter((c) => c.type === 'shape')), clips.filter((c) => c.type === 'text'));
        mutate(next);
        setSelected(clips.map((c) => c.id));
        /* Titles arrive from nothing: step past the entrance, so what was added can be seen. */
        if (p && !playing) playhead.set(at + Math.min(1300, (p.seconds * 1000) / 2));
        return;
      }
      case 'shape': {
        const w = Math.min(0.4, (0.4 * d.height) / d.width);
        const h = item.id === 'line' ? 0.01 : item.id === 'arrow' ? (w * d.width * 0.5) / d.height : (w * d.width) / d.height;
        putClips(d, [{ id: videoId('c'), type: 'shape', shape: item.id as VideoShapeKind, startMs: at, durationMs: 3000, fill: brand?.accent ?? '#22c55e', transform: { x: 0.5 - w / 2, y: 0.5 - h / 2, w, h, rotation: 0, opacity: 1 }, ...(item.id === 'ring' ? { stroke: { color: brand?.accent ?? '#22c55e', width: 0.02 } } : {}) }]);
        return;
      }
      case 'background': {
        const b = BACKGROUNDS.find((x) => x.name === item.id);
        if (!b) return;
        const c: Clip = { id: videoId('c'), type: 'shape', shape: 'rect', name: b.name, startMs: at, durationMs: Math.max(3000, total - at), fill: b.fill, ...(b.to ? { gradient: { to: b.to, angle: b.angle ?? 0 } } : {}), transform: { x: 0, y: 0, w: 1, h: 1, rotation: 0, opacity: 1 } };
        /* Behind everything: its own track at the very bottom. */
        const floor = d.tracks[0];
        if (floor?.kind === 'graphic' && !floor.locked && isFree(floor, c.startMs, c.durationMs)) mutate({ ...d, tracks: [{ ...floor, clips: [...floor.clips, c].sort((x, y) => x.startMs - y.startMs) }, ...d.tracks.slice(1)] });
        else mutate({ ...d, tracks: [{ id: videoId('t'), kind: 'graphic', name: 'Background', muted: false, locked: false, hidden: false, clips: [c] }, ...d.tracks] });
        setSelected([c.id]);
        return;
      }
      case 'adjust': {
        const f = EFFECT_LAYERS.find((x) => x.key === item.id);
        if (f) putClips(d, [{ id: videoId('c'), type: 'adjustment', name: f.name, effects: f.fx, amount: 1, startMs: at, durationMs: 3000 }]);
        return;
      }
      case 'transition': {
        if (!clip) { say('Drop a transition on the clip that should arrive with it.'); return; }
        const type = item.id as TransitionType;
        if (type === 'cut') { mutate(updateClip(d, clip.id, { transitionIn: undefined })); return; }
        const ms = Math.min(clip.transitionIn?.ms || 600, clip.durationMs);
        const joined = joinClips(d, clip.id, type, ms);
        mutate(joined === d ? updateClip(d, clip.id, { transitionIn: { type, ms } }) : joined);
        setSelected([clip.id]);
        return;
      }
      case 'filter': {
        const preset = item.id === 'none' ? undefined : item.id;
        if (clip?.type === 'media' || clip?.type === 'adjustment') { mutate(updateClip(d, clip.id, { effects: { ...clip.effects, preset } } as never)); return; }
        if (!total) { say('Add a clip first, then choose its colour.'); return; }
        const NAME = 'Whole video colour';
        const clean = { ...d, tracks: d.tracks.map((t) => (t.kind === 'effect' && !t.locked ? { ...t, clips: t.clips.filter((c) => c.name !== NAME) } : t)) };
        mutate(preset ? placeClips(clean, [{ id: videoId('c'), type: 'adjustment', name: NAME, effects: { preset }, amount: 1, startMs: 0, durationMs: total }]) : clean);
        return;
      }
      case 'motion': {
        if (!clip) { say('Select a picture, words or a shape first.'); return; }
        const next = applyMotion(d, clip.id, item.id, motion);
        if (next === d) say('That clip cannot be animated, or its track is locked.');
        mutate(next);
      }
    }
  }, [playhead, selected, brand, motion, prefs.addAs, clipFor, dropClip, putClips, mutate, say, playing]);

  /** Read files in: usable at once from this device, copied to the account behind the scenes. */
  const takeFiles = useCallback(async (files: File[]): Promise<QuickMedia[]> => {
    const out: QuickMedia[] = [];
    for (const file of files) {
      const check = checkMediaFile(file);
      if (!check.ok) { toast.error(check.reason); continue; }
      let facts: MediaFacts;
      try { facts = await probeMedia(file, check.kind); } catch (err) { toast.error(err instanceof Error ? err.message : 'That file could not be read.'); continue; }
      const path = await addLocalFile(file, check.ext);
      if (userRef.current) void upload(path);
      out.push({ assetId: videoId('a'), asset: { kind: check.kind, path, ...facts, name: file.name.slice(0, 120) } });
    }
    return out;
  }, [upload]);

  const addFiles = useCallback(async (files: File[], as?: 'voice', trackId: string | null = null, atMs?: number) => {
    setBusy(true);
    try {
      const got = await takeFiles(files);
      const d = docRef.current;
      if (!got.length || !d) return;
      let next: VideoDocument = { ...d, assets: { ...d.assets, ...Object.fromEntries(got.map((m) => [m.assetId, m.asset])) } };
      const ids: string[] = [];
      let at = Math.round(atMs ?? playhead.ms);
      for (const m of got) {
        const kind = next.tracks.find((t) => t.id === trackId)?.kind;
        const layer = atMs === undefined ? prefs.addAs === 'layer' : !!kind && kind !== 'video';
        const c = clipFor(next, m.assetId, at, layer);
        ids.push(c.id);
        next = c.type === 'audio' ? placeClips(next, [c], as === 'voice' ? { role: 'voice', trackName: 'Voice' } : {}) : placeClips(next, [c], layer ? { kind: 'overlay' } : { after: true });
        /* Files added together follow each other. */
        if (!layer && c.type !== 'audio') at = clipEndMs(findClip(next, c.id)!.clip);
      }
      mutate(next);
      setSelected(ids.slice(-1));
      if (!userRef.current && !toldLocal.current) { toldLocal.current = true; say('Kept on this device. Sign in and press Save to keep it in your account.'); }
    } finally { setBusy(false); }
  }, [takeFiles, playhead, prefs.addAs, clipFor, mutate, say]);

  const placeAsset = (asset: VideoAsset): string => {
    const d = docRef.current!;
    const assetId = videoId('a');
    const next = { ...d, assets: { ...d.assets, [assetId]: asset } };
    const layer = prefs.addAs === 'layer' || asset.name === 'Logo';
    putClips(next, [clipFor(next, assetId, Math.round(playhead.ms), layer)], asset.kind === 'audio' ? {} : layer ? { kind: 'overlay' } : { after: true });
    return assetId;
  };

  /** A file NowOpen already holds (an OpenReel, an own-storage link, a copied design). */
  const addStored = async (path: string, kind: AssetKind, name?: string) => {
    let facts: MediaFacts;
    try { facts = await probeMediaUrl(publicUrl(path), kind); } catch (err) { toast.error(err instanceof Error ? err.message : 'That file could not be read.'); return false; }
    placeAsset({ kind, path, ...facts, name: name ?? assetLabel(kind, path) });
    return true;
  };

  /** Facts learned later about a file (its storage copy, its real length). Saved, but not an undo step: nobody did anything. */
  const learn = useCallback((assetId: string, patch: Partial<VideoAsset>) => {
    const d = docRef.current;
    const a = d?.assets[assetId];
    if (!d || !a || Object.entries(patch).every(([k, v]) => (a as unknown as Record<string, unknown>)[k] === v)) return;
    show({ ...d, assets: { ...d.assets, [assetId]: { ...a, ...patch } } });
    unsaved();
  }, [show, unsaved]);
  const embedLength = useCallback((assetId: string, durationMs: number) => learn(assetId, { durationMs }), [learn]);

  const addLink = async (raw: string, name?: string): Promise<boolean> => {
    if (!user) { toast.error('Sign in to add media from a link.'); return false; }
    const plan = planLink(raw, storageBaseUrl(), user.id);
    if (plan.type === 'refuse') { toast.error(plan.reason); return false; }
    /* A platform video shows at once, through its own player. */
    if (plan.type === 'embed') { placeAsset({ kind: 'video', link: { url: plan.url, platform: plan.platform, embedId: plan.embedId } }); return true; }
    setBusy(true);
    try {
      if (plan.type === 'storage') return await addStored(plan.path, plan.kind, name);
      /* A direct file link plays from the link at once; a storage copy follows in the background. */
      let probed;
      try { probed = await probeLink(plan.url, plan.kind); } catch (err) { toast.error(err instanceof Error ? err.message : 'That link could not be opened.'); return false; }
      const assetId = placeAsset({ kind: probed.kind, link: { url: plan.url }, ...probed.facts, ...(name ? { name } : {}) });
      void importFromLink(plan.url).then((r) => { if (r.ok) learn(assetId, { path: r.path }); else say('That file plays from its link, but could not be copied to your files, so it cannot be exported yet.'); });
      return true;
    } finally { setBusy(false); }
  };

  const onReel = async (reel: ReelFile) => { setBusy(true); try { await addStored(reel.path, reel.kind, reel.kind === 'video' ? 'OpenReel' : 'OpenReel photo'); } finally { setBusy(false); } };
  const onRecorded = async (url: string) => {
    setOverlay(null);
    if (!user) return;
    const plan = planLink(url, storageBaseUrl(), user.id);
    if (plan.type !== 'storage') { toast.error('The OpenReel was saved but could not be placed. Add it from OpenReel in the media panel.'); return; }
    await onReel({ path: plan.path, kind: plan.kind } as ReelFile);
  };

  /** A video template from the library, as one clip, in the template size closest to this frame. */
  const addVideoTemplate = async (t: ShownMotionTemplate) => {
    const d = docRef.current;
    if (!d) return;
    const k = await ensureMotionKit().catch(() => null);
    if (!k) { toast.error('The template could not load. Check your connection and try again.'); return; }
    const instance = k.createInstance(t.id, { size: sizeNearest(t, d.width, d.height).key });
    const clip: MotionTemplateClip = { id: videoId('c'), type: 'motion-template', startMs: Math.round(playhead.ms), durationMs: Math.round(instance.duration * 1000), inMs: 0, instance, volume: 1 };
    putClips(d, [clip], { after: true });
    setOverlay(null);
  };

  /** A ready-made design from the library, as a picture. Copied in first, so it saves and exports like any upload. */
  const addBankDesign = async (b: BankDesign) => {
    setBusy(true);
    try {
      const res = await fetch(bankPreview(b.id));
      if (!res.ok) { toast.error(`That design could not be fetched (${res.status}). Try again.`); return; }
      const blob = await res.blob();
      await addFiles([new File([blob], b.name, { type: blob.type || 'image/webp' })]);
      setOverlay(null);
    } catch { toast.error('That design could not be added. Check your connection and try again.'); } finally { setBusy(false); }
  };

  const downloadFrame = () => {
    const d = docRef.current;
    if (!d) return;
    const c = document.createElement('canvas');
    c.width = d.width;
    c.height = d.height;
    drawVideoFrame(c.getContext('2d')!, d, playhead.ms, { media: pool.media });
    try {
      c.toBlob((blob) => {
        if (!blob) { toast.error('This frame could not be saved.'); return; }
        downloadBlob(blob, `${d.title.replace(/[^\w-]+/g, '-').toLowerCase() || 'frame'}-${formatTime(playhead.ms).replace(':', 'm')}s.png`);
      }, 'image/png');
    } catch {
      /* A file still playing from another site's link "taints" the canvas: the browser forbids saving it. */
      toast.error('This frame shows a clip still playing from its original link, so the browser will not save it. Upload that file instead.');
    }
    if (Object.values(d.assets).some(isEmbedAsset)) say('YouTube and other platform videos are not in saved frames or exports: only their own player can show them.');
  };

  // ── editing commands ───────────────────────────────────────────────────

  const refuseLocked = 'Nothing changed: that track is locked.';
  const split = useCallback(() => {
    const d = docRef.current;
    if (!d) return;
    const ids = selected.length ? selected : d.tracks.filter((t) => !t.locked).map((t) => clipAt(t, playhead.ms)?.id).filter((x): x is string => !!x);
    let next = d;
    for (const cid of ids) next = splitClip(next, cid, playhead.ms);
    if (next === d) say('Put the playhead inside a clip, at least 0.1 s from either end, to split it.');
    mutate(next);
  }, [mutate, selected, playhead, say]);
  const remove = useCallback((ripple = false) => {
    const d = docRef.current;
    if (!d || !selected.length) return;
    const next = deleteMany(d, selected, ripple);
    if (next === d) { say(refuseLocked); return; }
    mutate(next);
    setSelected([]);
  }, [mutate, selected, say]);
  const duplicate = useCallback(() => {
    const d = docRef.current;
    if (!d || !selected.length) return;
    const r = duplicateMany(d, selected);
    if (r.doc === d) { say(refuseLocked); return; }
    mutate(r.doc);
    setSelected(r.ids);
  }, [mutate, selected, say]);
  const copy = useCallback(() => { const d = docRef.current; if (d && selected.length) clipboard.current = pickClips(d, selected); }, [selected]);
  const paste = useCallback(() => {
    const d = docRef.current;
    if (!d || !clipboard.current.length) return;
    const r = pasteClips(d, clipboard.current, Math.round(playhead.ms));
    mutate(r.doc);
    setSelected(r.ids);
  }, [mutate, playhead]);
  const group = useCallback((on: boolean) => { const d = docRef.current; if (d) mutate(on ? groupClips(d, selected) : ungroupClips(d, selected)); }, [mutate, selected]);
  const grouped = !!doc && selected.some((s) => findClip(doc, s)?.clip.groupId);
  const zoomTo = useCallback((f: number) => setPrefs({ pps: Math.min(400, Math.max(4, prefs.pps * f)) }), [prefs.pps, setPrefs]);
  const zoom = useCallback((pps: number) => setPrefs({ pps }), [setPrefs]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const d = docRef.current;
      if (!d || overlay || typingIn(e.target) || e.defaultPrevented) return;
      const mod = e.ctrlKey || e.metaKey;
      const k = e.key.toLowerCase();
      const t = e.target as HTMLElement;
      const does = (f: () => void) => { e.preventDefault(); f(); };
      /* Keys that belong to the focused control stay with it. */
      if (!mod && t instanceof HTMLInputElement && /^(arrow|home|end| )/.test(k)) return;
      if (k === ' ' && t.tagName === 'BUTTON' && t.matches(':focus-visible')) return;
      if (mod) {
        if (k === 'z') does(e.shiftKey ? redo : undo);
        else if (k === 'y') does(redo);
        else if (k === 'd') does(duplicate);
        else if (k === 's') does(() => void save(true));
        else if (k === 'c' && selected.length && !window.getSelection()?.toString()) does(copy);
        else if (k === 'x' && selected.length) does(() => { copy(); remove(); });
        else if (k === 'v' && clipboard.current.length) does(paste);
        else if (k === 'a') does(() => setSelected(d.tracks.filter((x) => !x.locked).flatMap((x) => x.clips.map((c) => c.id))));
        else if (k === 'g') does(() => group(!e.shiftKey));
        return;
      }
      if (k === ' ') does(() => play(!playing));
      else if (k === 's') does(split);
      else if (k === 'n') does(() => setPrefs({ snap: !prefs.snap }));
      else if (k === 'delete' || k === 'backspace') does(() => remove(e.shiftKey));
      else if (k === 'escape') { if (mode !== 'layer') setMode('layer'); else setSelected([]); }
      else if (k === 'home') does(() => seek(0));
      else if (k === 'end') does(() => seek(videoDurationMs(d)));
      else if (k === '+' || k === '=') does(() => zoomTo(1.4));
      else if (k === '-') does(() => zoomTo(1 / 1.4));
      else if (k === 'arrowleft' || k === 'arrowright') does(() => {
        const step = e.shiftKey ? 1000 : 1000 / d.fps;
        seek(Math.max(0, Math.min(videoDurationMs(d), playhead.ms + (k === 'arrowleft' ? -step : step))));
      });
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [overlay, undo, redo, duplicate, save, copy, paste, remove, group, play, playing, split, seek, playhead, mode, selected, prefs.snap, setPrefs, zoomTo]);

  // ── the panels' view of all this ───────────────────────────────────────

  const one = useMemo(() => (doc && selected.length === 1 ? findClip(doc, selected[0]) : null), [doc, selected]);
  /* A tablet has room for one side panel: choosing a clip opens its settings, choosing a tool opens the tool. */
  const tablet = screen === 'tablet';
  const pickIds = useCallback((ids: string[]) => { setSelected(ids); setMode('layer'); if (tablet && ids.length) setPrefs({ panel: false, inspector: true }); }, [tablet, setPrefs]);
  const settingsOpen = prefs.inspector && !(tablet && prefs.panel);
  const assistantCtx = useCallback((): AssistantContext => ({
    selected, playheadMs: playhead.ms,
    silences: async (d, clip) => {
      const bytes = await assetBytes(d.assets[clip.assetId], urlFor);
      const s = bytes && await decodeMono(bytes);
      if (!s) throw new Error('the sound of that clip could not be read');
      return findSilences(s.samples, s.rate);
    },
    scenes: async (d, clip) => { const a = d.assets[clip.assetId]; if (!a?.path) throw new Error('that clip plays from a link, so its scenes cannot be read'); return detectScenes(urlFor(a.path), a.durationMs ?? 0); },
  }), [selected, playhead]);

  const finishStart = (d: VideoDocument) => { void begin(d); };
  const wrap = (body: React.ReactNode) => <div className="grid min-h-screen place-items-center bg-gray-50 px-4 text-center dark:bg-gray-950">{body}</div>;
  if (loading) return wrap(<Loader2 className="animate-spin text-gray-400" aria-label="Opening" />);
  if (problem) return wrap(<div className="max-w-md space-y-4"><p className="text-sm text-gray-700 dark:text-gray-300">{problem}</p><Link to="/media/video" className="text-sm underline">Start a new video</Link></div>);
  if (!doc && templateParam) {
    return wrap(templateProblem
      ? <div className="space-y-3"><p className="text-sm text-gray-700 dark:text-gray-300">{templateProblem}</p><Link to="/media" className="text-sm underline">Back to Create</Link></div>
      : <p className="inline-flex items-center gap-2 text-sm text-gray-600 dark:text-gray-400"><Loader2 size={16} className="animate-spin" /> Opening the template…</p>);
  }
  const quick = overlay === 'quick' && (
    <QuickEditDialog start={doc ? Object.entries(doc.assets).map(([assetId, asset]) => ({ assetId, asset })) : []} takeFiles={takeFiles} accent={brand?.accent} name={brand?.name} onClose={() => setOverlay(null)}
      onDone={(d) => {
        setOverlay(null);
        if (!doc) { finishStart(d); return; }
        void keepVersion(projectIdRef.current, withUploads(doc), 'Before Quick Edit');
        mutate({ ...d, title: doc.title, assets: { ...doc.assets, ...d.assets } });
        setSelected([]);
        playhead.set(0);
      }} />
  );
  if (!doc) {
    return (
      <>
        <VideoStart
          onBlank={(w, h) => finishStart(blankVideoDocument(w, h))}
          onQuick={() => setOverlay('quick')}
          onResume={(r) => void resume(r)}
          onMotion={async (p) => {
            const { doc: converted, dropped } = fromMotionProject(p, { directionLabel: params.get('label') ?? undefined });
            await begin(converted);
            dropped.forEach(say);
            if (userRef.current) await save();
          }}
          preselect={params.get('motion')}
        />
        <div className="dark text-gray-100">{quick}</div>
      </>
    );
  }

  const ed: EditorApi = {
    doc, selected, clip: one?.clip ?? null, playhead, busy, signedIn: !!user, urlFor, edit: mutate, select: pickIds,
    /* On a phone the panel covers the picture, so it steps aside to show what was added. */
    add: (item) => { add(item); if (screen === 'phone') setSheet(null); }, addFiles: (files, as) => void addFiles(files, as), addLink, assistant: assistantCtx, say, snapshot,
  };
  const phone = screen === 'phone';
  const openTool = (key: string) => {
    if (key === 'templates') { setOverlay('templates'); return; }
    if (phone) { setSheet(sheet === 'tool' && prefs.tool === key ? null : 'tool'); setPrefs({ tool: key }); return; }
    setPrefs(prefs.tool === key && prefs.panel ? { panel: false } : { tool: key, panel: true });
  };
  const tool = TOOLS.find((t) => t.key === prefs.tool && t.key !== 'templates') ?? TOOLS[0];
  const panel = (() => {
    switch (tool.key) {
      case 'search': return <SearchPanel ed={ed} />;
      case 'stock': return <StockPanel ed={ed} />;
      case 'text': return <TextPanel ed={ed} />;
      case 'stickers': return <TextPanel key="s" ed={ed} stickers />;
      case 'captions': return <CaptionsPanel ed={ed} />;
      case 'music': return <AudioPanel ed={ed} kind="music" />;
      case 'sfx': return <AudioPanel ed={ed} kind="sfx" />;
      case 'transitions': return <TransitionsPanel ed={ed} />;
      case 'motion': return <MotionPanel ed={ed} options={motion} setOptions={setMotion} />;
      case 'filters': case 'effects': return <EffectsPanel key={tool.key} ed={ed} tab={tool.key} />;
      case 'shapes': case 'icons': case 'backgrounds': return <ElementsPanel ed={ed} tab={tool.key} />;
      case 'brand': return <BrandPanel ed={ed} brand={brand} setBrand={setBrand} />;
      case 'assistant': return <AssistantPanel ed={ed} />;
      default: return (
        <MediaPanel ed={ed}>
          <div className="grid grid-cols-2 gap-1" role="group" aria-label="Where new media goes">
            {([['main', 'Next in the video'], ['layer', 'On top, as a layer']] as const).map(([k, l]) => <button key={k} type="button" data-addas={k} aria-pressed={prefs.addAs === k} className={chip(prefs.addAs === k)} onClick={() => setPrefs({ addAs: k })}>{l}</button>)}
          </div>
          <details className="rounded-md bg-white/5 p-2 text-xs"><summary className="cursor-pointer">From a link or OpenReel</summary>
            <div className="pt-2"><AddMediaPanel userId={user?.id ?? null} busy={busy} publicUrl={publicUrl} onFiles={(f) => void addFiles(f)} onLink={(u) => addLink(u)} onReel={(r) => void onReel(r)} onRecord={() => setOverlay('record')} /></div>
          </details>
        </MediaPanel>
      );
    }
  })();
  const inspector = one ? (
    <VideoInspector key={one.clip.id} doc={doc} clip={one.clip} locked={one.track.locked} playhead={playhead} edit={mutate} seek={seek} say={say} mode={mode} setMode={setMode} />
  ) : (
    <div className="space-y-3 text-xs leading-relaxed text-gray-300">
      {selected.length > 1 ? (
        <><p className="text-sm font-semibold text-white">{selected.length} clips selected</p><p>Move, copy or delete them together. Group them to keep them together.</p>
          <button type="button" className={solid} onClick={() => group(!grouped)}>{grouped ? 'Ungroup' : 'Group'}</button></>
      ) : (
        <>
          <p className="text-sm font-semibold text-white">Whole video</p>
          <p>{doc.width}×{doc.height} · {doc.fps} frames a second · {formatTime(videoDurationMs(doc))}</p>
          <label className="block">Frames a second<select className={field} value={doc.fps} onChange={(e) => mutate({ ...doc, fps: Number(e.target.value) as VideoDocument['fps'] })}>{[24, 25, 30, 60].map((f) => <option key={f} value={f}>{f}</option>)}</select></label>
          <p>Select a clip, in the picture or on the timeline, to change it.</p>
          <ul className="space-y-1">{[['Space', 'play'], ['S', 'split'], ['Del', 'delete'], ['Shift Del', 'delete and close the gap'], ['Ctrl D', 'duplicate'], ['Ctrl G', 'group'], ['← →', 'one frame'], ['N', 'snapping'], ['+ −', 'zoom']].map(([k, w]) => <li key={k}><kbd className="rounded bg-white/10 px-1.5 py-0.5 text-white">{k}</kbd> {w}</li>)}</ul>
        </>
      )}
    </div>
  );
  const divider = (axis: 'x' | 'y', set: (delta: number) => void, name: string) => <Divider axis={axis} onDrag={set} label={name} />;
  const saved = saveState === 'unsaved' && !projectId ? 'Kept on this device' : uploads ? `Uploading ${uploads}…` : SAVE_LABEL[saveState];

  return (
    <div className="dark fixed inset-0 z-[85] flex [color-scheme:dark] flex-col bg-[#0b0c0f] text-gray-100" data-testid="video-workspace">
      <header className="flex h-12 shrink-0 items-center gap-1 border-b border-white/10 bg-[#16181d] px-2">
        <Link to="/media" className={iconBtn} aria-label="Back to Create" onClick={keepCopy}><ArrowLeft size={18} /></Link>
        <input aria-label="Video title" className="w-28 min-w-0 rounded bg-transparent px-1.5 py-1 text-sm font-semibold hover:bg-white/5 focus:outline focus:outline-1 focus:outline-green-500 sm:w-52" value={doc.title} maxLength={120} onChange={(e) => mutate({ ...doc, title: e.target.value }, 'title')} />
        <span className="hidden whitespace-nowrap text-xs text-gray-400 md:inline" title={autosave.reason} data-testid="save-status">{saved}</span>
        <div className="flex-1" />
        <TBtn label="Undo (Ctrl Z)" icon={Undo2} off={!canUndo(history)} onClick={undo} />
        <TBtn label="Redo (Ctrl Y)" icon={Redo2} off={!canRedo(history)} onClick={redo} />
        {!phone && <TBtn label="Version history" icon={HistoryIcon} onClick={() => setOverlay('versions')} />}
        <select aria-label="Frame shape" className="h-8 w-20 rounded-md border border-white/15 bg-[#16181d] px-1 text-xs sm:w-auto sm:max-w-[13rem]" value={FORMATS.find((f) => f.w === doc.width && f.h === doc.height)?.key ?? 'custom'}
          onChange={(e) => { const f = FORMATS.find((x) => x.key === e.target.value); if (f) mutate(reframe(doc, f.w, f.h)); }}>
          {FORMATS.map((f) => <option key={f.key} value={f.key}>{f.label}</option>)}
          {!FORMATS.some((f) => f.w === doc.width && f.h === doc.height) ? <option value="custom">{doc.width}×{doc.height}</option> : null}
        </select>
        {!phone && <button type="button" className={`${iconBtn} gap-1 !flex items-center px-2 text-xs`} onClick={() => setOverlay('quick')}><Wand2 size={15} /> {screen === 'desktop' && 'Quick Edit'}</button>}
        {!phone && <button type="button" className={`${iconBtn} gap-1 !flex items-center px-2 text-xs`} onClick={() => openTool('assistant')}><Bot size={15} /> {screen === 'desktop' && 'Assistant'}</button>}
        {screen === 'desktop' && user && <CreditBalanceChip />}
        {!phone && <TBtn label="Save this frame as a picture" icon={ImageIcon} onClick={downloadFrame} />}
        {!phone && <TBtn label={settingsOpen ? 'Hide settings' : 'Show settings'} icon={PanelRight} on={settingsOpen} onClick={() => setPrefs(settingsOpen ? { inspector: false } : { inspector: true, ...(tablet ? { panel: false } : {}) })} />}
        <button type="button" onClick={() => void save(true)} disabled={saveState === 'saving' || saveState === 'conflict'} className="inline-flex h-8 items-center gap-1 rounded-md border border-white/15 px-2 text-xs hover:bg-white/10 disabled:opacity-50"><Save size={14} /> <span className="hidden sm:inline">Save</span></button>
        <button type="button" data-testid="open-export" onClick={() => { play(false); setOverlay('export'); }} className={`${solid} h-8 !py-0 !text-xs`}><Download size={14} /> Export</button>
      </header>
      {recovery && (
        <div role="status" className="flex flex-wrap items-center gap-3 bg-amber-300 px-3 py-2 text-sm text-gray-900">
          <span className="flex-1">Changes from {new Date(recovery.at).toLocaleString()} were not saved to your account. Bring them back?</span>
          <button type="button" className="rounded bg-gray-900 px-3 py-1 font-semibold text-white" onClick={() => void bringBack(recovery.doc).then((d) => { mutate(d); setRecovery(null); })}>Bring back</button>
          <button type="button" className="underline" onClick={() => { void clearRecovery(recovery.id); setRecovery(null); }}>Discard them</button>
        </div>
      )}

      <div className="flex min-h-0 flex-1">
        {!phone && (
          <nav aria-label="Tools" className="w-[68px] shrink-0 overflow-y-auto border-r border-white/10 bg-[#16181d] py-1 [scrollbar-width:none]">
            {TOOLS.map((t) => { const on = prefs.panel && prefs.tool === t.key; return <button key={t.key} type="button" data-tool={t.key} aria-pressed={on} onClick={() => openTool(t.key)} className={`flex w-full flex-col items-center gap-0.5 px-0.5 py-1.5 text-[10px] ${on ? 'bg-green-600/25 text-white' : 'text-gray-300 hover:bg-white/10'}`}><t.icon size={18} />{t.label}</button>; })}
          </nav>
        )}
        {!phone && prefs.panel && (
          <>
            <aside aria-label={tool.label} style={{ width: prefs.panelW }} className="flex shrink-0 flex-col bg-[#121419]">
              <div className="flex h-10 shrink-0 items-center justify-between px-3"><h2 className="text-sm font-semibold">{tool.label}</h2><button type="button" className={iconBtn} aria-label="Hide this panel" onClick={() => setPrefs({ panel: false })}><X size={15} /></button></div>
              <div className="min-h-0 flex-1 overflow-y-auto px-3 pb-4">{panel}</div>
            </aside>
            {divider('x', (dx) => setPrefs({ panelW: Math.min(520, Math.max(220, prefs.panelW + dx)) }), 'Resize the tool panel')}
          </>
        )}
        <main className="min-w-0 flex-1">
          <PreviewStage doc={doc} playhead={playhead} pool={pool} wake={wake} playing={playing} setPlaying={play} onSeek={seek} selected={selected} onSelect={pickIds} onLive={show} onCommit={commit}
            mode={mode} onModeDone={() => setMode('layer')} onEditWords={() => { if (phone) setSheet('inspector'); else setPrefs({ inspector: true, ...(tablet ? { panel: false } : {}) }); window.setTimeout(() => (document.querySelector('[data-testid="clip-words"]') as HTMLTextAreaElement | null)?.select(), 60); }} onEmbedDuration={embedLength} compact={phone} />
        </main>
        {!phone && settingsOpen && (
          <>
            {screen === 'desktop' && divider('x', (dx) => setPrefs({ inspectorW: Math.min(520, Math.max(240, prefs.inspectorW - dx)) }), 'Resize the settings panel')}
            <aside aria-label="Settings" style={{ width: screen === 'desktop' ? prefs.inspectorW : 250 }} className="shrink-0 overflow-y-auto border-l border-white/10 bg-[#121419] p-3">{inspector}</aside>
          </>
        )}
      </div>

      {!phone && divider('y', (dy) => setPrefs({ timelineH: Math.min(window.innerHeight - 280, Math.max(120, prefs.timelineH - dy)) }), 'Resize the timeline')}
      <section aria-label="Timeline" className="flex shrink-0 flex-col border-t border-white/10" style={{ height: phone ? '30vh' : Math.min(prefs.timelineH, window.innerHeight - 260) }}>
        <div className="flex h-9 shrink-0 items-center gap-0.5 overflow-x-auto border-b border-white/10 bg-[#16181d] px-2 text-xs [scrollbar-width:none] [&>*]:shrink-0">
          <TBtn label="Split at the playhead (S)" icon={Scissors} onClick={split} />
          <TBtn label="Delete (Del)" icon={Trash2} off={!selected.length} onClick={() => remove()} />
          <button type="button" className={`${iconBtn} whitespace-nowrap`} disabled={!selected.length} title="Delete and close the gap (Shift Del)" onClick={() => remove(true)}>Close gap</button>
          <TBtn label="Duplicate (Ctrl D)" icon={Copy} off={!selected.length} onClick={duplicate} />
          <TBtn label={grouped ? 'Ungroup (Ctrl Shift G)' : 'Group (Ctrl G)'} icon={grouped ? Ungroup : Group} off={!grouped && selected.length < 2} onClick={() => group(!grouped)} />
          <TBtn label="Hold this frame" icon={Snowflake} off={one?.clip.type !== 'media'} onClick={() => { const n = freezeAt(doc, selected[0], playhead.ms); if (n === doc) say('Put the playhead inside the clip, on the frame to hold.'); mutate(n); }} />
          <span className="mx-1 h-5 w-px bg-white/15" />
          <TBtn label={prefs.snap ? 'Snapping is on (N)' : 'Snapping is off (N)'} icon={Magnet} on={prefs.snap} onClick={() => setPrefs({ snap: !prefs.snap })} />
          <select aria-label="What dropping a clip does" title="What dropping a clip does" className="h-7 rounded-md border border-white/15 bg-[#16181d] px-1" value={prefs.dropMode} onChange={(e) => setPrefs({ dropMode: e.target.value as 'free' })}>
            <option value="free">Place</option><option value="insert">Insert</option><option value="overwrite">Overwrite</option>
          </select>
          <label className="relative inline-flex h-7 items-center gap-1 rounded-md px-2 hover:bg-white/10"><Plus size={14} /> Track
            <select aria-label="Add a track" className="absolute inset-0 cursor-pointer opacity-0" value="" onChange={(e) => { if (e.target.value) mutate(addTrack(doc, e.target.value as TrackKind)); }}>
              <option value="">Add a track…</option>{([['video', 'Video'], ['overlay', 'Overlay'], ['text', 'Text'], ['graphic', 'Graphics'], ['caption', 'Captions'], ['effect', 'Effects'], ['audio', 'Sound']] as const).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
            </select>
          </label>
          <div className="flex-1" />
          <TBtn label="Zoom out (−)" icon={ZoomOut} onClick={() => zoomTo(1 / 1.4)} />
          <input type="range" aria-label="Timeline zoom" className="hidden w-24 accent-green-500 sm:block" min={Math.log(4)} max={Math.log(400)} step={0.01} value={Math.log(prefs.pps)} onChange={(e) => setPrefs({ pps: Math.exp(Number(e.target.value)) })} />
          <TBtn label="Zoom in (+)" icon={ZoomIn} onClick={() => zoomTo(1.4)} />
          <button type="button" className={iconBtn} title="Show the whole video" onClick={() => { const el = document.querySelector('[data-testid="timeline-scroller"]'); if (el) setPrefs({ pps: Math.min(400, Math.max(4, (el.clientWidth - 190) / Math.max(1, videoDurationMs(doc) / 1000))) }); }}>Fit</button>
        </div>
        <div className="min-h-0 flex-1">
          <VideoTimeline doc={doc} selected={selected} playhead={playhead} pps={prefs.pps} onZoom={zoom} snap={prefs.snap} dropMode={prefs.dropMode} compact={phone} urlFor={urlFor} onSelect={pickIds} onSeek={seek} onLive={show} onCommit={commit} onEdit={mutate}
            onDropItem={add} onDropFiles={(files, trackId, ms) => void addFiles(files, undefined, trackId, ms)} />
        </div>
      </section>

      {phone && (
        <nav aria-label="Tools" className="flex h-14 shrink-0 overflow-x-auto border-t border-white/10 bg-[#16181d] [scrollbar-width:none]">
          <button type="button" className="flex min-w-[64px] flex-col items-center justify-center gap-0.5 text-[10px] text-green-300 disabled:text-gray-500" disabled={!one} onClick={() => setSheet(sheet === 'inspector' ? null : 'inspector')}><PanelRight size={20} />Settings</button>
          <button type="button" className="flex min-w-[64px] flex-col items-center justify-center gap-0.5 text-[10px]" onClick={() => setOverlay('quick')}><Wand2 size={20} />Quick Edit</button>
          {TOOLS.map((t) => <button key={t.key} type="button" data-tool={t.key} aria-pressed={sheet === 'tool' && prefs.tool === t.key} onClick={() => openTool(t.key)} className="flex min-w-[64px] flex-col items-center justify-center gap-0.5 text-[10px] text-gray-200 aria-pressed:text-green-400"><t.icon size={20} />{t.label}</button>)}
        </nav>
      )}
      {phone && sheet && (sheet === 'tool' || one) && (
        <div className="absolute inset-x-0 bottom-14 z-30 flex max-h-[56vh] flex-col rounded-t-2xl border-t border-white/15 bg-[#16181d] shadow-2xl" role="dialog" aria-label={sheet === 'tool' ? tool.label : 'Settings'}>
          <div className="flex h-11 shrink-0 items-center justify-between px-4"><h2 className="text-sm font-semibold">{sheet === 'tool' ? tool.label : 'Settings'}</h2><button type="button" className={iconBtn} aria-label="Close" onClick={() => setSheet(null)}><X size={18} /></button></div>
          <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-6">{sheet === 'tool' ? panel : inspector}</div>
        </div>
      )}

      {quick}
      {overlay === 'record' && user && (
        <Suspense fallback={<div className="fixed inset-0 z-50 grid place-items-center bg-black/60"><Loader2 className="animate-spin text-white" aria-label="Opening the camera" /></div>}>
          <OpenReelCapture userId={user.id} initialMode="video" onCaptured={(url) => void onRecorded(url)} onClose={() => setOverlay(null)} />
        </Suspense>
      )}
      {overlay === 'templates' && (
        <div className="fixed inset-0 z-50 flex justify-start bg-black/40" onClick={(e) => { if (e.target === e.currentTarget) setOverlay(null); }}>
          <div className="h-full w-full max-w-[380px] shadow-xl">
            <Suspense fallback={<div className="grid h-full place-items-center bg-gray-900"><Loader2 size={16} className="animate-spin text-gray-400" /></div>}>
              <TemplateLibraryPanel initialTab="video" onClose={() => setOverlay(null)}
                videoHint="Adds the template to your video. Edit its words and colours in the settings on the right."
                designHint="Adds the design as a picture. To edit its words, open it in the design editor from Create."
                onVideo={(t) => void addVideoTemplate(t)} onDesign={(b) => void addBankDesign(b)} />
            </Suspense>
          </div>
        </div>
      )}
      {overlay === 'versions' && <VersionsDialog projectId={projectId} onRestore={(v) => void restoreVersion(v)} onKeep={(n) => keepVersion(projectIdRef.current, withUploads(doc), n)} onClose={() => setOverlay(null)} />}
      {overlay === 'export' && <ExportDialog doc={doc} playheadMs={playhead.ms} urlFor={urlFor} blobFor={localBlob} onClose={() => setOverlay(null)} />}
    </div>
  );
}

function TBtn({ label, onClick, icon: Icon, off, on }: { label: string; onClick: () => void; icon: typeof Film; off?: boolean; on?: boolean }) {
  return <button type="button" className={`${iconBtn} ${on ? 'text-green-400' : ''}`} aria-label={label} title={label} aria-pressed={on} disabled={off} onClick={onClick}><Icon size={16} /></button>;
}

function Divider({ axis, onDrag, label }: { axis: 'x' | 'y'; onDrag: (delta: number) => void; label: string }) {
  const at = useRef<number | null>(null);
  const pos = (e: React.PointerEvent) => (axis === 'x' ? e.clientX : e.clientY);
  return (
    <div role="separator" aria-label={label} aria-orientation={axis === 'x' ? 'vertical' : 'horizontal'} tabIndex={0}
      className={`z-10 shrink-0 touch-none bg-white/10 hover:bg-green-500 focus-visible:bg-green-500 focus:outline-none ${axis === 'x' ? 'w-1 cursor-col-resize' : 'h-1 cursor-row-resize'}`}
      onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); at.current = pos(e); }}
      onPointerMove={(e) => { if (at.current === null) return; const p = pos(e); onDrag(p - at.current); at.current = p; }}
      onPointerUp={() => { at.current = null; }} onPointerCancel={() => { at.current = null; }}
      onKeyDown={(e) => { const d = { ArrowLeft: -16, ArrowUp: -16, ArrowRight: 16, ArrowDown: 16 }[e.key]; if (d) { e.preventDefault(); e.stopPropagation(); onDrag(d); } }} />
  );
}

const EVERYTHING: { name: string; group: string; item: DragItem }[] = [
  ...TITLE_PRESETS.map((t) => ({ name: t.name, group: t.category === 'sticker' ? 'Sticker' : 'Title', item: { kind: 'title', id: t.key } as DragItem })),
  ...SOUNDS.map((s) => ({ name: s.name, group: s.kind === 'music' ? 'Music' : 'Sound effect', item: { kind: 'sound', id: s.id } as DragItem })),
  ...Object.entries(TRANSITION_LABELS).filter(([k]) => k !== 'cut').map(([k, l]) => ({ name: l, group: 'Transition', item: { kind: 'transition', id: k } as DragItem })),
  ...MOTION_PRESETS.map((m) => ({ name: m.label, group: 'Motion', item: { kind: 'motion', id: m.key } as DragItem })),
  ...Object.entries(FILTER_PRESETS).map(([k, f]) => ({ name: f.label, group: 'Filter', item: { kind: 'filter', id: k } as DragItem })),
  ...EFFECT_LAYERS.map((f) => ({ name: f.name, group: 'Effect', item: { kind: 'adjust', id: f.key } as DragItem })),
  ...Object.entries(SHAPE_LABELS).filter(([k]) => k !== 'icon').map(([k, l]) => ({ name: l, group: 'Shape', item: { kind: 'shape', id: k } as DragItem })),
  ...BACKGROUNDS.map((b) => ({ name: b.name, group: 'Backdrop', item: { kind: 'background', id: b.name } as DragItem })),
];

/** One search over everything that can be added. */
function SearchPanel({ ed }: { ed: EditorApi }) {
  const [q, setQ] = useState('');
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  const mine = Object.entries(ed.doc.assets).map(([aid, a]) => ({ name: assetName(a), group: 'Your media', item: { kind: 'asset', id: aid } as DragItem }));
  const hits = words.length ? [...mine, ...EVERYTHING].filter((x) => words.every((w) => `${x.name} ${x.group}`.toLowerCase().includes(w))).slice(0, 60) : [];
  return (
    <div className="space-y-2">
      <input type="search" autoFocus aria-label="Search everything" placeholder="Try “whoosh”, “neon” or “title”" className={field} value={q} onChange={(e) => setQ(e.target.value)} />
      <ul className="space-y-1">{hits.map((h) => <li key={`${h.group}${h.item.id}`}><button type="button" className="flex w-full items-center justify-between gap-2 rounded-md bg-white/5 px-2.5 py-2 text-left text-sm hover:bg-white/10" onClick={() => ed.add(h.item)}><span className="truncate">{h.name}</span><span className="shrink-0 text-[11px] text-gray-400">{h.group}</span></button></li>)}</ul>
      {words.length > 0 && !hits.length && <p className="text-xs text-gray-400">Nothing matches. Templates, icons and stock have their own search.</p>}
    </div>
  );
}
