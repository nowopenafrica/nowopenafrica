import {
  BadgePercent, CalendarHeart, Clapperboard, CreditCard, FileImage, MonitorSmartphone, Package, Presentation,
  Share2, Shirt, Signpost, UtensilsCrossed, type LucideIcon,
} from 'lucide-react';

import type { Need, NeedSlug } from '../../lib/create/needs';
import type { BankTile } from '../../lib/create/templateBankTiles';

const BANK_ICON: Record<string, LucideIcon> = { web: MonitorSmartphone, motion: Clapperboard, merch: Shirt };

/** One quiet mark per need, so a row of nine reads at a glance. */
const ICON: Record<NeedSlug, LucideIcon> = {
  stationery: CreditCard,
  brand: Package,
  social: Share2,
  promotions: BadgePercent,
  flyers: FileImage,
  events: CalendarHeart,
  menus: UtensilsCrossed,
  outdoor: Signpost,
  documents: Presentation,
};

/**
 * The need tiles, under the request box.
 *
 * ── ONLY THE NEEDS THAT CAN ANSWER ───────────────────────────────────────
 *
 * The caller passes `shownNeeds` — needs holding at least six finished
 * designs. A tile that opens onto two layouts is a promise the shelf cannot
 * keep, so a thin need is not offered here at all; it is still reached by
 * typing, by an old link or by a popular chip, where the visitor asked for
 * that exact thing.
 *
 * The grid is two across on a phone and three from `sm`, so nine needs sit
 * as a clean 3 × 3 and a shorter list still reads as a deliberate row rather
 * than a broken one.
 */
export default function NeedTiles({
  needs, active, onPick, extra = [], activeExtra = '', onExtra,
}: {
  needs: Need[]; active: NeedSlug | ''; onPick: (need: NeedSlug) => void;
  /** Ready-made-only kinds (templateBankTiles.ts), after the needs: twelve tiles fill four rows of three or three of four. */
  extra?: BankTile[]; activeExtra?: string; onExtra?: (key: string) => void;
}) {
  if (needs.length === 0 && extra.length === 0) return null;
  const items = [
    ...needs.map((n) => ({ key: n.slug, title: n.title, blurb: n.blurb, Icon: ICON[n.slug], on: active === n.slug, pick: () => onPick(n.slug), testid: 'need-tile', data: { 'data-need': n.slug } })),
    ...extra.map((t) => ({ key: `bank-${t.key}`, title: t.title, blurb: t.blurb, Icon: BANK_ICON[t.key] ?? Package, on: activeExtra === t.key, pick: () => onExtra?.(t.key), testid: 'bank-tile', data: { 'data-bank-tile': t.key } })),
  ];
  return (
    <ul className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 sm:gap-3 lg:grid-cols-4" aria-label="What do you need?">
      {items.map(({ key, title, blurb, Icon, on, pick, testid, data }) => {
        return (
          <li key={key} className="min-w-0">
            <button
              type="button"
              data-testid={testid}
              {...data}
              aria-pressed={on}
              onClick={pick}
              className={`group flex h-full w-full min-h-[72px] items-start gap-3 rounded-2xl border p-3.5 text-left transition sm:p-4 ${
                on
                  ? 'border-green-500 bg-green-50 ring-1 ring-green-500 dark:bg-green-900/20'
                  : 'border-gray-200 bg-white hover:border-green-300 hover:shadow-sm dark:border-gray-700 dark:bg-gray-800 dark:hover:border-green-700'
              }`}
            >
              <span
                aria-hidden
                className={`grid h-9 w-9 shrink-0 place-items-center rounded-xl ${
                  on ? 'bg-green-600 text-white' : 'bg-green-50 text-green-600 dark:bg-green-900/30 dark:text-green-300'
                }`}
              >
                <Icon size={18} />
              </span>
              <span className="min-w-0">
                <span className="block text-sm font-bold leading-snug text-gray-900 dark:text-white">{title}</span>
                <span className="mt-0.5 hidden text-xs leading-snug text-gray-500 dark:text-gray-400 sm:block">{blurb}</span>
              </span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}
