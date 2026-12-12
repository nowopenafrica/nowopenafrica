import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Search, X } from 'lucide-react';

import { bankPreview, type BankDesign } from '../../lib/create/templateBank';
import { BANK_DESIGNS } from '../../lib/create/templateBankData';
import { groupByFamily, groupByType, interleaved, placeOf } from '../../lib/create/templateBankGroups';
import { searchBank } from '../../lib/create/templateBankSearch';
import { bankTileDesigns } from '../../lib/create/templateBankTiles';

/**
 * The Template Bank on Create: the studio's own designs, each shown exactly
 * as it was drawn (a picture of the board itself, not a re-draw), filed
 * under its Creative Atlas family and type. Opening one puts it in the
 * Studio with every word and plain box editable (lib/create/templateBankOpen.ts).
 *
 * Two parts:
 *   - Results: when somebody has asked for something (the request box, a
 *     need tile, a popular request), the designs for it, best first. The
 *     bank is the first answer on Create; the Premium library follows.
 *   - Library: everything, by family in the order small businesses ask for
 *     them (social and flyers first, 3D and audio last), then by type.
 *
 * Every design is for a fictional demo brand and says DEMO BRAND on it, so
 * the card names the brand as a demo, never as a business on NowOpen.
 */

const FIRST = 12;
const MORE = 24;

/** `reveal`: bring the results into view and move focus to them (a tile or chip was tapped). */
export interface BankAsk { text: string; n: number; reveal?: boolean; /** A bank tile (templateBankTiles.ts): its families, not a word search. */ tile?: string }

export default function TemplateBankSection({
  designs = BANK_DESIGNS, ask = null, onClear,
}: {
  designs?: readonly BankDesign[];
  /** What was asked for; null shows the library alone. */
  ask?: BankAsk | null;
  onClear?: () => void;
}) {
  if (designs.length === 0) return null;
  return (
    <div className="space-y-10">
      {ask && <BankResults key={ask.n} designs={designs} text={ask.text} tile={ask.tile} reveal={!!ask.reveal} onClear={onClear} />}
      <BankLibrary designs={designs} />
    </div>
  );
}

function BankResults({ designs, text, tile, reveal, onClear }: { designs: readonly BankDesign[]; text: string; tile?: string; reveal: boolean; onClear?: () => void }) {
  const found = useMemo(() => {
    if (!tile) return searchBank(text, designs);
    const list = bankTileDesigns(tile, designs);
    return { designs: list, types: groupByType(list).map((g) => g.slug), industry: null };
  }, [text, tile, designs]);
  const [type, setType] = useState('');
  const [shown, setShown] = useState(FIRST);
  const groups = useMemo(() => groupByType(found.designs), [found.designs]);
  const list = type ? found.designs.filter((d) => d.atlasType === type) : found.designs;
  /*
   * A tapped tile or chip: bring the answer into view and move focus to its
   * heading. A typed request leaves the page where it is, so the brief read
   * back under the box stays in sight; the results sit right below it.
   */
  useEffect(() => {
    if (!reveal) return undefined;
    const raf = requestAnimationFrame(() => {
      document.getElementById('bank-results')?.scrollIntoView?.({ behavior: 'smooth', block: 'start' });
      document.getElementById('bank-results-title')?.focus({ preventScroll: true });
    });
    return () => cancelAnimationFrame(raf);
  }, [reveal]);
  const best = found.types[0] ? placeOf(found.types[0]).type : '';

  return (
    <section
      id="bank-results"
      data-create-section="bank-results"
      data-testid="bank-results"
      aria-labelledby="bank-results-title"
      className="scroll-mt-24 rounded-3xl border border-gray-200 bg-gradient-to-b from-green-50/70 to-white p-4 sm:p-6 dark:border-gray-700 dark:from-green-950/30 dark:to-gray-900"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-green-700 dark:text-green-300">Ready-made for you</p>
          <h2 id="bank-results-title" tabIndex={-1} className="mt-1 text-xl focus:outline-none font-bold text-gray-900 sm:text-2xl dark:text-white">
            {found.designs.length > 0 ? <>Designs for “{text}”</> : <>No ready-made design for “{text}” yet</>}
          </h2>
          <p className="mt-1 text-sm text-gray-600 dark:text-gray-400">
            {found.designs.length > 0
              ? <>{found.designs.length} {found.designs.length === 1 ? 'design' : 'designs'}{best ? <>, closest first: {best}</> : null}. Open one and make it yours.</>
              : <>The library below has every ready-made design, and the Premium library follows it.</>}
          </p>
        </div>
        {onClear && (
          <button
            type="button"
            onClick={onClear}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-full border border-gray-300 bg-white px-3 text-sm font-semibold text-gray-700 hover:border-green-400 dark:border-gray-600 dark:bg-gray-800 dark:text-gray-200"
          >
            <X size={14} aria-hidden="true" /> Clear
          </button>
        )}
      </div>

      {groups.length > 1 && (
        <Chips
          label="Filter results by kind of design"
          value={type}
          onChange={(v) => { setType(v); setShown(FIRST); }}
          options={[{ value: '', label: 'All', count: found.designs.length }, ...groups.map((g) => ({ value: g.slug, label: g.label, count: g.designs.length }))]}
        />
      )}

      {list.length > 0 && (
        <>
          <Grid designs={list.slice(0, shown)} />
          {list.length > shown && <MoreButton left={list.length - shown} onClick={() => setShown((n) => n + MORE)} />}
        </>
      )}
    </section>
  );
}

function BankLibrary({ designs }: { designs: readonly BankDesign[] }) {
  const families = useMemo(() => groupByFamily(designs), [designs]);
  const mixed = useMemo(() => interleaved(designs), [designs]);
  const [family, setFamily] = useState('');
  const [type, setType] = useState('');
  const [shown, setShown] = useState(FIRST);
  const [filter, setFilter] = useState('');

  const fam = families.find((f) => f.id === family) ?? null;
  const base = type ? fam?.types.find((t) => t.slug === type)?.designs ?? [] : fam ? fam.designs : mixed;
  const typed = filter.trim().length >= 2 ? searchBank(filter, base).designs : base;
  const kinds = new Set(designs.map((d) => d.atlasType)).size;

  return (
    <section data-create-section="template-bank" data-testid="template-bank" aria-labelledby="template-bank-title" className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-green-700 dark:text-green-300">The NowOpen library</p>
          <h2 id="template-bank-title" className="mt-1 text-xl font-bold text-gray-900 sm:text-2xl dark:text-white">Ready-made designs</h2>
          <p className="mt-1 max-w-2xl text-sm text-gray-600 dark:text-gray-400">
            {designs.length} designs in {kinds} kinds, drawn by the NowOpen studio for demo brands and filed the way the Creative Atlas files creative work.
            Open one in the Studio and put in your own words, prices and colours.
          </p>
        </div>
        <label className="relative w-full sm:w-72">
          <span className="sr-only">Search the ready-made designs</span>
          <Search size={15} aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
          <input
            type="search"
            value={filter}
            onChange={(e) => { setFilter(e.target.value); setShown(FIRST); }}
            placeholder="Search: menu, flyer, shop sign…"
            className="h-11 w-full rounded-full border border-gray-300 bg-white pl-9 pr-4 text-sm text-gray-900 placeholder:text-gray-400 focus:border-green-500 focus:outline-none focus:ring-2 focus:ring-green-500/30 dark:border-gray-600 dark:bg-gray-800 dark:text-white"
          />
        </label>
      </div>

      <div role="group" aria-label="Kinds of creative work" className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1 [scrollbar-width:none]">
        {[{ id: '', label: 'Everything', count: designs.length }, ...families.map((f) => ({ id: f.id, label: f.label, count: f.designs.length }))].map((f) => {
          const on = family === f.id;
          return (
            <button
              key={f.id || 'all'}
              type="button"
              aria-pressed={on}
              data-family={f.id}
              onClick={() => { setFamily(f.id); setType(''); setShown(FIRST); }}
              className={`shrink-0 rounded-full px-4 py-2 text-sm font-semibold transition ${on
                ? 'bg-gray-900 text-white shadow-sm dark:bg-white dark:text-gray-900'
                : 'bg-gray-100 text-gray-700 hover:bg-gray-200 dark:bg-gray-800 dark:text-gray-200 dark:hover:bg-gray-700'}`}
            >
              {f.label} <span className="ml-0.5 font-normal opacity-60">{f.count}</span>
            </button>
          );
        })}
      </div>

      {fam && fam.types.length > 1 && (
        <Chips
          label={`Kinds of ${fam.label.toLowerCase()} design`}
          value={type}
          onChange={(v) => { setType(v); setShown(FIRST); }}
          options={[{ value: '', label: `All ${fam.label.toLowerCase()}`, count: fam.designs.length }, ...fam.types.map((t) => ({ value: t.slug, label: t.label, count: t.designs.length }))]}
        />
      )}

      {typed.length > 0 ? (
        <>
          <Grid designs={typed.slice(0, shown)} />
          {typed.length > shown && <MoreButton left={typed.length - shown} onClick={() => setShown((n) => n + MORE)} />}
        </>
      ) : (
        <p className="rounded-2xl border border-dashed border-gray-300 p-6 text-center text-sm text-gray-600 dark:border-gray-700 dark:text-gray-400">
          No ready-made design matches that here. Try another word, or look under Everything.
        </p>
      )}

      <Link to="/media/atlas" className="inline-flex items-center gap-1.5 text-sm font-semibold text-green-700 hover:underline dark:text-green-300">
        How the Creative Atlas files creative work <ArrowRight size={14} aria-hidden="true" />
      </Link>
    </section>
  );
}

function Chips({ label, value, onChange, options }: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  options: { value: string; label: string; count: number }[];
}) {
  return (
    <div role="group" aria-label={label} className="mt-4 flex flex-wrap gap-2">
      {options.map((o) => (
        <button
          key={o.value || 'all'}
          type="button"
          aria-pressed={value === o.value}
          onClick={() => onChange(o.value)}
          className={`rounded-full border px-3 py-1.5 text-xs font-semibold transition ${value === o.value
            ? 'border-green-600 bg-green-600 text-white'
            : 'border-gray-200 bg-white text-gray-700 hover:border-green-400 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-200'}`}
        >
          {o.label} <span className="opacity-70">{o.count}</span>
        </button>
      ))}
    </div>
  );
}

function Grid({ designs }: { designs: readonly BankDesign[] }) {
  return (
    <ul className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 lg:grid-cols-4 xl:grid-cols-6">
      {designs.map((d) => <li key={d.id} className="min-w-0"><BankCard design={d} /></li>)}
    </ul>
  );
}

function MoreButton({ left, onClick }: { left: number; onClick: () => void }) {
  return (
    <div className="mt-4 flex justify-center">
      <button
        type="button"
        onClick={onClick}
        className="min-h-[44px] rounded-full border border-gray-300 bg-white px-5 text-sm font-semibold text-gray-800 hover:border-green-400 dark:border-gray-600 dark:bg-gray-800 dark:text-gray-100"
      >
        Show {Math.min(left, MORE)} more <span className="font-normal opacity-60">of {left}</span>
      </button>
    </div>
  );
}

function BankCard({ design }: { design: BankDesign }) {
  const place = placeOf(design.atlasType);
  const two = (design.sides?.length ?? 0) > 0;
  return (
    <Link
      to={`/media/studio?bank=${encodeURIComponent(design.id)}`}
      data-testid="bank-card"
      data-bank={design.id}
      className="group block overflow-hidden rounded-2xl border border-gray-200 bg-white transition hover:-translate-y-0.5 hover:border-gray-300 hover:shadow-lg dark:border-gray-700 dark:bg-gray-800"
    >
      <div className="relative flex aspect-[4/5] items-center justify-center bg-gradient-to-br from-gray-100 to-gray-200/70 p-3 dark:from-gray-900 dark:to-gray-950">
        <img
          src={bankPreview(design.id)}
          alt={`${design.name}${design.brand ? `, for the demo brand ${design.brand}` : ''}`}
          width={design.width}
          height={design.height}
          loading="lazy"
          decoding="async"
          className="max-h-full max-w-full rounded-md shadow-md"
          style={{ aspectRatio: `${design.width} / ${design.height}` }}
        />
        <span aria-hidden="true" className="pointer-events-none absolute inset-x-3 bottom-3 translate-y-1 rounded-full bg-gray-900/85 px-3 py-1.5 text-center text-[11px] font-semibold text-white opacity-0 backdrop-blur transition group-hover:translate-y-0 group-hover:opacity-100">
          Open in the Studio
        </span>
      </div>
      <div className="p-3">
        <p className="truncate text-[13px] font-bold leading-tight text-gray-900 group-hover:text-green-700 dark:text-white dark:group-hover:text-green-300">
          {design.name}
        </p>
        <p className="mt-0.5 truncate text-[11px] font-semibold text-gray-600 dark:text-gray-300">
          {place.type}{two ? (design.pageNames ? ` · ${design.pageNames.join(' and ').toLowerCase()}` : ' · front and back') : ''}
        </p>
        {design.brand && (
          <p className="mt-0.5 truncate text-[10px] uppercase tracking-wide text-gray-500 dark:text-gray-400">
            Demo brand: {design.brand}
          </p>
        )}
      </div>
    </Link>
  );
}
