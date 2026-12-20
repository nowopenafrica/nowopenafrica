import type React from 'react';

/**
 * How an object LOOKS beyond its geometry: blend, flip, shadow, outline,
 * picture adjustments, crop and mask. (Create 2.0, stage 1.)
 *
 * ── WHY CSS, ON THE SAME NODE ────────────────────────────────────────────
 *
 * Export rasterises the very DOM node the editor shows (see DesignSurface).
 * Every effect here is therefore plain CSS on that node: whatever the screen
 * draws is what the PNG and PDF get, with no second renderer to drift.
 *
 * ── WHY EVERYTHING IS OPTIONAL AND READ DEFENSIVELY ──────────────────────
 *
 * The fields are additive, so no schema bump: a design without them draws
 * exactly as before, and a design with them still opens in an older build
 * (the fields ride along untouched). They come out of a jsonb column, so
 * every reader clamps numbers, whitelists names and checks colours; a bad
 * value costs the effect, never the design.
 *
 * ── UNITS ────────────────────────────────────────────────────────────────
 *
 * Lengths are fractions of the PAGE WIDTH, drawn as `cqw`, like text size:
 * a shadow keeps its proportion on a thumbnail and on an A3 poster.
 */

export const BLEND_MODES = [
  'normal', 'multiply', 'screen', 'overlay', 'darken', 'lighten',
  'color-dodge', 'color-burn', 'hard-light', 'soft-light', 'difference',
  'exclusion', 'hue', 'saturation', 'color', 'luminosity',
] as const;
export type BlendMode = (typeof BLEND_MODES)[number];

export const BLEND_LABELS: Record<BlendMode, string> = {
  normal: 'Normal', multiply: 'Multiply', screen: 'Screen', overlay: 'Overlay',
  darken: 'Darken', lighten: 'Lighten', 'color-dodge': 'Colour dodge', 'color-burn': 'Colour burn',
  'hard-light': 'Hard light', 'soft-light': 'Soft light', difference: 'Difference',
  exclusion: 'Exclusion', hue: 'Hue', saturation: 'Saturation', color: 'Colour', luminosity: 'Luminosity',
};

export interface Shadow {
  /** Offsets and blur, fractions of page width. */
  x: number;
  y: number;
  blur: number;
  colour: string;
  /** 0..1 */
  opacity: number;
}

export interface Outline {
  colour: string;
  /** Fraction of page width. */
  width: number;
}

/** Picture adjustments. 1 is "unchanged" for the multipliers, 0 for the rest. */
export interface Adjustments {
  brightness?: number;
  contrast?: number;
  saturation?: number;
  /** Fraction of page width. */
  blur?: number;
  /** 0..1 */
  grayscale?: number;
  /** 0..1 */
  sepia?: number;
}

/**
 * A crop that never touches the file: zoom into the picture and choose which
 * point of it stays in view. Changeable forever; the upload is unharmed.
 */
export interface Crop {
  /** 1 = no zoom, up to 5. */
  zoom: number;
  /** Focal point inside the picture, 0..1 on each axis. */
  x: number;
  y: number;
}

export const MASKS = ['none', 'circle', 'ellipse', 'triangle', 'diamond', 'pentagon', 'hexagon', 'star', 'arch'] as const;
export type MaskShape = (typeof MASKS)[number];

export const MASK_LABELS: Record<MaskShape, string> = {
  none: 'None', circle: 'Circle', ellipse: 'Oval', triangle: 'Triangle', diamond: 'Diamond',
  pentagon: 'Pentagon', hexagon: 'Hexagon', star: 'Star', arch: 'Arch',
};

export interface Mask {
  shape: MaskShape;
  /** Soft edge, 0..0.5 of the object's box. Circle and oval only. */
  feather?: number;
}

/** The appearance fields every object may carry. */
export interface Appearance {
  blend?: BlendMode;
  flipX?: boolean;
  flipY?: boolean;
  shadow?: Shadow;
  outline?: Outline;
}

/* ── readers: jsonb in, safe values out ────────────────────────────────── */

const clamp = (v: unknown, lo: number, hi: number, fallback: number): number => {
  const n = typeof v === 'number' && Number.isFinite(v) ? v : fallback;
  return Math.min(hi, Math.max(lo, n));
};

const HEX = /^#(?:[0-9a-f]{3}|[0-9a-f]{4}|[0-9a-f]{6}|[0-9a-f]{8})$/i;
/** Hex only: a free CSS string here would be a way to smuggle `url(...)` into a style. */
export const safeColour = (v: unknown, fallback: string): string =>
  typeof v === 'string' && HEX.test(v.trim()) ? v.trim() : fallback;

export const readBlend = (v: unknown): BlendMode =>
  typeof v === 'string' && (BLEND_MODES as readonly string[]).includes(v) ? (v as BlendMode) : 'normal';

export function readShadow(v: unknown): Shadow | null {
  if (!v || typeof v !== 'object') return null;
  const s = v as Partial<Shadow>;
  return {
    x: clamp(s.x, -0.2, 0.2, 0),
    y: clamp(s.y, -0.2, 0.2, 0.01),
    blur: clamp(s.blur, 0, 0.2, 0.02),
    colour: safeColour(s.colour, '#000000'),
    opacity: clamp(s.opacity, 0, 1, 0.35),
  };
}

export function readOutline(v: unknown): Outline | null {
  if (!v || typeof v !== 'object') return null;
  const o = v as Partial<Outline>;
  const width = clamp(o.width, 0, 0.05, 0);
  if (width <= 0) return null;
  return { colour: safeColour(o.colour, '#111827'), width };
}

export function readAdjustments(v: unknown): Required<Adjustments> {
  const a = (v && typeof v === 'object' ? v : {}) as Adjustments;
  return {
    brightness: clamp(a.brightness, 0, 2, 1),
    contrast: clamp(a.contrast, 0, 2, 1),
    saturation: clamp(a.saturation, 0, 3, 1),
    blur: clamp(a.blur, 0, 0.05, 0),
    grayscale: clamp(a.grayscale, 0, 1, 0),
    sepia: clamp(a.sepia, 0, 1, 0),
  };
}

export function readCrop(v: unknown): Crop {
  const c = (v && typeof v === 'object' ? v : {}) as Partial<Crop>;
  return { zoom: clamp(c.zoom, 1, 5, 1), x: clamp(c.x, 0, 1, 0.5), y: clamp(c.y, 0, 1, 0.5) };
}

export function readMask(v: unknown): Mask {
  const m = (v && typeof v === 'object' ? v : {}) as Partial<Mask>;
  const shape = typeof m.shape === 'string' && (MASKS as readonly string[]).includes(m.shape) ? m.shape : 'none';
  return { shape, feather: clamp(m.feather, 0, 0.5, 0) };
}

/* ── CSS ───────────────────────────────────────────────────────────────── */

const hexToRgba = (hex: string, alpha: number): string => {
  let h = hex.slice(1);
  if (h.length === 3 || h.length === 4) h = h.split('').map((c) => c + c).join('');
  const r = parseInt(h.slice(0, 2), 16);
  const g = parseInt(h.slice(2, 4), 16);
  const b = parseInt(h.slice(4, 6), 16);
  const a = h.length === 8 ? (parseInt(h.slice(6, 8), 16) / 255) * alpha : alpha;
  return `rgba(${r}, ${g}, ${b}, ${Math.round(a * 1000) / 1000})`;
};

const cqw = (fraction: number) => `${Math.round(fraction * 100 * 1000) / 1000}cqw`;

/** rotate, then mirror. Undefined when there is nothing to do. */
export function transformCss(rotation: number, flipX?: boolean, flipY?: boolean): string | undefined {
  const parts: string[] = [];
  if (rotation) parts.push(`rotate(${rotation}deg)`);
  if (flipX) parts.push('scaleX(-1)');
  if (flipY) parts.push('scaleY(-1)');
  return parts.length ? parts.join(' ') : undefined;
}

export const blendCss = (v: unknown): React.CSSProperties['mixBlendMode'] | undefined => {
  const b = readBlend(v);
  return b === 'normal' ? undefined : b;
};

/**
 * A drop shadow that follows the visible pixels (transparent PNGs, masks),
 * not the bounding box. For a box, `filter: drop-shadow` is the same as
 * box-shadow; for a cut-out it is the only one that looks right.
 */
export function dropShadowCss(v: unknown): string | undefined {
  const s = readShadow(v);
  if (!s || s.opacity <= 0) return undefined;
  return `drop-shadow(${cqw(s.x)} ${cqw(s.y)} ${cqw(s.blur)} ${hexToRgba(s.colour, s.opacity)})`;
}

/** Text gets text-shadow: crisper on glyphs than a drop-shadow filter. */
export function textShadowCss(v: unknown): string | undefined {
  const s = readShadow(v);
  if (!s || s.opacity <= 0) return undefined;
  return `${cqw(s.x)} ${cqw(s.y)} ${cqw(s.blur)} ${hexToRgba(s.colour, s.opacity)}`;
}

/** Picture adjustments as one `filter` value; undefined when all are neutral. */
export function adjustmentsCss(v: unknown): string | undefined {
  const a = readAdjustments(v);
  const parts: string[] = [];
  if (a.brightness !== 1) parts.push(`brightness(${a.brightness})`);
  if (a.contrast !== 1) parts.push(`contrast(${a.contrast})`);
  if (a.saturation !== 1) parts.push(`saturate(${a.saturation})`);
  if (a.grayscale > 0) parts.push(`grayscale(${a.grayscale})`);
  if (a.sepia > 0) parts.push(`sepia(${a.sepia})`);
  if (a.blur > 0) parts.push(`blur(${cqw(a.blur)})`);
  return parts.length ? parts.join(' ') : undefined;
}

export const isNeutralAdjustments = (v: unknown): boolean => adjustmentsCss(v) === undefined;

/**
 * The picture inside its frame. The focal point stays put as you zoom:
 * object-position puts it where it was, and scaling from that same origin
 * grows the picture around it.
 */
export function cropCss(v: unknown): React.CSSProperties {
  const c = readCrop(v);
  const pos = `${Math.round(c.x * 1000) / 10}% ${Math.round(c.y * 1000) / 10}%`;
  return {
    objectPosition: pos,
    transform: c.zoom !== 1 ? `scale(${c.zoom})` : undefined,
    transformOrigin: c.zoom !== 1 ? pos : undefined,
  };
}

/** Points in the object's own box, percent. */
const POLYGONS: Partial<Record<MaskShape, [number, number][]>> = {
  triangle: [[50, 0], [100, 100], [0, 100]],
  diamond: [[50, 0], [100, 50], [50, 100], [0, 50]],
  pentagon: [[50, 0], [100, 38], [82, 100], [18, 100], [0, 38]],
  hexagon: [[25, 0], [75, 0], [100, 50], [75, 100], [25, 100], [0, 50]],
  star: [[50, 0], [61, 35], [98, 35], [68, 57], [79, 91], [50, 70], [21, 91], [32, 57], [2, 35], [39, 35]],
};

/**
 * The mask as CSS on the frame. Circle uses `closest-side`, so it is a true
 * circle in a wide or tall box rather than an oval. Feather (circle and oval)
 * is a radial mask-image; the other shapes have hard edges.
 */
export function maskCss(v: unknown): React.CSSProperties {
  const m = readMask(v);
  if (m.shape === 'none') return {};
  if (m.shape === 'circle' || m.shape === 'ellipse') {
    const f = m.feather ?? 0;
    if (f > 0) {
      const shape = m.shape === 'circle' ? 'circle closest-side' : 'ellipse closest-side';
      const solid = Math.round((1 - f * 2) * 1000) / 10;
      const gradient = `radial-gradient(${shape} at 50% 50%, #000 ${solid}%, transparent 100%)`;
      return { WebkitMaskImage: gradient, maskImage: gradient };
    }
    return { clipPath: m.shape === 'circle' ? 'circle(closest-side at 50% 50%)' : 'ellipse(50% 50% at 50% 50%)' };
  }
  if (m.shape === 'arch') {
    /* A rounded top the full width of the box: an ellipse cap on a rectangle. */
    return { borderRadius: '50% 50% 0 0 / 35% 35% 0 0' };
  }
  const pts = POLYGONS[m.shape];
  return pts ? { clipPath: `polygon(${pts.map(([x, y]) => `${x}% ${y}%`).join(', ')})` } : {};
}

/** Outline on a picture frame or shape: a border, in page units. */
export function outlineBorderCss(v: unknown): string | undefined {
  const o = readOutline(v);
  return o ? `${cqw(o.width)} solid ${o.colour}` : undefined;
}

/** Outline on text: a stroke round each glyph, drawn under the fill. */
export function textStrokeCss(v: unknown): React.CSSProperties {
  const o = readOutline(v);
  if (!o) return {};
  return { WebkitTextStroke: `${cqw(o.width)} ${o.colour}`, paintOrder: 'stroke fill' } as React.CSSProperties;
}

/* ── copy and paste style ──────────────────────────────────────────────── */

/**
 * The fields that make up an object's STYLE, per type. Position, size, text
 * and the picture itself are content, never copied. Pasting onto a different
 * type carries only what both share (blend, opacity, shadow, outline).
 */
const SHARED_STYLE = ['opacity', 'blend', 'shadow', 'outline'] as const;
const STYLE_BY_TYPE: Record<string, readonly string[]> = {
  text: [...SHARED_STYLE, 'font', 'size', 'weight', 'tracking', 'lineHeight', 'align', 'upper', 'colour', 'italic'],
  image: [...SHARED_STYLE, 'fit', 'radius', 'adjust', 'mask', 'flipX', 'flipY'],
  shape: [...SHARED_STYLE, 'fill', 'stroke', 'strokeWidth', 'radius', 'cornerRadius', 'flipX', 'flipY'],
  icon: [...SHARED_STYLE, 'colour', 'strokeWidth', 'filled', 'flipX', 'flipY'],
  group: [],
};

export interface CopiedStyle {
  fromType: string;
  values: Record<string, unknown>;
}

export function copyStyle(object: { type: string } & Record<string, unknown>): CopiedStyle {
  const keys = STYLE_BY_TYPE[object.type] ?? [];
  const values: Record<string, unknown> = {};
  for (const k of keys) if (k in object) values[k] = structuredCloneSafe(object[k]);
  return { fromType: object.type, values };
}

export function pasteStyle<T extends { type: string }>(target: T, style: CopiedStyle): T {
  const allowed = new Set(STYLE_BY_TYPE[target.type] ?? []);
  const out: Record<string, unknown> = { ...(target as Record<string, unknown>) };
  let changed = false;
  for (const [k, v] of Object.entries(style.values)) {
    if (!allowed.has(k)) continue;
    out[k] = structuredCloneSafe(v);
    changed = true;
  }
  /* Same object back when nothing applied, so no empty undo step is recorded. */
  return changed ? (out as T) : target;
}

const structuredCloneSafe = <V,>(v: V): V => (v && typeof v === 'object' ? JSON.parse(JSON.stringify(v)) : v);

/**
 * Replacing a picture keeps the FRAME: position, size, rotation, rounding,
 * mask, outline, shadow, blend and adjustments. Only the crop resets to the
 * centre, because a focal point chosen for the old photo points at nothing
 * in particular in the new one.
 */
export function replacePicture<T extends { assetId: string; crop?: Crop; originalAssetId?: string }>(image: T, assetId: string): T {
  /* A new picture has no "original" from before a background removal. */
  const { crop: _old, originalAssetId: _orig, ...rest } = image;
  void _old; void _orig;
  return { ...(rest as T), assetId };
}

/**
 * Swap in a cut-out of the SAME picture. Unlike replacePicture the crop is
 * kept (same framing), and the first original is remembered so it can be
 * restored, however many times the background is removed again.
 */
export function applyCutout<T extends { assetId: string; originalAssetId?: string }>(image: T, cutoutPath: string): T {
  return { ...image, assetId: cutoutPath, originalAssetId: image.originalAssetId ?? image.assetId };
}

export function restoreOriginal<T extends { assetId: string; originalAssetId?: string }>(image: T): T {
  if (!image.originalAssetId) return image;
  const { originalAssetId, ...rest } = image;
  return { ...(rest as T), assetId: originalAssetId };
}
