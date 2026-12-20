import type { ReactNode } from 'react';
import { Search } from 'lucide-react';

/**
 * The one filter layout both template shelves on Create share (2026-12-20),
 * so designs on the left and videos on the right read the same way:
 *
 *   [ search ................ ] [ precise kind ▾ ] [ extra ▾ ]
 *   ( Popular ) ( Social posts 54 ) ( Flyers 44 ) ( Menus 11 ) → scrolls
 *
 * The chips are everyday requests in demand order (templateDemand.ts); the
 * select holds every exact kind for someone who knows what they want.
 */

export interface ShelfChip { id: string; label: string; count: number }
export interface KindGroup { label: string; options: { value: string; label: string; count: number }[] }

export default function ShelfControls({
  name, query, onQuery, placeholder, chips, chip, onChip, total, kinds, kind, onKind, extra,
}: {
  /** "designs" / "video templates", for labels read aloud. */
  name: string;
  query: string;
  onQuery: (q: string) => void;
  placeholder: string;
  chips: ShelfChip[];
  chip: string;
  onChip: (id: string) => void;
  total: number;
  kinds: KindGroup[];
  kind: string;
  onKind: (v: string) => void;
  extra?: ReactNode;
}) {
  const pill = (on: boolean) =>
    `inline-flex min-h-[36px] shrink-0 items-center gap-1 rounded-full px-3.5 text-xs font-semibold transition ${on
      ? 'bg-gray-900 text-white shadow-sm dark:bg-white dark:text-gray-900'
      : 'bg-gray-100 text-gray-700 hover:bg-gray-200 dark:bg-gray-800 dark:text-gray-200 dark:hover:bg-gray-700'}`;
  const select = 'min-h-[40px] max-w-[11rem] shrink-0 rounded-xl border border-gray-300 bg-white px-2.5 text-xs font-medium text-gray-800 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-200';

  return (
    <div className="space-y-2.5">
      <div className="flex flex-wrap items-center gap-2">
        <label className="relative min-w-[10rem] flex-1">
          <span className="sr-only">Search {name}</span>
          <Search size={14} aria-hidden className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
          <input
            type="search" value={query} onChange={(e) => onQuery(e.target.value)} placeholder={placeholder}
            className="h-10 w-full rounded-xl border border-gray-300 bg-white pl-8 pr-3 text-sm text-gray-900 placeholder:text-gray-400 focus:border-green-500 focus:outline-none focus:ring-2 focus:ring-green-500/30 dark:border-gray-700 dark:bg-gray-900 dark:text-white"
          />
        </label>
        <select aria-label={`Every kind of ${name}`} value={kind} onChange={(e) => onKind(e.target.value)} className={select}>
          <option value="">Every kind</option>
          {kinds.map((g) => (
            <optgroup key={g.label} label={g.label}>
              {g.options.map((o) => <option key={o.value} value={o.value}>{o.label} ({o.count})</option>)}
            </optgroup>
          ))}
        </select>
        {extra}
      </div>
      <div
        role="group" aria-label={`${name} by request`}
        className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1 [mask-image:linear-gradient(to_right,black_92%,transparent)] [scrollbar-width:none]"
      >
        <button type="button" aria-pressed={!chip} className={pill(!chip)} onClick={() => onChip('')}>
          Popular <span className="font-normal opacity-60">{total}</span>
        </button>
        {chips.map((c) => (
          <button key={c.id} type="button" aria-pressed={chip === c.id} data-request={c.id} className={pill(chip === c.id)} onClick={() => onChip(c.id)}>
            {c.label} <span className="font-normal opacity-60">{c.count}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

export const SHELF_SELECT = 'min-h-[40px] max-w-[11rem] shrink-0 rounded-xl border border-gray-300 bg-white px-2.5 text-xs font-medium text-gray-800 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-200';

/** The heading both template shelves share, so the two sides line up. */
export function ShelfHeading({ id, icon, eyebrow, title, note }: { id: string; icon: ReactNode; eyebrow: string; title: string; note: ReactNode }) {
  return (
    <div>
      <p className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.14em] text-green-700 dark:text-green-400">{icon} {eyebrow}</p>
      <h2 id={id} className="mt-1 text-xl font-bold text-gray-900 sm:text-2xl dark:text-white">{title}</h2>
      <p className="mt-1 text-sm text-gray-600 dark:text-gray-400">{note}</p>
    </div>
  );
}
