import { useEffect, useMemo, useState } from 'react';
import { Clapperboard, LayoutTemplate, Loader2, Search, X } from 'lucide-react';
import { BANK_DESIGNS } from '../../lib/create/templateBankData';
import { bankPreview, type BankDesign } from '../../lib/create/templateBank';
import { searchBank } from '../../lib/create/templateBankSearch';
import {
  familiesOf, filterMotion, lengthLabel, loadMotionCatalogue, loadMotionVisibility, NO_FILTER,
  shownMotionTemplates, STATUS_LABELS, type ShownMotionTemplate,
} from '../../lib/create/motionTemplates';

/*
 * The NowOpen Create template library, inside the editors (founder, 12-20:
 * "accessible directly from the video editor and design editor").
 *
 * One panel for both editors: the ready-made designs (the Template Bank) and
 * the video templates this visitor may see (published rows; admins see
 * drafts, marked). Each editor decides what picking one does. The panel is a
 * lazy chunk, so an editor that never opens it pays nothing for it.
 */

export type LibraryTab = 'design' | 'video';

const PAGE = 30;

export default function TemplateLibraryPanel({
  initialTab = 'design', onDesign, onVideo, onClose, designHint, videoHint,
}: {
  initialTab?: LibraryTab;
  onDesign: (d: BankDesign) => void;
  onVideo: (t: ShownMotionTemplate) => void;
  onClose: () => void;
  /** What picking a design does in this editor, said under the tabs. */
  designHint: string;
  videoHint: string;
}) {
  const [tab, setTab] = useState<LibraryTab>(initialTab);
  const [query, setQuery] = useState('');
  const [family, setFamily] = useState<string | null>(null);
  const [limit, setLimit] = useState(PAGE);
  const [videos, setVideos] = useState<ShownMotionTemplate[] | null>(null);
  const [videoError, setVideoError] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    void (async () => {
      const vis = await loadMotionVisibility();
      if (vis.state === 'error') { if (live) setVideoError('Video templates could not load. Check your connection.'); return; }
      const cat = await loadMotionCatalogue();
      if (live) setVideos(shownMotionTemplates(cat.templates, vis, import.meta.env.DEV));
    })().catch(() => { if (live) setVideoError('Video templates could not load. Check your connection.'); });
    return () => { live = false; };
  }, []);

  useEffect(() => { setLimit(PAGE); }, [tab, query, family]);

  const designs = useMemo(() => {
    const q = query.trim();
    if (q.length < 2) return BANK_DESIGNS;
    const found = searchBank(q, BANK_DESIGNS).designs;
    if (found.length) return found;
    const lc = q.toLowerCase();
    return BANK_DESIGNS.filter((d) => `${d.title} ${d.name} ${d.brand}`.toLowerCase().includes(lc));
  }, [query]);

  const families = useMemo(() => familiesOf(videos ?? []), [videos]);
  const shownVideos = useMemo(
    () => filterMotion(videos ?? [], { ...NO_FILTER, family, query }),
    [videos, family, query],
  );

  const count = tab === 'design' ? designs.length : shownVideos.length;

  return (
    <div className="flex h-full flex-col bg-white dark:bg-gray-900" data-testid="template-library" role="dialog" aria-label="Templates">
      <div className="flex items-center justify-between gap-2 border-b border-gray-200 px-3 py-2 dark:border-gray-800">
        <h2 className="text-sm font-semibold text-gray-900 dark:text-white">Templates</h2>
        <button type="button" onClick={onClose} className="rounded p-1 hover:bg-gray-100 dark:hover:bg-gray-800" aria-label="Close templates"><X size={16} /></button>
      </div>

      <div className="space-y-2 px-3 pt-2">
        <div role="tablist" aria-label="Kind of template" className="grid grid-cols-2 gap-1 rounded-lg bg-gray-100 p-1 dark:bg-gray-800">
          {([['design', 'Designs', LayoutTemplate, BANK_DESIGNS.length], ['video', 'Video', Clapperboard, videos?.length ?? null]] as const).map(([k, label, Icon, n]) => (
            <button key={k} type="button" role="tab" aria-selected={tab === k} data-library-tab={k} onClick={() => setTab(k)}
              className={`inline-flex min-h-[36px] items-center justify-center gap-1.5 rounded-md text-xs font-semibold ${tab === k ? 'bg-white text-gray-900 shadow-sm dark:bg-gray-900 dark:text-white' : 'text-gray-600 dark:text-gray-400'}`}>
              <Icon size={14} /> {label}{n !== null && <span className="tabular-nums text-gray-500">{n.toLocaleString()}</span>}
            </button>
          ))}
        </div>
        <label className="relative block">
          <span className="sr-only">Search templates</span>
          <Search size={14} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-gray-400" />
          <input type="search" value={query} onChange={(e) => setQuery(e.target.value)}
            placeholder={tab === 'design' ? 'Search: flyer, menu, sale…' : 'Search: opening, product, wedding…'}
            className="w-full rounded-lg border border-gray-300 bg-white py-2 pl-8 pr-2 text-sm dark:border-gray-700 dark:bg-gray-900" />
        </label>
        {tab === 'video' && families.length > 1 && (
          <div className="flex gap-1 overflow-x-auto pb-1" aria-label="Video template groups">
            {[{ family: null as string | null, count: videos?.length ?? 0 }, ...families].map((f) => (
              <button key={f.family ?? 'all'} type="button" onClick={() => setFamily(f.family)} aria-pressed={family === f.family}
                className={`shrink-0 rounded-full border px-2.5 py-1 text-[11px] ${family === f.family ? 'border-gray-900 bg-gray-900 text-white dark:border-white dark:bg-white dark:text-gray-900' : 'border-gray-300 text-gray-700 dark:border-gray-700 dark:text-gray-300'}`}>
                {f.family ?? 'All'} · {f.count}
              </button>
            ))}
          </div>
        )}
        <p className="text-[11px] text-gray-500">{tab === 'design' ? designHint : videoHint}</p>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto px-3 pb-3 pt-2">
        {tab === 'video' && videos === null && !videoError && (
          <div className="grid h-32 place-items-center"><Loader2 size={16} className="animate-spin text-gray-400" aria-label="Loading video templates" /></div>
        )}
        {tab === 'video' && videoError && <p className="text-sm text-red-600">{videoError}</p>}
        {tab === 'video' && videos !== null && videos.length === 0 && (
          <p className="text-sm text-gray-500">No video templates are published yet.</p>
        )}
        {count === 0 && (tab === 'design' || (videos?.length ?? 0) > 0) && (
          <p className="text-sm text-gray-500">Nothing matches “{query}”. Try another word.</p>
        )}

        <ul className="grid grid-cols-2 gap-2">
          {tab === 'design' && designs.slice(0, limit).map((d) => (
            <li key={d.id}>
              <button type="button" onClick={() => onDesign(d)} data-library-design={d.id}
                className="group w-full overflow-hidden rounded-lg border border-gray-200 text-left hover:border-blue-500 dark:border-gray-700">
                <span className="block bg-gray-100 dark:bg-gray-800" style={{ aspectRatio: `${d.width} / ${d.height}`, maxHeight: 220 }}>
                  <img src={bankPreview(d.id)} alt="" loading="lazy" className="h-full w-full object-contain" />
                </span>
                <span className="block truncate px-2 pt-1 text-[11px] font-semibold text-gray-900 dark:text-white">{d.name}</span>
                <span className="block truncate px-2 pb-1.5 text-[10px] text-gray-500">Demo brand: {d.brand}</span>
              </button>
            </li>
          ))}
          {tab === 'video' && shownVideos.slice(0, limit).map((t) => {
            const s = t.sizes[0];
            return (
              <li key={t.id}>
                <button type="button" onClick={() => onVideo(t)} data-library-video={t.id}
                  className="group w-full overflow-hidden rounded-lg border border-gray-200 text-left hover:border-blue-500 dark:border-gray-700">
                  <span className="relative grid place-items-center bg-gray-900" style={{ aspectRatio: `${s.width} / ${s.height}`, maxHeight: 220 }}>
                    {t.thumb
                      ? <img src={t.thumb} alt="" loading="lazy" className="h-full w-full object-contain" />
                      : <Clapperboard size={20} className="text-gray-500" aria-hidden />}
                    {t.status !== 'published' && (
                      <span className="absolute left-1 top-1 rounded bg-amber-100 px-1.5 py-0.5 text-[9px] font-semibold text-amber-800">
                        {t.status === 'not-in-database' ? 'Not in database' : STATUS_LABELS[t.status]}
                      </span>
                    )}
                  </span>
                  <span className="block truncate px-2 pt-1 text-[11px] font-semibold text-gray-900 dark:text-white">{t.name}</span>
                  <span className="block truncate px-2 pb-1.5 text-[10px] text-gray-500">{lengthLabel(t.durations)} · {t.usesVideo ? 'Your clips' : 'Animated'}</span>
                </button>
              </li>
            );
          })}
        </ul>
        {count > limit && (
          <button type="button" onClick={() => setLimit((n) => n + PAGE)} className="mt-3 w-full rounded-lg border border-gray-300 py-2 text-xs font-semibold dark:border-gray-700">
            Show more ({(count - limit).toLocaleString()} left)
          </button>
        )}
      </div>
    </div>
  );
}
