import { useEffect, useState, type ReactNode } from 'react';
import { Plus, X } from 'lucide-react';
import { GRADIENTS, mainColour, paintCss, parsePaint, toHex, type Paint } from '../../../lib/studio/paint';
import { chip, field } from '../../video/studioUi';

/** Small controls shared by the design editor's panels. */
export function Slider({ name, value, min, max, step = 1, unit = '', reset, onChange }: {
  name: string; value: number; min: number; max: number; step?: number; unit?: string;
  /** Double-click goes back to this. */
  reset?: number; onChange: (v: number) => void;
}) {
  const v = Math.round(value * 100) / 100;
  return (
    <label className="block">
      <span className="mb-0.5 flex justify-between text-xs text-gray-300"><span>{name}</span><span className="tabular-nums text-gray-400">{v}{unit}</span></span>
      <input type="range" aria-label={name} min={min} max={max} step={step} value={value} className="w-full accent-green-500"
        title={reset === undefined ? undefined : 'Double-click to reset'}
        onDoubleClick={() => reset !== undefined && onChange(reset)} onChange={(e) => onChange(Number(e.target.value))} />
    </label>
  );
}

/** A number that is only applied once it is finished, so "1080" never passes through "1". */
export function Num({ name, label, value, onChange, disabled, step = 1 }: { name: string; label: string; value: number; onChange: (v: number) => void; disabled?: boolean; step?: number }) {
  const shown = String(Math.round(value * 10) / 10);
  const [draft, setDraft] = useState<string | null>(null);
  const done = () => { const v = Number(draft); if (draft !== null && draft.trim() !== '' && Number.isFinite(v) && String(v) !== shown) onChange(v); setDraft(null); };
  return (
    <label className="flex items-center gap-1.5 rounded-md border border-white/15 bg-black/30 px-2 focus-within:border-green-500" title={name}>
      <span className="w-3 shrink-0 text-xs text-gray-400" aria-hidden>{label}</span>
      <input inputMode="decimal" aria-label={name} disabled={disabled} value={draft ?? shown} className="w-full min-w-0 bg-transparent py-1.5 text-sm tabular-nums text-white outline-none disabled:opacity-50"
        onFocus={(e) => e.target.select()} onChange={(e) => setDraft(e.target.value)} onBlur={done}
        onKeyDown={(e) => {
          if (e.key === 'Enter') (e.target as HTMLElement).blur();
          else if (e.key === 'Escape') { e.stopPropagation(); setDraft(null); }
          else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') { e.preventDefault(); setDraft(null); onChange(value + (e.key === 'ArrowUp' ? 1 : -1) * step * (e.shiftKey ? 10 : 1)); }
        }} />
    </label>
  );
}

const CHECK = 'repeating-conic-gradient(#555 0% 25%, #333 0% 50%) 50% / 10px 10px';
export const Swatch = ({ css, name, on, onClick }: { css: string; name: string; on?: boolean; onClick: () => void }) => (
  <button type="button" onClick={onClick} aria-label={name} title={name} aria-pressed={on} className={`h-7 w-7 shrink-0 overflow-hidden rounded-md border ${on ? 'border-green-400 ring-1 ring-green-400' : 'border-white/20'}`} style={{ background: CHECK }}>
    <span className="block h-full w-full" style={{ background: css }} />
  </button>
);

const alphaOf = (hex: string) => (hex.length > 7 ? Math.round((parseInt(hex.slice(7), 16) / 255) * 100) : 100);
const withAlpha = (hex: string, a: number) => hex.slice(0, 7) + (a >= 100 ? '' : Math.round((a / 100) * 255).toString(16).padStart(2, '0'));

/** One colour: a picker, its code, how see-through it is, and the colours already in this design. */
export function ColourField({ name, value, onChange, swatches = [], alpha }: { name: string; value: string; onChange: (hex: string) => void; swatches?: string[]; alpha?: boolean }) {
  const hex = toHex(value) ?? '#111827';
  const [draft, setDraft] = useState<string | null>(null);
  useEffect(() => setDraft(null), [hex]);
  return (
    <div className="space-y-1.5">
      <div className="flex items-center gap-2">
        <input type="color" aria-label={name} title={name} value={hex.slice(0, 7)} onChange={(e) => onChange(withAlpha(e.target.value, alphaOf(hex)))} className="h-8 w-10 shrink-0 cursor-pointer rounded-md border border-white/15 bg-transparent" />
        <input aria-label={`${name} code`} className={`${field} font-mono`} value={draft ?? hex.slice(0, 7)} maxLength={9}
          onChange={(e) => { setDraft(e.target.value); const h = toHex(e.target.value.startsWith('#') ? e.target.value : `#${e.target.value}`); if (h && e.target.value.replace('#', '').length >= 6) onChange(withAlpha(h, alphaOf(hex))); }} onBlur={() => setDraft(null)} />
      </div>
      {alpha && <Slider name="See-through" min={0} max={100} value={100 - alphaOf(hex)} unit="%" onChange={(v) => onChange(withAlpha(hex, 100 - v))} />}
      {swatches.length > 0 && <div className="flex flex-wrap gap-1.5" aria-label="Colours in this design">{swatches.map((c) => <Swatch key={c} css={c} name={c} on={c === hex} onClick={() => onChange(c)} />)}</div>}
    </div>
  );
}

/** One colour, or a gradient whose every stop can be changed. */
export function PaintField({ name, value, onChange, swatches, none }: { name: string; value: string | undefined; onChange: (css: string | undefined) => void; swatches?: string[]; none?: string }) {
  const paint: Paint = parsePaint(value) ?? { kind: 'solid', colour: mainColour(value, '#111827') };
  const empty = !!none && (!value || value === 'transparent');
  const base = mainColour(value, '#111827');
  const setKind = (kind: Paint['kind']) => {
    if (kind === 'solid') { onChange(base); return; }
    const stops = paint.kind === 'solid' ? [{ colour: base, at: 0 }, { colour: base === '#ffffff' ? '#4f46e5' : '#ffffff', at: 1 }] : paint.stops;
    onChange(paintCss(kind === 'linear' ? { kind, angle: paint.kind === 'linear' ? paint.angle : 135, stops } : { ...(paint.kind === 'radial' ? paint : {}), kind, stops }));
  };
  const stopsTo = (stops: { colour: string; at: number }[]) => { if (paint.kind !== 'solid') onChange(paintCss({ ...paint, stops: [...stops].sort((a, b) => a.at - b.at) })); };
  return (
    <div className="space-y-2">
      <div className="flex gap-1" role="group" aria-label={`${name} type`}>
        {none && <button type="button" aria-pressed={empty} className={`${chip(empty)} flex-1`} onClick={() => onChange(undefined)}>{none}</button>}
        {([['solid', 'Colour'], ['linear', 'Gradient'], ['radial', 'Glow']] as const).map(([k, l]) => <button key={k} type="button" aria-pressed={!empty && paint.kind === k} className={`${chip(!empty && paint.kind === k)} flex-1`} onClick={() => setKind(k)}>{l}</button>)}
      </div>
      {!empty && paint.kind === 'solid' && <ColourField name={name} value={paint.colour} onChange={onChange} swatches={swatches} alpha />}
      {!empty && paint.kind !== 'solid' && (
        <>
          <div className="h-6 rounded-md border border-white/20" style={{ background: value }} aria-hidden />
          {paint.stops.map((s, i) => (
            <div key={i} className="flex items-center gap-2">
              <input type="color" aria-label={`Colour ${i + 1}`} value={s.colour.slice(0, 7)} onChange={(e) => stopsTo(paint.stops.map((x, k) => (k === i ? { ...x, colour: withAlpha(e.target.value, alphaOf(x.colour)) } : x)))} className="h-7 w-9 shrink-0 cursor-pointer rounded border border-white/15 bg-transparent" />
              <input type="range" aria-label={`Position of colour ${i + 1}`} min={0} max={100} value={Math.round(s.at * 100)} className="min-w-0 flex-1 accent-green-500"
                onChange={(e) => { const v = Number(e.target.value) / 100; const lo = paint.stops[i - 1]?.at ?? 0; const hi = paint.stops[i + 1]?.at ?? 1; stopsTo(paint.stops.map((x, k) => (k === i ? { ...x, at: Math.min(hi, Math.max(lo, v)) } : x))); }} />
              <button type="button" aria-label={`Remove colour ${i + 1}`} disabled={paint.stops.length < 3} className="text-gray-400 hover:text-white disabled:opacity-25" onClick={() => stopsTo(paint.stops.filter((_, k) => k !== i))}><X size={14} /></button>
            </div>
          ))}
          <button type="button" disabled={paint.stops.length >= 6} className="inline-flex items-center gap-1 text-xs text-gray-300 hover:text-white disabled:opacity-40"
            onClick={() => { const last = paint.stops.length - 1; stopsTo([...paint.stops, { colour: paint.stops[last].colour, at: (paint.stops[last - 1].at + paint.stops[last].at) / 2 }]); }}><Plus size={13} /> Add a colour</button>
          {paint.kind === 'linear' && <Slider name="Direction" min={0} max={360} value={paint.angle} unit="°" onChange={(angle) => onChange(paintCss({ ...paint, angle }))} />}
          {paint.kind === 'radial' && (() => {
            const at = paint.at ?? [0.5, 0.5]; const reach = paint.r ?? [0.5, 0.5];
            const glow = (x: number, y: number, k = 1) => onChange(paintCss({ ...paint, at: [x, y], r: [reach[0] * k, reach[1] * k] }));
            return (
              <>
                <Slider name="Glow left or right" min={-50} max={150} value={at[0] * 100} reset={50} onChange={(v) => glow(v / 100, at[1])} />
                <Slider name="Glow up or down" min={-50} max={150} value={at[1] * 100} reset={50} onChange={(v) => glow(at[0], v / 100)} />
                <Slider name="Glow size" min={5} max={200} value={reach[0] * 100} unit="%" onChange={(v) => glow(at[0], at[1], v / 100 / reach[0])} />
              </>
            );
          })()}
          <div className="flex flex-wrap gap-1.5">{GRADIENTS.map((g) => <Swatch key={g.name} css={g.css} name={g.name} on={g.css === value} onClick={() => onChange(g.css)} />)}</div>
        </>
      )}
    </div>
  );
}

/** A section that folds away and remembers it for this visit. */
const folded = new Set<string>();
export function Fold({ title, children, right, start = true }: { title: string; children: ReactNode; right?: ReactNode; start?: boolean }) {
  const [open, setOpen] = useState(() => (folded.has(title) ? false : folded.has(`+${title}`) ? true : start));
  const flip = () => { const next = !open; setOpen(next); folded.delete(title); folded.delete(`+${title}`); folded.add(next ? `+${title}` : title); };
  return (
    <section className="border-b border-white/10 py-2.5 last:border-0">
      <div className="flex min-h-7 items-center justify-between gap-2">
        <h3 className="min-w-0 flex-1"><button type="button" aria-expanded={open} onClick={flip} className="flex w-full items-center gap-1.5 text-left text-xs font-semibold text-gray-200"><span aria-hidden className={`inline-block text-[10px] text-gray-400 transition-transform ${open ? 'rotate-90' : ''}`}>▶</span>{title}</button></h3>
        {right}
      </div>
      {open && <div className="space-y-2.5 pt-2">{children}</div>}
    </section>
  );
}
