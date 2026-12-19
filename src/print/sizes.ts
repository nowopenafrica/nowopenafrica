// Print sizes. The A-series sizes are the ISO 216 trim sizes in millimetres.
// Billboards and street-pole banners have no universal size: the customer
// types the size their printer or media owner gives them.
import type { Box } from '../motion/templates/videoKit.ts';

export type PaperId = 'A5' | 'A4' | 'A3' | 'A2' | 'A1';

/** ISO 216 trim sizes, portrait, in mm. */
export const PAPERS: Record<PaperId, { w: number; h: number }> = {
  A5: { w: 148, h: 210 },
  A4: { w: 210, h: 297 },
  A3: { w: 297, h: 420 },
  A2: { w: 420, h: 594 },
  A1: { w: 594, h: 841 },
};

export const DPI_CHOICES = [300, 150, 100, 72, 50, 25] as const;

/** Bleed when nobody has said otherwise; the customer can change it. */
export const DEFAULT_BLEED_MM = 3;

// Browsers refuse canvases past these sizes (and some phones refuse far
// smaller ones). Past them the resolution is lowered and the customer told.
export const MAX_SIDE = 16000;
export const MAX_AREA = 72_000_000;

export interface PrintSetup {
  /** Trim size in mm (the finished piece). */
  trimW: number;
  trimH: number;
  bleed: number;
  dpi: number;
}

export interface PrintPixels {
  width: number;
  height: number;
  /** The resolution actually used (lower than asked when the canvas would be too big). */
  dpi: number;
  reduced: boolean;
  /** The trim edge, in pixels. */
  trim: Box;
  /** Keep text and logos inside this. */
  safe: Box;
  /** Page size with bleed, in mm. */
  pageW: number;
  pageH: number;
}

export const mmToPx = (mm: number, dpi: number) => (mm / 25.4) * dpi;

/** Safe margin inside the trim: 5 mm, or 4% of the short side on large pieces. */
export const safeMarginMm = (trimW: number, trimH: number) => Math.max(5, Math.min(trimW, trimH) * 0.04);

export function printPixels({ trimW, trimH, bleed, dpi }: PrintSetup): PrintPixels {
  const pageW = trimW + 2 * bleed;
  const pageH = trimH + 2 * bleed;
  let use = dpi;
  const side = Math.max(mmToPx(pageW, use), mmToPx(pageH, use));
  if (side > MAX_SIDE) use = (use * MAX_SIDE) / side;
  const area = mmToPx(pageW, use) * mmToPx(pageH, use);
  if (area > MAX_AREA) use = use * Math.sqrt(MAX_AREA / area);
  const reduced = use < dpi - 0.01;
  if (reduced) use = Math.floor(use * 10) / 10;
  const width = Math.max(1, Math.round(mmToPx(pageW, use)));
  const height = Math.max(1, Math.round(mmToPx(pageH, use)));
  const b = mmToPx(bleed, use);
  const trim = { x: b, y: b, w: width - 2 * b, h: height - 2 * b };
  const m = mmToPx(safeMarginMm(trimW, trimH), use);
  const safe = { x: trim.x + m, y: trim.y + m, w: trim.w - 2 * m, h: trim.h - 2 * m };
  return { width, height, dpi: use, reduced, trim, safe, pageW, pageH };
}

/** Sensible bounds for a typed size (mm). */
export const CUSTOM_MIN_MM = 50;
export const CUSTOM_MAX_MM = 50000;
