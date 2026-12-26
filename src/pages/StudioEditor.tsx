import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { usePremiumGate } from '../components/create/PremiumDownloadGate';
import { premiumKeyOf } from '../lib/create/premiumDownload';
import { useParams, useSearchParams, useNavigate, Link } from 'react-router-dom';
import {
  AlertTriangle, ArrowLeft, BadgeCheck, ChevronDown, ChevronUp, Download, Eye, FileUp, FolderOpen, History, ImagePlus, Images, Keyboard, Layers, LayoutTemplate,
  Loader2, Maximize2, Minimize2, MoreVertical, PaintBucket, Redo2, Save, Settings2, Shapes, Sparkles, Star, Type, Undo2, UserRound, Wand2, ZoomIn, ZoomOut,
} from 'lucide-react';
import toast from 'react-hot-toast';

import { supabase } from '../lib/supabase';
import { useAuth } from '../contexts/AuthContext';
import { applySeo } from '../lib/seo';
import DesignCanvas, { type CanvasTool } from '../components/studio/DesignCanvas';
import DesignSurface from '../components/studio/DesignSurface';
import {
  blankDocument, documentFromTemplate, objectId, readDocument, SCHEMA_VERSION,
  type DesignDocument, type DesignObject, type DesignPage, type IconObject, type ImageObject,
} from '../lib/studio/designDocument';
import { withObject } from '../lib/studio/editorGeometry';
import { decideOpen } from '../lib/studio/projectKind';
import { applyPatch, type PatchOp } from '../lib/studio/designPatch';
import type { RemixReport } from '../components/create/RemixForBusiness';
import { remixDesign, type RemixBrand } from '../lib/create/brandRemix';
// Stock search is its own chunk: nothing loads until the rail button is pressed.
const StockAssetBrowser = lazy(() => import('../components/studio/StockAssetBrowser'));
/* The Create template library: its own chunk, loaded when the rail button is pressed. */
const TemplateLibraryPanel = lazy(() => import('../components/templates/TemplateLibraryPanel'));
/* The whole icon set loads only when the panel opens; designs never need it to draw. */
const IconBrowser = lazy(() => import('../components/studio/IconBrowser'));
import type { PromptVariant } from '../lib/studio/promptOps';
import { useFeatureFlags } from '../hooks/useFeatureFlags';
import { isEnabled } from '../lib/featureFlags';
import {
  emptyHistory, record, redo as redoStep, undo as undoStep, type History as Steps,
} from '../lib/studio/history';
import { templateByKeyAnywhere } from '../lib/create/templateCatalogue';
import { formatForTemplate } from '../lib/design/deliverables';
import { DESIGN_FORMATS } from '../data/studioPresets';
import { sampleFor } from '../lib/create/sampleCopy';
import { lookFromParam } from '../lib/design/lookParam';
import { previewPhotoFor } from '../lib/design/previewMedia';
import { describeExport } from '../lib/studio/exportDesign';
import {
  autosaveDecision, AUTOSAVE_DELAY_MS, SAVE_LABEL, type SaveState,
} from '../lib/studio/autosave';
import { flipSelection, moveSelection, outerBounds } from '../lib/studio/selection';
import { groupObjects, syncGroups, ungroup } from '../lib/studio/groups';
import { ancestorsOf, inherited, leavesOf, unitsOf, withDescendants } from '../lib/studio/hierarchy';
import { placeCopies, takeCopy } from '../lib/studio/copyObjects';
import { adoptVersions, keepVersion, savePiece } from '../lib/studio/designVersions';
import { breakApart, readParts, vectorFrom } from '../lib/studio/vectors';
import { pathData, simplify, smoothPath } from '../lib/studio/vectorPath';
import { clampPageSize, refitPage, shapeChangesMuch, type RefitMode } from '../lib/studio/formats';
import { dataUrlToBlob, exportNodeToPng } from '../lib/studio';
import { planReturnPath, readPlanReturn, withPlanReturn } from '../lib/promote/planReturn';
import { setLineArtwork, uploadLineArtworkBlob } from '../lib/promote/campaigns';
import {
  ACCEPTED_IMAGE_TYPES, assetPath, checkImageFile, imageTypeOf, placeImage, STUDIO_BUCKET,
} from '../lib/studio/designAssets';
import { placeDroppedImage } from '../lib/studio/dropImage';
import { compressImage } from '../lib/imageCompression';
import { documentFromReference, planReconstruction, type ReferencePlan } from '../lib/studio/reference';
import {
  documentFromPdf, faithfulPage, pageHasText, pdfFailure, pdfSummary, renderPdf,
} from '../lib/studio/importPdf';
import { embeddedPdf, isPdfBytes, NO_EMBEDDED_PDF } from '../lib/studio/importEps';
import { fitImport, importSummary, importSvg } from '../lib/studio/importSvg';
import { documentFromPptx, importPptx, pptxSummary, WANTED_PART } from '../lib/studio/importPptx';
import { asText, readZip } from '../lib/studio/zip';
import { isUsableUrl, kindOfUrl } from '../lib/studio/pageBackground';
import { safeColour } from '../lib/studio/textStyle';
import { asBlock, canMove, moveLayer, setLocked, setVisible, type LayerMove } from '../lib/studio/layers';
import Stage, { MAX_ZOOM, MIN_ZOOM, type Zoom } from '../components/studio/editor/Stage';
import Inspector from '../components/studio/editor/Inspector';
import LayersPanel from '../components/studio/editor/LayersPanel';
import Menu from '../components/studio/editor/Menu';
import PagesBar from '../components/studio/editor/PagesBar';
import Preview from '../components/studio/editor/Preview';
import { BackgroundPanel, ElementsPanel, PanelClose, TextPanel, UploadsPanel } from '../components/studio/editor/Panels';
import { AssistantPanel, BrandPanel, DesignsPanel } from '../components/studio/editor/WorkPanels';
import { DesignVersionsDialog, ExportDialog, PieceDialog, SizeDialog, type ExportChoice } from '../components/studio/editor/Dialogs';
import { COMMAND_KEYS, type Command, type CommandKey, type Commands } from '../components/studio/editor/commands';
import { Fold } from '../components/studio/editor/controls';
import { readItems } from '../components/studio/editor/items';
import { pieceFrom } from '../components/studio/editor/pieces';
import { useDesignPrefs, type ToolKey } from '../components/studio/editor/prefs';
import { deliver, makeFiles } from '../components/studio/editor/runExport';
import { chip, ghost, iconBtn, solid } from '../components/video/studioUi';
import { useScreen } from '../components/video/workspacePrefs';
import CreditBalanceChip from '../components/credits/CreditBalanceChip';
import { iconLabel, type IconElement } from '../lib/studio/icons';
import ShortcutsSheet from '../components/studio/ShortcutsSheet';
import { copyStyle, pasteStyle, replacePicture, type CopiedStyle, type MaskShape } from '../lib/studio/appearance';
import { actionFor, isTypingTarget, keyLabel, SHORTCUTS, type ShortcutAction } from '../lib/studio/shortcuts';
import {
  clearRecovery, readRecovery, recoveryKey, shouldOffer, writeRecovery, type RecoveryCopy,
} from '../lib/studio/recovery';
import {
  addPage, clampPageIndex, duplicatePage, movePage, removePage, variantPage,
} from '../lib/studio/pages';

/**
 * NowOpen Design Studio: the full-screen editor.
 *
 * This page owns the open document: loading, history, saving, recovery and
 * imports. What is on screen lives in components/studio/editor. Everything on
 * the page stays a separate, editable object; nothing here flattens one.
 * See docs/design-studio-2 for the map and what is not built.
 */

/** In px: the site shrinks its rem, and a thumb does not shrink with it. */
const THUMB = '[&_header_a]:min-h-[40px] [&_header_a]:min-w-[40px] [&_header_button]:min-h-[40px] [&_header_button]:min-w-[40px] [&_[data-testid=pages-bar]>button]:min-h-[40px] [&_[data-testid=pages-bar]>button]:min-w-[40px] [&_[role=toolbar]_button]:min-h-[40px]';

const VERSION_EVERY_MS = 5 * 60_000;
const COALESCE_MS = 800;
const mac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);
const keysFor = (action: ShortcutAction) => { const b = SHORTCUTS.find((x) => x.action === action); return b ? keyLabel(b, mac) : ''; };

export default function StudioEditor() {
  const { id } = useParams();
  const [params] = useSearchParams();
  /** The fictional brand a Template Bank design was drawn for, swapped out by Remix for my business. */
  const demoBrandRef = useRef<string | null>(null);
  const { user } = useAuth();
  const navigate = useNavigate();

  const [doc, setDocState] = useState<DesignDocument | null>(null);

  /*
   * The same document, readable synchronously.
   *
   * Event handlers need the CURRENT document, and reading it from a state
   * updater is not allowed to have side effects — see lib/studio/history.ts
   * for what that cost. The ref is written in the same breath as the state,
   * so the two can never disagree.
   */
  const docRef = useRef<DesignDocument | null>(null);
  const setDoc = useCallback((next: DesignDocument | null) => {
    docRef.current = next;
    setDocState(next);
  }, []);
  const [projectId, setProjectIdState] = useState<string | null>(id ?? null);
  /*
   * Also a ref, so the loader can recognise the id THIS component just saved
   * under and not refetch a document it is already holding.
   */
  const projectIdRef = useRef<string | null>(id ?? null);
  const setProjectId = useCallback((next: string | null) => {
    projectIdRef.current = next;
    setProjectIdState(next);
  }, []);
  const versionRef = useRef(1);
  const [loading, setLoading] = useState(true);
  const [problem, setProblem] = useState<string | null>(null);
  /*
   * What is selected: things that draw, never groups, so one list serves the
   * canvas, the layers and the inspector. `scope` is the group being worked
   * inside. `units` says the same selection as whole things.
   */
  const [chosen, setChosen] = useState<{ ids: string[]; scope: string | null }>({ ids: [], scope: null });
  const select = useCallback((ids: string[], scope: string | null = null) => { setChosen({ ids, scope }); setEditing(null); }, []);
  const { flags } = useFeatureFlags();
  const [prefs, setPrefs] = useDesignPrefs();
  const screen = useScreen();
  const [tool, setTool] = useState<CanvasTool>('select');
  const [ink, setInk] = useState({ colour: '#111827', width: 0.006 });
  const [editingId, setEditing] = useState<string | null>(null);
  const [croppingId, setCropping] = useState<string | null>(null);
  const [zoom, setZoom] = useState<Zoom>('fit');
  const [scale, setScale] = useState(1);
  const [sheet, setSheet] = useState<'panel' | 'edit' | 'layers' | null>(null);
  const [focus, setFocus] = useState(false);
  const [preview, setPreview] = useState(false);
  const [dialog, setDialog] = useState<'export' | 'size' | 'versions' | 'piece' | null>(null);
  const [menuAt, setMenuAt] = useState<{ x: number; y: number } | null>(null);
  const [menuFor, setMenuFor] = useState<'selection' | 'more'>('selection');
  const setMenu = useCallback((at: { x: number; y: number }) => { setMenuFor('selection'); setMenuAt(at); }, []);
  const closeMenu = useCallback(() => setMenuAt(null), []);
  const [renaming, setRenaming] = useState<string | null>(null);
  const [saveState, setSaveState] = useState<SaveState>('idle');

  /*
   * Undo history. Snapshots, because a document this size is cheap to copy
   * and an operation log would need an inverse for every future operation.
   *
   * The history itself is a ref — rewriting it must not cause a render in the
   * middle of a drag — and `steps` mirrors only how deep it is, because the
   * buttons have to know whether there is anything to go back to. An undo
   * button that is always enabled and sometimes does nothing is the kind of
   * dead control this editor is not allowed to have.
   */
  const history = useRef<Steps<DesignDocument>>(emptyHistory());
  const [steps, setSteps] = useState({ back: 0, forward: 0 });
  const remember = useCallback((next: Steps<DesignDocument>) => {
    history.current = next;
    setSteps({ back: next.past.length, forward: next.future.length });
  }, []);

  useEffect(() => { applySeo({ title: 'NowOpen Studio', description: 'Create and edit your designs.' }); }, []);

  /* ── crash recovery (Create 2.0) ─────────────────────────────────────── */

  /*
   * A copy of the design in this browser, so a refresh or a crashed tab does
   * not cost unsaved work — including a NEW design, which autosave never
   * writes. Offered on open, never applied silently. See lib/studio/recovery.ts.
   */
  const recoveryKeyRef = useRef<string | null>(null);
  const [recovery, setRecovery] = useState<RecoveryCopy | null>(null);
  const offerRecovery = useCallback((key: string, loaded: DesignDocument, loadedUpdatedAt: number | null) => {
    recoveryKeyRef.current = key;
    const copy = readRecovery(key);
    if (shouldOffer(copy, loaded, loadedUpdatedAt)) setRecovery(copy);
    else { setRecovery(null); clearRecovery(key); }
  }, []);

  /* ── opening ─────────────────────────────────────────────────────────── */

  useEffect(() => {
    let cancelled = false;
    const open = async () => {
      setLoading(true);
      setProblem(null);

      /*
       * The id this component navigated to after its own first save. The
       * document is already in hand, so refetching it would only throw away
       * the selection and flash a spinner.
       */
      if (id && id === projectIdRef.current && docRef.current) {
        setLoading(false);
        return;
      }

      if (id) {
        const { data, error } = await supabase
          .from('design_projects').select('id, kind, document, version, title, updated_at').eq('id', id).maybeSingle();
        if (cancelled) return;
        if (error) { setProblem(`Could not open that project: ${error.message}`); setLoading(false); return; }
        if (!data) { setProblem('That project does not exist, or it is not yours.'); setLoading(false); return; }
        /*
         * Only a design row holds a design document. Another editor's row is
         * sent to that editor, or refused — never read here, because the next
         * autosave would write a design document over it.
         */
        const decision = decideOpen('design', (data as { kind?: unknown }).kind, id);
        if (decision.action === 'redirect') { navigate(decision.path, { replace: true }); return; }
        if (decision.action === 'refuse') { setProblem(decision.reason); setLoading(false); return; }
        const read = readDocument((data as { document: unknown }).document);
        if (!read.ok) { setProblem(read.reason); setLoading(false); return; }
        setDoc(read.doc);
        setProjectId((data as { id: string }).id);
        versionRef.current = (data as { version: number }).version;
        offerRecovery(recoveryKey(id, null), read.doc, Date.parse((data as { updated_at?: string }).updated_at ?? '') || null);
        setLoading(false);
        return;
      }

      /*
       * A new project. `?template=` opens one of the catalogue designs as a
       * real editable document — the join that means none of the 47 layouts
       * had to be re-authored for this editor.
       */
      /*
       * A Template Bank design (`?bank=`): one of the founder's Claude Design
       * boards, opened as drawn. Its words and plain boxes are editable; the
       * rest is one locked artwork layer underneath. See lib/create/templateBank.ts.
       */
      const bank = params.get('bank');
      if (bank) {
        const { openBankDesign } = await import('../lib/create/templateBankOpen');
        const opened = await openBankDesign(bank);
        if (cancelled) return;
        if (!opened.ok) { setProblem(opened.reason); setLoading(false); return; }
        demoBrandRef.current = opened.design.brand || null;
        setDoc(opened.doc);
        offerRecovery(recoveryKey(null, `bank:${bank}`), opened.doc, null);
        setLoading(false);
        return;
      }

      const key = params.get('template');
      /*
       * Looks in the bundle first and only then at the published uploads,
       * so the 66 code layouts still cost no round trip and a template a
       * creative manager published opens too.
       */
      const template = key ? await templateByKeyAnywhere(key) : null;

      /*
       * The canvas: the one asked for, else the one this design belongs on,
       * else a square.
       *
       * The Create page sends `w`/`h` because its customiser already resolved
       * the format. A bare link does not — and it was landing every template
       * on 1080x1080 regardless, so a business card opened square and a 4:5
       * poster opened square. The deliverable has carried a format all along;
       * reading it here is what makes that column load-bearing on every path
       * rather than only the one the gallery happens to use.
       */
      const canvas = template ? DESIGN_FORMATS.find((f) => f.key === formatForTemplate(template)) : undefined;
      const width = Number(params.get('w')) || canvas?.w || 1080;
      const height = Number(params.get('h')) || canvas?.h || 1080;

      /*
       * `text` carries the words the person typed in quotes on the Create
       * screen. They are used EXACTLY as written — the product's rule is that
       * it never invents a business fact, and a headline the owner typed is a
       * fact. Everything else stays placeholder copy they can replace.
       */
      const headline = params.get('text');
      const copy = template ? { ...sampleFor(template), ...(headline ? { headline } : {}) } : null;

      /*
       * The style and brand colour the design was customised with.
       *
       * Without these, pressing "Open in Studio" after choosing Luxury and a
       * green brand colour arrived on an indigo default — the editor threw
       * away two decisions the person had just made.
       */
      const styleKey = params.get('style') ?? undefined;
      const accent = safeColour(params.get('accent') ?? undefined) ?? '#4f46e5';

      /*
       * The look the customer made on the Create page (`?look=`). It is
       * validated and rebuilt for this template by lookFromParam, so a pasted
       * or hand-edited value can only ever select things that exist.
       */
      const chosenLook = template ? lookFromParam(template, params.get('look')) : {};

      const opened = template && copy
        ? documentFromTemplate(template, copy, { width, height, styleKey, accent, ...chosenLook })
        : blankDocument(width, height);

      /*
       * A photo-led layout opens WITH its photograph.
       *
       * The gallery previews these over a picture and the editor opened the
       * same template on flat colour — so the design you clicked was not the
       * design you got, and the first thing it needed was the very thing the
       * preview had already shown you. The picture is a licensed Pexels
       * placeholder behind placeholder copy; the owner replaces it with their
       * own from the Background panel, which is the point of that panel.
       */
      if (template?.photoLed && opened.pages[0]) {
        opened.pages[0].backgroundMedia = {
          assetId: previewPhotoFor(template.key),
          kind: 'image',
          fit: 'cover',
          /* Enough veil that the headline stays readable on any photograph. */
          dim: 0.35,
        };
      }

      setDoc(opened);
      offerRecovery(recoveryKey(null, key ? `template:${key}` : `blank:${width}x${height}`), opened, null);
      setLoading(false);
    };
    void open();
    return () => { cancelled = true; };
  }, [id, params]);

  /* ── editing ─────────────────────────────────────────────────────────── */

  /*
   * Which page is being edited.
   *
   * Held in a ref as well as state because the mutation helpers read it
   * synchronously from event handlers, the same reason the document is —
   * see lib/studio/history.ts for what reading it out of a state updater
   * cost the first time.
   */
  const [pageIndex, setPageIndexState] = useState(0);
  const pageIndexRef = useRef(0);
  const setPageIndex = useCallback((i: number) => {
    pageIndexRef.current = i;
    setPageIndexState(i);
    setChosen({ ids: [], scope: null });
    setEditing(null); setCropping(null);
  }, []);

  /*
   * Clamped DURING the render, not after it.
   *
   * Undo can restore a document with fewer pages than the screen is showing.
   * Correcting that in an effect still lets one render happen with an index
   * past the end, and that render has no page — so the editor flashes
   * "Nothing to edit" on a document that is perfectly fine. Measured on
   * 2026-10-14 by undoing across a page insertion.
   */
  const safePageIndex = clampPageIndex(doc, pageIndex);
  const page: DesignPage | null = doc?.pages[safePageIndex] ?? null;

  /* Undo can take away what was selected, so only what is still there counts. */
  const { selectedIds, scope, units } = useMemo(() => {
    const there = new Set(page?.objects.map((o) => o.id));
    const ids = chosen.ids.filter((i) => there.has(i));
    return { selectedIds: ids, scope: chosen.scope && there.has(chosen.scope) ? chosen.scope : null, units: page ? unitsOf(page, ids) : [] };
  }, [chosen, page]);
  const selectedId = selectedIds.length === 1 ? selectedIds[0] : null;
  const scopeRef = useRef(scope);
  scopeRef.current = scope;

  /* Put the state and the ref back in step once the render has settled. */
  useEffect(() => {
    const safe = clampPageIndex(doc, pageIndexRef.current);
    if (safe !== pageIndexRef.current) setPageIndex(safe);
  }, [doc, setPageIndex]);

  /** A live change during a drag. Not a history entry — see commit(). */
  const setPage = useCallback((next: DesignPage) => {
    const d = docRef.current;
    if (!d) return;
    setDoc({ ...d, pages: d.pages.map((pg, i) => (i === pageIndexRef.current ? next : pg)) });
    setSaveState('unsaved');
  }, [setDoc]);

  /**
   * Close the current gesture.
   *
   * The snapshot was already taken when the gesture STARTED — taking it here
   * would record the document the drag just produced, and undo would appear
   * to do nothing.
   */
  const commit = useCallback(() => {
    const d = docRef.current;
    const pg = d?.pages[pageIndexRef.current];
    /* A member moved by hand moves its group's edges with it. */
    if (pg) { const settled = syncGroups(pg); if (settled !== pg) setPage(settled); }
    setSaveState('unsaved');
  }, [setPage]);

  /** Take the snapshot BEFORE a change, so undo returns to what preceded it. */
  const lastEdit = useRef<{ el: Element | null; at: number }>({ el: null, at: 0 });
  const snapshot = useCallback(() => {
    const d = docRef.current;
    if (d) remember(record(history.current, d));
    lastEdit.current = { el: null, at: 0 };
  }, [remember]);
  const beginGesture = snapshot;

  const undo = useCallback(() => {
    const d = docRef.current;
    if (!d) return;
    const step = undoStep(history.current, d);
    if (!step) return;
    remember(step.history);
    lastEdit.current = { el: null, at: 0 };
    setDoc(step.present);
    setSaveState('unsaved');
  }, [remember, setDoc]);

  const redo = useCallback(() => {
    const d = docRef.current;
    if (!d) return;
    const step = redoStep(history.current, d);
    if (!step) return;
    remember(step.history);
    lastEdit.current = { el: null, at: 0 };
    setDoc(step.present);
    setSaveState('unsaved');
  }, [remember, setDoc]);

  /** Remix for my business, across every page, as one undo step. */
  const remixWithBrand = useCallback((brand: RemixBrand): RemixReport => {
    const d = docRef.current;
    if (!d) return { filled: [], skipped: [] };
    void keepVersion(projectIdRef.current ?? recoveryKeyRef.current ?? 'new', d, 'Before filling in your business').catch(() => undefined);
    const plan = remixDesign(d.pages, brand, { demoBrand: demoBrandRef.current, accent: d.accent });
    const pages = d.pages.map((pg, i) => {
      const edits = plan.pages[i];
      const ops: PatchOp[] = [
        ...edits.setText.map((e) => ({ op: 'setText' as const, id: e.id, text: e.text })),
        ...edits.setColour.map((e) => ({ op: 'setColour' as const, id: e.id, colour: e.colour })),
      ];
      if (!ops.length) return pg;
      const next = applyPatch(pg, ops).page;
      /* A layer named after its old words is renamed with them, so the Layers list matches the canvas. */
      const renamed = new Map(edits.setText.map((e) => [e.id, e.text.split('\n')[0].slice(0, 40)]));
      return {
        ...next,
        objects: next.objects.map((o) => {
          const before = pg.objects.find((x) => x.id === o.id);
          const name = renamed.get(o.id);
          return name && before && before.type === 'text' && before.name && (before.text ?? '').startsWith(before.name) ? { ...o, name } : o;
        }),
      };
    });
    if (pages.some((pg, i) => pg !== d.pages[i])) {
      keepBefore('filling in your business');
      snapshot();
      setDoc({ ...d, pages });
      setSaveState('unsaved');
    }
    return plan;
  }, [snapshot, setDoc]);

  const mutate = useCallback((change: (p: DesignPage) => DesignPage) => {
    const d = docRef.current;
    if (!d) return;
    const current = d.pages[pageIndexRef.current];
    if (!current) return;
    const nextPage = change(current);
    /*
     * Nothing changed, so there is no edit and — the part that matters — no
     * history entry. Recording one would hand the user an undo that restores
     * an identical document and appears broken. Every change function in
     * lib/studio returns the SAME page object when it does nothing, which is
     * what makes this check possible.
     */
    if (nextPage === current) return;
    /*
     * Groups are brought back in step after every change: bounds recomputed,
     * groups left with one member dissolved, orphaned children freed. Doing
     * it here means no individual operation has to remember groups exist.
     */
    const settled = syncGroups(nextPage);
    /*
     * Dragging a slider or typing in a box is one change, however many events
     * it takes. The first records what was there; the rest join it.
     */
    const el = document.activeElement;
    const live = el instanceof HTMLTextAreaElement || (el instanceof HTMLInputElement && ['range', 'color', 'text'].includes(el.type)) ? el : null;
    const now = Date.now();
    const joins = !!live && lastEdit.current.el === live && now - lastEdit.current.at < COALESCE_MS;
    if (!joins) snapshot();
    lastEdit.current = { el: live, at: now };
    setDoc({ ...d, pages: d.pages.map((pg, i) => (i === pageIndexRef.current ? settled : pg)) });
    setSaveState('unsaved');
  }, [snapshot, setDoc]);

  /*
   * Everything that adds something comes through here: in front, inside the
   * group being worked on, selected, and never exactly on top of its twin.
   */
  const insert = useCallback((objects: DesignObject[] | null, at?: { x: number; y: number }) => {
    if (!objects?.length) return;
    let ids: string[] = [];
    let into: string | null = null;
    mutate((p) => {
      into = p.objects.some((o) => o.id === scopeRef.current) ? scopeRef.current : null;
      const box = outerBounds({ ...p, objects }, objects.filter((o) => o.type !== 'group').map((o) => o.id));
      let by = at && box ? { x: at.x - (box.x + box.w / 2), y: at.y - (box.y + box.h / 2) } : { x: 0, y: 0 };
      if (!at && box) {
        const taken = (d: number) => p.objects.some((o) => Math.abs(o.x - objects[0].x - d) < 0.002 && Math.abs(o.y - objects[0].y - d) < 0.002);
        let d = 0;
        while (d < 0.3 && taken(d)) d += 0.03;
        by = { x: d, y: d };
      }
      const placed = placeCopies(p, objects, by, into);
      ids = placed.ids;
      return placed.page;
    });
    select(ids, into);
    setTool('select');
    setSheet(null);
  }, [mutate, select]);

  const addIcon = (name: string, elements: IconElement[]) => {
    if (!page) return;
    const w = 0.18;
    const h = Math.min(0.9, w * (page.width / page.height));
    insert([{
      id: objectId('i'), type: 'icon', name: iconLabel(name), icon: name, elements, x: (1 - w) / 2, y: (1 - h) / 2, w, h,
      rotation: 0, opacity: 1, visible: true, locked: false, z: 1, colour: doc?.accent ?? '#111827', strokeWidth: 2,
    } as IconObject]);
  };

  const onDropItem = (data: string, at: { x: number; y: number }, over: string | null) => {
    const objects = readItems(data);
    const [first] = objects;
    if (over && objects.length === 1 && first.type === 'image') { mutate((p) => withObject(p, over, (o) => replacePicture(o as ImageObject, first.assetId))); return; }
    insert(objects, at);
  };

  const onFrame = (shape: MaskShape) => {
    const o = page?.objects.find((x) => x.id === selectedId);
    if (o?.type === 'image') { mutate((p) => withObject(p, o.id, (x) => ({ ...x, mask: { shape } } as DesignObject))); return; }
    const w = 0.5;
    chooseImage(null);
    framing.current = { mask: { shape }, w, h: Math.min(0.9, w * ((page?.width ?? 1) / (page?.height ?? 1))), x: 0.25, y: 0.25 };
  };

  /** A line drawn by hand: an editable shape, or the outline of a mask. */
  const onDrawn = (points: [number, number][], kind: CanvasTool) => {
    if (!page) return;
    if (kind === 'mask') {
      const o = page.objects.find((x) => x.id === selectedId);
      setTool('select');
      if (o?.type !== 'image') { toast('Pick a picture first, then draw round the part to keep.'); return; }
      const local = points.map(([x, y]): [number, number] => [((x - o.x) / o.w) * 100, ((y - o.y) / o.h) * 100])
        .map(([x, y]): [number, number] => [o.flipX ? 100 - x : x, o.flipY ? 100 - y : y]);
      const d = pathData(smoothPath(simplify(local, 0.6), true));
      mutate((p) => withObject(p, o.id, (x) => ({ ...x, mask: { shape: 'custom', d } } as DesignObject)));
      return;
    }
    const path = smoothPath(simplify(points.map(([x, y]) => [x * page.width, y * page.height]), page.width / 1000), false);
    const made = vectorFrom([{ path, part: { stroke: ink.colour, strokeWidth: ink.width * page.width } }], page, 'Drawing');
    if (!made) return;
    mutate((p) => placeCopies(p, [made], { x: 0, y: 0 }).page);
  };

  /* ── commands: one table for keys, menus and buttons ─────────────────── */

  const clipboard = useRef<{ objects: DesignObject[]; pasted: number }>({ objects: [], pasted: 0 });
  const [hasCopy, setHasCopy] = useState(false);
  const [copiedStyle, setCopiedStyle] = useState<CopiedStyle | null>(null);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);

  const commands = useMemo<Commands>(() => {
    const p = page;
    const objects = p ? units.map((u) => p.objects.find((o) => o.id === u)).filter((o): o is DesignObject => !!o) : [];
    const none = objects.length === 0;
    const free = objects.filter((o) => !o.locked).map((o) => o.id);
    const leaves = p ? free.flatMap((u) => leavesOf(p, u)) : [];
    const one = objects.length === 1 ? objects[0] : null;
    const drawn = p?.objects.find((o) => o.id === selectedIds[0]);
    const sealed = !!p && (objects.some((o) => o.locked) || selectedIds.some((i) => ancestorsOf(p, i).some((g) => g.locked)));
    const copy = () => { if (!p || none) return; clipboard.current = { objects: takeCopy(p, units), pasted: 0 }; setHasCopy(true); };
    const drop = () => {
      if (!p) return;
      if (!free.length) { toast('That is locked. Unlock it first.'); return; }
      const gone = new Set(withDescendants(p, free).map((o) => o.id));
      mutate((q) => ({ ...q, objects: q.objects.filter((o) => !gone.has(o.id)) }));
      select([], scope);
    };
    const put = (list: DesignObject[], step: number) => {
      let ids: string[] = [];
      mutate((q) => { const r = placeCopies(q, list, { x: 0.03 * step, y: 0.03 * step }, scope); ids = r.ids; return r.page; });
      select(ids, scope);
    };
    const move = (how: LayerMove) => () => mutate((q) => {
      /* In an order that keeps several things in step with each other. */
      const order = [...units].sort((a, b) => (q.objects.find((o) => o.id === a)?.z ?? 0) - (q.objects.find((o) => o.id === b)?.z ?? 0));
      if (how === 'up' || how === 'bottom') order.reverse();
      return order.reduce((acc, u) => moveLayer(acc, u, how), q);
    });
    const stuck = (how: LayerMove) => none || (!!one && !!p && !canMove(p, one.id, how));
    const groups = objects.filter((o) => o.type === 'group');
    const splits = one?.type === 'vector' && readParts(one.parts).length > 1;
    const all: Record<CommandKey, Command> = {
      undo: { label: 'Undo', run: undo, disabled: steps.back === 0 },
      redo: { label: 'Redo', run: redo, disabled: steps.forward === 0 },
      cut: { label: 'Cut', disabled: none || !free.length, run: () => { copy(); drop(); } },
      copy: { label: 'Copy', disabled: none, run: copy },
      paste: { label: 'Paste', disabled: !hasCopy, run: () => { clipboard.current.pasted += 1; put(clipboard.current.objects, clipboard.current.pasted); } },
      pasteInPlace: { label: 'Paste in place', disabled: !hasCopy, run: () => put(clipboard.current.objects, 0) },
      duplicate: { label: 'Duplicate', disabled: none, run: () => { if (p) put(takeCopy(p, units), 1); } },
      delete: { label: 'Delete', disabled: none, danger: true, run: drop },
      selectAll: { label: 'Select all', disabled: !p?.objects.length, run: () => { if (p) select(inherited(p).objects.filter((o) => o.type !== 'group' && o.visible && !o.locked && (!scope || ancestorsOf(p, o.id).some((g) => g.id === scope))).map((o) => o.id), scope); } },
      group: { label: 'Group', disabled: objects.length < 2, run: () => mutate((q) => groupObjects(q, units)) },
      ungroup: { label: 'Ungroup', disabled: !groups.length || sealed, run: () => { mutate((q) => groups.reduce((acc, g) => ungroup(acc, g.id), q)); select(selectedIds, scope); } },
      enterGroup: { label: 'Go inside the group', disabled: one?.type !== 'group' && one?.type !== 'text', run: () => { if (one?.type === 'text') { if (!sealed) setEditing(one.id); } else if (one && p) select(leavesOf(p, one.id).slice(0, 1), one.id); } },
      forward: { label: 'Bring forward', disabled: stuck('up'), run: move('up') },
      backward: { label: 'Send backward', disabled: stuck('down'), run: move('down') },
      toFront: { label: 'Bring to front', disabled: stuck('top'), run: move('top') },
      toBack: { label: 'Send to back', disabled: stuck('bottom'), run: move('bottom') },
      flipX: { label: 'Flip across', disabled: !leaves.length || drawn?.type === 'text', run: () => mutate((q) => flipSelection(q, leaves, 'x')) },
      flipY: { label: 'Flip down', disabled: !leaves.length || drawn?.type === 'text', run: () => mutate((q) => flipSelection(q, leaves, 'y')) },
      toggleLock: { label: sealed ? 'Unlock' : 'Lock', disabled: none, run: () => mutate((q) => {
        const targets = sealed ? [...new Set([...units, ...selectedIds.flatMap((i) => ancestorsOf(q, i).map((g) => g.id))])] : units;
        return targets.reduce((acc, u) => setLocked(acc, u, !sealed), q);
      }) },
      toggleHide: { label: one?.visible === false ? 'Show' : 'Hide', disabled: none, run: () => mutate((q) => { const on = objects.some((o) => !o.visible); return units.reduce((acc, u) => setVisible(acc, u, on), q); }) },
      copyStyle: { label: 'Copy style', disabled: !drawn || selectedIds.length !== 1, run: () => { if (drawn) { setCopiedStyle(copyStyle(drawn as unknown as { type: string } & Record<string, unknown>)); toast.success('Style copied. Select something and paste it.'); } } },
      pasteStyle: { label: 'Paste style', disabled: !copiedStyle || none || sealed, run: () => mutate((q) => {
        if (!copiedStyle) return q;
        const next = q.objects.map((o) => (selectedIds.includes(o.id) ? pasteStyle(o, copiedStyle) : o));
        return next.some((o, i) => o !== q.objects[i]) ? { ...q, objects: next } : q;
      }) },
      rename: { label: 'Rename', disabled: !one, run: () => { if (one) { setPrefs({ layers: true, inspector: true }); if (screen === 'phone') setSheet('layers'); setRenaming(one.id); } } },
      breakApart: { label: 'Break apart', disabled: !splits || sealed, run: () => {
        if (!one) return;
        let ids: string[] = [];
        mutate((q) => { const r = breakApart(q, one.id); ids = r.ids; return asBlock(r.page); });
        select(ids, scope);
      } },
      savePiece: { label: 'Save to reuse', disabled: none, run: () => setDialog('piece') },
    };
    for (const k of COMMAND_KEYS) all[k].keys = keysFor(k as ShortcutAction) || undefined;
    return all;
  }, [page, units, selectedIds, scope, steps, hasCopy, copiedStyle, screen, mutate, select, undo, redo, setPrefs]);

  const savePieceAs = (name: string) => {
    const piece = page && pieceFrom(page, units);
    setDialog(null);
    if (!piece) return;
    savePiece({ name, ...piece }).then(() => toast.success('Saved. Find it under Elements, Saved pieces.'), () => toast.error('This browser would not store that piece.'));
  };

  const zoomBy = (direction: 1 | -1) => setZoom(Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, scale * (direction > 0 ? 1.25 : 0.8))));
  const enterFocus = (on: boolean) => {
    setFocus(on); setSheet(null);
    if (on) void document.documentElement.requestFullscreen?.().catch(() => undefined);
    else if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined);
  };
  useEffect(() => {
    const left = () => { if (!document.fullscreenElement) setFocus(false); };
    document.addEventListener('fullscreenchange', left);
    return () => document.removeEventListener('fullscreenchange', left);
  }, []);

  /*
   * Every shortcut comes from lib/studio/shortcuts.ts, the same table the
   * help sheet (press ?) reads, so the two cannot disagree.
   */
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (dialog || preview || menuAt || e.defaultPrevented) return;
      const el = e.target as HTMLElement;
      const typing = isTypingTarget(el);
      const action = actionFor(e);
      if (action === 'save' && user) { e.preventDefault(); void save(); return; }
      if (typing && action !== 'deselect') return;
      /* A button that has focus keeps its own Enter. */
      if (e.key === 'Enter' && /^(BUTTON|A|INPUT)$/.test(el.tagName)) return;
      if (action) {
        if (['copy', 'cut'].includes(action) && !units.length) return;
        e.preventDefault();
        switch (action) {
          case 'help': setShortcutsOpen((v) => !v); return;
          case 'preview': setPreview(true); return;
          case 'focus': enterFocus(!focus); return;
          case 'zoomIn': zoomBy(1); return;
          case 'zoomOut': zoomBy(-1); return;
          case 'zoomFit': setZoom('fit'); return;
          case 'save': return;
          case 'deselect':
            /* One step back at a time: the field, the tool, the crop, the group, then the selection. */
            if (typing) { el.blur?.(); return; }
            if (shortcutsOpen) setShortcutsOpen(false);
            else if (tool !== 'select') setTool('select');
            else if (croppingId) setCropping(null);
            else if (scope && page) select(leavesOf(page, scope), null);
            else select([]);
            return;
          default: if (!commands[action].disabled) commands[action].run(); return;
        }
      }
      /* Arrow keys on a slider move the slider. */
      if (!selectedIds.length || el.tagName === 'INPUT' || el.getAttribute?.('role') === 'separator' || el.getAttribute?.('role') === 'tab') return;
      const by = e.shiftKey ? 10 : 1;
      const moves: Record<string, [number, number]> = { ArrowLeft: [-by, 0], ArrowRight: [by, 0], ArrowUp: [0, -by], ArrowDown: [0, by] };
      const d = moves[e.key];
      if (!d || !page) return;
      e.preventDefault();
      const loose = inherited(page).objects.filter((o) => selectedIds.includes(o.id) && !o.locked).map((o) => o.id);
      mutate((p) => moveSelection(p, loose, d[0] / p.width, d[1] / p.height));
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  /*
   * Words that no longer fit their box get a taller one. Measured after the
   * page has drawn, only when words were just changed, and never as an undo
   * step of its own.
   */
  const stageRef = useRef<HTMLElement | null>(null);
  const typed = useRef(false);
  useEffect(() => {
    if (!typed.current || !page) return;
    typed.current = false;
    const canvas = stageRef.current?.querySelector('[data-testid="design-canvas"]');
    const taller = new Map<string, number>();
    for (const o of page.objects) {
      if (o.type !== 'text' || o.curve || !selectedIds.includes(o.id)) continue;
      const el = editingId === o.id ? canvas?.querySelector('[data-testid="canvas-text-editor"]') : canvas?.querySelector(`[data-object-id="${o.id}"]`);
      if (el && el.clientHeight > 0 && el.scrollHeight > el.clientHeight + 1) taller.set(o.id, Math.min(3, (o.h * el.scrollHeight) / el.clientHeight));
    }
    if (taller.size) setPage(syncGroups({ ...page, objects: page.objects.map((o) => (taller.has(o.id) ? { ...o, h: taller.get(o.id)! } : o)) }));
  }, [page, selectedIds, editingId, setPage]);

  /* ── page background ─────────────────────────────────────────────────── */

  const backgroundInput = useRef<HTMLInputElement | null>(null);
  const [bgBusy, setBgBusy] = useState(false);

  const setBackgroundMedia = (media: { assetId: string; kind: 'image' | 'video' } | null) => {
    mutate((pg) => (media
      ? { ...pg, backgroundMedia: { ...media, fit: 'cover' as const, dim: pg.backgroundMedia?.dim ?? 0 } }
      : { ...pg, backgroundMedia: undefined }));
  };

  /** A pasted address. Refused unless it is fetchable and says what it is. */
  const applyBackgroundUrl = (typedUrl: string): boolean => {
    const url = typedUrl.trim();
    if (!isUsableUrl(url)) {
      toast.error('That address cannot be loaded. Use an http or https link to an image or video file.');
      return false;
    }
    const kind = kindOfUrl(url);
    if (!kind) {
      toast.error('That link does not say whether it is an image or a video. Use one ending in .jpg, .png, .webp or .mp4.');
      return false;
    }
    setBackgroundMedia({ assetId: url, kind });
    return true;
  };

  const onBackgroundChosen = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!user) { toast.error('Sign in to upload a background.'); return; }
    const check = checkImageFile(file);
    if (!check.ok) { toast.error(check.reason); return; }
    setBgBusy(true);
    try {
      const compressed = await compressImage(file);
      const path = assetPath(user.id, compressed.type || file.type);
      const { error } = await supabase.storage.from(STUDIO_BUCKET)
        .upload(path, compressed, { cacheControl: '3600', upsert: false });
      if (error) throw new Error(error.message);
      setBackgroundMedia({ assetId: path, kind: 'image' });
    } catch (err) {
      toast.error(err instanceof Error ? `Could not set that background: ${err.message}` : 'Could not set that background.');
    } finally {
      setBgBusy(false);
    }
  };

  /* ── recreate from a reference ───────────────────────────────────────── */

  const referenceInput = useRef<HTMLInputElement | null>(null);
  const [recreating, setRecreating] = useState(false);

  /**
   * Turn a picture of a design into an editable one.
   *
   * The analysis is deterministic and runs in this browser: proportions,
   * background, palette and the areas where the picture is busy. It does NOT
   * read the words — see lib/studio/reference.ts. The reference is kept as a
   * locked bottom layer so the rebuild can be aligned against it.
   */
  const onReferenceChosen = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!user) { toast.error('Sign in to recreate a design from a reference.'); return; }

    const check = checkImageFile(file);
    if (!check.ok) { toast.error(check.reason); return; }

    setRecreating(true);
    try {
      const compressed = await compressImage(file);

      /* Decode to pixels so the analysis has something to measure. */
      const bitmap = await createImageBitmap(compressed);
      const scratch = document.createElement('canvas');
      scratch.width = bitmap.width;
      scratch.height = bitmap.height;
      const ctx = scratch.getContext('2d', { willReadFrequently: true });
      if (!ctx) throw new Error('This browser would not let the picture be read.');
      ctx.drawImage(bitmap, 0, 0);
      const pixels = ctx.getImageData(0, 0, scratch.width, scratch.height);
      bitmap.close?.();

      const plan = planReconstruction(pixels);

      const path = assetPath(user.id, compressed.type || file.type);
      const { error } = await supabase.storage.from(STUDIO_BUCKET)
        .upload(path, compressed, { cacheControl: '3600', upsert: false });
      if (error) throw new Error(error.message);

      const title = file.name.replace(/\.[^.]+$/, '').slice(0, 40) || 'Recreated design';
      const rebuilt = documentFromReference(plan, path, title);

      snapshot();
      setDoc(rebuilt);
      select([]);
      setPageIndex(0);
      /*
       * A recreation is a NEW design. Keeping the old project id would make
       * the next save overwrite the design the user was working on with a
       * different one.
       */
      startFresh();
      setSaveState('unsaved');

      toast.success(
        plan.regions.length > 0
          ? `Rebuilt with ${plan.regions.length} editable text ${plan.regions.length === 1 ? 'area' : 'areas'}. The words were not read from the picture — type them in.`
          : 'Rebuilt with the reference, its size and its colours. No clear text areas were found, so add text where you need it.',
      );
    } catch (err) {
      toast.error(err instanceof Error ? `Could not use that reference: ${err.message}` : 'Could not use that reference.');
    } finally {
      setRecreating(false);
    }
  };

  /* ── page size ───────────────────────────────────────────────────────── */

  const applySize = (width: number, height: number, mode: RefitMode) => {
    const size = clampPageSize(width, height);
    keepBefore('changing the page size');
    /* A small adjustment never needs the distortion question asked. */
    mutate((pg) => refitPage(pg, size.width, size.height, shapeChangesMuch(pg, size.width, size.height) ? mode : 'stretch'));
    setDialog(null);
  };

  /*
   * An imported file is a new design. It must not save over the one that was
   * open, nor leave its safety copy under that one's name.
   */
  const startFresh = () => {
    setProjectId(null);
    recoveryKeyRef.current = recoveryKey(null, `import:${Date.now()}`);
  };

  /* ── pages ───────────────────────────────────────────────────────────── */

  /**
   * A change to the SHAPE of the document rather than to one page.
   *
   * Separate from `mutate` because these alter the page array itself, and
   * because each one decides where the user should be left afterwards —
   * adding a page should show it, deleting one should not leave the editor
   * pointing past the end.
   */
  const mutateDoc = useCallback((change: (d: DesignDocument) => DesignDocument, land: (d: DesignDocument) => number) => {
    const d = docRef.current;
    if (!d) return;
    const next = change(d);
    if (next === d) return;
    snapshot();
    setDoc(next);
    setPageIndex(clampPageIndex(next, land(next)));
    setSaveState('unsaved');
  }, [snapshot, setDoc, setPageIndex]);

  /*
   * "Make a Story version" — a new page beside this one, not a change to it.
   *
   * Through `mutateDoc` like the other page actions, so it takes one history
   * entry and lands the user on the page they just asked for.
   */
  const runVariant = (v: PromptVariant) => mutateDoc(
    (d) => variantPage(d, pageIndexRef.current, v.width, v.height, v.label),
    () => pageIndexRef.current + 1,
  );

  const onAddPage = () => mutateDoc((d) => addPage(d, pageIndexRef.current), () => pageIndexRef.current + 1);
  const onDuplicatePage = () => mutateDoc((d) => duplicatePage(d, pageIndexRef.current), () => pageIndexRef.current + 1);
  const onRemovePage = () => mutateDoc((d) => removePage(d, pageIndexRef.current), () => pageIndexRef.current - 1);
  const onMovePage = (to: number) => mutateDoc((d) => movePage(d, pageIndexRef.current, to), () => to);

  /* ── importing a design ──────────────────────────────────────────────── */

  const importInput = useRef<HTMLInputElement | null>(null);
  const [importing, setImporting] = useState(false);

  /**
   * Bring an SVG in as editable objects.
   *
   * What arrives editable and what stays as artwork is decided in
   * lib/studio/importSvg.ts, and the result SAYS which is which — "imported
   * successfully" tells somebody nothing about whether they can retype their
   * own logo.
   */
  /**
   * Bring a PowerPoint deck in as editable pages.
   *
   * The archive is read and the slides parsed in this browser — see
   * lib/studio/zip.ts and lib/studio/importPptx.ts. Nothing is uploaded
   * except the pictures the slides actually use, and the deck REPLACES the
   * open design, because a deck is a document of its own rather than
   * something to drop onto the current page.
   */
  const importDeck = async (file: File) => {
    if (!user) { toast.error('Sign in to import a PowerPoint deck.'); return; }

    const archive = await readZip(new Uint8Array(await file.arrayBuffer()), WANTED_PART);
    if ('error' in archive) { toast.error(archive.error); return; }

    const xml = new Map<string, string>();
    for (const [part, data] of archive) {
      if (part.endsWith('.xml') || part.endsWith('.rels')) xml.set(part, asText(data));
    }

    const result = importPptx(xml, (t) => new DOMParser().parseFromString(t, 'application/xml'));
    if ('error' in result) { toast.error(result.error); return; }

    /*
     * Upload each picture once, however many slides use it. A part whose
     * format this app does not accept — PowerPoint still emits EMF and WMF —
     * is left out and counted by documentFromPptx, never kept as an image
     * object pointing at nothing.
     */
    const assets = new Map<string, string>();
    const byPart = new Map<string, string>();
    for (const page of result.pages) {
      for (const picture of page.pictures) {
        const already = byPart.get(picture.part);
        if (already) { assets.set(picture.objectId, already); continue; }

        const data = archive.get(picture.part);
        const type = imageTypeOf(picture.part);
        if (!data || !type) continue;

        try {
          const source = new File([data as BlobPart], picture.part.split('/').pop() ?? 'image', { type });
          const compressed = await compressImage(source);
          const check = checkImageFile(compressed);
          if (!check.ok) continue;

          const path = assetPath(user.id, compressed.type || type);
          const { error } = await supabase.storage.from(STUDIO_BUCKET)
            .upload(path, compressed, { cacheControl: '3600', upsert: false });
          if (error) continue;

          byPart.set(picture.part, path);
          assets.set(picture.objectId, path);
        } catch {
          /* One picture failing must not cost the user the whole deck. */
        }
      }
    }

    const title = file.name.replace(/\.[^.]+$/, '').slice(0, 60) || 'Imported deck';
    const { doc: imported, droppedPictures } = documentFromPptx(result, assets, title);

    snapshot();
    setDoc(imported);
    select([]);
    setPageIndex(0);
    /* A deck is a NEW design; keeping the project id would overwrite the one
     * the user was working on with something else entirely. */
    startFresh();
    setSaveState('unsaved');

    const lost = droppedPictures > 0
      ? ` ${droppedPictures} ${droppedPictures === 1 ? 'picture was' : 'pictures were'} in a format that could not be brought over.`
      : '';
    toast.success(`${pptxSummary(result)}${lost}`);
  };

  /**
   * Open a PDF as a reference to draw over.
   *
   * Deliberately NOT called importing it as editable vectors — a PDF is a
   * page description and its layers are gone before the file exists. See
   * lib/studio/importPdf.ts. Each page goes through the same reconstruction
   * as a photographed design, and the toast says plainly what happened.
   */
  const importPdfFile = async (file: File) => {
    if (!user) { toast.error('Sign in to open a PDF in the Studio.'); return; }

    const raw = new Uint8Array(await file.arrayBuffer());

    /*
     * An EPS is PostScript — a program, which nothing here is going to run.
     * What it usually carries is a complete PDF alongside it; that is what
     * gets opened. See lib/studio/importEps.ts, including why a file without
     * one is refused rather than opened blank.
     */
    let data: ArrayBuffer;
    if (isPdfBytes(raw)) {
      data = raw.buffer as ArrayBuffer;
    } else {
      const inner = embeddedPdf(raw);
      if (!inner) { toast.error(NO_EMBEDDED_PDF); return; }
      data = inner.buffer as ArrayBuffer;
    }

    let rendered;
    try {
      rendered = await renderPdf(data);
    } catch (err) {
      toast.error(pdfFailure(err));
      return;
    }
    if (rendered.pages.length === 0) { toast.error('That PDF has no pages in it.'); return; }

    /*
     * ── TWO KINDS OF PDF, AND THEY ARE NOT THE SAME FILE ────────────────
     *
     * A born-digital PDF carries every string with its position, size and
     * font. A scan carries a photograph. The importer used to render BOTH
     * to pixels and then guess at the words from blocks of contrast — which
     * is the only option for a photograph and indefensible for a document,
     * because it throws away perfect data and replaces it with an
     * approximation of itself.
     *
     * The choice is made per PAGE, not per file: a report with a scanned
     * signature page is both.
     */
    const faithful: { page: DesignPage }[] = [];
    const guessed: { plan: ReferencePlan; assetId: string }[] = [];
    let linesRead = 0;

    for (const [index, page] of rendered.pages.entries()) {
      const source = new File([page.blob], 'page.png', { type: 'image/png' });
      const compressed = await compressImage(source);
      const path = assetPath(user.id, compressed.type || 'image/png');
      const { error } = await supabase.storage.from(STUDIO_BUCKET)
        .upload(path, compressed, { cacheControl: '3600', upsert: false });
      if (error) throw new Error(error.message);

      if (pageHasText(page)) {
        linesRead += page.lines.length;
        faithful.push({ page: faithfulPage(page, path, `Page ${index + 1}`) });
      } else {
        guessed.push({ plan: planReconstruction(page.pixels), assetId: path });
      }
    }

    const title = file.name.replace(/\.[^.]+$/, '').slice(0, 60) || 'Imported PDF';
    snapshot();

    if (faithful.length) {
      /*
       * Any page whose words were read leads. The reconstructed pages are
       * appended after it so a mixed file still opens whole, rather than
       * silently dropping whichever kind came second.
       */
      const rest = guessed.length ? documentFromPdf(guessed, title).pages : [];
      setDoc({
        schemaVersion: SCHEMA_VERSION,
        title,
        pages: [...faithful.map((f) => f.page), ...rest],
      });
    } else {
      setDoc(documentFromPdf(guessed, title));
    }

    select([]);
    setPageIndex(0);
    startFresh();
    setSaveState('unsaved');

    toast.success(pdfSummary(
      faithful.length + guessed.length,
      rendered.pageCount,
      guessed.reduce((n, p) => n + p.plan.regions.length, 0),
      linesRead,
    ));
  };

  const onDesignChosen = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    const name = file.name.toLowerCase();
    if (name.endsWith('.pdf') || name.endsWith('.eps') || name.endsWith('.ai')) {
      setImporting(true);
      try {
        await importPdfFile(file);
      } catch (err) {
        toast.error(err instanceof Error ? `Could not open that file: ${err.message}` : 'Could not open that file.');
      } finally {
        setImporting(false);
      }
      return;
    }

    if (name.endsWith('.pptx')) {
      setImporting(true);
      try {
        await importDeck(file);
      } catch (err) {
        toast.error(err instanceof Error ? `Could not import that deck: ${err.message}` : 'Could not import that deck.');
      } finally {
        setImporting(false);
      }
      return;
    }

    if (!name.endsWith('.svg')) {
      toast.error('Import takes SVG, PowerPoint (.pptx), PDF, EPS and Illustrator files. A photograph of a design can be opened with "Recreate from a reference" instead.');
      return;
    }

    await importSvgFile(file);
  };

  const importSvgFile = async (file: File, at?: { x: number; y: number }) => {
    setImporting(true);
    try {
      const text = await file.text();
      const result = importSvg(text, (t) => new DOMParser().parseFromString(t, 'image/svg+xml'));
      if ('error' in result) { toast.error(result.error); return; }

      if (result.objects.length === 0) {
        toast.error('Nothing in that file could be brought in as editable shapes or words.');
        return;
      }
      insert(fitImport(result, page!), at);
      toast.success(importSummary(result));
    } catch (err) {
      toast.error(err instanceof Error ? `Could not import that file: ${err.message}` : 'Could not import that file.');
    } finally {
      setImporting(false);
    }
  };

  /* ── images ──────────────────────────────────────────── */

  const fileInput = useRef<HTMLInputElement | null>(null);
  const [uploading, setUploading] = useState(false);
  /** Set when the picker was opened to REPLACE a picture rather than add one. */
  const replacing = useRef<string | null>(null);

  const [uploads, setUploads] = useState(0);
  const framing = useRef<Partial<ImageObject> | undefined>(undefined);
  const chooseImage = (replaceId: string | null) => {
    framing.current = undefined;
    replacing.current = replaceId;
    fileInput.current?.click();
  };

  /**
   * The natural size, used only to place the picture without stretching it.
   *
   * A failure here is not a failure of the upload — placeImage copes with an
   * unknown size — so it returns zeros rather than throwing.
   */
  const measure = async (blob: Blob): Promise<{ width: number; height: number }> => {
    try {
      const bitmap = await createImageBitmap(blob);
      const size = { width: bitmap.width, height: bitmap.height };
      bitmap.close?.();
      return size;
    } catch {
      return { width: 0, height: 0 };
    }
  };

  /**
   * Put a picture in the design, however it arrived.
   *
   * One body for three doorways — the rail button, the replace button, and a
   * file dragged onto the canvas. They were going to diverge the moment the
   * third existed: the drop path needs a position and the picker path does
   * not, and that is the only difference between them.
   *
   * `replaceId` keeps an existing frame exactly where it is and swaps what
   * is inside it. `at` places a NEW picture under the pointer. They are
   * mutually exclusive by construction: you cannot replace a frame and also
   * choose where it goes.
   */
  const addImageFile = async (
    file: File,
    replaceId: string | null,
    at?: { x: number; y: number },
    extra: Partial<ImageObject> = {},
  ) => {
    /*
     * The bucket only accepts writes from a signed-in account, so saying this
     * here is the difference between an explanation and a failed upload.
     */
    if (!user) { toast.error('Sign in to put your own pictures in a design.'); return; }

    const check = checkImageFile(file);
    if (!check.ok) { toast.error(check.reason); return; }

    setUploading(true);
    try {
      const compressed = await compressImage(file);
      const natural = await measure(compressed);
      const path = assetPath(user.id, compressed.type || file.type);
      const { error } = await supabase.storage.from(STUDIO_BUCKET)
        .upload(path, compressed, { cacheControl: '3600', upsert: false });
      if (error) throw new Error(error.message);

      if (replaceId) {
        mutate((pg) => withObject(pg, replaceId, (ob) => replacePicture(ob as ImageObject, path)));
        toast.success('Picture replaced. Its frame, shape and effects are kept.');
        return;
      }

      insert([{
        id: objectId('i'), type: 'image', name: file.name.replace(/\.[^.]+$/, '').slice(0, 40) || 'Image',
        /* Dropped pictures land under the pointer; picked ones are centred. */
        ...(at ? placeDroppedImage(natural, page!, at) : placeImage(natural, page!)),
        rotation: 0, opacity: 1, visible: true, locked: false, z: 1, assetId: path, fit: 'cover', ...extra,
      } as ImageObject]);
      setUploads((n) => n + 1);
      toast.success('Picture added.');
    } catch (err) {
      toast.error(err instanceof Error ? `Could not add that picture: ${err.message}` : 'Could not add that picture.');
    } finally {
      setUploading(false);
    }
  };

  const onImageChosen = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    /* Cleared immediately, or choosing the same file twice fires nothing. */
    e.target.value = '';
    const replaceId = replacing.current;
    replacing.current = null;
    if (!file) return;
    const extra = framing.current;
    framing.current = undefined;
    await addImageFile(file, replaceId, undefined, extra);
  };

  /**
   * A picture dragged straight onto the design.
   *
   * Only the first is used. A multi-file drop onto a canvas has no obvious
   * meaning — five pictures stacked on one spot is not what anybody wanted —
   * and saying so is better than inventing a layout for them.
   */
  const onDropFiles = (files: File[], at: { x: number; y: number }, overImageId: string | null) => {
    const file = files[0];
    if (!file) return;
    if (file.type === 'image/svg+xml') { void importSvgFile(file, at); return; }
    if (files.length > 1) toast('Added the first picture. Drop them one at a time to place each.');
    void addImageFile(file, overImageId, overImageId ? undefined : at);
  };

  /* ── export ──────────────────────────────────────────────────────────── */

  /*
   * The pages drawn again off screen at their own size, by the same component
   * as the canvas, only while a file is made. A phone and a desktop then give
   * the same file, and handles can never be in it.
   */
  const exportNodes = useRef<(HTMLDivElement | null)[]>([]);
  const [capture, setCapture] = useState<{ pages: number[]; transparent: boolean } | null>(null);
  const [exporting, setExporting] = useState(false);
  const mountPages = async (pages: number[], transparent: boolean): Promise<HTMLDivElement[]> => {
    exportNodes.current = [];
    setCapture({ pages, transparent });
    /* Two frames to lay out; a hidden tab draws no frames, so a timer stands in. */
    await new Promise<void>((r) => { const t = setTimeout(r, 400); requestAnimationFrame(() => requestAnimationFrame(() => { clearTimeout(t); r(); })); });
    return exportNodes.current.filter((n): n is HTMLDivElement => !!n);
  };

  /*
   * Premium downloads (2026-12-20): a design that began from the Premium
   * library asks for its NOC price first; blank and Template Bank designs
   * download straight away. Paying once covers every later download.
   */
  const premium = usePremiumGate();
  const premiumKey = premiumKeyOf(doc);
  const paidExport = (run: () => Promise<void>) => premium.gate(premiumKey, doc?.title || 'this design', run);

  const exportAs = async (choice: ExportChoice) => {
    const d = docRef.current;
    if (!d || exporting) return;
    setExporting(true);
    try {
      const wanted = choice.pages === 'all' ? d.pages.map((_, i) => i) : [safePageIndex];
      const nodes = await mountPages(wanted, choice.transparent);
      const files = await makeFiles(d, wanted.map((i) => d.pages[i]), nodes, choice);
      const how = await deliver(files, !!choice.share);
      if (how === 'saved') toast.success(files.length === 1 ? `Saved ${files[0].name}` : `Saved ${files.length} files`);
      if (how !== 'cancelled') setDialog(null);
    } catch (e) {
      toast.error(e instanceof Error ? `Could not make the file: ${e.message}` : 'Could not make the file.');
    } finally {
      setCapture(null);
      setExporting(false);
    }
  };

  /* ── saving ──────────────────────────────────────────────────────────── */

  /** Where this design's earlier versions are kept: its id, or what it was started from. */
  const versionKey = () => projectIdRef.current ?? recoveryKeyRef.current ?? 'new';
  const keptAt = useRef(0);
  const keepBefore = (what: string) => { if (docRef.current) void keepVersion(versionKey(), docRef.current, `Before ${what}`).catch(() => undefined); };
  const keep = (saved: DesignDocument, label: string, always: boolean) => {
    if (!always && Date.now() - keptAt.current < VERSION_EVERY_MS) return;
    keptAt.current = Date.now();
    void keepVersion(versionKey(), saved, label).catch(() => undefined);
  };

  const saveNow = async (auto: boolean): Promise<boolean> => {
    const sent = docRef.current;
    if (!sent || !user) return false;
    setSaveState('saving');
    try {
      if (!projectIdRef.current) {
        const { data, error } = await supabase.from('design_projects')
          .insert({ user_id: user.id, title: sent.title, document: sent, source_template_key: sent.sourceTemplateKey ?? null })
          .select('id, version').single();
        if (error) throw new Error(error.message);
        const savedId = (data as { id: string }).id;
        const before = versionKey();
        setProjectId(savedId);
        versionRef.current = (data as { version: number }).version;
        await adoptVersions(before, savedId).catch(() => undefined);
        /*
         * The address has to become the project's own, or a reload starts a
         * new document and the next save inserts a second row. Replaced, not
         * pushed, so Back does not open yet another copy.
         */
        navigate(withPlanReturn(`/media/studio/${savedId}`, params), { replace: true });
      } else {
        /*
         * Version-checked: the function refuses a stale write and returns
         * null rather than overwriting what another tab saved.
         */
        const { data, error } = await supabase.rpc('save_design_project', {
          p_id: projectIdRef.current, p_document: sent, p_expected_version: versionRef.current, p_title: sent.title, p_thumbnail_path: null,
        });
        if (error) throw new Error(error.message);
        if (data === null) {
          /* Not an error to retry: retrying could overwrite work this tab cannot see. */
          setSaveState('conflict');
          toast.error('This design was saved somewhere else since you opened it. Reload to get the newer version.');
          return false;
        }
        versionRef.current = data as number;
      }
      keep(sent, auto ? 'While you worked' : 'Saved', !auto);
      /* Something changed while it was on its way: that part is not saved yet. */
      if (docRef.current !== sent) { setSaveState('unsaved'); return true; }
      setSaveState('saved');
      /*
       * Saved, so the local copy is no longer the only one. A new design's
       * copy lived under its template key; from now on it lives under the id.
       */
      if (recoveryKeyRef.current) clearRecovery(recoveryKeyRef.current);
      if (projectIdRef.current) recoveryKeyRef.current = recoveryKey(projectIdRef.current, null);
      return true;
    } catch (e) {
      setSaveState('error');
      toast.error(e instanceof Error ? e.message : 'Could not save.');
      return false;
    }
  };
  /* One save at a time: two at once would each expect the other's version, and look like a conflict. */
  const saving = useRef<Promise<boolean>>(Promise.resolve(true));
  const save = (auto = false): Promise<boolean> => {
    saving.current = saving.current.then(() => saveNow(auto));
    return saving.current;
  };

  /* ── attach to a media plan ──────────────────────────────────────────── */

  /*
   * Present only when Studio was opened from a plan line. Both ids are
   * validated as UUIDs (planReturn.ts) because they are written to the
   * database below.
   */
  const planReturn = useMemo(() => readPlanReturn(params), [params]);
  const [attaching, setAttaching] = useState(false);

  const attachToPlan = async () => {
    if (!planReturn || !user || !docRef.current || attaching) return;
    setAttaching(true);
    try {
      const needsSave = !projectIdRef.current || ['unsaved', 'error', 'conflict'].includes(saveState);
      if (needsSave && !(await save())) return;
      const current = docRef.current;
      const pg = current?.pages[0];
      const [node] = await mountPages([0], false);
      if (!current || !pg || !node) throw new Error('The design was not ready to export. Try again.');

      const dataUrl = await exportNodeToPng(node, {
        pixelRatio: describeExport(current, pg, 2).scale,
        designWidth: pg.width,
        backgroundColor: pg.background ?? '#ffffff',
      });
      /* Measured through an element, never by fetching the image back. */
      const size = await new Promise<{ w: number; h: number }>((resolve, reject) => {
        const img = new Image();
        img.onload = () => resolve({ w: img.naturalWidth, h: img.naturalHeight });
        img.onerror = () => reject(new Error('The exported image could not be read.'));
        img.src = dataUrl;
      });
      const blob = dataUrlToBlob(dataUrl);

      const up = await uploadLineArtworkBlob(
        planReturn.campaignId, planReturn.lineId, blob, `${current.title || 'design'}.png`,
      );
      if ('error' in up) throw new Error(up.error);
      const ok = await setLineArtwork(planReturn.lineId, {
        path: up.path, width: size.w, height: size.h, designId: projectIdRef.current,
      });
      if (!ok) throw new Error('The artwork uploaded but could not be attached to the plan line.');

      toast.success('Artwork attached.');
      navigate(planReturnPath(planReturn.campaignId));
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Could not attach the artwork.');
    } finally {
      setCapture(null);
      setAttaching(false);
    }
  };

  /* ── autosave ────────────────────────────────────────────────────────── */

  const [online, setOnline] = useState(() => (typeof navigator === 'undefined' ? true : navigator.onLine));
  useEffect(() => {
    const up = () => setOnline(true);
    const down = () => setOnline(false);
    window.addEventListener('online', up);
    window.addEventListener('offline', down);
    return () => { window.removeEventListener('online', up); window.removeEventListener('offline', down); };
  }, []);

  const autosave = autosaveDecision({ signedIn: !!user, projectId, state: saveState, online });

  /*
   * `save` is rebuilt on every render, so the timer reads it from a ref. Put
   * it in the effect's dependencies instead and any unrelated re-render would
   * restart the countdown — on a busy editor it would never reach the end,
   * and autosave would quietly never happen.
   */
  const saveRef = useRef(save);
  saveRef.current = save;

  useEffect(() => {
    if (!autosave.save) return undefined;
    const timer = setTimeout(() => { void saveRef.current(true); }, AUTOSAVE_DELAY_MS);
    /* Each edit restarts the wait, so a sentence is one save and not forty. */
    return () => clearTimeout(timer);
  }, [autosave.save, doc]);

  /*
   * The local safety copy, a second after each edit. Only while there is
   * unsaved work, and never while a recovery offer is waiting — writing then
   * would overwrite the very copy being offered.
   */
  useEffect(() => {
    if (!doc || recovery || !recoveryKeyRef.current) return undefined;
    if (!['unsaved', 'error', 'conflict'].includes(saveState)) return undefined;
    const key = recoveryKeyRef.current;
    const timer = setTimeout(() => { writeRecovery(key, doc, projectIdRef.current ? versionRef.current : null); }, 1000);
    return () => clearTimeout(timer);
  }, [doc, saveState, recovery]);

  const restoreRecovery = () => {
    if (!recovery || !docRef.current) return;
    snapshot();
    setDoc(recovery.doc);
    select([]);
    setSaveState('unsaved');
    setRecovery(null);
    toast.success('Your unsaved changes are back. Undo returns to the saved version.');
  };
  const discardRecovery = () => {
    if (recoveryKeyRef.current) clearRecovery(recoveryKeyRef.current);
    setRecovery(null);
  };

  /*
   * A template opens as a new project, in this tab. A full load (not a route
   * change) so the editor starts clean; work not yet saved is asked about first.
   */
  const openElsewhere = (href: string) => {
    if (['unsaved', 'error', 'conflict', 'saving'].includes(saveState)
      && !window.confirm('This design has changes that are not saved yet. Leave it?')) return;
    window.location.assign(href);
  };

  /* Warn before losing work. Only when there is work to lose. */
  useEffect(() => {
    const atRisk: SaveState[] = ['unsaved', 'error', 'conflict'];
    if (!atRisk.includes(saveState)) return undefined;
    const warn = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = ''; };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [saveState]);

  /* ── render ──────────────────────────────────────────────────────────── */

  if (loading) {
    return <div className="min-h-screen grid place-items-center"><Loader2 className="animate-spin text-gray-400" /></div>;
  }

  if (problem || !doc || !page) {
    return (
      <div className="min-h-screen grid place-items-center p-6">
        <div className="max-w-md text-center">
          <p className="text-sm text-gray-700 dark:text-gray-300">{problem ?? 'Nothing to edit.'}</p>
          <Link to="/media" className="mt-4 inline-block text-sm font-semibold text-blue-600">Back to NowOpen Create</Link>
        </div>
      </div>
    );
  }

  /* ── the workspace ───────────────────────────────────────────────────── */

  const accent = doc.accent ?? '#4f46e5';
  const phone = screen === 'phone';
  const desktop = screen === 'desktop';
  const assistantOn = isEnabled(flags, 'editor_prompt');
  const tools = TOOLS.filter((t) => t.key !== 'assistant' || assistantOn);
  const panelOpen = desktop ? prefs.panel && !focus : sheet === 'panel';
  const openTool = (key: ToolKey) => {
    const same = prefs.tool === key && panelOpen;
    setPrefs({ tool: key, ...(desktop ? { panel: !same } : {}) });
    if (!desktop) setSheet(same ? null : 'panel');
  };
  const closePanel = () => { if (!desktop) setSheet(null); else setPrefs({ panel: false }); };
  const toolName = tools.find((t) => t.key === prefs.tool)?.name ?? 'Templates';
  const waiting = <div className="grid h-40 place-items-center"><Loader2 size={16} className="animate-spin text-gray-400" /></div>;
  const ownHeader = prefs.tool === 'templates' || prefs.tool === 'icons' || prefs.tool === 'stock';
  const panel = (
    <div className="flex h-full min-h-0 flex-col bg-[#121419]" data-testid="tool-panel">
      {ownHeader ? (
        <div className="min-h-0 flex-1 overflow-hidden">
          <Suspense fallback={waiting}>
            {prefs.tool === 'templates' && (
              <TemplateLibraryPanel
                onClose={closePanel}
                designHint="Opens as a new design you can edit. This one stays as it is."
                videoHint="Opens in the Video Studio as a new video."
                onDesign={(d) => openElsewhere(`/media/studio?bank=${encodeURIComponent(d.id)}`)}
                onVideo={(t) => openElsewhere(`/media/video?template=${encodeURIComponent(t.id)}`)}
              />
            )}
            {prefs.tool === 'icons' && <IconBrowser onInsert={addIcon} onClose={closePanel} />}
            {prefs.tool === 'stock' && <StockAssetBrowser onClose={closePanel} />}
          </Suspense>
        </div>
      ) : (
        <>
          <PanelClose title={toolName} onClose={closePanel} />
          <div className="min-h-0 flex-1 overflow-y-auto p-3">
            {prefs.tool === 'elements' && <ElementsPanel page={page} accent={accent} insert={insert} drawing={tool === 'draw'} onDraw={() => { setTool((t) => (t === 'draw' ? 'select' : 'draw')); if (!desktop) setSheet(null); }} ink={ink} setInk={setInk} onFrame={onFrame} />}
            {prefs.tool === 'text' && <TextPanel page={page} insert={insert} />}
            {prefs.tool === 'uploads' && (
              <>
                <UploadsPanel page={page} insert={insert} uploading={uploading} refresh={uploads} onUpload={() => chooseImage(null)} onBackground={(path) => setBackgroundMedia({ assetId: path, kind: 'image' })} />
                <Fold title="Bring in a design">
                  <button type="button" className={`${ghost} w-full`} disabled={importing} onClick={() => importInput.current?.click()}>{importing ? <Loader2 size={14} className="animate-spin" /> : <FileUp size={14} />} SVG, PowerPoint, PDF, EPS or AI</button>
                  <button type="button" className={`${ghost} w-full`} disabled={recreating} onClick={() => referenceInput.current?.click()}>{recreating ? <Loader2 size={14} className="animate-spin" /> : <Wand2 size={14} />} Rebuild from a photo of a design</button>
                  <p className="text-xs text-gray-400">An SVG joins this page as separate layers. The others open as a new design.</p>
                </Fold>
              </>
            )}
            {prefs.tool === 'background' && <BackgroundPanel page={page} accent={accent} mutate={mutate} busy={bgBusy} onUpload={() => backgroundInput.current?.click()} onUrl={applyBackgroundUrl} />}
            {prefs.tool === 'brand' && <BrandPanel page={page} remix={remixWithBrand} insert={insert} mutate={mutate} />}
            {prefs.tool === 'assistant' && assistantOn && <AssistantPanel page={page} accent={accent} selectedId={selectedId} onUse={(next) => mutate(() => next)} onVariant={runVariant} />}
            {prefs.tool === 'designs' && <DesignsPanel currentId={projectId} onOpen={openElsewhere} onNew={() => openElsewhere('/media/studio')} onRenamed={(title) => { setDoc({ ...doc, title }); setSaveState('unsaved'); }} />}
          </div>
        </>
      )}
    </div>
  );
  const inspector = (
    <Inspector
      page={page} accent={accent} selectedIds={selectedIds} units={units} commands={commands} mutate={mutate} onTyped={() => { typed.current = true; }}
      prefs={prefs} setPrefs={setPrefs} setTool={setTool} croppingId={croppingId} setCropping={setCropping}
      onReplace={chooseImage} uploading={uploading} onSize={() => setDialog('size')} onBackground={() => { setPrefs({ tool: 'background', panel: true }); if (!desktop) setSheet('panel'); }}
    />
  );
  const layers = (
    <LayersPanel page={page} selectedIds={selectedIds} scope={scope} onSelect={select} mutate={mutate} onMenu={setMenu} rename={renaming} onRenamed={() => setRenaming(null)} />
  );
  const zoomTo = (z: Zoom) => setZoom(z);
  const zoomBox = (
    <div className="flex items-center">
      <button type="button" className={iconBtn} aria-label="Zoom out" title="Zoom out" onClick={() => zoomBy(-1)}><ZoomOut size={15} /></button>
      <select aria-label="Zoom" data-testid="zoom" value={zoom === 'fit' ? 'fit' : 'now'} className="rounded-md bg-transparent py-1 text-center text-xs tabular-nums text-gray-200 [&>option]:bg-[#16181d]"
        onChange={(e) => zoomTo(e.target.value === 'fit' ? 'fit' : Number(e.target.value))}>
        <option value="fit">Fit ({Math.round(scale * 100)}%)</option>
        {zoom !== 'fit' && <option value="now">{Math.round(scale * 100)}%</option>}
        <option value={1}>Actual size</option>
        {[0.25, 0.5, 2, 4].map((z) => <option key={z} value={z}>{z * 100}%</option>)}
      </select>
      <button type="button" className={iconBtn} aria-label="Zoom in" title="Zoom in" onClick={() => zoomBy(1)}><ZoomIn size={15} /></button>
    </div>
  );
  const signIn = `/login?next=${encodeURIComponent(window.location.pathname + window.location.search)}`;
  const menuItems: (Command | '-')[] = menuFor === 'more'
    ? [
      { label: 'Save', run: () => void save(), disabled: !user }, { label: 'Page size', run: () => setDialog('size') }, { label: 'Preview', run: () => setPreview(true) },
      { label: 'Version history', run: () => setDialog('versions') }, '-', { label: 'Fit the page on screen', run: () => setZoom('fit') }, commands.paste, commands.selectAll,
    ]
    : units.length
      ? ([
        commands.cut, commands.copy, commands.paste, commands.pasteInPlace, commands.duplicate, commands.delete, '-',
        commands.group, commands.ungroup, commands.enterGroup, '-', commands.toFront, commands.forward, commands.backward, commands.toBack, '-',
        commands.flipX, commands.flipY, commands.copyStyle, commands.pasteStyle, '-', commands.toggleLock, commands.toggleHide, commands.rename, commands.breakApart, commands.savePiece,
      ] as (Command | '-')[]).filter((c) => c === '-' || !c.disabled || c === commands.paste)
      : [commands.paste, commands.pasteInPlace, commands.selectAll, '-', { label: 'Page size', run: () => setDialog('size') }, { label: 'Fit the page on screen', run: () => setZoom('fit') }];

  return (
    <div className={`dark fixed inset-0 z-[85] flex touch-manipulation flex-col bg-[#0b0c0f] text-gray-100 [color-scheme:dark] ${desktop ? '' : THUMB}`} data-testid="design-editor" data-screen={screen}>
      {!focus && (
        <header className="relative z-30 flex h-12 shrink-0 items-center gap-1 border-b border-white/10 bg-[#16181d] px-1.5 sm:px-2">
          <Link to="/media" className={iconBtn} aria-label="Back to NowOpen Create" title="Back to NowOpen Create"><ArrowLeft size={17} /></Link>
          <div className={phone ? 'flex min-w-0 flex-1 flex-col' : 'contents'}>
          <input
            value={doc.title} aria-label="Project title" maxLength={120}
            onChange={(e) => { setDoc({ ...doc, title: e.target.value }); setSaveState('unsaved'); }}
            className="min-w-0 max-w-64 flex-1 truncate rounded-md bg-transparent px-2 py-1 text-sm font-semibold outline-none hover:bg-white/5 focus:bg-black/40"
          />
          {/* "Saved" never appears before the write came back. */}
          <span title={autosave.reason} data-testid="save-state" className={`shrink-0 text-[11px] ${saveState === 'error' || saveState === 'conflict' ? 'text-red-300' : 'text-gray-400'} ${phone ? 'truncate px-2' : ''}`}>{SAVE_LABEL[saveState]}</span>
          </div>
          {!phone && <span className="flex-1" />}
          <button type="button" className={iconBtn} onClick={undo} disabled={steps.back === 0} aria-label="Undo" title={`Undo (${keysFor('undo')})`}><Undo2 size={16} /></button>
          <button type="button" className={iconBtn} onClick={redo} disabled={steps.forward === 0} aria-label="Redo" title={`Redo (${keysFor('redo')})`}><Redo2 size={16} /></button>
          {!phone && (
            <>
              {desktop && <button type="button" className={iconBtn} aria-label="Version history" title="Version history" onClick={() => setDialog('versions')}><History size={16} /></button>}
              {desktop && <button type="button" className={`${iconBtn} whitespace-nowrap text-xs`} title="Change the page size" onClick={() => setDialog('size')}>{page.width} × {page.height}</button>}
              {zoomBox}
              <button type="button" className={iconBtn} aria-label="Hide the panels" title={`Only the design (${keysFor('focus')})`} onClick={() => enterFocus(true)}><Maximize2 size={15} /></button>
              <button type="button" className={iconBtn} aria-label="Preview" title={`Preview (${keysFor('preview')})`} onClick={() => setPreview(true)}><Eye size={16} /></button>
              {desktop && <button type="button" className={iconBtn} aria-label="Keyboard shortcuts" title="Keyboard shortcuts (?)" onClick={() => setShortcutsOpen(true)}><Keyboard size={16} /></button>}
              <CreditBalanceChip className="ml-1" />
            </>
          )}
          {!desktop && <button type="button" className={iconBtn} aria-label="More" onClick={(e) => { const r = e.currentTarget.getBoundingClientRect(); setMenuFor('more'); setMenuAt({ x: r.left, y: r.bottom + 4 }); }}><MoreVertical size={17} /></button>}
          {user ? (!phone && <button type="button" className={ghost} disabled={saveState === 'saving'} onClick={() => void save()}>{saveState === 'saving' ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />} Save</button>)
            : <Link to={signIn} className={`${ghost} whitespace-nowrap`}>{desktop ? 'Sign in to save' : 'Sign in'}</Link>}
          <button type="button" className={solid} aria-label="Download or share" onClick={() => setDialog('export')}><Download size={14} /> {!phone && 'Download'}</button>
          {user && desktop && <Link to="/profile" className={iconBtn} aria-label="Your account" title={user.email ?? 'Your account'}><UserRound size={16} /></Link>}
        </header>
      )}

      {recovery && (
        <div role="alert" className="flex flex-wrap items-center gap-2 border-b border-amber-500/40 bg-amber-500/15 px-3 py-2 text-sm text-amber-100">
          <AlertTriangle size={14} className="shrink-0" />
          <span className="min-w-40 flex-1">This browser kept unsaved changes to this design from {new Date(recovery.savedAt).toLocaleString()}.</span>
          <button type="button" onClick={restoreRecovery} className={solid}>Bring them back</button>
          <button type="button" onClick={discardRecovery} className={ghost}>Discard</button>
        </div>
      )}
      {planReturn && user && (
        <div className="flex items-center gap-3 border-b border-white/10 bg-blue-500/15 px-3 py-2 text-sm">
          <p className="min-w-0 flex-1">Making artwork for your plan</p>
          <button type="button" onClick={() => void attachToPlan()} disabled={attaching} className={solid}>{attaching && <Loader2 size={14} className="animate-spin" />} Attach to plan</button>
        </div>
      )}

      <div className="relative flex min-h-0 flex-1">
        {!phone && !focus && (
          <nav aria-label="Tools" className="flex w-[68px] shrink-0 flex-col gap-0.5 overflow-y-auto border-r border-white/10 bg-[#16181d] p-1 [scrollbar-width:none]">
            {tools.map((t) => <ToolButton key={t.key} tool={t} on={panelOpen && prefs.tool === t.key} onClick={() => openTool(t.key)} />)}
          </nav>
        )}
        {!phone && panelOpen && (
          <div className={`shrink-0 border-r border-white/10 ${desktop ? 'relative' : 'absolute bottom-0 left-[68px] top-0 z-20 shadow-2xl'}`} style={{ width: prefs.panelW }}>
            {panel}
            <Splitter axis="x" label="Width of the tool panel" value={prefs.panelW} onChange={(panelW) => setPrefs({ panelW: Math.min(480, Math.max(240, panelW)) })} className="-right-1" />
          </div>
        )}

        <main className={`relative flex min-w-0 flex-1 flex-col ${phone && sheet ? 'h-[44%]' : ''}`} ref={stageRef}>
          <Stage page={page} zoom={zoom} onZoom={setZoom} rulers={prefs.rulers && !phone && !focus} onScale={setScale}
            onGuide={(axis, at) => mutate((p) => ({ ...p, guides: { x: p.guides?.x ?? [], y: p.guides?.y ?? [], [axis]: [...(p.guides?.[axis] ?? []), at] } }))}>
            <DesignCanvas
              page={page} selectedIds={selectedIds} scope={scope} onSelect={select} onChange={setPage} onGestureStart={beginGesture} onCommit={commit} accent={accent}
              tool={tool} ink={ink} onDrawn={onDrawn} editingId={editingId} onEdit={setEditing} croppingId={croppingId} onCrop={setCropping} onTyped={() => { typed.current = true; }}
              onMenu={(at) => setMenu(at)} snap={prefs.snap} grid={prefs.grid} margins={prefs.margins} lockRatio={prefs.lockRatio}
              onDropItem={onDropItem} onDropFiles={onDropFiles}
            />
          </Stage>
          {(tool !== 'select' || croppingId) && (
            <div className="absolute left-1/2 top-3 z-10 flex -translate-x-1/2 items-center gap-3 rounded-full border border-white/15 bg-[#16181d] py-1 pl-4 pr-1 text-sm shadow-xl" role="status">
              {croppingId ? 'Drag the picture inside its frame' : tool === 'mask' ? 'Draw round the part to keep' : 'Draw on the page'}
              <button type="button" className={`${solid} rounded-full`} onClick={() => { setTool('select'); setCropping(null); }}>Done</button>
            </div>
          )}
          {focus && <button type="button" className={`${ghost} absolute right-3 top-3 z-10 bg-[#16181d]`} onClick={() => enterFocus(false)}><Minimize2 size={14} /> Show the panels</button>}
          {!prefs.tipsSeen && !phone && !focus && (
            <div className="absolute bottom-[76px] left-1/2 z-10 flex w-[min(480px,92%)] -translate-x-1/2 items-start gap-3 rounded-lg border border-white/15 bg-[#16181d] p-3 text-xs leading-relaxed text-gray-200 shadow-xl">
              <span>Drag things from the left onto the page. Double-click words to type, a picture to move it in its frame, or a group to go inside it.<br />Right-click for more, hold Space to move around, and press ? for every shortcut.</span>
              <button type="button" className={solid} onClick={() => setPrefs({ tipsSeen: true })}>Got it</button>
            </div>
          )}
          {phone && selectedIds.length > 0 && !sheet && !editingId && (
            <div className="flex h-11 shrink-0 items-center gap-1 overflow-x-auto border-t border-white/10 bg-[#16181d] px-2 text-xs [scrollbar-width:none]" role="toolbar" aria-label="Selected">
              <button type="button" className={`${solid} shrink-0`} onClick={() => setSheet('edit')}>Edit</button>
              {(['duplicate', 'delete', 'forward', 'backward', 'group', 'ungroup', 'enterGroup', 'toggleLock'] as const).filter((k) => !commands[k].disabled).map((k) => <button key={k} type="button" className={`${chip(false)} min-h-9 shrink-0 whitespace-nowrap`} onClick={commands[k].run}>{commands[k].label}</button>)}
            </div>
          )}
          {!focus && !sheet && (
            <PagesBar doc={doc} index={safePageIndex} onGo={setPageIndex} onAdd={onAddPage} onCopy={onDuplicatePage} onRemove={onRemovePage} onMove={onMovePage} />
          )}
        </main>

        {!phone && !focus && prefs.inspector && (
          <aside className="relative flex shrink-0 flex-col border-l border-white/10 bg-[#121419]" style={{ width: desktop ? prefs.inspectorW : 270 }} aria-label="Properties and layers">
            {desktop && <Splitter axis="x" back label="Width of the properties" value={prefs.inspectorW} onChange={(inspectorW) => setPrefs({ inspectorW: Math.min(460, Math.max(260, inspectorW)) })} className="-left-1" />}
            <div className="min-h-0 flex-1 overflow-y-auto px-3 py-1">{inspector}</div>
            <div className="relative flex shrink-0 flex-col border-t border-white/10" style={{ height: prefs.layers ? prefs.layersH : 36, maxHeight: '70%' }}>
              {prefs.layers && <Splitter axis="y" back label="Height of the layers" value={prefs.layersH} onChange={(layersH) => setPrefs({ layersH: Math.min(640, Math.max(120, layersH)) })} className="-top-1" />}
              <button type="button" aria-expanded={prefs.layers} onClick={() => setPrefs({ layers: !prefs.layers })} className="flex h-9 shrink-0 items-center justify-between px-3 text-xs font-semibold text-gray-200">
                <span>Layers <span className="font-normal text-gray-400">{page.objects.length}</span></span>{prefs.layers ? <ChevronDown size={14} /> : <ChevronUp size={14} />}
              </button>
              {prefs.layers && <div className="min-h-0 flex-1">{layers}</div>}
            </div>
          </aside>
        )}

        {phone && sheet && (
          <section aria-label={sheet === 'panel' ? toolName : sheet === 'edit' ? 'Edit' : 'Layers'} className="absolute inset-x-0 bottom-0 z-20 flex h-[56%] flex-col overflow-hidden rounded-t-2xl border-t border-white/15 bg-[#121419] shadow-2xl" data-testid="phone-sheet">
            {sheet === 'panel' ? panel : <><PanelClose title={sheet === 'edit' ? 'Edit' : 'Layers'} onClose={() => setSheet(null)} /><div className={`min-h-0 flex-1 ${sheet === 'edit' ? 'overflow-y-auto px-3' : 'pt-2'}`}>{sheet === 'edit' ? inspector : layers}</div></>}
          </section>
        )}
      </div>

      {phone && !focus && (
        <nav aria-label="Tools" className="flex h-[58px] shrink-0 border-t border-white/10 bg-[#16181d] pb-[env(safe-area-inset-bottom)]">
          <div className="flex min-w-0 flex-1 gap-0.5 overflow-x-auto px-1 [scrollbar-width:none]">
          {tools.map((t) => <ToolButton key={t.key} tool={t} on={sheet === 'panel' && prefs.tool === t.key} onClick={() => openTool(t.key)} />)}
          </div>
          <div className="flex shrink-0 border-l border-white/10 px-1">
          <ToolButton tool={{ name: 'Layers', icon: Layers }} on={sheet === 'layers'} onClick={() => setSheet((s) => (s === 'layers' ? null : 'layers'))} />
          <ToolButton tool={{ name: 'Page', icon: Settings2 }} on={sheet === 'edit' && !selectedIds.length} onClick={() => { select([], null); setSheet('edit'); }} />
          </div>
        </nav>
      )}

      {/* Off-screen, not hidden: only a node the browser has laid out can be captured. Mounted only while a file is being made. */}
      {capture && (
        <div aria-hidden style={{ position: 'fixed', top: 0, left: -20000, pointerEvents: 'none' }}>
          {capture.pages.map((i, n) => doc.pages[i] && (
            <div key={doc.pages[i].id} style={{ width: doc.pages[i].width }}>
              <DesignSurface ref={(el) => { exportNodes.current[n] = el; }} page={doc.pages[i]} accent={accent} transparent={capture.transparent} />
            </div>
          ))}
        </div>
      )}

      <input ref={importInput} type="file" accept=".svg,.pptx,.pdf,.eps,.ai,image/svg+xml,application/pdf,application/postscript,application/vnd.openxmlformats-officedocument.presentationml.presentation" onChange={(e) => void onDesignChosen(e)} className="hidden" aria-label="Bring in a design file" />
      <input ref={fileInput} type="file" accept={ACCEPTED_IMAGE_TYPES.join(',')} onChange={(e) => void onImageChosen(e)} className="hidden" aria-label="Choose a picture" />
      <input ref={referenceInput} type="file" accept={ACCEPTED_IMAGE_TYPES.join(',')} onChange={(e) => void onReferenceChosen(e)} className="hidden" aria-label="Choose a photo of a design" />
      <input ref={backgroundInput} type="file" accept={ACCEPTED_IMAGE_TYPES.join(',')} onChange={(e) => void onBackgroundChosen(e)} className="hidden" aria-label="Choose a background picture" />

      {menuAt && <Menu at={menuAt} label={menuFor === 'more' ? 'More' : 'Actions'} items={menuItems} onClose={closeMenu} />}
      {dialog === 'export' && <ExportDialog doc={doc} page={page} busy={exporting} onClose={() => setDialog(null)} onRun={(choice) => paidExport(() => exportAs(choice))} />}
      {dialog === 'size' && <SizeDialog page={page} onClose={() => setDialog(null)} onApply={applySize} onCopy={(w, h, label) => { const s = clampPageSize(w, h); runVariant({ presetId: 'custom', label, width: s.width, height: s.height }); setDialog(null); }} />}
      {dialog === 'versions' && <DesignVersionsDialog project={versionKey()} onClose={() => setDialog(null)} onKeep={(name) => keepVersion(versionKey(), doc, name)} onRestore={(v) => { snapshot(); setDoc(v.doc); select([], null); setPageIndex(0); setSaveState('unsaved'); setDialog(null); toast.success('That version is back. Undo returns to what you had.'); }} />}
      {dialog === 'piece' && <PieceDialog onClose={() => setDialog(null)} onSave={savePieceAs} />}
      {preview && <Preview doc={doc} start={safePageIndex} onClose={() => setPreview(false)} />}
      {shortcutsOpen && <ShortcutsSheet onClose={() => setShortcutsOpen(false)} />}
      {premium.dialog}
    </div>
  );
}

const TOOLS: { key: ToolKey; name: string; icon: typeof Type }[] = [
  { key: 'templates', name: 'Templates', icon: LayoutTemplate }, { key: 'elements', name: 'Elements', icon: Shapes }, { key: 'text', name: 'Text', icon: Type },
  { key: 'uploads', name: 'Uploads', icon: ImagePlus }, { key: 'icons', name: 'Icons', icon: Star }, { key: 'stock', name: 'Stock', icon: Images },
  { key: 'background', name: 'Background', icon: PaintBucket }, { key: 'brand', name: 'Brand', icon: BadgeCheck }, { key: 'assistant', name: 'Assistant', icon: Sparkles },
  { key: 'designs', name: 'Designs', icon: FolderOpen },
];

function ToolButton({ tool: { name, icon: Icon }, on, onClick }: { tool: { name: string; icon: typeof Type }; on: boolean; onClick: () => void }) {
  return (
    <button type="button" aria-pressed={on} onClick={onClick} className={`flex h-[52px] min-w-[58px] shrink-0 flex-col items-center justify-center gap-1 rounded-md text-[11px] ${on ? 'bg-white/10 text-white' : 'text-gray-300 hover:bg-white/5'}`}>
      <Icon size={18} aria-hidden="true" />{name}
    </button>
  );
}

/** A panel edge that can be dragged, or moved with the arrow keys. */
function Splitter({ axis, value, onChange, back, label, className }: { axis: 'x' | 'y'; value: number; onChange: (v: number) => void; back?: boolean; label: string; className: string }) {
  const sign = back ? -1 : 1;
  return (
    <div role="separator" tabIndex={0} aria-label={label} aria-orientation={axis === 'x' ? 'vertical' : 'horizontal'} aria-valuenow={Math.round(value)}
      className={`absolute z-10 touch-none hover:bg-green-500/50 focus-visible:bg-green-500/50 focus:outline-none ${axis === 'x' ? 'bottom-0 top-0 w-2 cursor-col-resize' : 'left-0 right-0 h-2 cursor-row-resize'} ${className}`}
      onKeyDown={(e) => { const by = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 }[e.key]; if (by) { e.preventDefault(); e.stopPropagation(); onChange(value + by * 16 * sign); } }}
      onPointerDown={(e) => {
        e.preventDefault();
        const from = axis === 'x' ? e.clientX : e.clientY;
        const move = (m: PointerEvent) => onChange(value + ((axis === 'x' ? m.clientX : m.clientY) - from) * sign);
        const stop = () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', stop); window.removeEventListener('pointercancel', stop); };
        window.addEventListener('pointermove', move); window.addEventListener('pointerup', stop); window.addEventListener('pointercancel', stop);
      }} />
  );
}
