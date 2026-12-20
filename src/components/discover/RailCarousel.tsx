import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';

/*
 * One row of cards that scrolls sideways, as many across as the home grid
 * (2 up to 8, from useGridColumns). The arrows move one full row of cards; on
 * a phone the row is swiped. Cards are added in batches as the row nears its
 * end, so a rail of hundreds of businesses does not draw them all at once.
 */
const BATCH_PAGES = 3;

export default function RailCarousel<T>({
  items, cols, label, itemKey, renderItem,
}: {
  items: T[];
  cols: number;
  /** Names the rail for the arrow buttons, e.g. "Open now". */
  label: string;
  itemKey: (item: T) => string;
  renderItem: (item: T) => ReactNode;
}) {
  const rowRef = useRef<HTMLDivElement>(null);
  const [count, setCount] = useState(() => cols * BATCH_PAGES);
  const [atStart, setAtStart] = useState(true);
  const [atEnd, setAtEnd] = useState(false);
  const shown = Math.min(items.length, Math.max(count, cols * BATCH_PAGES));

  const measure = useCallback(() => {
    const el = rowRef.current;
    if (!el) return;
    const left = el.scrollLeft;
    const room = el.scrollWidth - el.clientWidth;
    setAtStart(left <= 2);
    setAtEnd(left >= room - 2 && shown >= items.length);
    // Within one row of the end: draw the next batch before it is reached.
    if (left >= room - el.clientWidth && shown < items.length) setCount(shown + cols * BATCH_PAGES);
  }, [shown, items.length, cols]);

  useEffect(() => {
    measure();
    const el = rowRef.current;
    if (!el) return;
    el.addEventListener('scroll', measure, { passive: true });
    window.addEventListener('resize', measure);
    return () => { el.removeEventListener('scroll', measure); window.removeEventListener('resize', measure); };
  }, [measure]);

  const move = (dir: -1 | 1) => {
    const el = rowRef.current;
    if (!el) return;
    const gap = parseFloat(getComputedStyle(el).columnGap) || 0;
    el.scrollBy({ left: dir * (el.clientWidth + gap), behavior: 'smooth' });
  };

  const arrow = 'absolute top-1/3 z-10 hidden h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full border border-gray-200 bg-white text-gray-700 shadow-md transition hover:bg-gray-50 disabled:pointer-events-none disabled:opacity-0 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-200 dark:hover:bg-gray-700 md:flex';

  return (
    <div className="relative">
      <button type="button" onClick={() => move(-1)} disabled={atStart} aria-label={`Scroll ${label} left`} className={`${arrow} -left-3`}>
        <ChevronLeft size={18} />
      </button>
      <div
        ref={rowRef}
        data-testid="rail-row"
        className="no-scrollbar flex snap-x snap-mandatory overflow-x-auto scroll-smooth gap-2 sm:gap-3 lg:gap-4 [--gap:0.5rem] sm:[--gap:0.75rem] lg:[--gap:1rem]"
      >
        {items.slice(0, shown).map((item) => (
          <div key={itemKey(item)} className="flex-none snap-start"
            style={{ width: `calc((100% - ${cols - 1} * var(--gap)) / ${cols})` }}>
            {renderItem(item)}
          </div>
        ))}
      </div>
      <button type="button" onClick={() => move(1)} disabled={atEnd} aria-label={`Scroll ${label} right`} className={`${arrow} -right-3`}>
        <ChevronRight size={18} />
      </button>
    </div>
  );
}
