import { useEffect, useState } from 'react';
import {
  AlignCenterHorizontal, AlignCenterVertical, AlignEndHorizontal, AlignEndVertical, AlignStartHorizontal, AlignStartVertical,
  AlignCenter, AlignJustify, AlignLeft, AlignRight, Bold, CaseUpper, Italic, Link2, Link2Off, Pencil, RotateCcw, Strikethrough, Underline,
} from 'lucide-react';
import type { DesignObject, DesignPage, IconObject, ImageObject, ShapeObject, TextObject, VectorObject } from '../../../lib/studio/designDocument';
import { pageAspect } from '../../../lib/studio/editorGeometry';
import { alignObjects, alignToPage, arrangeUnits, distributeObjects, moveSelection, outerBounds, scaleSelection, type Align } from '../../../lib/studio/selection';
import { ancestorsOf, leavesOf } from '../../../lib/studio/hierarchy';
import {
  applyCutout, BLEND_LABELS, BLEND_MODES, FILTERS, isNeutralAdjustments, MASK_LABELS, MASKS, readAdjustments, readBlend, readCrop, readMask, readOutline, readShadow, restoreOriginal,
  type Adjustments, type BlendMode, type Mask,
} from '../../../lib/studio/appearance';
import { clampLineHeight, clampTextSize, clampTracking, FONT_CHOICES, resolveWeight, weightsFor } from '../../../lib/studio/textStyle';
import { fontStack, type FontKey } from '../../../lib/design/typefaces';
import { mainColour, parsePaint, toHex } from '../../../lib/studio/paint';
import { isPicturePlace } from '../../../lib/studio/pictureFrame';
import { readParts, recolourVector, vectorColours, type VectorPart } from '../../../lib/studio/vectors';
import { qrDrawing, SAMPLE_QR_LINK } from '../../../lib/studio/qrCode';
import { chip, Empty, field, ghost, iconBtn } from '../../video/studioUi';
import BackgroundRemover from '../BackgroundRemover';
import DesignSurface from '../DesignSurface';
import type { CanvasTool } from '../DesignCanvas';
import type { Commands } from './commands';
import { ColourField, Fold, Num, PaintField, Slider } from './controls';
import type { DesignPrefs } from './prefs';

interface Props {
  page: DesignPage; accent: string; selectedIds: string[]; units: string[]; commands: Commands;
  mutate: (change: (p: DesignPage) => DesignPage) => void;
  /** A change to words, after which the box may need to grow. */
  onTyped: () => void;
  prefs: DesignPrefs; setPrefs: (p: Partial<DesignPrefs>) => void;
  setTool: (t: CanvasTool) => void; croppingId: string | null; setCropping: (id: string | null) => void;
  onReplace: (id: string) => void; uploading: boolean; onSize: () => void; onBackground: () => void;
}

/** The colours already in use, so a new thing can match. */
export function pageColours(page: DesignPage): string[] {
  const out = new Set<string>();
  const add = (css: string | undefined) => { const p = parsePaint(css); if (!p) return; (p.kind === 'solid' ? [p.colour] : p.stops.map((s) => s.colour)).forEach((c) => out.add(c.slice(0, 7))); };
  add(page.background);
  for (const o of page.objects) {
    if (o.type === 'text') { add(o.colour); add(o.gradient); } else if (o.type === 'shape') { add(o.fill); add(o.stroke); } else if (o.type === 'icon') add(o.colour);
    else if (o.type === 'vector') readParts(o.parts).slice(0, 20).forEach((p) => { add(p.fill); add(p.stroke); });
    if (out.size > 13) break;
  }
  return [...out].slice(0, 14);
}

const ALIGN: [Align, typeof AlignStartVertical, string][] = [
  ['left', AlignStartVertical, 'left edges'], ['centre', AlignCenterVertical, 'centres'], ['right', AlignEndVertical, 'right edges'],
  ['top', AlignStartHorizontal, 'tops'], ['middle', AlignCenterHorizontal, 'middles'], ['bottom', AlignEndHorizontal, 'bottoms'],
];

export default function Inspector(props: Props) {
  const { page, selectedIds, units, commands, mutate, prefs, setPrefs, onSize, onBackground } = props;
  const leaves = page.objects.filter((o) => selectedIds.includes(o.id));
  const first = leaves[0];
  const colours = pageColours(page);

  if (!first) {
    return (
      <div data-testid="inspector-page">
        <Fold title="Page">
          <button type="button" className={`${ghost} w-full`} onClick={onSize}>{page.width} × {page.height} px: change size</button>
          <p className="text-xs text-gray-400">Page colour</p>
          <PaintField name="Page colour" value={page.background ?? '#ffffff'} swatches={colours} onChange={(css) => mutate((p) => ({ ...p, background: css ?? '#ffffff' }))} />
          <button type="button" className={`${ghost} w-full`} onClick={onBackground}>Pictures and patterns behind the design</button>
        </Fold>
        <Fold title="Guides">
          <Tick label="Snap to edges, centres and even gaps" on={prefs.snap} set={(snap) => setPrefs({ snap })} />
          <Tick label="Rulers (drag from one to add a guide)" on={prefs.rulers} set={(rulers) => setPrefs({ rulers })} />
          <Tick label="Safe margin (5%)" on={prefs.margins} set={(margins) => setPrefs({ margins })} />
          <Tick label="Grid" on={prefs.grid > 0} set={(on) => setPrefs({ grid: on ? 50 : 0 })} />
          {prefs.grid > 0 && <Num name="Grid step in pixels" label="#" value={prefs.grid} onChange={(v) => setPrefs({ grid: Math.min(500, Math.max(5, v)) })} />}
          {!!(page.guides?.x.length || page.guides?.y.length) && <button type="button" className={`${ghost} w-full`} onClick={() => mutate((p) => ({ ...p, guides: undefined }))}>Remove all guides</button>}
        </Fold>
        <p className="py-3 text-xs leading-relaxed text-gray-400">Click something to change it. Shift-click picks several, and double-click goes inside a group, edits words, or moves a picture in its frame.</p>
      </div>
    );
  }

  const same = leaves.every((o) => o.type === first.type);
  const sealed = leaves.every((o) => o.locked || ancestorsOf(page, o.id).some((g) => g.locked));
  const each = (update: (o: DesignObject) => DesignObject) => mutate((p) => ({ ...p, objects: p.objects.map((o) => (selectedIds.includes(o.id) ? update(o) : o)) }));
  const set = (patch: Record<string, unknown>) => each((o) => ({ ...o, ...patch } as DesignObject));
  const unit = units.length === 1 ? page.objects.find((o) => o.id === units[0]) : null;

  if (sealed) {
    return (
      <div className="space-y-3 py-3">
        <Empty>{unit?.name || first.name || 'This'} is locked, so it stays put while you work on the rest.</Empty>
        <button type="button" className={`${ghost} w-full`} onClick={commands.toggleLock.run}>Unlock</button>
      </div>
    );
  }

  return (
    <div data-testid="inspector">
      <Place {...props} leaves={leaves} set={set} unit={unit ?? null} />
      {same && first.type === 'text' && <TextSection leaves={leaves as TextObject[]} each={each} colours={colours} onTyped={props.onTyped} />}
      {same && first.type === 'shape' && <>
        {leaves.length === 1 && isPicturePlace(first) && (
          <Fold title="Picture">
            <button type="button" className={`${ghost} w-full`} disabled={props.uploading} onClick={() => props.onReplace(first.id)}>{props.uploading ? 'Uploading…' : 'Put a picture here'}</button>
            <p className="text-xs text-gray-400">It takes this place, size and shape. You can also drop one on top of it.</p>
          </Fold>
        )}
        <ShapeSection page={page} leaves={leaves as ShapeObject[]} each={each} colours={colours} accent={props.accent} />
      </>}
      {leaves.length === 1 && first.type === 'vector' && typeof first.qr === 'string' && <QrSection v={first} each={each} />}
      {leaves.length === 1 && first.type === 'vector' && <VectorSection v={first} each={each} colours={colours} commands={commands} />}
      {same && first.type === 'icon' && <IconSection o={first} set={set} colours={colours} />}
      {leaves.length === 1 && first.type === 'image' && <PictureSection {...props} image={first} each={each} set={set} />}
      <Effects first={first} set={set} colours={colours} commands={commands} />
    </div>
  );
}

const Tick = ({ label, on, set }: { label: string; on: boolean; set: (v: boolean) => void }) => (
  <label className="flex items-center gap-2 text-xs text-gray-200"><input type="checkbox" checked={on} onChange={(e) => set(e.target.checked)} className="accent-green-500" /> {label}</label>
);

type Each = (update: (o: DesignObject) => DesignObject) => void;
type SetAll = (patch: Record<string, unknown>) => void;

function Place({ page, selectedIds, units, unit, leaves, mutate, prefs, setPrefs, set, commands }: Props & { leaves: DesignObject[]; set: SetAll; unit: DesignObject | null }) {
  const one = leaves.length === 1 ? leaves[0] : null;
  const box = one ?? outerBounds(page, selectedIds);
  if (!box) return null;
  const [W, H] = [page.width, page.height];
  const resize = (w: number, h: number, side: 'w' | 'h') => {
    if (!(w > 0) || !(h > 0)) return;
    let [sx, sy] = [w / W / box.w, h / H / box.h];
    if (prefs.lockRatio) { if (side === 'w') sy = sx; else sx = sy; }
    mutate((p) => scaleSelection(p, selectedIds, sx, sy, { x: box.x, y: box.y }));
  };
  const asUnits = units.map((id) => ({ id, leaves: leavesOf(page, id) }));
  const opacity = unit?.opacity ?? leaves[0].opacity;
  return (
    <Fold title={unit?.type === 'group' ? `Group: ${unit.name}` : units.length > 1 ? `${units.length} things` : 'Position and size'}>
      <div className="grid grid-cols-2 gap-1.5">
        <Num name="Distance from the left, in pixels" label="X" value={box.x * W} onChange={(v) => mutate((p) => moveSelection(p, selectedIds, v / W - box.x, 0))} />
        <Num name="Distance from the top, in pixels" label="Y" value={box.y * H} onChange={(v) => mutate((p) => moveSelection(p, selectedIds, 0, v / H - box.y))} />
        <Num name="Width in pixels" label="W" value={box.w * W} onChange={(v) => resize(v, box.h * H, 'w')} />
        <Num name="Height in pixels" label="H" value={box.h * H} onChange={(v) => resize(box.w * W, v, 'h')} />
        {one && <Num name="Angle in degrees" label="°" value={one.rotation || 0} onChange={(v) => set({ rotation: ((v % 360) + 360) % 360 })} />}
        <button type="button" className={chip(prefs.lockRatio)} aria-pressed={prefs.lockRatio} onClick={() => setPrefs({ lockRatio: !prefs.lockRatio })} title="Keep the width and height in step">
          <span className="inline-flex items-center gap-1.5">{prefs.lockRatio ? <Link2 size={14} /> : <Link2Off size={14} />} Keep shape</span>
        </button>
      </div>
      <div className="grid grid-cols-6 gap-1">
        {ALIGN.map(([how, Icon, what]) => {
          const label = units.length > 1 ? `Line up ${what}` : `Line up with the page: ${what}`;
          return <button key={how} type="button" className={iconBtn} aria-label={label} title={label} onClick={() => mutate((p) => (units.length > 1 ? arrangeUnits(p, asUnits, (q, ids) => alignObjects(q, ids, how)) : alignToPage(p, selectedIds, how)))}><Icon size={16} /></button>;
        })}
      </div>
      {units.length > 1 && (
        <div className="flex gap-1">
          {([['h', 'Even gaps across'], ['v', 'Even gaps down']] as const).map(([axis, label]) => (
            <button key={axis} type="button" disabled={units.length < 3} title={units.length < 3 ? 'Pick three or more to space them evenly.' : undefined} className={`${chip(false)} flex-1 disabled:opacity-40`}
              onClick={() => mutate((p) => arrangeUnits(p, asUnits, (q, ids) => distributeObjects(q, ids, axis)))}>{label}</button>
          ))}
        </div>
      )}
      <div className="flex gap-1">
        {(['flipX', 'flipY', 'group', 'ungroup'] as const).filter((k) => !commands[k].disabled).map((k) => <button key={k} type="button" className={`${chip(false)} flex-1`} onClick={commands[k].run}>{commands[k].label}</button>)}
      </div>
      {one && <Slider name="Slant" min={-60} max={60} value={one.skew ?? 0} unit="°" reset={0} onChange={(v) => set({ skew: v || undefined })} />}
      {one?.cut && <button type="button" className={`${ghost} w-full`} onClick={() => set({ cut: undefined })}>Show the part that is cut off</button>}
      <Slider name="Opacity" min={0} max={100} value={opacity * 100} unit="%" reset={100} onChange={(v) => mutate((p) => ({ ...p, objects: p.objects.map((o) => (units.includes(o.id) ? { ...o, opacity: v / 100 } : o)) }))} />
    </Fold>
  );
}

function TextSection({ leaves, each, colours, onTyped }: { leaves: TextObject[]; each: Each; colours: string[]; onTyped: () => void }) {
  const t = leaves[0];
  const put = (patch: Partial<TextObject>) => { each((o) => ({ ...o, ...patch } as DesignObject)); onTyped(); };
  const h = t.highlight;
  const flag = (on: boolean | undefined, Icon: typeof Bold, label: string, patch: Partial<TextObject>) => (
    <button key={label} type="button" aria-label={label} title={label} aria-pressed={!!on} className={`${chip(!!on)} grid place-items-center`} onClick={() => put(patch)}><Icon size={15} /></button>
  );
  const strong = Math.max(...weightsFor(t.font));
  return (
    <>
      <Fold title="Words">
        {leaves.length === 1 && <textarea aria-label="Words" rows={3} className={field} value={t.text} onChange={(e) => put({ text: e.target.value })} />}
        <select aria-label="Typeface" className={field} style={{ fontFamily: fontStack(t.font) }} value={t.font ?? 'sans'} onChange={(e) => {
          const font = e.target.value as FontKey;
          each((o) => ({ ...o, font, weight: resolveWeight(font, (o as TextObject).weight ?? 600) } as DesignObject)); onTyped();
        }}>{FONT_CHOICES.map((f) => <option key={f.key} value={f.key} title={f.voice} style={{ fontFamily: fontStack(f.key) }}>{f.label}</option>)}</select>
        <div className="grid grid-cols-2 gap-1.5">
          <select aria-label="Weight" className={field} value={resolveWeight(t.font, t.weight ?? 600)} onChange={(e) => put({ weight: Number(e.target.value) })}>
            {weightsFor(t.font).map((w) => <option key={w} value={w}>{({ 300: 'Light', 400: 'Regular', 500: 'Medium', 600: 'Semibold', 700: 'Bold', 800: 'Extra bold', 900: 'Black' } as Record<number, string>)[w] ?? w}</option>)}
          </select>
          <Num name="Size, as a percentage of the page width" label="%" step={0.1} value={t.size * 100} onChange={(v) => put({ size: clampTextSize(v / 100) })} />
        </div>
        <input type="range" aria-label="Text size" min={1} max={40} step={0.1} value={t.size * 100} className="w-full accent-green-500" onChange={(e) => put({ size: clampTextSize(Number(e.target.value) / 100) })} />
        <div className="grid grid-cols-5 gap-1">
          {flag(resolveWeight(t.font, t.weight ?? 600) === strong && strong > 400, Bold, 'Bold', { weight: resolveWeight(t.font, t.weight ?? 600) === strong ? resolveWeight(t.font, 400) : strong })}
          {flag(t.italic, Italic, 'Italic', { italic: !t.italic || undefined })}
          {flag(t.underline, Underline, 'Underline', { underline: !t.underline || undefined })}
          {flag(t.strike, Strikethrough, 'Strike through', { strike: !t.strike || undefined })}
          {flag(t.upper, CaseUpper, 'All capitals', { upper: !t.upper || undefined })}
        </div>
        <div className="grid grid-cols-4 gap-1">
          {([['left', AlignLeft], ['center', AlignCenter], ['right', AlignRight]] as const).map(([a, Icon]) => flag(!t.justify && (t.align ?? 'left') === a, Icon, `Align ${a === 'center' ? 'centre' : a}`, { align: a, justify: undefined }))}
          {flag(t.justify, AlignJustify, 'Justify', { justify: !t.justify || undefined })}
        </div>
        <Slider name="Letter spacing" min={-10} max={50} value={(t.tracking ?? 0) * 100} reset={0} onChange={(v) => put({ tracking: clampTracking(v / 100) })} />
        <Slider name="Letter width" min={25} max={300} value={(t.stretch ?? 1) * 100} unit="%" reset={100} onChange={(v) => put({ stretch: v === 100 ? undefined : v / 100 })} />
        <Slider name="Line spacing" min={70} max={300} step={5} value={(t.lineHeight ?? 1.1) * 100} unit="%" reset={110} onChange={(v) => put({ lineHeight: clampLineHeight(v / 100) })} />
      </Fold>
      <Fold title="Word colour">
        <PaintField name="Word colour" value={t.gradient ?? t.colour ?? '#111827'} swatches={colours}
          onChange={(css) => { const p = parsePaint(css); if (!p) return; put(p.kind === 'solid' ? { colour: p.colour, gradient: undefined } : { gradient: css, colour: mainColour(css) }); }} />
      </Fold>
      <Fold title="Highlight and curve" start={!!h || !!t.curve || !!t.ring}>
        <Tick label="Highlight behind the words" on={!!h} set={(on) => put({ highlight: on ? { colour: colours.find((c) => c !== toHex(t.colour)) ?? '#fde047', pad: 0.12, radius: 0.12 } : undefined })} />
        {h && (
          <>
            <ColourField name="Highlight colour" value={h.colour} swatches={colours} alpha onChange={(colour) => put({ highlight: { ...h, colour } })} />
            <Slider name="Space around" min={0} max={60} value={h.pad * 100} onChange={(v) => put({ highlight: { ...h, pad: v / 100 } })} />
            <Slider name="Roundness" min={0} max={80} value={h.radius * 100} onChange={(v) => put({ highlight: { ...h, radius: v / 100 } })} />
          </>
        )}
        <div className="flex gap-1" role="group" aria-label="Round a circle">
          {([[undefined, 'Straight'], ['outside', 'Round the top'], ['inside', 'Round the bottom']] as const).map(([k, l]) => (
            <button key={l} type="button" aria-pressed={t.ring === k} className={`${chip(t.ring === k)} flex-1`} onClick={() => put({ ring: k, ...(k ? { curve: undefined } : {}) })}>{l}</button>
          ))}
        </div>
        {t.ring && <p className="text-xs text-gray-400">The words follow a circle as wide as their box. Resize the box for a bigger circle; turn it to move the words round.</p>}
        <Slider name="Curve" min={-100} max={100} value={t.curve ?? 0} reset={0} onChange={(v) => put({ curve: v || undefined, ring: undefined })} />
        {!!t.curve && <p className="text-xs text-gray-400">Curved words run on one line and stay editable. Highlight and line spacing do not apply while curved.</p>}
      </Fold>
    </>
  );
}

function ShapeSection({ page, leaves, each, colours, accent }: { page: DesignPage; leaves: ShapeObject[]; each: Each; colours: string[]; accent: string }) {
  const s = leaves[0];
  const short = Math.min(s.w, s.h * pageAspect(page));
  const round = s.cornerRadius ?? (s.radius ?? 0) * short;
  return (
    <Fold title="Fill and outline">
      <PaintField name="Fill" value={s.fill ?? accent} swatches={colours} none="None" onChange={(css) => each((o) => ({ ...o, fill: css ?? 'transparent' } as DesignObject))} />
      {(s.shape === 'rect' || !s.shape) && <Slider name="Corner rounding" min={0} max={50} value={(round / short) * 100} unit="%" onChange={(v) => each((o) => ({ ...o, radius: undefined, cornerRadius: (v / 100) * Math.min(o.w, o.h * pageAspect(page)) } as DesignObject))} />}
      {s.shape !== 'line' && (
        <>
          <Slider name="Outline thickness" min={0} max={40} value={(s.strokeWidth ?? 0) * 1000} onChange={(v) => each((o) => ({ ...o, strokeWidth: v / 1000, stroke: v ? (o as ShapeObject).stroke ?? '#111827' : (o as ShapeObject).stroke } as DesignObject))} />
          {!!s.strokeWidth && <ColourField name="Outline colour" value={s.stroke ?? '#111827'} swatches={colours} onChange={(stroke) => each((o) => ({ ...o, stroke } as DesignObject))} />}
        </>
      )}
    </Fold>
  );
}

/** Where a QR code leads. Applied on Enter or when the field is left, so half a link is never drawn. */
function QrSection({ v, each }: { v: VectorObject; each: Each }) {
  const [link, setLink] = useState(v.qr ?? '');
  const [problem, setProblem] = useState('');
  useEffect(() => { setLink(v.qr ?? ''); setProblem(''); }, [v.id, v.qr]);
  const apply = async () => {
    const to = link.trim();
    if (!to || to === v.qr) return;
    const drawing = await qrDrawing(to, vectorColours(v)[0]);
    if (!drawing) { setProblem('That is too long for a QR code.'); return; }
    each((o) => ({ ...o, ...drawing } as DesignObject));
  };
  return (
    <Fold title="QR code">
      <label className="block text-xs text-gray-400">
        The link it opens
        <input className={`${field} mt-1`} value={link} onChange={(e) => setLink(e.target.value)} onBlur={() => void apply()} onKeyDown={(e) => { if (e.key === 'Enter') void apply(); }} />
      </label>
      {problem && <p className="text-xs text-amber-300">{problem}</p>}
      {v.qr === SAMPLE_QR_LINK && <p className="text-xs text-amber-300">This is a sample. Put your own link here before you print it.</p>}
    </Fold>
  );
}

function VectorSection({ v, each, colours, commands }: { v: VectorObject; each: Each; colours: string[]; commands: Commands }) {
  const used = vectorColours(v);
  const lines = readParts(v.parts).filter((p) => p.stroke);
  const line = (change: (p: VectorPart) => Partial<VectorPart>) => each((o) => ({ ...o, parts: readParts((o as VectorObject).parts).map((p) => (p.stroke ? { ...p, ...change(p) } : p)) } as DesignObject));
  return (
    <Fold title="Artwork colours">
      {used.slice(0, 24).map((c, i) => (used.length === 1
        ? <PaintField key={i} name="Colour" value={c} swatches={colours} onChange={(to) => to && each((o) => recolourVector(o as VectorObject, c, to))} />
        : (
          <div key={i} className="flex items-center gap-2">
            <input type="color" aria-label={`Artwork colour ${i + 1}`} value={mainColour(c)} onChange={(e) => each((o) => recolourVector(o as VectorObject, c, e.target.value))} className="h-8 w-10 cursor-pointer rounded-md border border-white/15 bg-transparent" />
            <span className="h-6 flex-1 rounded border border-white/15" style={{ background: c }} />
          </div>
        )))}
      {used.length > 24 && <p className="text-xs text-gray-400">Showing the 24 most used of {used.length} colours.</p>}
      {lines.length > 0 && <Slider name="Line thickness" min={0.5} max={30} step={0.5} value={lines[0].strokeWidth ?? 1} onChange={(strokeWidth) => line(() => ({ strokeWidth }))} />}
      {lines.length > 0 && (
        <div className="grid grid-cols-2 gap-1.5">
          <Tick label="Dashed" on={!!lines[0].dash} set={(on) => line((p) => ({ dash: on ? [(p.strokeWidth ?? 1) * 3, (p.strokeWidth ?? 1) * 2.5] : undefined }))} />
          <Tick label="Round ends" on={!lines[0].cap} set={(on) => line(() => (on ? { cap: undefined, join: undefined } : { cap: 'butt', join: 'miter' }))} />
        </div>
      )}
      {!commands.breakApart.disabled && <button type="button" className={`${ghost} w-full`} onClick={commands.breakApart.run}>Break into separate pieces</button>}
    </Fold>
  );
}

function IconSection({ o, set, colours }: { o: IconObject; set: SetAll; colours: string[] }) {
  return (
    <Fold title="Icon">
      <ColourField name="Icon colour" value={o.colour ?? '#111827'} swatches={colours} onChange={(colour) => set({ colour: colour.slice(0, 7) })} />
      <Slider name="Line weight" min={0.5} max={4} step={0.25} value={o.strokeWidth ?? 2} reset={2} onChange={(strokeWidth) => set({ strokeWidth })} />
      <Tick label="Solid fill" on={!!o.filled} set={(on) => set({ filled: on || undefined })} />
    </Fold>
  );
}

const RANGE: [keyof Adjustments, string, number, number, number, number][] = [
  /* key, label, lowest, highest, how many steps make one, resting value */
  ['exposure', 'Exposure', -100, 100, 100, 0], ['brightness', 'Brightness', 0, 200, 100, 1], ['contrast', 'Contrast', 0, 200, 100, 1],
  ['highlights', 'Highlights', -100, 100, 100, 0], ['shadows', 'Shadows', -100, 100, 100, 0], ['saturation', 'Saturation', 0, 300, 100, 1],
  ['temperature', 'Warmth', -100, 100, 100, 0], ['tint', 'Tint (green to pink)', -100, 100, 100, 0], ['sharpen', 'Sharpen', 0, 100, 100, 0],
  ['blur', 'Blur', 0, 50, 1000, 0], ['vignette', 'Dark corners', 0, 100, 100, 0], ['grayscale', 'Black and white', 0, 100, 100, 0], ['sepia', 'Sepia', 0, 100, 100, 0],
];

function PictureSection({ page, accent, image, each, set, setTool, croppingId, setCropping, onReplace, uploading }: Props & { image: ImageObject; each: Each; set: SetAll }) {
  const adj = readAdjustments(image.adjust);
  const crop = readCrop(image.crop);
  const mask = readMask(image.mask);
  const look = JSON.stringify(adj);
  const colours = pageColours(page);
  const adjust = (next: Adjustments) => set({ adjust: isNeutralAdjustments(next) ? undefined : next });
  const cut = (patch: Partial<Mask>) => set({ mask: { ...mask, ...patch } });
  const cropping = croppingId === image.id;
  return (
    <>
      <Fold title="Picture">
        <button type="button" className={`${ghost} w-full`} disabled={uploading} onClick={() => onReplace(image.id)}>{uploading ? 'Uploading…' : 'Replace picture'}</button>
        <p className="text-xs text-gray-400">The new picture keeps this one’s place, size, shape and effects. You can also drop one on top of it.</p>
        <div className="flex gap-1" role="group" aria-label="How it fills its frame">
          {([['cover', 'Fill the frame'], ['contain', 'Show all of it']] as const).map(([k, l]) => <button key={k} type="button" aria-pressed={(image.fit ?? 'cover') === k} className={`${chip((image.fit ?? 'cover') === k)} flex-1`} onClick={() => set({ fit: k })}>{l}</button>)}
        </div>
        <Slider name="Corner rounding" min={0} max={50} value={(image.cornerRadius ? image.cornerRadius / Math.min(image.w, image.h * pageAspect(page)) : image.radius ?? 0) * 100} unit="%" reset={0} onChange={(v) => set({ radius: v / 100, cornerRadius: undefined })} />
        <BackgroundRemover image={image} onApply={(path) => each((o) => applyCutout(o as ImageObject, path) as DesignObject)} onRestore={() => each((o) => restoreOriginal(o as ImageObject) as DesignObject)} />
      </Fold>
      <Fold title="Crop" right={image.crop && <Reset onClick={() => set({ crop: undefined })} />}>
        <button type="button" aria-pressed={cropping} className={`${chip(cropping)} w-full`} onClick={() => setCropping(cropping ? null : image.id)}>{cropping ? 'Done moving' : 'Move the picture in its frame'}</button>
        <Slider name="Zoom" min={100} max={500} step={5} value={crop.zoom * 100} unit="%" reset={100} onChange={(v) => set({ crop: { ...crop, zoom: v / 100 } })} />
        <Slider name="Left or right" min={0} max={100} value={crop.x * 100} reset={50} onChange={(v) => set({ crop: { ...crop, x: v / 100 } })} />
        <Slider name="Up or down" min={0} max={100} value={crop.y * 100} reset={50} onChange={(v) => set({ crop: { ...crop, y: v / 100 } })} />
      </Fold>
      <Fold title="Mask" right={image.mask && <Reset onClick={() => set({ mask: undefined })} />}>
        <div className="grid grid-cols-3 gap-1" role="radiogroup" aria-label="Mask shape">
          {MASKS.filter((m) => m !== 'custom').map((m) => <button key={m} type="button" role="radio" aria-checked={mask.shape === m} className={chip(mask.shape === m)} onClick={() => set({ mask: m === 'none' ? undefined : { shape: m, feather: mask.feather, ...(mask.invert ? { invert: true } : {}) } })}>{MASK_LABELS[m]}</button>)}
          <button type="button" role="radio" aria-checked={mask.shape === 'custom'} disabled={!!image.rotation} title={image.rotation ? 'Set the angle to 0 first.' : 'Draw round the part to keep'} className={`${chip(mask.shape === 'custom')} col-span-3 disabled:opacity-40`} onClick={() => setTool('mask')}><span className="inline-flex items-center gap-1.5"><Pencil size={13} /> Draw your own</span></button>
        </div>
        {mask.shape !== 'none' && (
          <>
            <Tick label="Cut the shape out instead" on={!!mask.invert} set={(on) => cut({ invert: on || undefined })} />
            <Slider name="Soft edge" min={0} max={50} value={(mask.feather ?? 0) * 100} unit="%" reset={0} onChange={(v) => cut({ feather: v / 100 })} />
            <Slider name="Mask size" min={10} max={300} value={(mask.scale ?? 1) * 100} unit="%" reset={100} onChange={(v) => cut({ scale: v / 100 })} />
            <Slider name="Mask left or right" min={-100} max={100} value={(mask.x ?? 0) * 100} reset={0} onChange={(v) => cut({ x: v / 100 })} />
            <Slider name="Mask up or down" min={-100} max={100} value={(mask.y ?? 0) * 100} reset={0} onChange={(v) => cut({ y: v / 100 })} />
          </>
        )}
      </Fold>
      <Fold title="Filters" start={false}>
        <div className="grid grid-cols-3 gap-1.5">
          {FILTERS.map((f) => {
            const on = JSON.stringify(readAdjustments(f.adjust)) === look;
            return (
              <button key={f.name} type="button" aria-pressed={on} onClick={() => adjust(f.adjust)} className={`overflow-hidden rounded-md border text-[11px] ${on ? 'border-green-500' : 'border-white/10 hover:border-white/40'}`}>
                <DesignSurface accent={accent} page={{ id: f.name, name: f.name, width: page.width, height: page.width, background: '#222', objects: [{ ...image, id: `filter-${f.name}`, x: 0, y: 0, w: 1, h: 1, rotation: 0, opacity: 1, visible: true, mask: undefined, radius: 0, shadow: undefined, outline: undefined, blend: undefined, fit: 'cover', parentId: null, adjust: f.adjust }] }} />
                <span className="block py-1">{f.name}</span>
              </button>
            );
          })}
        </div>
      </Fold>
      <Fold title="Two colours" start={!!image.duotone} right={image.duotone && <Reset onClick={() => set({ duotone: undefined })} />}>
        {image.duotone ? (
          <>
            <ColourField name="Dark parts" value={image.duotone[0]} swatches={colours} onChange={(c) => image.duotone && set({ duotone: [c.slice(0, 7), image.duotone[1]] })} />
            <ColourField name="Light parts" value={image.duotone[1]} swatches={colours} onChange={(c) => image.duotone && set({ duotone: [image.duotone[0], c.slice(0, 7)] })} />
          </>
        ) : <button type="button" className={`${ghost} w-full`} onClick={() => set({ duotone: ['#111827', '#f9fafb'] })}>Print it in two colours</button>}
      </Fold>
      <Fold title="Adjust" start={false} right={image.adjust && <Reset onClick={() => set({ adjust: undefined })} />}>
        {RANGE.map(([k, name, lo, hi, per, rest]) => <Slider key={k} name={name} min={lo} max={hi} value={(adj[k] ?? rest) * per} reset={rest * per} onChange={(v) => adjust({ ...adj, [k]: v / per })} />)}
      </Fold>
    </>
  );
}
const Reset = ({ onClick }: { onClick: () => void }) => <button type="button" onClick={onClick} className="inline-flex items-center gap-1 text-xs text-gray-400 hover:text-white"><RotateCcw size={12} /> Reset</button>;

function Effects({ first, set, colours, commands }: { first: DesignObject; set: SetAll; colours: string[]; commands: Commands }) {
  const shadow = readShadow(first.shadow);
  const outline = readOutline(first.outline);
  const bordered = first.type === 'text' || first.type === 'image';
  return (
    <Fold title="Effects" start={!!shadow || !!outline || !!first.blur || (first.type === 'text' && !!first.depth)}>
      <Tick label="Shadow" on={!!shadow} set={(on) => set({ shadow: on ? { x: 0, y: 0.012, blur: 0.025, colour: '#000000', opacity: 0.35 } : undefined })} />
      {shadow && (
        <>
          <ColourField name="Shadow colour" value={shadow.colour} onChange={(colour) => set({ shadow: { ...shadow, colour: colour.slice(0, 7) } })} />
          <Slider name="Across" min={-50} max={50} value={shadow.x * 1000} onChange={(v) => set({ shadow: { ...shadow, x: v / 1000 } })} />
          <Slider name="Down" min={-50} max={50} value={shadow.y * 1000} onChange={(v) => set({ shadow: { ...shadow, y: v / 1000 } })} />
          <Slider name="Softness" min={0} max={80} value={shadow.blur * 1000} onChange={(v) => set({ shadow: { ...shadow, blur: v / 1000 } })} />
          <Slider name="Strength" min={0} max={100} value={shadow.opacity * 100} unit="%" onChange={(v) => set({ shadow: { ...shadow, opacity: v / 100 } })} />
        </>
      )}
      {bordered && (
        <>
          <Slider name={first.type === 'text' ? 'Letter outline' : 'Frame outline'} min={0} max={first.type === 'text' ? 10 : 30} step={0.5} value={(outline?.width ?? 0) * 1000} reset={0} onChange={(v) => set({ outline: v ? { colour: outline?.colour ?? '#111827', width: v / 1000 } : undefined })} />
          {outline && <ColourField name="Outline colour" value={outline.colour} swatches={colours} onChange={(colour) => set({ outline: { ...outline, colour: colour.slice(0, 7) } })} />}
        </>
      )}
      {first.type === 'text' && (
        <>
          <Tick label="Solid letters" on={!!first.depth} set={(on) => set({ depth: on ? { x: 0.01, y: 0.01, colour: colours.find((c) => c !== toHex(first.colour)) ?? '#111827' } : undefined })} />
          {first.depth && (
            <>
              <ColourField name="Side colour" value={first.depth.colour} swatches={colours} onChange={(colour) => set({ depth: { ...first.depth, colour: colour.slice(0, 7) } })} />
              <Slider name="Sides across" min={-60} max={60} value={first.depth.x * 1000} onChange={(v) => set({ depth: { ...first.depth, x: v / 1000 } })} />
              <Slider name="Sides down" min={-60} max={60} value={first.depth.y * 1000} onChange={(v) => set({ depth: { ...first.depth, y: v / 1000 } })} />
            </>
          )}
        </>
      )}
      <Slider name="Blur" min={0} max={60} value={(first.blur ?? 0) * 1000} reset={0} onChange={(v) => set({ blur: v ? v / 1000 : undefined })} />
      <label className="block text-xs text-gray-300">Blend with what is underneath
        <select className={`${field} mt-1`} value={readBlend(first.blend)} onChange={(e) => set({ blend: e.target.value === 'normal' ? undefined : (e.target.value as BlendMode) })}>{BLEND_MODES.map((m) => <option key={m} value={m}>{BLEND_LABELS[m]}</option>)}</select>
      </label>
      <div className="flex gap-1">{(['copyStyle', 'pasteStyle'] as const).map((k) => <button key={k} type="button" disabled={commands[k].disabled} className={`${chip(false)} flex-1 disabled:opacity-40`} onClick={commands[k].run}>{commands[k].label}</button>)}</div>
    </Fold>
  );
}
