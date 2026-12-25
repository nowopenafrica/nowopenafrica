import { useEffect, useRef, useState } from 'react';
import { Loader2, X } from 'lucide-react';

import SmartImg from '../../SmartImg';
import { ui } from '../../promote/admin/PlacementDraftForm';
import { cutLogo, openPicture, saveLogo, type CutLogo } from '../../../lib/builderMaterials';
import type { Rect } from '../../../lib/logoCut';
import type { BuilderSource } from '../../../lib/businessBuilder';

const errText = (e: unknown) => (e instanceof Error ? e.message : String(e));
type Mode = 'keep' | 'outside' | 'inside';
const MODES: [Mode, string][] = [['keep', 'Keep background'], ['outside', 'Remove background'], ['inside', 'Also inside letters']];
const FULL: Rect = { x: 0, y: 0, width: 1, height: 1 };
const clamp = (n: number, a: number, b: number) => Math.min(b, Math.max(a, n));

/** Cut a logo out of one of the materials. The picture it comes from is not changed. */
export default function LogoMaker({ sources, pictures, startWith, onClose, onSaved }: {
  sources: BuilderSource[];
  pictures: Record<string, string>;
  startWith: string | null;
  onClose: () => void;
  onSaved: () => Promise<void>;
}) {
  const choices = sources.filter((s) => (s.kind === 'image' && !s.derived_from) || s.kind === 'pdf_page');
  const [from, setFrom] = useState(choices.find((s) => s.id === startWith)?.id ?? choices[0]?.id ?? '');
  const [bitmap, setBitmap] = useState<ImageBitmap | null>(null);
  const [box, setBox] = useState<Rect>(FULL);
  const [mode, setMode] = useState<Mode>('outside');
  const [cut, setCut] = useState<CutLogo | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const canvas = useRef<HTMLCanvasElement>(null);
  const drag = useRef<{ x: number; y: number } | null>(null);
  const dialog = useRef<HTMLDivElement>(null);
  const source = choices.find((s) => s.id === from);

  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    dialog.current?.focus();
    return () => before?.focus();
  }, []);

  useEffect(() => {
    if (!source) return;
    let live = true;
    setBitmap(null); setBox(FULL); setCut(null); setProblem(null);
    openPicture(source).then((b) => { if (live) setBitmap(b); else b.close(); }, (e) => { if (live) setProblem(errText(e)); });
    return () => { live = false; };
    // The row is re-read on every poll; only a different picture should reset the work.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [from]);

  useEffect(() => {
    const c = canvas.current;
    if (!c || !bitmap) return;
    c.width = bitmap.width; c.height = bitmap.height;
    c.getContext('2d')?.drawImage(bitmap, 0, 0);
  }, [bitmap]);

  // Cutting a large picture takes a moment, so it waits for the drag to stop.
  useEffect(() => {
    if (!bitmap) return;
    let live = true;
    const t = setTimeout(() => {
      cutLogo(bitmap, box, mode).then((r) => { if (live) { setCut(r); setProblem(null); } }, (e) => { if (live) { setCut(null); setProblem(errText(e)); } });
    }, 200);
    return () => { live = false; clearTimeout(t); };
  }, [bitmap, box, mode]);
  useEffect(() => () => { if (cut) URL.revokeObjectURL(cut.url); }, [cut]);

  const at = (e: React.PointerEvent) => {
    const r = e.currentTarget.getBoundingClientRect();
    return { x: clamp((e.clientX - r.left) / r.width, 0, 1), y: clamp((e.clientY - r.top) / r.height, 0, 1) };
  };
  const edge = (key: 'left' | 'top' | 'right' | 'bottom', v: number) => setBox((b) => {
    const x2 = b.x + b.width, y2 = b.y + b.height;
    if (key === 'left') { const x = Math.min(v, x2 - 0.02); return { ...b, x, width: x2 - x }; }
    if (key === 'top') { const y = Math.min(v, y2 - 0.02); return { ...b, y, height: y2 - y }; }
    if (key === 'right') return { ...b, width: Math.max(0.02, v - b.x) };
    return { ...b, height: Math.max(0.02, v - b.y) };
  });
  const save = async () => {
    if (!cut || !source) return;
    setSaving(true);
    try { await saveLogo(source, cut); await onSaved(); onClose(); } catch (e) { setProblem(errText(e)); setSaving(false); }
  };

  return (
    <div className="fixed inset-0 z-[70] flex items-end justify-center bg-black/60 sm:items-center sm:p-4" onClick={() => !saving && onClose()}>
      <div ref={dialog} role="dialog" aria-modal="true" aria-label="Make the logo" tabIndex={-1} onClick={(e) => e.stopPropagation()}
        onKeyDown={(e) => {
          if (e.key === 'Escape' && !saving) onClose();
          if (e.key !== 'Tab') return;
          const f = [...e.currentTarget.querySelectorAll<HTMLElement>('button:not(:disabled), input')];
          const edgeEl = e.shiftKey ? f[0] : f[f.length - 1];
          if (document.activeElement === edgeEl || document.activeElement === e.currentTarget) { e.preventDefault(); (e.shiftKey ? f[f.length - 1] : f[0])?.focus(); }
        }}
        className="max-h-[94vh] w-full max-w-4xl overflow-y-auto rounded-t-2xl bg-white p-5 outline-none sm:rounded-2xl dark:bg-gray-900">
        <div className="flex items-center gap-3">
          <h2 className="mr-auto font-coolvetica text-xl text-gray-900 dark:text-white">Make the logo</h2>
          <button aria-label="Close" disabled={saving} onClick={onClose} className="flex h-[44px] w-[44px] items-center justify-center text-gray-600 dark:text-gray-300"><X size={20} /></button>
        </div>

        <ul aria-label="Picture to use" className="mt-2 flex gap-2 overflow-x-auto pb-2">
          {choices.map((s) => (
            <li key={s.id} className="shrink-0">
              <button aria-pressed={s.id === from} aria-label={s.label} title={s.label} disabled={saving} onClick={() => setFrom(s.id)}
                className={`block rounded-lg border-2 p-0.5 ${s.id === from ? 'border-green-700' : 'border-transparent'}`}>
                <SmartImg src={pictures[s.id]} alt="" className="h-14 w-14 rounded object-cover" />
              </button>
            </li>
          ))}
        </ul>

        <div className="mt-3 grid gap-5 md:grid-cols-2">
          <div>
            <p className="mb-2 text-sm text-gray-700 dark:text-gray-300">Drag a box around the logo.</p>
            <div className="flex min-h-[160px] items-center justify-center rounded-lg bg-gray-100 dark:bg-gray-800">
              {bitmap ? (
                <div className="relative inline-block touch-none select-none" style={{ cursor: 'crosshair' }}
                  onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); drag.current = at(e); }}
                  onPointerMove={(e) => {
                    const a = drag.current;
                    if (!a) return;
                    const b = at(e);
                    const r = { x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), width: Math.abs(a.x - b.x), height: Math.abs(a.y - b.y) };
                    if (r.width > 0.02 && r.height > 0.02) setBox(r);
                  }}
                  onPointerUp={() => { drag.current = null; }} onPointerCancel={() => { drag.current = null; }}>
                  <canvas ref={canvas} className="block max-h-[340px] max-w-full" />
                  <div aria-hidden className="pointer-events-none absolute border-2 border-green-600 shadow-[0_0_0_1px_white]"
                    style={{ left: `${box.x * 100}%`, top: `${box.y * 100}%`, width: `${box.width * 100}%`, height: `${box.height * 100}%` }} />
                </div>
              ) : !problem && <Loader2 className="animate-spin text-gray-500" />}
            </div>
            <details className="mt-2 text-sm text-gray-700 dark:text-gray-300">
              <summary className="flex min-h-[44px] cursor-pointer items-center">Set the box exactly</summary>
              <div className="grid grid-cols-2 gap-x-4">
                {([['left', 'Left', box.x], ['right', 'Right', box.x + box.width], ['top', 'Top', box.y], ['bottom', 'Bottom', box.y + box.height]] as const).map(([k, l, v]) => (
                  <label key={k} className="text-xs font-semibold">{l}
                    <input type="range" min={0} max={1} step={0.005} value={v} onChange={(e) => edge(k, Number(e.target.value))} className="h-[44px] w-full accent-green-700" />
                  </label>
                ))}
              </div>
            </details>
            <button className={`${ui.btn} min-h-[44px]`} disabled={saving} onClick={() => setBox(FULL)}>Use the whole picture</button>
          </div>

          <div>
            <div role="group" aria-label="Background" className="flex flex-wrap gap-2">
              {MODES.map(([m, l]) => (
                <button key={m} aria-pressed={mode === m} disabled={saving} onClick={() => setMode(m)}
                  className={`${ui.btn} min-h-[44px] ${mode === m ? 'ring-2 ring-green-700' : ''}`}>{l}</button>
              ))}
            </div>
            <div className="mt-3 grid grid-cols-2 gap-3">
              {([['On a light page', '#ffffff'], ['On a dark page', '#111827']] as const).map(([l, bg]) => (
                <figure key={l}>
                  <div className="flex h-36 items-center justify-center rounded-lg border border-gray-200 p-3 dark:border-gray-700" style={{ background: bg }}>
                    {cut && <SmartImg src={cut.url} alt={`Logo ${l.toLowerCase()}`} className="max-h-full max-w-full object-contain" />}
                  </div>
                  <figcaption className="mt-1 text-xs text-gray-600 dark:text-gray-300">{l}</figcaption>
                </figure>
              ))}
            </div>
            <div role="status" className="mt-3 space-y-2 text-sm text-amber-800 dark:text-amber-300">
              {problem && <p>{problem}</p>}
              {cut?.notes.map((n) => <p key={n}>{n}</p>)}
            </div>
            <div className="mt-4 flex flex-wrap gap-2">
              <button className={`${ui.primary} min-h-[44px]`} disabled={!cut || saving} onClick={() => void save()}>{saving && <Loader2 size={16} className="animate-spin" />} Use this logo</button>
              <button className={`${ui.btn} min-h-[44px]`} disabled={saving} onClick={onClose}>Cancel</button>
            </div>
            <p className="mt-2 text-xs text-gray-600 dark:text-gray-300">It waits for your approval. The original picture is kept.</p>
          </div>
        </div>
      </div>
    </div>
  );
}
