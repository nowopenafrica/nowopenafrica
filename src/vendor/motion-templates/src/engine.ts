// NowOpen motion template engine.
//
// A template is a pure drawing function: render(frame) paints one moment of
// the animation onto a 2D canvas, given the time in seconds and the values the
// customer typed in. Because the output depends only on (time, values), the
// same code drives the live preview, the gallery thumbnail and the video
// export, and every frame can be reproduced exactly.
//
// This file has no DOM access at import time, so Node scripts can import the
// template metadata (scripts/motion/build.mjs seeds it into the database).

export type FieldType = 'text' | 'longtext' | 'color' | 'image' | 'video' | 'select';

/** The four screen shapes a template can be laid out for. */
export type Shape = 'vertical' | 'portrait' | 'square' | 'landscape';

/** One size a template is designed for. Each size gets its own layout. */
export interface SizeVariant {
  key: Shape;
  label: string;
  /** Spec preset this size matches (motion_spec_presets.id). */
  specId: string;
  width: number;
  height: number;
}

export const SIZE = {
  vertical: (specId = 'ig-reel'): SizeVariant => ({ key: 'vertical', label: 'Vertical 9:16', specId, width: 1080, height: 1920 }),
  portrait: (specId = 'social-feed-4x5'): SizeVariant => ({ key: 'portrait', label: 'Portrait 4:5', specId, width: 1080, height: 1350 }),
  square: (specId = 'social-feed-1x1'): SizeVariant => ({ key: 'square', label: 'Square 1:1', specId, width: 1080, height: 1080 }),
  landscape: (specId = 'social-landscape-16x9'): SizeVariant => ({ key: 'landscape', label: 'Landscape 16:9', specId, width: 1920, height: 1080 }),
};

export const shapeOf = (w: number, h: number): Shape =>
  w > h * 1.2 ? 'landscape' : h > w * 1.5 ? 'vertical' : h > w * 1.1 ? 'portrait' : 'square';

export interface TemplateField {
  key: string;
  label: string;
  type: FieldType;
  default?: string;
  options?: string[];
  maxLength?: number;
  help?: string;
}

export interface Frame {
  ctx: CanvasRenderingContext2D;
  w: number;
  h: number;
  /** Seconds since the start of the animation. */
  t: number;
  /** Total length in seconds. */
  d: number;
  /** Which layout to use, from the frame's proportions. */
  shape: Shape;
  v: Record<string, string>;
  img: Record<string, CanvasImageSource | null>;
}

export interface MotionTemplate {
  id: string;
  name: string;
  description: string;
  /** The catalogue deliverable this template is built for (motion_deliverables.id). */
  deliverableId: string;
  /** Other catalogue deliverables it also serves without changes. */
  alsoFits: string[];
  /** Spec preset it is sized for (motion_spec_presets.id). With `sizes`, the first size's. */
  specId: string;
  width: number;
  height: number;
  /** Optional: other sizes, each with its own layout. The first is the default. */
  sizes?: SizeVariant[];
  fps: number;
  /** Default length in seconds. */
  duration: number;
  /** Optional: lengths the customer can choose from (stored in values.__duration). */
  durations?: number[];
  loop: boolean;
  /** Moment used for the thumbnail and the still-image export. */
  posterTime: number;
  fields: TemplateField[];
  render: (f: Frame) => void;
  /**
   * Optional: where a video field's clip should be (seconds into the clip,
   * before its start point is added) at template time `t`. Defaults to `t`.
   * Negative means "not yet": the clip waits paused on its first frame. Used
   * by montages, where each clip starts when its turn comes.
   */
  clipTime?: (key: string, t: number, d: number) => number;
}

// ---------------------------------------------------------------------------
// Timing and easing
// ---------------------------------------------------------------------------

export const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x));
/** Progress 0..1 of a segment that starts at `start` and lasts `dur` seconds. */
export const seg = (t: number, start: number, dur: number) => clamp((t - start) / dur);
export const lerp = (a: number, b: number, p: number) => a + (b - a) * p;

export const ease = {
  outCubic: (p: number) => 1 - Math.pow(1 - p, 3),
  inCubic: (p: number) => p * p * p,
  inOutCubic: (p: number) => (p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2),
  outExpo: (p: number) => (p >= 1 ? 1 : 1 - Math.pow(2, -10 * p)),
  outBack: (p: number) => {
    const c1 = 1.70158;
    const c3 = c1 + 1;
    return 1 + c3 * Math.pow(p - 1, 3) + c1 * Math.pow(p - 1, 2);
  },
};

/** Fade in at `inAt`, fade out ending at `outEnd` (both over `fade` seconds). */
export const inOut = (t: number, inAt: number, outEnd: number, fade = 0.5) =>
  Math.min(ease.outCubic(seg(t, inAt, fade)), 1 - ease.inCubic(seg(t, outEnd - fade, fade)));

/** Deterministic pseudo-random numbers, so every render of a frame is identical. */
export function rng(seed: number) {
  let s = seed >>> 0 || 1;
  return () => {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    return ((s >>> 0) % 100000) / 100000;
  };
}

// ---------------------------------------------------------------------------
// Drawing
// ---------------------------------------------------------------------------

export const SANS = '"Inter", "Helvetica Neue", Arial, sans-serif';
export const SERIF = 'Georgia, "Times New Roman", serif';

export const font = (size: number, weight = 700, family = SANS) => `${weight} ${Math.round(size)}px ${family}`;

/** Largest font size (≤ max) at which `text` fits within `maxW`. */
export function fitSize(ctx: CanvasRenderingContext2D, text: string, maxW: number, max: number, weight = 800, family = SANS, min = 12) {
  ctx.font = font(max, weight, family);
  const wAtMax = ctx.measureText(text).width;
  if (wAtMax <= maxW) return max;
  return Math.max(min, Math.floor((max * maxW) / wAtMax));
}

/** Break text into lines no wider than maxW (current ctx.font). */
export function wrap(ctx: CanvasRenderingContext2D, text: string, maxW: number): string[] {
  const out: string[] = [];
  for (const para of text.split('\n')) {
    let line = '';
    for (const word of para.split(/\s+/).filter(Boolean)) {
      const test = line ? `${line} ${word}` : word;
      if (ctx.measureText(test).width > maxW && line) {
        out.push(line);
        line = word;
      } else line = test;
    }
    out.push(line);
  }
  return out;
}

/** Largest size at which wrapped text fits in a box of maxW × maxH. */
export function fitWrapped(ctx: CanvasRenderingContext2D, text: string, maxW: number, maxH: number, max: number, weight = 800, family = SANS, lineH = 1.1) {
  for (let size = max; size > 12; size -= 2) {
    ctx.font = font(size, weight, family);
    const lines = wrap(ctx, text, maxW);
    if (lines.length * size * lineH <= maxH && lines.every((l) => ctx.measureText(l).width <= maxW)) return { size, lines };
  }
  ctx.font = font(12, weight, family);
  return { size: 12, lines: wrap(ctx, text, maxW) };
}

export function text(
  ctx: CanvasRenderingContext2D,
  s: string,
  x: number,
  y: number,
  opts: { size: number; weight?: number; family?: string; color: string; align?: CanvasTextAlign; alpha?: number; spacing?: number; baseline?: CanvasTextBaseline },
) {
  if (!s) return;
  ctx.save();
  ctx.globalAlpha *= opts.alpha ?? 1;
  ctx.font = font(opts.size, opts.weight ?? 700, opts.family ?? SANS);
  ctx.fillStyle = opts.color;
  ctx.textAlign = opts.align ?? 'center';
  ctx.textBaseline = opts.baseline ?? 'middle';
  if (opts.spacing) (ctx as CanvasRenderingContext2D & { letterSpacing?: string }).letterSpacing = `${opts.spacing}px`;
  ctx.fillText(s, x, y);
  ctx.restore();
}

export function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  const rr = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

/** Draw an image to cover the box (like CSS object-fit: cover), scaled by `zoom`. */
/** Pixel size of an image, video or canvas. */
export function sizeOf(img: CanvasImageSource): [number, number] {
  const v = img as HTMLVideoElement;
  if (v.videoWidth) return [v.videoWidth, v.videoHeight];
  const i = img as HTMLImageElement;
  if (i.naturalWidth) return [i.naturalWidth, i.naturalHeight];
  const c = img as HTMLCanvasElement;
  return [c.width || 0, c.height || 0];
}

export function cover(ctx: CanvasRenderingContext2D, img: CanvasImageSource, x: number, y: number, w: number, h: number, zoom = 1) {
  const [iw, ih] = sizeOf(img);
  if (!iw || !ih) return;
  const s = Math.max(w / iw, h / ih) * zoom;
  const dw = iw * s;
  const dh = ih * s;
  ctx.drawImage(img, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh);
}

/** Draw an image to fit inside the box (object-fit: contain). */
export function contain(ctx: CanvasRenderingContext2D, img: CanvasImageSource, x: number, y: number, w: number, h: number) {
  const [iw, ih] = sizeOf(img);
  if (!iw || !ih) return;
  const s = Math.min(w / iw, h / ih);
  ctx.drawImage(img, x + (w - iw * s) / 2, y + (h - ih * s) / 2, iw * s, ih * s);
}

export function hexToRgb(hex: string): [number, number, number] {
  let h = (hex || '#000').replace('#', '').trim();
  if (h.length === 3) h = h.split('').map((c) => c + c).join('');
  const n = parseInt(h.slice(0, 6), 16);
  if (Number.isNaN(n)) return [0, 0, 0];
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

export const rgba = (hex: string, a: number) => {
  const [r, g, b] = hexToRgb(hex);
  return `rgba(${r},${g},${b},${a})`;
};

/** Mix two hex colours (p = 0 → a, 1 → b). */
export function mix(a: string, b: string, p: number) {
  const A = hexToRgb(a);
  const B = hexToRgb(b);
  const c = A.map((x, i) => Math.round(lerp(x, B[i], p)));
  return `rgb(${c[0]},${c[1]},${c[2]})`;
}

/** Black or white, whichever reads better on `bg`. */
export function onColor(bg: string) {
  const [r, g, b] = hexToRgb(bg);
  return 0.299 * r + 0.587 * g + 0.114 * b > 150 ? '#111111' : '#FFFFFF';
}

/** The template at one of its sizes (or as is, if it has only one). */
export function sized(tpl: MotionTemplate, key?: string | null): MotionTemplate {
  const s = tpl.sizes?.find((x) => x.key === key) ?? tpl.sizes?.[0];
  return s ? { ...tpl, width: s.width, height: s.height, specId: s.specId } : tpl;
}

/** Length chosen by the customer, if the template offers a choice. */
export function durationOf(tpl: MotionTemplate, values: Record<string, string>) {
  const d = Number(values.__duration);
  return tpl.durations?.includes(d) ? d : tpl.duration;
}

/** All sizes of a template, including a single-size template's own. */
export function sizesOf(tpl: MotionTemplate): SizeVariant[] {
  return tpl.sizes ?? [{ key: shapeOf(tpl.width, tpl.height), label: '', specId: tpl.specId, width: tpl.width, height: tpl.height }];
}

/**
 * Draw the customer's video clip to cover a box. Without a clip (or before it
 * has a frame), draw moving out-of-focus light so the layout still reads. No
 * icon or label: every part of the frame is used by some layout's text.
 */
export function footage(ctx: CanvasRenderingContext2D, clip: CanvasImageSource | null | undefined, x: number, y: number, w: number, h: number, t: number, tint: string, zoom = 1) {
  const v = clip as HTMLVideoElement | null | undefined;
  // A clip that is seeking (after a scrub) still holds its last frame: keep
  // drawing it rather than flashing the placeholder.
  if (clip && (!(v && 'readyState' in v) || v.readyState >= 2 || (v.seeking && v.videoWidth > 0))) {
    ctx.save();
    ctx.beginPath();
    ctx.rect(x, y, w, h);
    ctx.clip();
    cover(ctx, clip, x, y, w, h, zoom);
    ctx.restore();
    return;
  }
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  ctx.clip();
  const g = ctx.createLinearGradient(x, y, x + w, y + h);
  g.addColorStop(0, mix(tint, '#0b0b10', 0.55));
  g.addColorStop(1, mix(tint, '#0b0b10', 0.85));
  ctx.fillStyle = g;
  ctx.fillRect(x, y, w, h);
  // Drifting soft light, like out-of-focus footage.
  for (let i = 0; i < 5; i++) {
    const cx = x + w * (0.2 + 0.6 * ((Math.sin(t * 0.35 + i * 1.7) + 1) / 2));
    const cy = y + h * (0.2 + 0.6 * ((Math.cos(t * 0.28 + i * 2.3) + 1) / 2));
    const rad = Math.min(w, h) * (0.25 + 0.08 * i);
    const rg = ctx.createRadialGradient(cx, cy, 0, cx, cy, rad);
    rg.addColorStop(0, rgba(i % 2 ? '#ffffff' : tint, 0.16));
    rg.addColorStop(1, rgba(tint, 0));
    ctx.fillStyle = rg;
    ctx.fillRect(x, y, w, h);
  }
  ctx.restore();
}

/** Read the field values, falling back to each field's default. */
export function withDefaults(tpl: MotionTemplate, values: Record<string, string>) {
  const out: Record<string, string> = {};
  for (const f of tpl.fields) out[f.key] = values[f.key] ?? f.default ?? '';
  return out;
}
