/**
 * What walkPage saw, as the layers of a Studio page.
 *
 * Used by the Template Bank converter and by opening a gallery layout, so both
 * become the same kind of page: every painted thing its own layer, in the
 * order it was painted, positions as fractions of the page.
 */
import type { DesignObject, TextObject } from './designDocument';
import { pathBox, type Segment } from './vectorPath';
import type { Box, Walk, WalkItem, WalkShadow } from './walkPage';

const r5 = (v: number) => Math.round(v * 1e5) / 1e5;
const n2 = (v: number) => Math.round(v * 100) / 100;
const n3 = (v: number) => Math.round(v * 1000) / 1000;
/** Path data, moved so that (x, y) is the corner. */
const pathData = (seg: Segment[], x: number, y: number) => seg
  .map((s) => (s.c === 'Z' ? 'Z' : s.c + s.p.map((v, k) => String(n2(v - (k % 2 ? y : x)))).join(' '))).join('');
const shadowOf = (s: WalkShadow, W: number) => ({ x: r5(s.x / W), y: r5(s.y / W), blur: r5(s.blur / W), colour: s.colour, opacity: r5(s.opacity) });

const around = (boxes: Box[]): Box => {
  const x = Math.min(...boxes.map((b) => b.x));
  const y = Math.min(...boxes.map((b) => b.y));
  return { x, y, w: Math.max(...boxes.map((b) => b.x + b.w)) - x, h: Math.max(...boxes.map((b) => b.y + b.h)) - y };
};

export interface LayerOptions {
  /** The Studio's key for a CSS family name, lower case. */
  faceOf: (family: string) => TextObject['font'] | undefined;
  /** Where a picture lives. */
  assetOf: (item: WalkItem) => string;
  /** Put before every id, so two pages of one document never share one. */
  prefix?: string;
}

/** The part of a layer that depends on what it is, and the box it fills. */
function drawn(s: WalkItem, W: number, H: number, opts: LayerOptions, flags: Set<string>): { box: Box; extra: Record<string, unknown> } {
  if (s.kind === 'vector') {
    const parts = (s.parts ?? []).flatMap((p) => { const box = pathBox(p.seg); return box ? [{ ...p, box }] : []; });
    const box = around(parts.map((p) => p.box));
    const thin = Math.max(W, H) / 400;
    box.w = Math.max(box.w, thin);
    box.h = Math.max(box.h, thin);
    return {
      box,
      extra: {
        type: 'vector',
        box: [n2(box.w), n2(box.h)],
        parts: parts.map(({ seg, part }) => ({
          d: pathData(seg, box.x, box.y),
          ...part,
          ...(part.strokeWidth ? { strokeWidth: n3(part.strokeWidth) } : {}),
          ...(part.dash ? { dash: part.dash.map(n3) } : {}),
        })),
      },
    };
  }
  const box = { x: s.x ?? 0, y: s.y ?? 0, w: s.w ?? 0, h: s.h ?? 0 };
  if (s.kind === 'shape') {
    return {
      box,
      extra: {
        type: 'shape', shape: s.ellipse ? 'ellipse' : 'rect', fill: s.fill ?? 'transparent',
        ...(s.flip ? { flipY: true } : {}),
        ...(s.stroke && s.strokeWidth ? { stroke: s.stroke, strokeWidth: Math.ceil((s.strokeWidth / W) * 1e5) / 1e5 } : {}),
        ...(s.radius && s.radius > 0.05 && !s.ellipse ? { cornerRadius: r5(Math.min(s.radius, box.w / 2, box.h / 2) / W) } : {}),
      },
    };
  }
  if (s.kind === 'image') {
    const [x, y] = s.focus ?? [0.5, 0.5];
    return {
      box,
      extra: {
        type: 'image', assetId: opts.assetOf(s), fit: s.fit ?? 'cover',
        ...(x !== 0.5 || y !== 0.5 ? { crop: { zoom: 1, x: r5(x), y: r5(y) } } : {}),
        ...(s.radius && s.radius > 0.05 ? { cornerRadius: r5(Math.min(s.radius, box.w / 2, box.h / 2) / W) } : {}),
        ...(s.duotone ? { duotone: s.duotone } : {}),
      },
    };
  }
  const font = opts.faceOf(s.family ?? '');
  if (!font) flags.add(`face ${s.family}`);
  return {
    box,
    extra: {
      type: 'text', text: s.text, font: font ?? 'neutral', size: r5((s.size ?? 0) / W), weight: s.weight,
      ...(s.italic ? { italic: true } : {}), ...(s.tracking ? { tracking: r5(s.tracking) } : {}),
      lineHeight: r5(s.lineHeight ?? 1.2), align: s.align,
      ...(s.upper ? { upper: true } : {}), ...(s.underline ? { underline: true } : {}), ...(s.strike ? { strike: true } : {}),
      colour: s.colour, ...(s.gradient ? { gradient: s.gradient } : {}),
      ...(s.outline ? { outline: { colour: s.outline.colour, width: r5(s.outline.width / W) } } : {}),
      ...(s.depth ? { depth: { ...s.depth, x: r5(s.depth.x / W), y: r5(s.depth.y / W) } } : {}),
      ...(s.curve ? { curve: n2(s.curve) } : {}), ...(s.ring ? { ring: s.ring } : {}),
      ...(Math.abs((s.stretch ?? 1) - 1) > 0.01 ? { stretch: r5(s.stretch ?? 1) } : {}),
      ...(s.shadows ? { shadows: s.shadows.map((q) => shadowOf(q, W)) } : {}),
    },
  };
}

/** A cut given on the page, said again inside the layer's own upright box. */
function cutInside(cut: [number, number][], box: Box, angle: number, skew: number, flip: boolean): [number, number][] {
  const a = (-angle * Math.PI) / 180;
  const cx = box.x + box.w / 2;
  const cy = box.y + box.h / 2;
  const t = Math.tan((skew * Math.PI) / 180);
  const round = (v: number) => Math.round(v * 1e4) / 1e4;
  let out = cut.map(([x, y]): [number, number] => {
    const dx = x - cx;
    const dy = y - cy;
    let v = dx * Math.sin(a) + dy * Math.cos(a);
    const u = dx * Math.cos(a) - dy * Math.sin(a) - t * v;
    if (flip) v = -v;
    return [round(u / box.w + 0.5), round(v / box.h + 0.5)];
  });
  out = out.filter((p, k) => { const q = out[(k + 1) % out.length]; return p[0] !== q[0] || p[1] !== q[1]; });
  const step = Math.ceil(out.length / 400);
  return step > 1 ? out.filter((_, k) => k % step === 0) : out;
}

interface Group { id: string; name: string; parent: string | null; kids: string[]; gone: boolean }

export function layersFromWalk(walk: Walk, opts: LayerOptions): { objects: DesignObject[]; flags: string[] } {
  const { w: W, h: H } = walk;
  const pre = opts.prefix ?? '';
  const flags = new Set(walk.notes);
  const groupId = (g: number) => `${pre}g${g}`;
  const made: { bounds: Box; parentId?: string; layer: Record<string, unknown> & { id: string; z: number } }[] = [];

  walk.items.forEach((i, k) => {
    const s: WalkItem = i.asShape && i.kind === 'vector' ? { ...i, ...i.asShape, kind: 'shape' } : i;
    const { box, extra } = drawn(s, W, H, opts, flags);
    const angle = s.angle && Math.abs(s.angle) > 0.02 ? n2(((s.angle % 360) + 360) % 360) : 0;
    const skew = s.skew && Math.abs(s.skew) > 0.05 ? n2(s.skew) : 0;
    const cut = i.cut ? cutInside(i.cut, box, angle, skew, !!s.flip) : [];
    made.push({
      bounds: i.bounds,
      ...(i.group !== null ? { parentId: groupId(i.group) } : {}),
      layer: {
        id: `${pre}o${k + 1}`, name: s.name, x: r5(box.x / W), y: r5(box.y / H), w: r5(box.w / W), h: r5(box.h / H),
        z: k + 1, rotation: angle, opacity: r5(i.opacity), visible: true, locked: false, ...extra,
        ...(skew ? { skew } : {}), ...(cut.length > 2 ? { cut } : {}), ...(i.blend ? { blend: i.blend } : {}),
        ...(i.blur ? { blur: r5(i.blur / W) } : {}), ...(i.shadow ? { shadow: shadowOf(i.shadow, W) } : {}),
        ...(i.role ? { slotRole: i.role } : {}),
      },
    });
  });

  /* A group of one is no group. Inner groups come later in the list, so go backwards. */
  const groups: Group[] = walk.groups.map((g) => ({ id: groupId(g.id), name: g.name, parent: g.parent === null ? null : groupId(g.parent), kids: [], gone: false }));
  for (const g of [...groups].reverse()) {
    const layers = made.filter((m) => m.parentId === g.id);
    const inner = groups.filter((x) => !x.gone && x.parent === g.id);
    if (layers.length + inner.length >= 2) continue;
    g.gone = true;
    for (const m of layers) m.parentId = g.parent ?? undefined;
    for (const x of inner) x.parent = g.parent;
  }
  const live = groups.filter((g) => !g.gone);
  const inside = (m: { parentId?: string }, id: string) => {
    for (let p = m.parentId; p; p = live.find((g) => g.id === p)?.parent ?? undefined) if (p === id) return true;
    return false;
  };

  const objects: Record<string, unknown>[] = made.map((m) => ({ ...m.layer, ...(m.parentId ? { parentId: m.parentId } : {}) }));
  for (const g of live) {
    const mine = made.filter((m) => inside(m, g.id));
    const b = around(mine.map((m) => m.bounds));
    objects.push({
      id: g.id, type: 'group', name: g.name, x: r5(b.x / W), y: r5(b.y / H), w: r5(b.w / W), h: r5(b.h / H),
      rotation: 0, opacity: 1, visible: true, locked: false, z: Math.max(...mine.map((m) => m.layer.z)),
      ...(g.parent ? { parentId: g.parent } : {}),
      childIds: [...made.filter((m) => m.parentId === g.id).map((m) => m.layer.id), ...live.filter((x) => x.parent === g.id).map((x) => x.id)],
    });
  }
  return { objects: objects as unknown as DesignObject[], flags: [...flags] };
}
