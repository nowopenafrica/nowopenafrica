import { Minus, Plus } from 'lucide-react';

import SmartImg from '../SmartImg';
import { calmCase, lowestPrice, parsePriceLadder } from '../../lib/businessPage/priceLadder';
import { brandText, btn, muted } from './parts';

const isRealPrice = (p: unknown) => /\d/.test(String(p ?? '')) || /free|contact|ask|request/i.test(String(p ?? ''));

/** What a business does, with the price list an owner typed set out as one. */
export function ServiceList({ services, actionLabel, onAction, onAsk }: {
  services: any[]; actionLabel: string; onAction: (service: any) => void; onAsk: (about: string) => void;
}) {
  const firstLadder = services.findIndex((s) => parsePriceLadder(s.description));
  return (
    <div className="border-b border-gray-300 dark:border-gray-700">
      {services.map((s, i) => {
        const offers = parsePriceLadder(s.description);
        const row = 'border-t border-gray-300 dark:border-gray-700';
        const heading = 'text-[clamp(21px,2.3vw,32px)] leading-tight font-bold text-gray-900 dark:text-white';
        if (offers) {
          const from = lowestPrice(offers);
          return (
            <details key={s.id} open={i === firstLadder} className={`${row} group`}>
              <summary className="flex cursor-pointer list-none items-center gap-4 py-5 min-h-[56px] [&::-webkit-details-marker]:hidden focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--bp)] rounded-md">
                <h3 className={`flex-1 ${heading}`}>{calmCase(s.name)}</h3>
                {from && <span className={`shrink-0 text-sm sm:text-lg ${muted}`}>from {from}</span>}
                <Plus aria-hidden="true" size={22} className={`shrink-0 transition-transform group-open:rotate-45 ${brandText}`} />
              </summary>
              <div className="grid gap-3 pb-7 sm:grid-cols-2 xl:grid-cols-3">
                {offers.map((o) => (
                  <div key={`${o.name}${o.price}`} className="flex flex-col rounded-card border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 p-5">
                    <h4 className="text-lg font-bold leading-snug text-gray-900 dark:text-white">{calmCase(o.name)}</h4>
                    <p className={`mt-1 text-lg font-bold ${brandText}`}>{o.price}</p>
                    {o.details.length > 0 && <p className={`mt-2 text-[15px] leading-relaxed ${muted}`}>{o.details.join(', ').replace(/([.:]),/g, '$1')}</p>}
                    <button type="button" onClick={() => onAsk(`${calmCase(s.name)}: ${calmCase(o.name)}`)} className={`mt-auto pt-3 min-h-[44px] self-start text-[15px] font-bold underline underline-offset-4 ${brandText}`}>
                      Ask about this
                    </button>
                  </div>
                ))}
              </div>
            </details>
          );
        }
        return (
          <div key={s.id} className={`${row} py-5 flex flex-col sm:flex-row sm:items-center gap-x-8 gap-y-3`}>
            {(s.image_url || s.image) && <SmartImg src={s.image_url || s.image} alt="" className="h-40 sm:h-24 w-full sm:w-36 shrink-0 rounded-card object-cover" />}
            <div className="flex-1 min-w-0">
              <h3 className={heading}>{calmCase(s.name)}</h3>
              {s.description && <p className={`mt-1.5 max-w-[70ch] text-base whitespace-pre-line ${muted}`}>{s.description}</p>}
            </div>
            {isRealPrice(s.price) && <p className={`shrink-0 text-lg font-bold ${brandText}`}>{s.price}</p>}
            <button type="button" onClick={() => onAction(s)} aria-label={`${actionLabel}: ${s.name}`} className={`${btn.base} ${btn.outline} shrink-0 self-start sm:self-auto`}>
              {actionLabel}
            </button>
          </div>
        );
      })}
    </div>
  );
}

/** Products or a menu, under the owner's own headings. */
export function ProductList({ products, actionLabel, onAction, inCart }: {
  products: any[]; actionLabel: string; onAction: (product: any, change: number) => void;
  /** Present when the business takes orders: how many of this are in the basket. */
  inCart?: (id: string) => number;
}) {
  const categoryOf = (p: any) => String(p.menu_category || p.product_category || p.fashion_category || p.med_category || '').trim();
  // A heading over a single item leaves most of the row empty, so headings are
  // used only when they gather something; otherwise the item carries its own.
  const headed = products.length >= 3 * new Set(products.map(categoryOf)).size;
  const groups = new Map<string, any[]>();
  products.forEach((p) => {
    const key = headed ? categoryOf(p) : '';
    groups.set(key, [...(groups.get(key) ?? []), p]);
  });

  const control = (p: any) => {
    const count = inCart?.(String(p.id)) ?? 0;
    if (inCart && p.stock_quantity === 0) return <span className={`text-sm ${muted}`}>Sold out</span>;
    if (!count) {
      return (
        <button type="button" onClick={() => onAction(p, 1)} aria-label={`${actionLabel}: ${p.name}`} className={`${btn.base} ${btn.brand} !min-h-[44px] !px-4 !text-[15px]`}>
          {actionLabel}
        </button>
      );
    }
    const step = 'inline-flex h-11 w-11 items-center justify-center rounded-control bg-[var(--bp)] text-white hover:bg-[var(--bp-hover)]';
    return (
      <div className="flex items-center gap-2">
        <button type="button" className={step} aria-label={`One less ${p.name}`} onClick={() => onAction(p, -1)}><Minus size={16} /></button>
        <span className="min-w-6 text-center font-bold tabular-nums text-gray-900 dark:text-white" aria-live="polite">{count}</span>
        <button type="button" className={step} aria-label={`One more ${p.name}`} onClick={() => onAction(p, 1)}><Plus size={16} /></button>
      </div>
    );
  };

  return (
    <div className="space-y-12">
      {[...groups].map(([name, items]) => {
        const pictured = items.filter((p) => p.image_url);
        const plain = items.filter((p) => !p.image_url);
        return (
          <div key={name || 'all'}>
            {name && groups.size > 1 && <h3 className="mb-4 text-2xl font-bold text-gray-900 dark:text-white">{name}</h3>}
            {pictured.length > 0 && (
              <ul className="grid grid-cols-1 min-[480px]:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4 gap-5">
                {pictured.map((p) => (
                  <li key={p.id} className="flex flex-col overflow-hidden rounded-card border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900">
                    <SmartImg src={p.image_url} alt={p.name} className="aspect-[4/3] w-full object-cover" />
                    <div className="flex flex-1 flex-col p-4">
                      {!headed && categoryOf(p) && <p className={`mb-1 text-sm ${muted}`}>{categoryOf(p)}</p>}
                      <h4 className="text-lg font-bold leading-snug text-gray-900 dark:text-white">{p.name}</h4>
                      {p.description && <p className={`mt-1 text-[15px] line-clamp-3 ${muted}`}>{p.description}</p>}
                      <div className="mt-auto flex flex-wrap items-center justify-between gap-3 pt-4">
                        <span className={`text-lg font-bold ${brandText}`}>{p.price}</span>
                        {control(p)}
                      </div>
                    </div>
                  </li>
                ))}
              </ul>
            )}
            {plain.length > 0 && (
              <ul className={`grid gap-x-14 lg:grid-cols-2 ${pictured.length ? 'mt-6' : ''}`}>
                {plain.map((p) => (
                  <li key={p.id} className="flex items-center gap-4 border-t border-gray-300 dark:border-gray-700 py-4">
                    <div className="min-w-0 flex-1">
                      <h4 className="text-lg font-bold leading-snug text-gray-900 dark:text-white">{p.name}</h4>
                      {p.description && <p className={`text-[15px] ${muted}`}>{p.description}</p>}
                      {p.price && <p className={`mt-0.5 font-bold ${brandText}`}>{p.price}</p>}
                    </div>
                    {control(p)}
                  </li>
                ))}
              </ul>
            )}
          </div>
        );
      })}
    </div>
  );
}
