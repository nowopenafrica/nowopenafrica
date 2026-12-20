import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { Clapperboard, Film, Search, Sparkles } from 'lucide-react';
import {
  familiesOf, filterMotion, lengthLabel, loadMotionCatalogue, loadMotionVisibility, NO_FILTER,
  SHAPE_LABELS, shownMotionTemplates, sizeFor, STATUS_LABELS,
  type MotionFilter, type MotionShape, type ShownMotionTemplate,
} from '../../lib/create/motionTemplates';
import { loadMotionKit, type MotionKit } from '../../lib/create/motionKit';

const MotionTemplatePreview = lazy(() => import('./MotionTemplatePreview'));

const PAGE = 24;
const SHAPES = Object.keys(SHAPE_LABELS) as MotionShape[];

/*
 * Video templates on the Create page. Every card is drawn by the template's
 * own code at its poster moment, so what a visitor sees is what plays: there
 * are no screenshots to go stale. The section renders nothing until the
 * database says there is something this visitor may see.
 */
export default function MotionTemplatesSection({ onCount }: { /** How many templates this visitor can see, once known. */ onCount?: (n: number) => void } = {}) {
  const [shown, setShown] = useState<ShownMotionTemplate[] | null>(null);
  useEffect(() => { if (shown) onCount?.(shown.length); }, [shown, onCount]);
  const [filter, setFilter] = useState<MotionFilter>(NO_FILTER);
  const [limit, setLimit] = useState(PAGE);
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
    void loadMotionKit().then((k) => { if (live) setKit(k); }).catch(() => {});
    return () => { live = false; };
  }, [shown, kit]);

  const families = useMemo(() => familiesOf(shown ?? []), [shown]);
  const list = useMemo(() => filterMotion(shown ?? [], filter), [shown, filter]);
  const subs = families.find((f) => f.family === filter.family)?.subs ?? [];
  const unpublished = (shown ?? []).filter((t) => t.status !== 'published').length;

  if (!shown?.length) return null;

  const set = (patch: Partial<MotionFilter>) => { setFilter((f) => ({ ...f, ...patch })); setLimit(PAGE); };
  const chip = (on: boolean) =>
    `inline-flex min-h-[36px] shrink-0 items-center gap-1 rounded-full border px-3 text-xs font-semibold ${on
      ? 'border-gray-900 bg-gray-900 text-white dark:border-white dark:bg-white dark:text-gray-900'
      : 'border-gray-300 bg-white text-gray-700 hover:border-gray-500 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-300'}`;

  return (
    <section data-create-section="video-templates" aria-labelledby="video-templates-title" className="space-y-4">
      <div>
        <p className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.14em] text-green-700 dark:text-green-400">
          <Clapperboard size={12} aria-hidden /> Video templates
        </p>
        <h2 id="video-templates-title" className="mt-1 text-xl font-bold text-gray-900 sm:text-2xl dark:text-white">Motion designs for real businesses</h2>
        <p className="mt-1 max-w-2xl text-sm text-gray-600 dark:text-gray-400">
          Launch campaigns, product showcases, openings, menus, weddings and more. Open one, type your own words and add your own photo or clip to see it play.
        </p>
        {unpublished > 0 && (
          <p data-testid="motion-unpublished-note" className="mt-2 inline-block rounded-lg bg-amber-50 px-3 py-1.5 text-xs text-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
            You are seeing {unpublished} template{unpublished === 1 ? '' : 's'} customers cannot see yet. Only published templates appear for customers.
          </p>
        )}
      </div>

      <div className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1" role="group" aria-label="Template groups">
        <button type="button" className={chip(!filter.family)} onClick={() => set({ family: null, sub: null })}>All · {shown.length}</button>
        {families.map((f) => (
          <button key={f.family} type="button" className={chip(filter.family === f.family)} aria-pressed={filter.family === f.family}
            onClick={() => set({ family: f.family, sub: null })}>
            {f.family} · {f.count}
          </button>
        ))}
      </div>

      {subs.length > 0 && (
        <div className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1" role="group" aria-label={`${filter.family} by kind`}>
          <button type="button" className={chip(!filter.sub)} onClick={() => set({ sub: null })}>Every kind</button>
          {subs.map((s) => (
            <button key={s.sub} type="button" className={chip(filter.sub === s.sub)} aria-pressed={filter.sub === s.sub}
              onClick={() => set({ sub: s.sub })}>
              {s.sub} · {s.count}
            </button>
          ))}
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <label className="relative min-w-[12rem] flex-1 sm:max-w-xs">
          <span className="sr-only">Search video templates</span>
          <Search size={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" aria-hidden />
          <input type="search" value={filter.query} onChange={(e) => set({ query: e.target.value })} placeholder="Search: menu, opening, airline…"
            className="min-h-[40px] w-full rounded-xl border border-gray-300 bg-white pl-8 pr-3 text-sm dark:border-gray-700 dark:bg-gray-900" />
        </label>
        <select aria-label="Size" value={filter.shape ?? ''} onChange={(e) => set({ shape: (e.target.value || null) as MotionShape | null })}
          className="min-h-[40px] rounded-xl border border-gray-300 bg-white px-3 text-sm dark:border-gray-700 dark:bg-gray-900">
          <option value="">Every size</option>
          {SHAPES.map((s) => <option key={s} value={s}>{SHAPE_LABELS[s]}</option>)}
        </select>
        <select aria-label="Footage" value={filter.footage} onChange={(e) => set({ footage: e.target.value as MotionFilter['footage'] })}
          className="min-h-[40px] rounded-xl border border-gray-300 bg-white px-3 text-sm dark:border-gray-700 dark:bg-gray-900">
          <option value="any">Video or animated</option>
          <option value="video">Uses your video</option>
          <option value="animated">Animated only</option>
        </select>
      </div>

      {list.length === 0 ? (
        <p className="rounded-xl border border-dashed border-gray-300 p-6 text-center text-sm text-gray-600 dark:border-gray-700 dark:text-gray-400">
          No video template matches. Try another group or size.
        </p>
      ) : (
        <ul data-testid="motion-grid" className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
          {list.slice(0, limit).map((t) => (
            <li key={t.id}>
              <MotionCard t={t} shape={filter.shape} kit={kit} onOpen={() => setOpen(t)} />
            </li>
          ))}
        </ul>
      )}

      {list.length > limit && (
        <div className="text-center">
          <button type="button" onClick={() => setLimit((n) => n + PAGE)}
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

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (typeof IntersectionObserver === 'undefined') { setNear(true); return; }
    const io = new IntersectionObserver((entries) => { if (entries.some((e) => e.isIntersecting)) { setNear(true); io.disconnect(); } }, { rootMargin: '300px' });
    io.observe(el);
    return () => io.disconnect();
  }, []);

  useEffect(() => {
    const canvas = ref.current;
    if (!near || !kit || !canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    try {
      const inst = kit.createInstance(id, { size: shape });
      const tpl = kit.templateById(id);
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      kit.renderInstance(ctx, inst, tpl?.posterTime ?? inst.duration / 2, {}, { width: canvas.width, height: canvas.height });
    } catch {
      /* A template that cannot draw leaves the dark placeholder; the preview reports it. */
    }
  }, [near, kit, id, shape]);

  const scale = 480 / Math.max(width, height);
  return (
    <canvas ref={ref} width={Math.round(width * scale)} height={Math.round(height * scale)} aria-hidden
      className="absolute inset-0 m-auto max-h-full max-w-full" style={{ aspectRatio: `${width} / ${height}` }} />
  );
}
