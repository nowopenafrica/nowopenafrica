import { useCallback, useEffect, useState } from 'react';

export type ToolKey = 'templates' | 'elements' | 'icons' | 'text' | 'uploads' | 'stock' | 'background' | 'brand' | 'assistant' | 'designs';

const KEY = 'nowopen_design_workspace';
export interface DesignPrefs { panel: boolean; panelW: number; inspector: boolean; inspectorW: number; layers: boolean; layersH: number; tool: ToolKey; snap: boolean; grid: number; margins: boolean; rulers: boolean; lockRatio: boolean; tipsSeen: boolean }
const START: DesignPrefs = { panel: true, panelW: 300, inspector: true, inspectorW: 300, layers: true, layersH: 260, tool: 'templates', snap: true, grid: 0, margins: false, rulers: false, lockRatio: false, tipsSeen: false };

function read(): DesignPrefs {
  try {
    const p = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<DesignPrefs>;
    const n = (v: unknown, d: number, lo: number, hi: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : d);
    return { ...START, ...p, panelW: n(p.panelW, 300, 240, 480), inspectorW: n(p.inspectorW, 300, 260, 460), layersH: n(p.layersH, 260, 120, 640), grid: n(p.grid, 0, 0, 500) };
  } catch { return START; }
}

/** How this person left the editor: panels, sizes, guides. */
export function useDesignPrefs(): [DesignPrefs, (p: Partial<DesignPrefs>) => void] {
  const [prefs, set] = useState(read);
  useEffect(() => { const t = setTimeout(() => { try { localStorage.setItem(KEY, JSON.stringify(prefs)); } catch { /* full or blocked: defaults next time */ } }, 300); return () => clearTimeout(t); }, [prefs]);
  return [prefs, useCallback((p: Partial<DesignPrefs>) => set((x) => ({ ...x, ...p })), [])];
}

/** A short list of keys kept in this browser: favourites, or what was used last. */
export function useKeyList(name: string, max: number): [string[], (key: string, on?: boolean) => void] {
  const at = `nowopen_design_${name}`;
  const [list, set] = useState<string[]>(() => {
    try { const v = JSON.parse(localStorage.getItem(at) ?? '[]') as unknown; return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []; } catch { return []; }
  });
  return [list, useCallback((key: string, on = true) => set((was) => {
    const next = [...(on ? [key] : []), ...was.filter((k) => k !== key)].slice(0, max);
    try { localStorage.setItem(at, JSON.stringify(next)); } catch { /* kept for this visit only */ }
    return next;
  }), [at, max])];
}
