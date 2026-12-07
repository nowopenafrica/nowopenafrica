import { useEffect, useRef, useState } from 'react';
import { ExternalLink, Loader2, Search, X } from 'lucide-react';
import {
  creditLine, searchStock, stockHealth, stockProblem, STOCK_COLOURS, STOCK_SUGGESTIONS, STOCK_TABS,
  type StockAsset, type StockColour, type StockHealth, type StockKind, type StockOrientation,
} from '../../lib/studio/stockAssets';

/**
 * Stock asset browser (Create stage 01a): search Magnific/Freepik from inside
 * the design editor and preview what is there, with creator credit and a
 * free/premium label on every result.
 *
 * It deliberately has NO "add to design" button. Whether NowOpen may let its
 * customers place provider assets in their designs is an open licence
 * question; a button that did nothing, or did something unlicensed, would be
 * worse than saying so. The panel says so once, at the top.
 *
 * Loaded lazily: nothing here, and no request, happens until the rail button
 * is pressed.
 */
export default function StockAssetBrowser({ onClose }: { onClose: () => void }) {
  const [health, setHealth] = useState<StockHealth | null>(null);
  const [kind, setKind] = useState<StockKind>('photo');
  const [term, setTerm] = useState('');
  const [submitted, setSubmitted] = useState<string | null>(null);
  const [orientation, setOrientation] = useState<StockOrientation | ''>('');
  const [colour, setColour] = useState<StockColour | ''>('');
  const [includePremium, setIncludePremium] = useState(false);
  const [assets, setAssets] = useState<StockAsset[]>([]);
  const [page, setPage] = useState(1);
  const [lastPage, setLastPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [open, setOpen] = useState<StockAsset | null>(null);
  const request = useRef(0);

  useEffect(() => {
    let live = true;
    void stockHealth().then((h) => {
      if (!live) return;
      setHealth(h);
      if (h.enabledKinds.length && !h.enabledKinds.includes('photo')) setKind(h.enabledKinds[0]);
    });
    return () => { live = false; };
  }, []);

  const tabs = STOCK_TABS.filter((t) => health?.enabledKinds.includes(t.kind));
  const isResource = kind === 'photo' || kind === 'vector' || kind === 'psd';

  // Runs a search for the submitted term. A newer request supersedes an older
  // one, so a slow first page can never overwrite a later search.
  const run = async (nextPage: number, append: boolean) => {
    if (submitted === null) return;
    if (kind === 'video' && !submitted) {
      request.current++;
      setAssets([]);
      setBusy(false);
      setProblem('Type what the video should show.');
      return;
    }
    const mine = ++request.current;
    setBusy(true);
    setProblem(null);
    const res = await searchStock({
      kind,
      term: submitted,
      page: nextPage,
      orientation: orientation || undefined,
      colour: isResource && colour ? colour : undefined,
      licence: includePremium && health?.showPremium ? 'all' : 'free',
    });
    if (mine !== request.current) return;
    setBusy(false);
    if (!res.ok) {
      setProblem(stockProblem(res.reason));
      if (!append) setAssets([]);
      return;
    }
    setAssets((prev) => (append ? [...prev, ...res.assets.filter((a) => !prev.some((p) => p.id === a.id))] : res.assets));
    setPage(res.page);
    setLastPage(res.lastPage);
    setTotal(res.total);
  };

  useEffect(() => {
    void run(1, false);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- re-run when the search inputs change, not when run is recreated
  }, [submitted, kind, orientation, colour, includePremium]);

  const submit = (value: string) => {
    const v = value.trim();
    if (kind === 'video' && !v) {
      setProblem('Type what the video should show.');
      return;
    }
    setTerm(value);
    setSubmitted(v);
  };

  const searchable = health?.searchEnabled === true;

  return (
    <div className="flex h-full flex-col" aria-label="Stock assets">
      <div className="flex items-center justify-between gap-2 border-b border-gray-100 px-3 py-2 dark:border-gray-800">
        <h2 className="text-sm font-semibold text-gray-900 dark:text-gray-100">Stock assets</h2>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close stock assets"
          className="grid h-8 w-8 place-items-center rounded-lg text-gray-500 hover:bg-gray-100 dark:hover:bg-gray-800 [@media(pointer:coarse)]:min-h-[44px] [@media(pointer:coarse)]:min-w-[44px]"
        >
          <X size={16} />
        </button>
      </div>

      {health === null && (
        <div className="grid flex-1 place-items-center text-gray-400"><Loader2 size={18} className="animate-spin" /></div>
      )}

      {health !== null && !searchable && (
        <p className="m-3 rounded-lg bg-gray-50 p-3 text-xs text-gray-600 dark:bg-gray-800/60 dark:text-gray-300">
          {health.configured
            ? 'Stock search is switched off by an administrator.'
            : 'Stock search is not set up on this site yet. Your own uploads and the NowOpen library still work as before.'}
        </p>
      )}

      {searchable && (
        <>
          <p className="mx-3 mt-2 rounded-lg bg-amber-50 px-2.5 py-2 text-[11px] leading-snug text-amber-900 dark:bg-amber-900/20 dark:text-amber-200">
            Preview only for now. Adding stock assets to your design is not available yet while we confirm the licence terms. Open an asset on Freepik to see its licence.
          </p>

          <div role="tablist" aria-label="Asset type" className="flex gap-1 overflow-x-auto px-3 pt-2">
            {tabs.map((t) => (
              <button
                key={t.kind}
                type="button"
                role="tab"
                aria-selected={kind === t.kind}
                onClick={() => { setKind(t.kind); setAssets([]); }}
                className={`shrink-0 rounded-full px-3 py-1 text-xs font-medium transition ${
                  kind === t.kind
                    ? 'bg-gray-900 text-white dark:bg-white dark:text-gray-900'
                    : 'text-gray-600 hover:bg-gray-100 dark:text-gray-300 dark:hover:bg-gray-800'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          <form
            onSubmit={(e) => { e.preventDefault(); submit(term); }}
            className="mx-3 mt-2 flex items-center gap-1 rounded-lg border border-gray-200 px-2 focus-within:border-gray-400 dark:border-gray-700"
          >
            <Search size={14} className="shrink-0 text-gray-400" />
            <input
              type="search"
              value={term}
              onChange={(e) => setTerm(e.target.value)}
              placeholder="Describe what you need"
              aria-label="Search stock assets"
              maxLength={120}
              className="min-w-0 flex-1 bg-transparent py-2 text-base text-gray-900 outline-none sm:text-sm dark:text-gray-100"
            />
          </form>

          <div className="mx-3 mt-2 flex flex-wrap items-center gap-2 text-xs">
            <label className="flex items-center gap-1 text-gray-600 dark:text-gray-300">
              <span className="sr-only">Orientation</span>
              <select
                value={orientation}
                onChange={(e) => setOrientation(e.target.value as StockOrientation | '')}
                className="rounded-md border border-gray-200 bg-white px-1.5 py-1 dark:border-gray-700 dark:bg-gray-900"
              >
                <option value="">Any shape</option>
                <option value="landscape">Landscape</option>
                <option value="portrait">Portrait</option>
                <option value="square">Square</option>
              </select>
            </label>
            {health.showPremium && (
              <label className="flex items-center gap-1 text-gray-600 dark:text-gray-300">
                <input type="checkbox" checked={includePremium} onChange={(e) => setIncludePremium(e.target.checked)} />
                Include premium
              </label>
            )}
          </div>

          {isResource && (
            <div className="mx-3 mt-2 flex flex-wrap gap-1" role="radiogroup" aria-label="Colour">
              <button
                type="button"
                role="radio"
                aria-checked={colour === ''}
                onClick={() => setColour('')}
                className={`rounded-full border px-2 text-[11px] ${colour === '' ? 'border-gray-900 dark:border-white' : 'border-gray-200 dark:border-gray-700'}`}
              >
                Any colour
              </button>
              {STOCK_COLOURS.map((c) => (
                <button
                  key={c}
                  type="button"
                  role="radio"
                  aria-checked={colour === c}
                  aria-label={c}
                  title={c}
                  onClick={() => setColour(colour === c ? '' : c)}
                  className={`h-5 w-5 rounded-full border ${colour === c ? 'ring-2 ring-gray-900 ring-offset-1 dark:ring-white' : 'border-gray-300'}`}
                  style={{ background: c }}
                />
              ))}
            </div>
          )}

          <div className="mt-2 min-h-0 flex-1 overflow-y-auto px-3 pb-3">
            {submitted === null && (
              <div className="mt-2">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-gray-500">Try</p>
                <div className="mt-1 flex flex-wrap gap-1">
                  {STOCK_SUGGESTIONS.map((s) => (
                    <button
                      key={s}
                      type="button"
                      onClick={() => submit(s)}
                      className="rounded-full border border-gray-200 px-2.5 py-1 text-xs text-gray-700 hover:border-gray-400 dark:border-gray-700 dark:text-gray-200"
                    >
                      {s}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {problem && <p role="alert" className="mt-2 text-xs text-rose-600">{problem}</p>}

            {submitted !== null && !busy && !problem && assets.length === 0 && (
              <p className="mt-3 text-xs text-gray-500">Nothing found. Try fewer or different words{includePremium ? '' : ', or include premium'}.</p>
            )}

            {assets.length > 0 && (
              <>
                <p className="mt-1 text-[11px] text-gray-500">{total.toLocaleString()} results</p>
                <ul className={`mt-1 grid gap-2 ${kind === 'icon' ? 'grid-cols-4' : 'grid-cols-2'}`}>
                  {assets.map((a) => (
                    <li key={`${a.kind}-${a.id}`}>
                      <button
                        type="button"
                        onClick={() => setOpen(a)}
                        className="group relative block w-full overflow-hidden rounded-lg border border-gray-100 bg-gray-50 text-left dark:border-gray-800 dark:bg-gray-800"
                        aria-label={`${a.title}, ${a.premium ? 'premium' : 'free'}. Show details`}
                      >
                        <img
                          src={a.previewUrl}
                          alt=""
                          loading="lazy"
                          decoding="async"
                          referrerPolicy="no-referrer"
                          className={`w-full ${kind === 'icon' ? 'aspect-square object-contain p-2' : 'aspect-[4/3] object-cover'}`}
                        />
                        <span className={`absolute left-1 top-1 rounded px-1 py-px text-[10px] font-semibold ${
                          a.premium ? 'bg-gray-900/80 text-amber-300' : 'bg-white/90 text-emerald-700'
                        }`}
                        >
                          {a.premium ? 'Premium' : 'Free'}
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
                {page < lastPage && (
                  <button
                    type="button"
                    onClick={() => void run(page + 1, true)}
                    disabled={busy}
                    className="mt-3 w-full rounded-lg border border-gray-200 py-2 text-xs font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-50 dark:border-gray-700 dark:text-gray-200 dark:hover:bg-gray-800"
                  >
                    Load more
                  </button>
                )}
              </>
            )}

            {busy && <div className="mt-3 grid place-items-center text-gray-400"><Loader2 size={16} className="animate-spin" /></div>}
          </div>
        </>
      )}

      {open && (
        <div className="border-t border-gray-100 p-3 text-xs dark:border-gray-800" aria-live="polite">
          <div className="flex items-start justify-between gap-2">
            <p className="font-semibold text-gray-900 dark:text-gray-100">{open.title}</p>
            <button type="button" onClick={() => setOpen(null)} aria-label="Close details" className="text-gray-400 hover:text-gray-700"><X size={14} /></button>
          </div>
          {open.kind === 'video' && open.motionPreviewUrl ? (
            <video src={open.motionPreviewUrl} poster={open.previewUrl} muted loop autoPlay playsInline className="mt-2 w-full rounded-md" />
          ) : null}
          <p className="mt-1 text-gray-600 dark:text-gray-300">
            {open.premium ? 'Premium: needs a paid Freepik licence.' : 'Free: needs credit to the creator and Freepik.'}
            {open.durationSeconds ? ` · ${Math.round(open.durationSeconds)}s` : ''}
          </p>
          <p className="mt-0.5 text-gray-500">{creditLine(open)}</p>
          <div className="mt-2 flex flex-wrap gap-3">
            {open.pageUrl && (
              <a href={open.pageUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 font-medium text-violet-700 hover:underline dark:text-violet-300">
                Open on Freepik <ExternalLink size={12} />
              </a>
            )}
            {open.licenceUrl && (
              <a href={open.licenceUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-gray-600 hover:underline dark:text-gray-300">
                Licence <ExternalLink size={12} />
              </a>
            )}
            {open.creatorUrl && (
              <a href={open.creatorUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-gray-600 hover:underline dark:text-gray-300">
                Creator <ExternalLink size={12} />
              </a>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
