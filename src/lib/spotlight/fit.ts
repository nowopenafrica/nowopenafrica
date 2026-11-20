/**
 * The largest whole pixel size at which `fits(px)` holds, between min and max.
 *
 * When even `min` does not fit, the text is set at `min` and reported as
 * overflowing: a headline is never clipped silently, and the quality score
 * blocks approval until somebody shortens it.
 */
export function shrinkToFit(fits: (px: number) => boolean, max: number, min: number): { px: number; overflow: boolean } {
  const hi0 = Math.max(Math.round(max), Math.round(min));
  const lo0 = Math.round(min);
  if (fits(hi0)) return { px: hi0, overflow: false };
  if (!fits(lo0)) return { px: lo0, overflow: true };
  let lo = lo0; let hi = hi0;
  while (hi - lo > 1) {
    const mid = Math.floor((lo + hi) / 2);
    if (fits(mid)) lo = mid; else hi = mid;
  }
  return { px: lo, overflow: false };
}
