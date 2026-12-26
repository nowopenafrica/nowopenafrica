import { useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Copy, Diamond, Trash2 } from 'lucide-react';

import { EASES, type Clip, type Ease, type KeyframeProp, type VideoDocument } from '../../lib/studio/videoDocument';
import { animatableProps, clearKeys, currentValue, EASE_LABELS, editValues, hasKeys, keyAt, moveKey, patchKey, PROP_LABELS, removeKey, setKey } from '../../lib/studio/videoKeyframes';
import { cubicBezier, hexToInt, intToHex } from '../../lib/studio/videoCompositor';
import { usePlayhead, type Playhead } from '../../lib/studio/videoPlayhead';
import { iconBtn } from './studioUi';

export interface AnimCtx {
  doc: VideoDocument;
  clip: Clip;
  playhead: Playhead;
  edit: (doc: VideoDocument, key?: string) => void;
}
const small = 'rounded border border-white/15 bg-black/30 px-1.5 py-1 text-xs text-white';

/** How each property is shown: people think in percent and degrees, the document in fractions. */
const UNIT: Record<string, { k: number; unit: string }> = { x: { k: 100, unit: '%' }, y: { k: 100, unit: '%' }, w: { k: 100, unit: '%' }, h: { k: 100, unit: '%' }, opacity: { k: 100, unit: '%' }, volume: { k: 100, unit: '%' }, rotation: { k: 1, unit: '°' }, 'fx.blur': { k: 1000, unit: '' } };
const unitOf = (p: KeyframeProp) => UNIT[p] ?? (/^mask\.(rotation)$/.test(p) ? { k: 1, unit: '°' } : p.startsWith('mask.') ? { k: 100, unit: '%' } : { k: 1, unit: '' });

/**
 * A slider that follows the playhead. On an animated property it reads and
 * writes the keyframe there; the diamond adds or removes one.
 */
export function AnimSlider({ ctx, prop, name, min, max, step }: { ctx: AnimCtx; prop: KeyframeProp; name?: string; min: number; max: number; step: number }) {
  const { doc, clip, playhead, edit } = ctx;
  const ms = usePlayhead(playhead, 33);
  const local = Math.max(0, Math.min(clip.durationMs, ms - clip.startMs));
  const u = unitOf(prop);
  const value = currentValue(clip, prop, local);
  const label = name ?? PROP_LABELS[prop];
  const at = keyAt(clip, prop, local);
  const put = (shown: number) => { if (Number.isFinite(shown)) edit(editValues(doc, clip.id, { [prop]: shown / u.k }, local), `v:${clip.id}:${prop}`); };
  return (
    <div className="grid grid-cols-[1fr_4rem_1.5rem] items-center gap-x-2">
      <span className="col-span-3 text-[11px] text-gray-300">{label}{u.unit ? ` (${u.unit})` : ''}</span>
      <input type="range" aria-label={label} className="min-w-0 accent-green-500" min={min} max={max} step={step} value={value * u.k} onChange={(e) => put(Number(e.target.value))} />
      <input type="number" aria-label={`${label} value`} className={small} min={min} max={max} step={step} value={Number((value * u.k).toFixed(2))} onChange={(e) => put(Math.min(max, Math.max(min, Number(e.target.value))))} />
      <button type="button" aria-pressed={!!at} aria-label={at ? `Remove the ${label} keyframe here` : `Add a ${label} keyframe here`} title={at ? 'Remove this keyframe' : 'Add a keyframe at the playhead'}
        className={at ? 'text-yellow-300' : hasKeys(clip, prop) ? 'text-yellow-600' : 'text-gray-500 hover:text-white'}
        onClick={() => edit(at ? removeKey(doc, clip.id, prop, local) : setKey(doc, clip.id, prop, local, value))}><Diamond size={14} fill={at ? 'currentColor' : 'none'} /></button>
    </div>
  );
}

export default function KeyframePanel({ ctx, seek }: { ctx: AnimCtx; seek: (ms: number) => void }) {
  const { doc, clip, playhead, edit } = ctx;
  const ms = usePlayhead(playhead, 33);
  const local = Math.max(0, Math.min(clip.durationMs, ms - clip.startMs));
  const props = animatableProps(clip);
  const used = props.filter((p) => hasKeys(clip, p));
  const [pick, setPick] = useState<{ prop: KeyframeProp; tMs: number } | null>(null);
  const drag = useRef<{ prop: KeyframeProp; from: number; base: VideoDocument; w: number; x: number; done: boolean } | null>(null);
  const sel = pick && keyAt(clip, pick.prop, pick.tMs);
  const times = [...new Set((clip.keyframes ?? []).map((k) => k.tMs))].sort((a, b) => a - b);
  const jump = (d: 1 | -1) => { const t = d > 0 ? times.find((x) => x > local + 21) : [...times].reverse().find((x) => x < local - 21); if (t !== undefined) seek(clip.startMs + t); };
  const u = sel ? unitOf(sel.prop) : null;
  return (
    <div className="space-y-3 text-xs" data-testid="keyframes">
      <div className="flex items-center gap-1">
        <button type="button" className={iconBtn} aria-label="Previous keyframe" disabled={!times.length} onClick={() => jump(-1)}><ChevronLeft size={16} /></button>
        <button type="button" className={iconBtn} aria-label="Next keyframe" disabled={!times.length} onClick={() => jump(1)}><ChevronRight size={16} /></button>
        <select aria-label="Animate a property" className={`${small} min-w-0 flex-1`} value="" onChange={(e) => { const p = e.target.value as KeyframeProp; if (p) { edit(setKey(doc, clip.id, p, local, currentValue(clip, p, local))); setPick({ prop: p, tMs: local }); } }}>
          <option value="">Add a keyframe here for…</option>
          {props.map((p) => <option key={p} value={p}>{PROP_LABELS[p]}</option>)}
        </select>
      </div>
      {!used.length && <p className="rounded-md bg-white/5 px-3 py-2 leading-relaxed text-gray-300">Nothing moves yet. Add a keyframe, move the playhead, then change the same setting: it travels between the two.</p>}
      {used.map((p) => (
        <div key={p}>
          <div className="flex items-center justify-between text-[11px] text-gray-300"><span>{PROP_LABELS[p]}</span><button type="button" className="hover:text-white" aria-label={`Stop animating ${PROP_LABELS[p]}`} onClick={() => edit(clearKeys(doc, clip.id, p))}><Trash2 size={12} /></button></div>
          <div className="relative h-6 rounded bg-white/5">
            <span aria-hidden className="absolute inset-y-0 w-px bg-red-500" style={{ left: `${(local / clip.durationMs) * 100}%` }} />
            {clip.keyframes!.filter((k) => k.prop === p).map((k, i) => (
              <button key={i} type="button" data-key={`${p}@${k.tMs}`} aria-label={`${PROP_LABELS[p]} keyframe at ${(k.tMs / 1000).toFixed(2)} s`} aria-pressed={sel === k}
                className={`absolute top-1/2 h-3 w-3 -translate-x-1/2 -translate-y-1/2 rotate-45 touch-none border border-black/50 ${sel === k ? 'bg-green-400' : 'bg-yellow-300'}`} style={{ left: `${(k.tMs / clip.durationMs) * 100}%` }}
                onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); drag.current = { prop: p, from: k.tMs, base: doc, w: e.currentTarget.parentElement!.clientWidth, x: e.clientX, done: false }; setPick({ prop: p, tMs: k.tMs }); }}
                onPointerMove={(e) => {
                  const d = drag.current;
                  if (!d || (!d.done && Math.abs(e.clientX - d.x) < 3)) return;
                  d.done = true;
                  const to = Math.max(0, Math.min(clip.durationMs, Math.round(d.from + ((e.clientX - d.x) / d.w) * clip.durationMs)));
                  const next = moveKey(d.base, clip.id, p, d.from, to);
                  if (next !== d.base) { edit(next, `key:${clip.id}:${p}:${d.from}`); setPick({ prop: p, tMs: to }); }
                }}
                onPointerUp={() => { const d = drag.current; drag.current = null; if (d && !d.done) seek(clip.startMs + d.from); }} onPointerCancel={() => { drag.current = null; }}
                onKeyDown={(e) => { if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); e.stopPropagation(); edit(removeKey(doc, clip.id, p, k.tMs)); setPick(null); } }} />
            ))}
          </div>
        </div>
      ))}
      {sel && pick && u && (
        <div className="space-y-2 rounded-md border border-white/10 p-2">
          <div className="flex items-center justify-between"><span className="font-semibold">{PROP_LABELS[sel.prop]} at {(sel.tMs / 1000).toFixed(2)} s</span>
            <span className="flex"><button type="button" className={iconBtn} aria-label="Copy this keyframe to the playhead" title="Copy to the playhead" onClick={() => { edit(setKey(doc, clip.id, sel.prop, local, sel.value, sel.ease)); setPick({ prop: sel.prop, tMs: local }); }}><Copy size={13} /></button>
              <button type="button" className={iconBtn} aria-label="Delete this keyframe" onClick={() => { edit(removeKey(doc, clip.id, sel.prop, sel.tMs)); setPick(null); }}><Trash2 size={13} /></button></span></div>
          <div className="grid grid-cols-2 gap-2">
            <label>Value{u.unit ? ` (${u.unit})` : ''}
              {sel.prop === 'color' ? <input type="color" className="h-7 w-full" value={intToHex(sel.value)} onChange={(e) => edit(patchKey(doc, clip.id, sel.prop, sel.tMs, { value: hexToInt(e.target.value) }), 'key-val')} />
                : <input type="number" className={`${small} w-full`} value={Number((sel.value * u.k).toFixed(2))} onChange={(e) => { const n = Number(e.target.value); if (Number.isFinite(n)) edit(patchKey(doc, clip.id, sel.prop, sel.tMs, { value: n / u.k }), 'key-val'); }} />}
            </label>
            <label>Arrives
              <select aria-label="Easing" className={`${small} w-full`} value={sel.ease} onChange={(e) => { const ease = e.target.value as Ease; edit(patchKey(doc, clip.id, sel.prop, sel.tMs, { ease, bezier: ease === 'bezier' ? sel.bezier ?? [0.25, 0.1, 0.25, 1] : undefined })); }}>
                {EASES.map((x) => <option key={x} value={x}>{EASE_LABELS[x]}</option>)}
              </select>
            </label>
          </div>
          {sel.ease === 'bezier' && <CurveEditor value={sel.bezier ?? [0.25, 0.1, 0.25, 1]} onChange={(bezier) => edit(patchKey(doc, clip.id, sel.prop, sel.tMs, { bezier }), 'key-curve')} />}
        </div>
      )}
    </div>
  );
}

type Curve = [number, number, number, number];
/** Two handles, as in CSS cubic-bezier: across is time, up is progress. */
function CurveEditor({ value, onChange }: { value: Curve; onChange: (c: Curve) => void }) {
  const held = useRef<0 | 1 | null>(null);
  const S = 120;
  const PAD = 30;
  const X = (v: number) => PAD + v * S;
  const Y = (v: number) => PAD + (1 - v) * S;
  const path = Array.from({ length: 41 }, (_, i) => `${X(i / 40).toFixed(1)},${Y(cubicBezier(value, i / 40)).toFixed(1)}`).join(' ');
  return (
    <svg viewBox={`0 0 ${S + PAD * 2} ${S + PAD * 2}`} role="img" aria-label="Speed curve" className="w-full touch-none rounded bg-black/40"
      onPointerMove={(e) => {
        if (held.current === null) return;
        const r = e.currentTarget.getBoundingClientRect();
        const k = (S + PAD * 2) / r.width;
        const x = Math.max(0, Math.min(1, ((e.clientX - r.left) * k - PAD) / S));
        const y = Math.max(-0.25, Math.min(1.25, 1 - ((e.clientY - r.top) * k - PAD) / S));
        const n = [...value] as Curve;
        n[held.current * 2] = Math.round(x * 100) / 100;
        n[held.current * 2 + 1] = Math.round(y * 100) / 100;
        onChange(n);
      }} onPointerUp={() => { held.current = null; }} onPointerCancel={() => { held.current = null; }}>
      <rect x={PAD} y={PAD} width={S} height={S} fill="none" stroke="#ffffff30" />
      <line x1={X(0)} y1={Y(0)} x2={X(value[0])} y2={Y(value[1])} stroke="#facc15" />
      <line x1={X(1)} y1={Y(1)} x2={X(value[2])} y2={Y(value[3])} stroke="#facc15" />
      <polyline points={path} fill="none" stroke="#4ade80" strokeWidth={2.5} />
      {([0, 1] as const).map((i) => <circle key={i} cx={X(value[i * 2])} cy={Y(value[i * 2 + 1])} r={8} fill="#facc15" className="cursor-grab" onPointerDown={(e) => { e.currentTarget.ownerSVGElement?.setPointerCapture(e.pointerId); held.current = i; }} />)}
    </svg>
  );
}
