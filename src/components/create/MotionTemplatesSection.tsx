import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { Clapperboard, Film, Sparkles } from 'lucide-react';
import ShelfControls, { SHELF_SELECT, ShelfHeading } from './ShelfControls';
import { arrangeVideos, videoRequestOf } from '../../lib/create/templateDemand';
import {
  familiesOf, filterMotion, lengthLabel, loadMotionCatalogue, loadMotionVisibility, NO_FILTER,
  SHAPE_LABELS, shownMotionTemplates, sizeFor, STATUS_LABELS,
  type MotionFilter, type MotionShape, type ShownMotionTemplate,
} from '../../lib/create/motionTemplates';
import { loadMotionKit, type MotionKit } from '../../lib/create/motionKit';
import { loopTime, onCardFrame, prefersReducedMotion, withRetry } from '../../lib/create/motionCardClock';

const MotionTemplatePreview = lazy(() => import('./MotionTemplatePreview'));

const PAGE = 24;
const SHAPES = Object.keys(SHAPE_LABELS) as MotionShape[];

/*
 * Video templates on the Create page. Every card is drawn by the template's
 * own code at its poster moment, so what a visitor sees is what plays: there
 * are no screenshots to go stale. The section renders nothing until the
 * database says there is something this visitor may see.
 */
export default function MotionTemplatesSection({ onCount, columns = 6 }: {
  /** How many templates this visitor can see, once known. */
  onCount?: (n: number) => void;
  /** 3 across in the Create split beside the designs; 6 when alone. */
  columns?: 3 | 6;
} = {}) {
  const page = columns === 3 ? 9 : PAGE;
  const [shown, setShown] = useState<ShownMotionTemplate[] | null>(null);
  useEffect(() => { if (shown) onCount?.(shown.length); }, [shown, onCount]);
  const [filter, setFilter] = useState<MotionFilter>(NO_FILTER);
  const [limit, setLimit] = useState(page);
  const [request, setRequest] = useState('');
  const [open, setOpen] = useState<ShownMotionTemplate | null>(null);
  const [kit, setKit] = useState<MotionKit | null>(null);

  useEffect(() => {
    let live = true;
    void (async () => {
      const vis = await loadMotionVisibility();
      // Nothing readable: skip downloading the catalogue at all.
      const empty = vis.state === 'ok' ? vis.statuses.size === 0 : !(vis.state === 'missing' && import.meta.env.DEV);
      if (empty) { if (live) setShown([]); return; }
      const cat = await loadMotionCatalogue();
      if (live) setShown(shownMotionTemplates(cat.templates, vis, import.meta.env.DEV));
    })().catch(() => { if (live) setShown([]); });
    return () => { live = false; };
  }, []);

  useEffect(() => {
    if (!shown?.length || kit) return;
    let live = true;
    /* Retried: a dropped connection used to leave every card black for the visit. */
    void withRetry(loadMotionKit).then((k) => { if (live) setKit(k); }).catch(() => {});
    return () => { live = false; };
  }, [shown, kit]);

  const families = useMemo(() => familiesOf(shown ?? []), [shown]);
  /* A fresh deal on every visit (founder, 12-20: always shuffle). */
  const shelf = useMemo(() => arrangeVideos(shown ?? [], Math.random), [shown]);
  /* A request narrows to its templates in demand order; the exact-kind select and the other filters narrow further. */
  const list = useMemo(
    () => filterMotion(request && !filter.family ? shelf.of(request) : shelf.popular, filter),
    [shelf, request, filter],
  );
  const kinds = useMemo(() => families.map((f) => ({
    label: f.family,
    options: f.subs.length > 0
      ? f.subs.map((s) => ({ value: `${f.family}::${s.sub}`, label: s.sub, count: s.count }))
      : [{ value: `${f.family}::`, label: f.family, count: f.count }],
  })), [families]);
  const unpublished = (shown ?? []).filter((t) => t.status !== 'published').length;

  if (!shown?.length) return null;

  const set = (patch: Partial<MotionFilter>) => { setFilter((f) => ({ ...f, ...patch })); setLimit(page); };
  return (
    <section data-create-section="video-templates" aria-labelledby="video-templates-title" className="space-y-4">
      <ShelfHeading
        id="video-templates-title"
        icon={<Clapperboard size={12} aria-hidden />}
        eyebrow="Video templates"
        title="Motion designs"
        note={<>{shown.length.toLocaleString()} videos for launches, products, menus, events and more. Add your words and your own photo or clip.</>}
      />
      {unpublished > 0 && (
        <p data-testid="motion-unpublished-note" className="inline-block rounded-lg bg-amber-50 px-3 py-1.5 text-xs text-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
          You are seeing {unpublished} template{unpublished === 1 ? '' : 's'} customers cannot see yet. Only published templates appear for customers.
        </p>
      )}

      <ShelfControls
        name="video templates"
        query={filter.query}
        onQuery={(q) => set({ query: q })}
        placeholder="Search: menu, opening, airline…"
        chips={shelf.categories}
        chip={request}
        onChip={(id) => { setRequest(id); set({ family: null, sub: null }); }}
        total={shown.length}
        kinds={kinds}
        kind={filter.family ? `${filter.family}::${filter.sub ?? ''}` : ''}
        onKind={(v) => {
          if (!v) { set({ family: null, sub: null }); return; }
          const [family, sub] = v.split('::');
          setRequest(videoRequestOf(family));
          set({ family, sub: sub || null });
        }}
        extra={
          <>
            <select aria-label="Size" value={filter.shape ?? ''} onChange={(e) => set({ shape: (e.target.value || null) as MotionShape | null })} className={SHELF_SELECT}>
              <option value="">Every size</option>
              {SHAPES.map((sh) => <option key={sh} value={sh}>{SHAPE_LABELS[sh]}</option>)}
            </select>
            <select aria-label="Footage" value={filter.footage} onChange={(e) => set({ footage: e.target.value as MotionFilter['footage'] })} className={SHELF_SELECT}>
              <option value="any">Video or animated</option>
              <option value="video">Uses your video</option>
              <option value="animated">Animated only</option>
            </select>
          </>
        }
      />

      {list.length === 0 ? (
        <p className="rounded-xl border border-dashed border-gray-300 p-6 text-center text-sm text-gray-600 dark:border-gray-700 dark:text-gray-400">
          No video template matches. Try another group or size.
        </p>
      ) : (
        <ul data-testid="motion-grid" className={`grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 ${columns === 6 ? 'md:grid-cols-4 lg:grid-cols-6' : ''}`}>
          {list.slice(0, limit).map((t) => (
            <li key={t.id}>
              <MotionCard t={t} shape={filter.shape} kit={kit} onOpen={() => setOpen(t)} />
            </li>
          ))}
        </ul>
      )}

      {list.length > limit && (
        <div className="text-center">
          <button type="button" onClick={() => setLimit((n) => n + page)}
            className="min-h-[44px] rounded-xl border border-gray-300 px-5 text-sm font-semibold text-gray-800 hover:border-green-400 dark:border-gray-600 dark:text-gray-200">
            Show more ({list.length - limit} left)
          </button>
        </div>
      )}

      {open && (
        <Suspense fallback={null}>
          <MotionTemplatePreview template={open} initialShape={filter.shape} onClose={() => setOpen(null)} />
        </Suspense>
      )}
    </section>
  );
}

function MotionCard({ t, shape, kit, onOpen }: { t: ShownMotionTemplate; shape: MotionShape | null; kit: MotionKit | null; onOpen: () => void }) {
  const size = sizeFor(t, shape);
  return (
    <button type="button" onClick={onOpen} data-testid="motion-card" data-template={t.id}
      className="group block w-full overflow-hidden rounded-2xl border border-gray-200 bg-white text-left hover:border-green-400 dark:border-gray-700 dark:bg-gray-800">
      <div className="relative aspect-[4/5] w-full overflow-hidden bg-gray-900">
        <MotionPoster id={t.id} shape={size.key} width={size.width} height={size.height} kit={kit} />
        <span className="absolute left-2 top-2 inline-flex items-center gap-1 rounded-full bg-black/60 px-2 py-0.5 text-[10px] font-semibold text-white">
          {t.usesVideo ? <><Film size={10} aria-hidden /> Your video</> : <><Sparkles size={10} aria-hidden /> Animated</>}
        </span>
        {t.status !== 'published' && (
          <span className="absolute right-2 top-2 rounded-full bg-amber-400 px-2 py-0.5 text-[10px] font-bold text-amber-950">{STATUS_LABELS[t.status]}</span>
        )}
      </div>
      <div className="p-3">
        <p className="truncate text-sm font-semibold text-gray-900 dark:text-white">{t.name}</p>
        <p className="mt-0.5 truncate text-xs text-gray-500 dark:text-gray-400">
          {t.group} · {lengthLabel(t.durations)} · {t.sizes.length} size{t.sizes.length === 1 ? '' : 's'}
        </p>
      </div>
    </button>
  );
}

/** The template's own poster frame, drawn once the card scrolls near the screen. */
function MotionPoster({ id, shape, width, height, kit }: { id: string; shape: MotionShape; width: number; height: number; kit: MotionKit | null }) {
  const ref = useRef<HTMLCanvasElement | null>(null);
  const [near, setNear] = useState(false);
  const [onScreen, setOnScreen] = useState(false);
  const [drawn, setDrawn] = useState(false);

  /* Near: draw the poster ahead of scrolling. On screen: play. */
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (typeof IntersectionObserver === 'undefined') { setNear(true); return; }
    const nearIo = new IntersectionObserver((entries) => { if (entries.some((e) => e.isIntersecting)) { setNear(true); nearIo.disconnect(); } }, { rootMargin: '300px' });
    const seenIo = new IntersectionObserver((entries) => setOnScreen(entries.some((e) => e.isIntersecting)), { threshold: 0.25 });
    nearIo.observe(el);
    seenIo.observe(el);
    return () => { nearIo.disconnect(); seenIo.disconnect(); };
  }, []);

  useEffect(() => {
    const canvas = ref.current;
    if (!near || !kit || !canvas) return undefined;
    const ctx = canvas.getContext('2d');
    if (!ctx) return undefined;
    let inst: ReturnType<MotionKit['createInstance']>;
    let poster = 0;
    try {
      inst = kit.createInstance(id, { size: shape });
      poster = kit.templateById(id)?.posterTime ?? inst.duration / 2;
    } catch {
      return undefined; /* A template the kit cannot build keeps its plain card, not a broken one. */
    }
    const draw = (t: number) => {
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      kit.renderInstance(ctx, inst, t, {}, { width: canvas.width, height: canvas.height });
    };
    try { draw(poster); setDrawn(true); } catch { return undefined; }

    /* The animation, from its poster moment, looping, while the card is on screen. */
    if (!onScreen || prefersReducedMotion()) return undefined;
    const start = performance.now() - poster * 1000;
    return onCardFrame((now) => draw(loopTime(now - start, inst.duration)));
  }, [near, onScreen, kit, id, shape]);

  const scale = 480 / Math.max(width, height);
  return (
    <>
      {!drawn && <span aria-hidden className="absolute inset-0 animate-pulse bg-gradient-to-br from-gray-700 to-gray-900" />}
      <canvas ref={ref} width={Math.round(width * scale)} height={Math.round(height * scale)} aria-hidden data-drawn={drawn ? 'true' : undefined}
        className="absolute inset-0 m-auto max-h-full max-w-full" style={{ aspectRatio: `${width} / ${height}` }} />
    </>
  );
}
