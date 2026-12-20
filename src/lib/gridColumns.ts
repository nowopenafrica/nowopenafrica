import { useEffect, useState } from 'react';

/*
 * The business card grid shared by Home (ListingExplorer) and Discover:
 * 2, 3, 4, 5, 6, 7, then 8 across (founder, 2026-12-20: Discover matches Home).
 * GRID_COLUMNS_CLASS and gridColumns() must change together, so pages can ask
 * for whole rows and never end on a ragged half row.
 */
export const GRID_COLUMNS_CLASS =
  'grid gap-2 sm:gap-3 lg:gap-4 grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 2xl:grid-cols-7 3xl:grid-cols-8';

export const gridColumns = (w: number) =>
  (w >= 1800 ? 8 : w >= 1536 ? 7 : w >= 1280 ? 6 : w >= 1024 ? 5 : w >= 768 ? 4 : w >= 640 ? 3 : 2);

/** Columns the grid shows at the current window width, kept up to date on resize. */
export function useGridColumns(): number {
  const [cols, setCols] = useState(() => (typeof window === 'undefined' ? 4 : gridColumns(window.innerWidth)));
  useEffect(() => {
    const onResize = () => setCols(gridColumns(window.innerWidth));
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);
  return cols;
}
