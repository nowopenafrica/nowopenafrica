import { useSyncExternalStore } from 'react';

/**
 * Where the playhead is, kept OUTSIDE React state. It moves 60 times a second
 * while a video plays; as state that re-rendered every panel and every clip on
 * every frame. Now only what shows the time listens, and as coarsely as it can.
 */
export class Playhead {
  private at = 0;
  private subs = new Set<() => void>();
  get ms() { return this.at; }
  set(ms: number) {
    const v = Math.max(0, ms);
    if (v === this.at) return;
    this.at = v;
    for (const f of this.subs) f();
  }
  subscribe = (f: () => void) => { this.subs.add(f); return () => { this.subs.delete(f); }; };
}

/** The time, rounded down to `step`, so a component re-renders only when its own display would change. */
export function usePlayhead(p: Playhead, step = 1): number {
  const read = () => Math.floor(p.ms / step) * step;
  return useSyncExternalStore(p.subscribe, read, read);
}
