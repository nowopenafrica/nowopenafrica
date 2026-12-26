import { LayoutGrid } from 'lucide-react';

import { iconFor } from '../../lib/categoryIcons';

/**
 * The category tiles, under the directory's search bar.
 *
 * Built exactly like Create's NeedTiles and Promote's GoalTiles, in the
 * directory's blue, so the three pages read as one product. Six across on a
 * wide screen, like the cards under them. On a phone they are one swiped row:
 * twelve stacked tiles would put the first business three screens down.
 *
 * `n` is null while the directory is still arriving: the tiles hold their
 * place, and a count is only shown once it is a count of everything.
 */
export default function GroupTiles({ groups, total, all, active, onPick }: {
  groups: { group: string; n: number | null }[];
  /** Every listing, behind the first tile. */
  total: number | null;
  /** No category is chosen, so the first tile is the one in force. */
  all: boolean;
  active: string;
  onPick: (group: string) => void;
}) {
  const tiles = [
    { key: '', label: 'All businesses', n: total, Icon: LayoutGrid, on: all && total !== null },
    ...groups.map(({ group, n }) => ({ key: group, label: group, n, Icon: iconFor(group), on: active === group })),
  ];
  return (
    <ul
      aria-label="Browse by category"
      className="-mx-4 flex snap-x scroll-px-4 gap-2.5 overflow-x-auto px-4 pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden sm:mx-0 sm:grid sm:grid-cols-3 sm:gap-3 sm:overflow-visible sm:px-0 sm:pb-0 lg:grid-cols-4 xl:grid-cols-6"
    >
      {tiles.map(({ key, label, n, Icon, on }) => (
          <li key={key} className="w-[210px] shrink-0 snap-start sm:w-auto sm:min-w-0">
            <button
              type="button"
              data-testid="group-tile"
              aria-pressed={on}
              disabled={n === null}
              onClick={() => onPick(on ? '' : key)}
              className={`flex h-full min-h-[72px] w-full items-center gap-3 rounded-2xl border p-3.5 text-left transition ${
                on
                  ? 'border-blue-500 bg-blue-50 ring-1 ring-blue-500 dark:bg-blue-900/20'
                  : 'border-gray-200 bg-white hover:border-blue-300 hover:shadow-sm dark:border-gray-700 dark:bg-gray-800 dark:hover:border-blue-600'
              }`}
            >
              <span aria-hidden className={`grid h-9 w-9 shrink-0 place-items-center rounded-xl ${on ? 'bg-blue-600 text-white' : 'bg-blue-50 text-blue-600 dark:bg-blue-900/30 dark:text-blue-300'}`}>
                <Icon size={18} />
              </span>
              <span className="min-w-0">
                <span className="block text-sm font-bold leading-snug text-gray-900 dark:text-white">{label}</span>
                <span className="mt-0.5 block text-xs leading-snug text-gray-500 dark:text-gray-400">{n === null ? '\u00a0' : n.toLocaleString()}</span>
              </span>
            </button>
          </li>
      ))}
    </ul>
  );
}
