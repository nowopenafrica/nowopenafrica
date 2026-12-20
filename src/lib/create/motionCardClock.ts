/**
 * One clock for every playing motion card on Create (2026-12-20, founder:
 * "motion animation preview enable").
 *
 * A grid of animated canvases is the heaviest thing on the page, so they
 * share a single requestAnimationFrame loop, drawn at most FPS times a
 * second, and only cards on screen are subscribed. Nothing runs while the
 * tab is hidden (the browser stops rAF), and nothing runs at all for anyone
 * who asked their device for reduced motion: they keep the still poster.
 */

export const FPS = 20;
const STEP = 1000 / FPS;

type Tick = (nowMs: number) => void;
const ticks = new Set<Tick>();
let raf = 0;
let last = 0;

function loop(now: number) {
  raf = requestAnimationFrame(loop);
  if (now - last < STEP) return;
  last = now;
  for (const t of ticks) {
    try { t(now); } catch { /* one card failing must not stop the others */ }
  }
}

/** Draw `tick` on the shared clock until the returned function is called. */
export function onCardFrame(tick: Tick): () => void {
  ticks.add(tick);
  if (!raf && typeof requestAnimationFrame === 'function') raf = requestAnimationFrame(loop);
  return () => {
    ticks.delete(tick);
    if (ticks.size === 0 && raf) { cancelAnimationFrame(raf); raf = 0; }
  };
}

export function prefersReducedMotion(): boolean {
  return typeof window !== 'undefined' && typeof window.matchMedia === 'function'
    && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/** Where a looping preview is after `elapsedMs`, in the template's own time units (seconds). */
export function loopTime(elapsedMs: number, duration: number): number {
  if (!(duration > 0)) return 0;
  return ((elapsedMs / 1000) % duration + duration) % duration;
}

/** Retry a failed load a few times before giving up (a dropped connection, a deploy mid-visit). */
export async function withRetry<T>(load: () => Promise<T>, tries = 3, waitMs = 1500): Promise<T> {
  let err: unknown;
  for (let i = 0; i < tries; i += 1) {
    try { return await load(); } catch (e) {
      err = e;
      if (i < tries - 1) await new Promise((r) => setTimeout(r, waitMs * (i + 1)));
    }
  }
  throw err;
}
