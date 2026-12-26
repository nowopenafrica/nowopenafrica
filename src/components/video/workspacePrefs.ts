import { useCallback, useEffect, useState } from 'react';

const KEY = 'nowopen_video_workspace';
export interface WorkspacePrefs { panel: boolean; panelW: number; inspector: boolean; inspectorW: number; timelineH: number; tool: string; pps: number; snap: boolean; dropMode: 'free' | 'insert' | 'overwrite'; addAs: 'main' | 'layer' }
const START: WorkspacePrefs = { panel: true, panelW: 300, inspector: true, inspectorW: 300, timelineH: 270, tool: 'media', pps: 60, snap: true, dropMode: 'free', addAs: 'main' };

function read(): WorkspacePrefs {
  try {
    const p = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<WorkspacePrefs>;
    const n = (v: unknown, d: number, lo: number, hi: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : d);
    return { ...START, ...p, panelW: n(p.panelW, 300, 220, 520), inspectorW: n(p.inspectorW, 300, 240, 520), timelineH: n(p.timelineH, 270, 120, 700), pps: n(p.pps, 60, 4, 400) };
  } catch { return START; }
}

/** How this person left the workspace: panel sizes, zoom, snapping. */
export function usePrefs(): [WorkspacePrefs, (p: Partial<WorkspacePrefs>) => void] {
  const [prefs, set] = useState(read);
  useEffect(() => { const t = setTimeout(() => { try { localStorage.setItem(KEY, JSON.stringify(prefs)); } catch { /* full or blocked: defaults next time */ } }, 300); return () => clearTimeout(t); }, [prefs]);
  return [prefs, useCallback((p: Partial<WorkspacePrefs>) => set((x) => ({ ...x, ...p })), [])];
}

export type Screen = 'phone' | 'tablet' | 'desktop';
const now = (): Screen => (typeof window === 'undefined' || window.innerWidth >= 1180 ? 'desktop' : window.innerWidth >= 760 ? 'tablet' : 'phone');
export function useScreen(): Screen {
  const [s, set] = useState(now);
  useEffect(() => { const f = () => set(now()); window.addEventListener('resize', f); return () => window.removeEventListener('resize', f); }, []);
  return s;
}
