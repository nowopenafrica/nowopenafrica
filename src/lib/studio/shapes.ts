/**
 * The shapes a person can add, and what each one is.
 *
 * ── WHY THIS IS A LIST AND NOT FOUR BUTTONS ──────────────────────────────
 *
 * The editor offered exactly one shape — a rectangle with a 2% corner
 * radius — while the renderer had always drawn ellipses, polygons, strokes
 * and any radius you asked for. The capability was there; the way to reach
 * it was not.
 *
 * Keeping the catalogue here, as data, means the rail and the properties
 * panel read the same list, and adding a shape is one entry rather than a
 * button plus a case plus a label somewhere else.
 *
 * ── WHAT IS DELIBERATELY NOT HERE ────────────────────────────────────────
 *
 * Nothing the renderer cannot actually draw. `DesignSurface` turns a shape
 * into a div: `ellipse` becomes a 50% border-radius, `rect` takes its radius
 * as a percentage, `polygon` becomes a clip-path, and a stroke becomes a
 * border. A "star" or a "speech bubble" would need real geometry, so they
 * are absent rather than offered and broken.
 *
 * A LINE is a rectangle a few pixels tall. That is not a shortcut — it is
 * what a line is in a box-model renderer, and it moves, resizes, rotates and
 * exports like everything else because it IS everything else.
 */

import type { DesignPage, ShapeObject } from './designDocument';
import { objectId } from './designDocument';
import { topZ } from './editorGeometry';

export type ShapeKind = 'rect' | 'rounded' | 'circle' | 'line';

export interface ShapeChoice {
  kind: ShapeKind;
  label: string;
  /** What it is for, in the words somebody would use looking for it. */
  hint: string;
}

export const SHAPE_CHOICES: ShapeChoice[] = [
  { kind: 'rect', label: 'Rectangle', hint: 'A block of colour — bands, panels, a solid ground.' },
  { kind: 'rounded', label: 'Rounded rectangle', hint: 'A softer block: cards, buttons, tags.' },
  { kind: 'circle', label: 'Circle', hint: 'A dot, a badge, a photo mask. Drag a corner for an oval.' },
  { kind: 'line', label: 'Line', hint: 'A rule under a heading, or a divider.' },
];

/** Proportions each kind starts at, as a fraction of the page. */
const SIZES: Record<ShapeKind, { w: number; h: number }> = {
  rect: { w: 0.4, h: 0.22 },
  rounded: { w: 0.4, h: 0.22 },
  /*
   * Square, so a "circle" is a circle. The renderer draws a 50% radius on
   * whatever box it is given, so an oblong box would produce an oval — which
   * is a fine thing to want, and a surprising thing to be handed.
   */
  circle: { w: 0.26, h: 0.26 },
  /* Thin enough to read as a rule rather than a very flat box. */
  line: { w: 0.5, h: 0.006 },
};

/**
 * Build a new shape, centred on the page.
 *
 * Centred rather than dropped at a corner: the middle is where the eye
 * already is, and an object that appears under the toolbar reads as nothing
 * having happened.
 */
export function newShape(kind: ShapeKind, page: DesignPage, fill = '#4f46e5'): ShapeObject {
  /* Sizes are shares of the page both ways, so a circle's height follows the page's own shape. */
  const size = kind === 'circle' ? { w: SIZES.circle.w, h: Math.min(0.9, SIZES.circle.w * (page.width / page.height)) } : SIZES[kind];
  const choice = SHAPE_CHOICES.find((c) => c.kind === kind) ?? SHAPE_CHOICES[0];

  return {
    id: objectId('s'),
    type: 'shape',
    name: choice.label,
    shape: kind === 'circle' ? 'ellipse' : 'rect',
    x: (1 - size.w) / 2,
    y: (1 - size.h) / 2,
    w: size.w,
    h: size.h,
    rotation: 0,
    opacity: 1,
    visible: true,
    locked: false,
    z: topZ(page) + 1,
    fill,
    /*
     * A line gets a full radius so its ends are round, which is what a rule
     * drawn by hand looks like. A plain rectangle gets none: a 2% radius was
     * applied to every shape before, so nobody could draw a sharp corner.
     */
    radius: kind === 'rounded' ? 0.06 : kind === 'line' ? 0.5 : 0,
  };
}

/**
 * The corner radius a kind may have.
 *
 * An ellipse's radius is already 50% by definition, so offering a slider
 * that changes nothing is worse than not offering one.
 */
export const supportsRadius = (shape: ShapeObject): boolean => shape.shape !== 'ellipse';

/** Shape strokes are a fraction of the page width, like everything else. */
export const MAX_STROKE = 0.02;
export const clampStroke = (value: number): number =>
  Math.max(0, Math.min(MAX_STROKE, Number.isFinite(value) ? value : 0));

export const clampRadius = (value: number): number =>
  Math.max(0, Math.min(0.5, Number.isFinite(value) ? value : 0));

/** Straight-sided shapes, corners as fractions of their own box. */
const star = (n: number, inner: number): [number, number][] => Array.from({ length: n * 2 }, (_, i) => {
  const a = (Math.PI * i) / n; const r = i % 2 ? inner / 2 : 0.5;
  return [Math.round((0.5 + r * Math.sin(a)) * 1000) / 1000, Math.round((0.5 - r * Math.cos(a)) * 1000) / 1000];
});
const regular = (n: number) => star(n, Math.cos(Math.PI / n)).filter((_, i) => i % 2 === 0);
export const POLYGON_SHAPES: { key: string; name: string; points: [number, number][]; ratio?: number }[] = [
  { key: 'triangle', name: 'Triangle', points: [[0.5, 0], [1, 1], [0, 1]] },
  { key: 'right-triangle', name: 'Corner triangle', points: [[0, 0], [1, 1], [0, 1]] },
  { key: 'diamond', name: 'Diamond', points: [[0.5, 0], [1, 0.5], [0.5, 1], [0, 0.5]] },
  { key: 'pentagon', name: 'Pentagon', points: regular(5) },
  { key: 'hexagon', name: 'Hexagon', points: regular(6) },
  { key: 'octagon', name: 'Octagon', points: regular(8) },
  { key: 'star', name: 'Star', points: star(5, 0.42) },
  { key: 'star4', name: 'Sparkle', points: star(4, 0.3) },
  { key: 'star8', name: 'Eight-point star', points: star(8, 0.62) },
  { key: 'burst', name: 'Sale burst', points: star(16, 0.8) },
  { key: 'seal', name: 'Seal', points: star(28, 0.9) },
  { key: 'arrow', name: 'Arrow', points: [[0, 0.3], [0.6, 0.3], [0.6, 0], [1, 0.5], [0.6, 1], [0.6, 0.7], [0, 0.7]], ratio: 1.6 },
  { key: 'double-arrow', name: 'Two-way arrow', points: [[0, 0.5], [0.25, 0], [0.25, 0.3], [0.75, 0.3], [0.75, 0], [1, 0.5], [0.75, 1], [0.75, 0.7], [0.25, 0.7], [0.25, 1]], ratio: 2.2 },
  { key: 'chevron', name: 'Chevron', points: [[0, 0], [0.7, 0], [1, 0.5], [0.7, 1], [0, 1], [0.3, 0.5]], ratio: 1.3 },
  { key: 'pointer', name: 'Pointer label', points: [[0, 0], [0.82, 0], [1, 0.5], [0.82, 1], [0, 1]], ratio: 2.6 },
  { key: 'slant', name: 'Slanted box', points: [[0.18, 0], [1, 0], [0.82, 1], [0, 1]], ratio: 2.4 },
  { key: 'trapezium', name: 'Trapezium', points: [[0.2, 0], [0.8, 0], [1, 1], [0, 1]], ratio: 1.6 },
  { key: 'cross', name: 'Plus', points: [[0.33, 0], [0.67, 0], [0.67, 0.33], [1, 0.33], [1, 0.67], [0.67, 0.67], [0.67, 1], [0.33, 1], [0.33, 0.67], [0, 0.67], [0, 0.33], [0.33, 0.33]] },
  { key: 'banner', name: 'Pennant', points: [[0, 0], [1, 0], [1, 1], [0.5, 0.78], [0, 1]], ratio: 0.75 },
  { key: 'ticket', name: 'Cut corners', points: [[0.08, 0], [0.92, 0], [1, 0.15], [1, 0.85], [0.92, 1], [0.08, 1], [0, 0.85], [0, 0.15]], ratio: 1.9 },
];

export function newPolygon(key: string, page: DesignPage, fill: string): ShapeObject | null {
  const s = POLYGON_SHAPES.find((x) => x.key === key);
  if (!s) return null;
  const ratio = s.ratio ?? 1;
  const w = ratio > 1.8 ? 0.4 : 0.28;
  const h = (w * page.width) / ratio / page.height;
  return {
    id: objectId('s'), type: 'shape', shape: 'polygon', name: s.name, points: s.points, fill,
    x: (1 - w) / 2, y: (1 - h) / 2, w, h, rotation: 0, opacity: 1, visible: true, locked: false, z: topZ(page),
  };
}
