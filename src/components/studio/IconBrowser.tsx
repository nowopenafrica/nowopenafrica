import { useMemo, useRef, useState } from 'react';
import { icons } from 'lucide-react';
import { Search, Star, X } from 'lucide-react';

import {
  elementsFromSvg, favourites as readFavourites, ICON_SHELVES, iconLabel, markUsed, recent as readRecent,
  searchIcons, toggleFavourite, type IconElement,
} from '../../lib/studio/icons';

/**
 * The icon bank (Create 2.0 stage 2). Loaded only when opened: the full
 * Lucide set is a few hundred kB that a design never needs to RENDER, because
 * an inserted icon carries its own shapes (see lib/studio/icons.ts).
 *
 * Click inserts. The star keeps an icon in Favourites; Recent fills itself.
 */

const ALL = Object.keys(icons).sort();
type IconName = keyof typeof icons;

interface Props {
  onInsert: (name: string, elements: IconElement[]) => void;
  onClose: () => void;
}

export default function IconBrowser({ onInsert, onClose }: Props) {
  const [query, setQuery] = useState('');
  const [favs, setFavs] = useState<string[]>(() => readFavourites());
  const [recents, setRecents] = useState<string[]>(() => readRecent());
  const grid = useRef<HTMLDivElement | null>(null);

  const results = useMemo(() => searchIcons(ALL, query), [query]);
  const known = (names: string[]) => names.filter((n) => n in icons);

  const insert = (name: string, button: HTMLElement) => {
    const svg = button.querySelector('svg');
    if (!svg) return;
    const elements = elementsFromSvg(svg);
    if (!elements.length) return;
    onInsert(name, elements);
    setRecents(markUsed(name));
  };

  const Tile = ({ name }: { name: string }) => {
    const Icon = icons[name as IconName];
    if (!Icon) return null;
    const fav = favs.includes(name);
    return (
      <div className="group relative">
        <button
          type="button"
          onClick={(e) => insert(name, e.currentTarget)}
          title={iconLabel(name)}
          aria-label={`Add ${iconLabel(name)} icon`}
          className="grid aspect-square w-full place-items-center rounded-lg border border-transparent text-gray-700 hover:border-gray-300 hover:bg-gray-50 dark:text-gray-200 dark:hover:border-gray-700 dark:hover:bg-gray-800"
        >
          <Icon size={22} strokeWidth={2} absoluteStrokeWidth={false} />
        </button>
        <button
          type="button"
          onClick={() => setFavs(toggleFavourite(name))}
          aria-label={fav ? `Remove ${iconLabel(name)} from favourites` : `Add ${iconLabel(name)} to favourites`}
          aria-pressed={fav}
          className={`absolute right-0 top-0 grid h-5 w-5 place-items-center rounded ${fav ? 'text-amber-500' : 'text-gray-300 opacity-0 group-hover:opacity-100 focus:opacity-100'}`}
        >
          <Star size={11} fill={fav ? 'currentColor' : 'none'} />
        </button>
      </div>
    );
  };

  const Shelf = ({ label, names }: { label: string; names: string[] }) => {
    const shown = known(names);
    if (!shown.length) return null;
    return (
      <section className="space-y-1">
        <h3 className="text-[11px] font-semibold uppercase tracking-wide text-gray-500">{label}</h3>
        <div className="grid grid-cols-6 gap-0.5">{shown.map((n) => <Tile key={n} name={n} />)}</div>
      </section>
    );
  };

  return (
    <div className="flex h-full flex-col" aria-label="Icons">
      <div className="flex items-center justify-between gap-2 border-b border-gray-100 px-3 py-2 dark:border-gray-800">
        <p className="text-sm font-bold">Icons</p>
        <button type="button" onClick={onClose} aria-label="Close icons" className="grid h-8 w-8 place-items-center rounded-lg hover:bg-gray-100 dark:hover:bg-gray-800">
          <X size={15} />
        </button>
      </div>
      <div className="border-b border-gray-100 p-2 dark:border-gray-800">
        <label className="flex items-center gap-2 rounded-lg border border-gray-300 px-2 dark:border-gray-700">
          <Search size={14} className="text-gray-400" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={`Search ${ALL.length.toLocaleString()} icons`}
            aria-label="Search icons"
            className="min-h-[36px] w-full bg-transparent text-xs outline-none"
          />
        </label>
      </div>
      <div ref={grid} className="flex-1 space-y-3 overflow-y-auto p-2">
        {query.trim() ? (
          results.length ? (
            <div className="grid grid-cols-6 gap-0.5">{results.map((n) => <Tile key={n} name={n} />)}</div>
          ) : (
            <p className="p-4 text-center text-xs text-gray-500">No icon matches “{query.trim()}”. Try a simpler word, like “phone” or “cart”.</p>
          )
        ) : (
          <>
            {favs.length > 0 && <Shelf label="Favourites" names={favs} />}
            {recents.length > 0 && <Shelf label="Recently used" names={recents} />}
            {ICON_SHELVES.map((s) => <Shelf key={s.key} label={s.label} names={s.names} />)}
          </>
        )}
      </div>
      <p className="border-t border-gray-100 px-3 py-1.5 text-[10px] text-gray-400 dark:border-gray-800">
        Lucide icons, ISC licence: free to use in anything you sell or print.
      </p>
    </div>
  );
}
