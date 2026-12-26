/**
 * Keyframes: adding, moving and easing them, plus the motion presets, which
 * are nothing but keyframes somebody wrote for you. A preset leaves no hidden
 * state behind, so everything it did can be edited in the keyframe panel.
 */

import {
  FX_PROPS, TRANSFORM_PROPS,
  type Clip, type Ease, type Keyframe, type KeyframeProp, type TransformProp, type Transform, type VideoDocument,
} from './videoDocument';
import { hexToInt, intToHex, valueAt } from './videoCompositor';
import { effectiveEffects } from './videoEffects';
import { findClip, updateClip } from './videoEdit';

/** Two keyframes nearer than this are the same moment. */
export const SAME_MS = 20;

export const PROP_LABELS: Record<string, string> = {
  x: 'Position across', y: 'Position down', w: 'Width', h: 'Height', rotation: 'Rotation', opacity: 'Opacity', volume: 'Volume', color: 'Colour',
  'fx.brightness': 'Brightness', 'fx.contrast': 'Contrast', 'fx.saturation': 'Saturation', 'fx.hue': 'Hue', 'fx.blur': 'Blur', 'fx.vignette': 'Vignette',
  'fx.temperature': 'Temperature', 'fx.tint': 'Tint', 'fx.highlights': 'Highlights', 'fx.shadows': 'Shadows', 'fx.sharpen': 'Sharpen', 'fx.glow': 'Glow',
  'fx.rgbSplit': 'Colour fringe', 'fx.glitch': 'Glitch', 'fx.pixelate': 'Pixelate', 'fx.lens': 'Lens', 'fx.leak': 'Light leak',
  'mask.x': 'Mask across', 'mask.y': 'Mask down', 'mask.w': 'Mask width', 'mask.h': 'Mask height', 'mask.rotation': 'Mask rotation', 'mask.feather': 'Mask softness',
};
export const EASE_LABELS: Record<Ease, string> = {
  linear: 'Steady', easeIn: 'Ease in', easeOut: 'Ease out', easeInOut: 'Ease in and out', backOut: 'Overshoot', bounceOut: 'Bounce', hold: 'Jump', bezier: 'Custom curve',
};

const NEUTRAL: Record<string, number> = { brightness: 100, contrast: 100, saturation: 100 };

/** What can be animated on this clip. */
export function animatableProps(clip: Clip): KeyframeProp[] {
  const mask: KeyframeProp[] = clip.mask ? ['mask.x', 'mask.y', 'mask.w', 'mask.h', 'mask.rotation', 'mask.feather'] : [];
  const fx = FX_PROPS.map((p) => `fx.${p}` as KeyframeProp);
  switch (clip.type) {
    case 'media': return [...TRANSFORM_PROPS, 'volume', ...fx, ...mask];
    case 'text':
    case 'shape': return [...TRANSFORM_PROPS, 'color', ...mask];
    case 'audio': return ['volume'];
    case 'adjustment': return ['opacity', ...fx, ...mask];
    default: return mask;
  }
}

/** The value without keyframes. */
export function baseValue(clip: Clip, prop: KeyframeProp): number {
  if (prop === 'volume') return (clip as { volume?: number }).volume ?? 1;
  if (prop === 'color') return hexToInt(clip.type === 'text' ? clip.style.color : clip.type === 'shape' ? clip.fill : '#ffffff');
  if (prop.startsWith('fx.')) {
    const k = prop.slice(3);
    const e = effectiveEffects(clip.type === 'media' || clip.type === 'adjustment' ? clip.effects : undefined) as Record<string, number | undefined>;
    return e[k] ?? NEUTRAL[k] ?? 0;
  }
  if (prop.startsWith('mask.')) return (clip.mask as unknown as Record<string, number> | undefined)?.[prop.slice(5)] ?? 0;
  if (clip.type === 'adjustment') return clip.amount;
  return 'transform' in clip ? clip.transform[prop as TransformProp] : prop === 'opacity' ? 1 : 0;
}

export const currentValue = (clip: Clip, prop: KeyframeProp, localMs: number): number => valueAt(clip, prop, baseValue(clip, prop), localMs);
export const hasKeys = (clip: Clip, prop: KeyframeProp): boolean => !!clip.keyframes?.some((k) => k.prop === prop);
export const keyAt = (clip: Clip, prop: KeyframeProp, localMs: number): Keyframe | undefined =>
  clip.keyframes?.find((k) => k.prop === prop && Math.abs(k.tMs - localMs) <= SAME_MS);

const sorted = (k: Keyframe[]): Keyframe[] | undefined => (k.length ? k.slice().sort((a, b) => a.tMs - b.tMs || a.prop.localeCompare(b.prop)) : undefined);
const put = (doc: VideoDocument, clipId: string, keyframes: Keyframe[]) => updateClip(doc, clipId, { keyframes: sorted(keyframes) });

export function setKey(doc: VideoDocument, clipId: string, prop: KeyframeProp, localMs: number, value: number, ease?: Ease): VideoDocument {
  const clip = findClip(doc, clipId)?.clip;
  if (!clip) return doc;
  const t = Math.max(0, Math.min(clip.durationMs, Math.round(localMs)));
  const had = keyAt(clip, prop, t);
  const rest = (clip.keyframes ?? []).filter((k) => k !== had);
  return put(doc, clipId, [...rest, { ...(had ?? { ease: 'easeInOut' as Ease }), prop, tMs: had?.tMs ?? t, value, ...(ease ? { ease } : {}) }]);
}

export function removeKey(doc: VideoDocument, clipId: string, prop: KeyframeProp, tMs: number): VideoDocument {
  const clip = findClip(doc, clipId)?.clip;
  const had = clip && keyAt(clip, prop, tMs);
  if (!clip || !had) return doc;
  return put(doc, clipId, clip.keyframes!.filter((k) => k !== had));
}

/** Drag a keyframe in time. It stops at the clip's ends and never lands on another of the same property. */
export function moveKey(doc: VideoDocument, clipId: string, prop: KeyframeProp, fromMs: number, toMs: number): VideoDocument {
  const clip = findClip(doc, clipId)?.clip;
  const had = clip && keyAt(clip, prop, fromMs);
  if (!clip || !had) return doc;
  const t = Math.max(0, Math.min(clip.durationMs, Math.round(toMs)));
  if (t === had.tMs || clip.keyframes!.some((k) => k !== had && k.prop === prop && Math.abs(k.tMs - t) <= SAME_MS)) return doc;
  return put(doc, clipId, clip.keyframes!.map((k) => (k === had ? { ...k, tMs: t } : k)));
}

export function patchKey(doc: VideoDocument, clipId: string, prop: KeyframeProp, tMs: number, patch: Partial<Pick<Keyframe, 'ease' | 'bezier' | 'value'>>): VideoDocument {
  const clip = findClip(doc, clipId)?.clip;
  const had = clip && keyAt(clip, prop, tMs);
  if (!clip || !had) return doc;
  return put(doc, clipId, clip.keyframes!.map((k) => (k === had ? { ...k, ...patch } : k)));
}

export function clearKeys(doc: VideoDocument, clipId: string, prop?: KeyframeProp): VideoDocument {
  const clip = findClip(doc, clipId)?.clip;
  if (!clip?.keyframes?.length) return doc;
  return put(doc, clipId, prop ? clip.keyframes.filter((k) => k.prop !== prop) : []);
}

/**
 * Change a value the way editors expect: on an animated property it sets the
 * keyframe at the playhead, otherwise it changes the clip itself.
 */
export function editValues(doc: VideoDocument, clipId: string, values: Partial<Record<KeyframeProp, number>>, localMs: number): VideoDocument {
  let next = doc;
  for (const [p, v] of Object.entries(values) as [KeyframeProp, number][]) {
    const clip = findClip(next, clipId)?.clip;
    if (!clip) return doc;
    if (hasKeys(clip, p)) { next = setKey(next, clipId, p, localMs, v); continue; }
    if (p === 'volume') next = updateClip(next, clipId, { volume: v } as never);
    else if (p === 'color') next = clip.type === 'text' ? updateClip(next, clipId, { style: { ...clip.style, color: intToHex(v) } } as never) : updateClip(next, clipId, { fill: intToHex(v) } as never);
    else if (p.startsWith('fx.') && (clip.type === 'media' || clip.type === 'adjustment')) next = updateClip(next, clipId, { effects: { ...clip.effects, [p.slice(3)]: v } } as never);
    else if (p.startsWith('mask.') && clip.mask) next = updateClip(next, clipId, { mask: { ...clip.mask, [p.slice(5)]: v } });
    else if (clip.type === 'adjustment' && p === 'opacity') next = updateClip(next, clipId, { amount: v } as never);
    else if ('transform' in clip) next = updateClip(next, clipId, { transform: { ...clip.transform, [p]: v } } as never);
  }
  return next;
}

// ── motion presets ──────────────────────────────────────────────────────────

export type MotionWhen = 'in' | 'out' | 'whole';
export type MotionDirection = 'left' | 'right' | 'up' | 'down';
export interface MotionOptions { ms: number; direction: MotionDirection; /** 0.2..2 */ intensity: number; ease: Ease }

export interface MotionPreset {
  key: string;
  label: string;
  when: MotionWhen;
  directional?: boolean;
  /** Values at the start of the move (in), the end (out), or both ends (whole), relative to the clip's own box. */
  build: (t: Transform, o: MotionOptions) => { from: Partial<Transform>; to?: Partial<Transform>; mid?: { at: number; v: Partial<Transform> }[] };
  ease?: Ease;
}

const scaleBox = (t: Transform, s: number): Partial<Transform> => ({ x: t.x + (t.w * (1 - s)) / 2, y: t.y + (t.h * (1 - s)) / 2, w: t.w * s, h: t.h * s });
const shift = (t: Transform, d: MotionDirection, by: number): Partial<Transform> => (d === 'left' ? { x: t.x - by } : d === 'right' ? { x: t.x + by } : d === 'up' ? { y: t.y - by } : { y: t.y + by });

export const MOTION_PRESETS: MotionPreset[] = [
  { key: 'fade-in', label: 'Fade in', when: 'in', build: () => ({ from: { opacity: 0 } }) },
  { key: 'slide-in', label: 'Slide in', when: 'in', directional: true, build: (t, o) => ({ from: { ...shift(t, o.direction, 0.35 * o.intensity), opacity: 0 } }) },
  { key: 'scale-in', label: 'Scale in', when: 'in', build: (t, o) => ({ from: { ...scaleBox(t, Math.max(0.05, 1 - 0.5 * o.intensity)), opacity: 0 } }) },
  { key: 'pop-in', label: 'Pop in', when: 'in', ease: 'backOut', build: (t, o) => ({ from: { ...scaleBox(t, Math.max(0.02, 1 - 0.85 * o.intensity)), opacity: 0 } }) },
  { key: 'bounce-in', label: 'Bounce in', when: 'in', directional: true, ease: 'bounceOut', build: (t, o) => ({ from: shift(t, o.direction, 0.5 * o.intensity) }) },
  { key: 'logo-reveal', label: 'Logo reveal', when: 'in', ease: 'backOut', build: (t, o) => ({ from: { ...scaleBox(t, 0.1), rotation: t.rotation - 25 * o.intensity, opacity: 0 } }) },
  { key: 'product-reveal', label: 'Product reveal', when: 'in', ease: 'easeOut', build: (t, o) => ({ from: { ...scaleBox(t, 1 + 0.35 * o.intensity), y: t.y + 0.06 * o.intensity - (t.h * 0.35 * o.intensity) / 2, opacity: 0 } }) },
  { key: 'cinema-in', label: 'Cinematic entrance', when: 'in', ease: 'easeOut', build: (t, o) => ({ from: { ...scaleBox(t, 1 + 0.18 * o.intensity), opacity: 0 } }) },
  { key: 'fade-out', label: 'Fade out', when: 'out', build: () => ({ from: { opacity: 0 } }) },
  { key: 'slide-out', label: 'Slide out', when: 'out', directional: true, build: (t, o) => ({ from: { ...shift(t, o.direction, 0.35 * o.intensity), opacity: 0 } }) },
  { key: 'shrink-out', label: 'Shrink away', when: 'out', build: (t, o) => ({ from: { ...scaleBox(t, Math.max(0.05, 1 - 0.6 * o.intensity)), opacity: 0 } }) },
  { key: 'cinema-out', label: 'Cinematic exit', when: 'out', ease: 'easeIn', build: (t, o) => ({ from: { ...scaleBox(t, 1 + 0.18 * o.intensity), opacity: 0 } }) },
  { key: 'push-in', label: 'Slow push in', when: 'whole', ease: 'linear', build: (t, o) => ({ from: scaleBox(t, 1), to: scaleBox(t, 1 + 0.16 * o.intensity) }) },
  { key: 'pull-out', label: 'Slow pull back', when: 'whole', ease: 'linear', build: (t, o) => ({ from: scaleBox(t, 1 + 0.16 * o.intensity), to: scaleBox(t, 1) }) },
  { key: 'pan', label: 'Camera pan', when: 'whole', directional: true, ease: 'linear', build: (t, o) => {
    const s = 1 + 0.2 * o.intensity;
    const big = scaleBox(t, s) as { x: number; y: number; w: number; h: number };
    const room = ((s - 1) / 2) * 0.95;
    const side = o.direction === 'left' || o.direction === 'right';
    const by = room * (side ? t.w : t.h) * (o.direction === 'left' || o.direction === 'up' ? -1 : 1);
    return side ? { from: { ...big, x: big.x - by }, to: { ...big, x: big.x + by } } : { from: { ...big, y: big.y - by }, to: { ...big, y: big.y + by } };
  } },
  { key: 'pulse', label: 'Pulse', when: 'whole', ease: 'easeInOut', build: (t, o) => ({ from: scaleBox(t, 1), to: scaleBox(t, 1), mid: [0.25, 0.5, 0.75].map((at, i) => ({ at, v: scaleBox(t, i % 2 === 0 ? 1 + 0.08 * o.intensity : 1) })) }) },
];

export const DEFAULT_MOTION: MotionOptions = { ms: 700, direction: 'left', intensity: 1, ease: 'easeOut' };

/**
 * Write a preset as keyframes. An entrance replaces the clip's earlier
 * entrance keyframes and leaves its exit alone, and the other way round, so
 * the two can be combined.
 */
export function applyMotion(doc: VideoDocument, clipId: string, key: string, opts: Partial<MotionOptions> = {}): VideoDocument {
  const p = MOTION_PRESETS.find((m) => m.key === key);
  const clip = findClip(doc, clipId)?.clip;
  if (!p || !clip || !('transform' in clip)) return doc;
  const o: MotionOptions = { ...DEFAULT_MOTION, ...(p.ease ? { ease: p.ease } : {}), ...opts };
  const t = clip.transform;
  const D = clip.durationMs;
  const len = Math.max(100, Math.min(o.ms, Math.round(p.when === 'whole' ? D : D / 2)));
  const { from, to, mid } = p.build(t, o);
  const props = Object.keys({ ...from, ...to }) as TransformProp[];
  const own = (k: Keyframe) => (TRANSFORM_PROPS as readonly string[]).includes(k.prop);
  const keep = (clip.keyframes ?? []).filter((k) => !own(k) || (p.when === 'in' ? k.tMs >= D / 2 : p.when === 'out' ? k.tMs <= D / 2 : false));
  const out: Keyframe[] = [];
  const add = (prop: TransformProp, tMs: number, value: number, ease: Ease) => out.push({ prop, tMs: Math.round(tMs), value, ease });
  for (const prop of props) {
    const rest = t[prop];
    const edge = from[prop] ?? rest;
    if (p.when === 'in') { add(prop, 0, edge, 'linear'); add(prop, len, rest, o.ease); }
    else if (p.when === 'out') { add(prop, D - len, rest, 'hold'); add(prop, D, edge, o.ease); }
    else {
      add(prop, 0, edge, 'linear');
      for (const m of mid ?? []) add(prop, D * m.at, m.v[prop] ?? rest, o.ease);
      add(prop, D, to?.[prop] ?? rest, o.ease);
    }
  }
  /* A property only the kept half animates must also rest at its own value where this half meets it. */
  return put(doc, clipId, [...keep.filter((k) => !out.some((n) => n.prop === k.prop && Math.abs(n.tMs - k.tMs) <= SAME_MS)), ...out]);
}
