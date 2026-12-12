import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';

import { bankPreview, type BankDesign } from '../../lib/create/templateBank';
import { BANK_DESIGNS } from '../../lib/create/templateBankData';
import { groupByType, interleaved, placeOf } from '../../lib/create/templateBankGroups';

/**
 * The Template Bank on Create: the studio's own designs, each shown exactly
 * as it was drawn (a picture of the board itself, not a re-draw), filed
 * under its Creative Atlas type. Opening one puts it in the Studio with
 * every word and plain box editable (lib/create/templateBankOpen.ts).
 *
 * Every design is for a fictional demo brand and says DEMO BRAND on it, so
 * the card names the brand as a demo, never as a business on NowOpen.
 */

const FIRST = 12;

export default function TemplateBankSection({ designs = BANK_DESIGNS }: { designs?: readonly BankDesign[] }) {
  const groups = useMemo(() => groupByType(designs), [designs]);
  const [type, setType] = useState<string>('');
  const [all, setAll] = useState(false);

  const mixed = useMemo(() => interleaved(designs), [designs]);
  const shown = type ? groups.find((g) => g.slug === type)?.designs ?? [] : mixed;
  const visible = all ? shown : shown.slice(0, FIRST);
  if (designs.length === 0) return null;

  return (
    <section data-create-section="template-bank" data-testid="template-bank" aria-labelledby="template-bank-title" className="space-y-3">
      <div>
        <h2 id="template-bank-title" className="text-lg font-bold text-gray-900 dark:text-white">Ready-made designs</h2>
        <p className="mt-1 text-sm text-gray-600 dark:text-gray-400">
          Drawn by the NowOpen studio for demo brands. Open one in the Studio and put in your own words, prices and colours.
        </p>
      </div>

      <div role="group" aria-label="Filter by kind of design" className="flex flex-wrap gap-2">
        {[{ slug: '', label: 'All', count: designs.length }, ...groups.map((g) => ({ slug: g.slug, label: g.label, count: g.designs.length }))].map((chip) => (
          <button
            key={chip.slug || 'all'}
            type="button"
            aria-pressed={type === chip.slug}
            onClick={() => { setType(chip.slug); setAll(false); }}
            className={`rounded-full border px-3 py-1.5 text-xs font-semibold ${type === chip.slug
              ? 'border-green-600 bg-green-600 text-white'
              : 'border-gray-200 bg-white text-gray-700 hover:border-green-400 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-200'}`}
          >
            {chip.label} <span className="opacity-70">{chip.count}</span>
          </button>
        ))}
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        {visible.map((d) => <BankCard key={d.id} design={d} />)}
      </div>

      {!all && shown.length > FIRST && (
        <button
          type="button"
          onClick={() => setAll(true)}
          className="rounded-lg border border-gray-200 bg-white px-4 py-2 text-sm font-semibold text-gray-800 hover:border-green-400 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-100"
        >
          Show {shown.length - FIRST} more
        </button>
      )}
    </section>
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
      className="group block min-w-0 overflow-hidden rounded-xl border border-gray-200 bg-white hover:border-green-400 dark:border-gray-700 dark:bg-gray-800"
    >
      <div className="flex aspect-[4/5] items-center justify-center bg-gray-100 p-2 dark:bg-gray-900">
        <img
          src={bankPreview(design.id)}
          alt={`${design.name}${design.brand ? `, for the demo brand ${design.brand}` : ''}`}
          width={design.width}
          height={design.height}
          loading="lazy"
          decoding="async"
          className="max-h-full max-w-full rounded shadow-sm"
          style={{ aspectRatio: `${design.width} / ${design.height}` }}
        />
      </div>
      <div className="p-2.5">
        <p className="truncate text-[13px] font-bold leading-tight text-gray-900 group-hover:text-green-700 dark:text-white dark:group-hover:text-green-300">
          {design.name}
        </p>
        <p className="mt-0.5 truncate text-[11px] font-semibold text-gray-600 dark:text-gray-300">
          {place.type}{two ? ' · front and back' : ''}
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
