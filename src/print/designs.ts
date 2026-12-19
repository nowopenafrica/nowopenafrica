// Print designs: static posters, flyers, billboards and street-pole banners
// for the launch campaigns and the product showcase designs that have a print
// version (spotlight and compare). These are print deliverables, not
// motion content: they are not motion templates and are not in the motion
// template database. Each one is drawn by the same layout as its animated
// counterpart (the finished frame), at print size with bleed.
//
// Each design names the static product it is, exactly as the catalogue lists
// it among a deliverable's related static products, and that deliverable.
import type { TemplateField } from '../motion/engine.ts';
import { AD_DESIGNS, adTemplate, type ArchetypeDef, LAYOUTS } from '../motion/ads/index.ts';
import type { Industry } from '../motion/ads/industries.ts';
import { PAPERS, type PaperId, type PrintPixels } from './sizes.ts';

export type PrintKind = 'Printed poster' | 'Printed flyer' | 'Printed billboard (static artwork)' | 'Printed lamppost banner';
export type Orientation = 'portrait' | 'landscape' | 'wide' | 'tall';

export interface PrintDesign {
  id: string;
  name: string;
  description: string;
  industry: Industry;
  archetype: ArchetypeDef;
  /** The static product, as the catalogue names it. */
  kind: PrintKind;
  /** Catalogue deliverable that lists `kind` among its related static products. */
  staticOf: string;
  /** A-series papers offered, or 'custom' (the customer types the size). */
  papers: PaperId[] | 'custom';
  orientation: Orientation;
  fields: TemplateField[];
}

const FLYERS = 'social.animated-flyers-and-posters';
const STATIC_OF: Record<string, (ind: Industry) => string> = {
  'launch-poster': () => `${FLYERS}.animated-product-launch-flyer`,
  billboard: () => 'outdoor.billboard-advertising.animated-billboard-product-advertisement',
  'offer-flyer': () => `${FLYERS}.animated-promotional-poster`,
  'feature-poster': () => `${FLYERS}.animated-product-launch-flyer`,
  teaser: () => `${FLYERS}.animated-product-launch-flyer`,
  'lifestyle-ad': () => `${FLYERS}.animated-promotional-poster`,
  'range-lineup': () => `${FLYERS}.animated-product-launch-flyer`,
  'big-offer': (ind) => (['bank', 'telecom', 'cars'].includes(ind.id) ? `${FLYERS}.animated-promotional-poster` : `${FLYERS}.animated-sale-poster`),
  'launch-event': () => `${FLYERS}.animated-event-flyer`,
  'story-ad': () => 'outdoor.lamppost-and-street-pole-advertising.animated-street-pole-display',
  spotlight: () => `${FLYERS}.animated-product-launch-flyer`,
  compare: () => `${FLYERS}.animated-promotional-poster`,
};

const PRINT_NAME: Record<string, string> = {
  'launch-poster': 'Launch poster',
  billboard: 'Billboard',
  'offer-flyer': 'Offer flyer',
  'feature-poster': 'Feature poster',
  teaser: 'Teaser poster',
  'lifestyle-ad': 'Lifestyle poster',
  'range-lineup': 'Range poster',
  'big-offer': 'Big offer poster',
  'launch-event': 'Event flyer',
  'story-ad': 'Street pole banner',
  spotlight: 'Product spotlight poster',
  compare: 'Comparison poster',
};

export const KIND_LABEL: Record<PrintKind, string> = {
  'Printed poster': 'Posters',
  'Printed flyer': 'Flyers',
  'Printed billboard (static artwork)': 'Billboards',
  'Printed lamppost banner': 'Street pole banners',
};

// Fields that only make sense in motion.
const MOTION_ONLY = new Set(['line2']);

function sizeText(papers: PaperId[] | 'custom', o: Orientation) {
  if (papers !== 'custom') return `${papers.join(', ')} (${o})`;
  return 'any size you type in, from your printer or media owner';
}

export const PRINT_DESIGNS: PrintDesign[] = AD_DESIGNS.flatMap((ad) => {
  const { industry: ind, archetype: a } = ad;
  if (!a.print) return [];
  const tpl = adTemplate(ad);
  const kind = a.print.kind as PrintKind;
  const papers = a.print.papers;
  const orientation = a.print.orientation;
  return {
    id: ad.id,
    name: `${ind.short} ${PRINT_NAME[a.slug]}`,
    description: `A print ${PRINT_NAME[a.slug].toLowerCase()} for ${ind.label.toLowerCase()}, the still version of the animated ${a.name.toLowerCase()}. Sizes: ${sizeText(papers, orientation)}. The brand and words are placeholders to replace with your own. Download a PNG or a PDF with bleed.`,
    industry: ind,
    archetype: a,
    kind,
    staticOf: STATIC_OF[a.slug](ind),
    papers,
    orientation,
    fields: tpl.fields.filter((f) => !MOTION_ONLY.has(f.key)),
  };
}) satisfies PrintDesign[];

export const printDesignById = (id: string) => PRINT_DESIGNS.find((p) => p.id === id);

export function printDefaults(p: PrintDesign, values: Record<string, string>) {
  const out: Record<string, string> = {};
  for (const f of p.fields) out[f.key] = values[f.key] ?? f.default ?? '';
  return out;
}

/** Trim size (mm) of an A-series paper in this design's orientation. */
export function paperSize(paper: PaperId, o: Orientation) {
  const { w, h } = PAPERS[paper];
  return o === 'landscape' || o === 'wide' ? { w: h, h: w } : { w, h };
}

/** Shape shown before the customer types a custom size. */
export const PLACEHOLDER_ASPECT: Record<Orientation, number> = { portrait: 1 / Math.SQRT2, landscape: Math.SQRT2, wide: 3, tall: 1 / 3 };

/**
 * Draw the design onto a canvas sized to `px` (full page with bleed).
 * The background runs to the bleed edge; content stays inside the safe area.
 */
export function drawPrint(ctx: CanvasRenderingContext2D, p: PrintDesign, values: Record<string, string>, img: Record<string, CanvasImageSource | null>, px: PrintPixels) {
  const d = p.archetype.duration;
  const v = { ...printDefaults(p, values), line2: '' };
  ctx.save();
  LAYOUTS[p.archetype.key]({ ctx, w: px.width, h: px.height, t: p.archetype.stillAt(d), d, v, img, ind: p.industry, S: px.safe });
  ctx.restore();
}
