/**
 * Authoring helpers for the master data. Compact on purpose: the data files
 * read as a catalogue, and ids are derived (never typed twice), so a slug
 * typo cannot produce two ids for one product.
 */
import type { CreativeType, Category, Family, Intelligence, SpecPreset, Subcategory, Unit, Variation } from './types';

type TypeOpts = Partial<Omit<CreativeType, 'id' | 'slug' | 'name' | 'description' | 'variations'>> & {
  /** Short form: industries. */
  ind?: string[];
  /** Short form: request examples. */
  ex?: string[];
  vars?: (Variation | string)[];
  rel?: string[];
};

const slugify = (s: string) => s.toLowerCase().replace(/&/g, 'and').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

export function t(slug: string, name: string, description: string, o: TypeOpts = {}): CreativeType {
  const { ind, ex, vars, rel, ...rest } = o;
  return {
    id: '', // filled by assemble()
    slug,
    name,
    description,
    aka: rest.aka ?? [],
    uses: rest.uses ?? [],
    industries: ind ?? rest.industries ?? [],
    examples: ex ?? rest.examples ?? [],
    specs: rest.specs ?? [],
    variations: (vars ?? []).map((v) => (typeof v === 'string' ? { slug: slugify(v), name: v } : v)),
    related: rel ?? rest.related ?? [],
    status: rest.status ?? 'published',
    ...rest,
  } as CreativeType;
}

export const sub = (slug: string, name: string, types: CreativeType[], description?: string): Subcategory =>
  ({ id: '', slug, name, description, types });

export const cat = (slug: string, name: string, description: string, defaults: Intelligence, subcategories: Subcategory[]): Category =>
  ({ id: '', slug, name, description, defaults, subcategories });

export const fam = (letter: string, slug: string, name: string, short: string, description: string, defaults: Intelligence, categories: Category[]): Family =>
  ({ id: slug, slug, letter, name, short, description, defaults, categories });

// ── Specification helpers ───────────────────────────────────────────────

type More = Partial<SpecPreset>;

/** Screen graphic. Platform sizes change without notice: platform-common, never "official". */
export const px = (key: string, label: string, w: number, h: number, more: More = {}): SpecPreset =>
  ({ key, label, w, h, unit: 'px', colour: 'RGB', formats: ['PNG', 'JPG'], status: 'platform-common', ...more });

/** ISO 216 / ISO 269 paper and envelope sizes: defined by the standard. */
export const iso = (key: string, label: string, w: number, h: number, more: More = {}): SpecPreset =>
  ({ key, label, w, h, unit: 'mm', dpi: 300, bleedMm: 3, safeMm: 4, colour: 'CMYK', formats: ['PDF/X-1a', 'PDF'], status: 'iso-standard', source: 'ISO 216 / ISO 269', ...more });

/** Conventional trade print size; printers vary. */
export const pr = (key: string, label: string, w: number, h: number, unit: Unit = 'mm', more: More = {}): SpecPreset =>
  ({ key, label, w, h, unit, dpi: 300, bleedMm: 3, safeMm: 4, colour: 'CMYK', formats: ['PDF/X-1a', 'PDF'], status: 'industry-common', ...more });

/**
 * Large format. Resolution at final size is low by design (viewed from metres
 * away); the size belongs to the site, so it is always confirmed.
 */
export const lf = (key: string, label: string, w: number, h: number, unit: Unit, more: More = {}): SpecPreset =>
  ({ key, label, w, h, unit, dpi: 100, colour: 'CMYK', formats: ['PDF', 'TIFF'], status: 'market-common', confirmWithSupplier: true, ...more });

/** Video delivery. */
export const vid = (key: string, label: string, w: number, h: number, more: More = {}): SpecPreset =>
  ({ key, label, w, h, unit: 'px', colour: 'RGB', fps: 25, codec: 'H.264', formats: ['MP4'], status: 'industry-common', ...more });

/** A spec that has no fixed size: measured per job (dielines, sites, rooms). */
export const custom = (key: string, label: string, more: More = {}): SpecPreset =>
  ({ key, label, status: 'supplier', confirmWithSupplier: true, ...more });

// Common video presets, reused.
export const V169 = vid('landscape-1080', 'Landscape 1920 × 1080 (16:9)', 1920, 1080, { studioPreset: 'video-landscape' });
export const V916 = vid('vertical-1080', 'Vertical 1080 × 1920 (9:16)', 1080, 1920, { studioPreset: 'video-vertical' });
export const V11 = vid('square-1080', 'Square 1080 × 1080 (1:1)', 1080, 1080, { studioPreset: 'video-square' });
export const V45 = vid('portrait-1080', 'Portrait 1080 × 1350 (4:5)', 1080, 1350);
export const V4K = vid('uhd-4k', 'UHD 3840 × 2160 (16:9)', 3840, 2160);

export const A4 = iso('a4', 'A4 (210 × 297 mm)', 210, 297, { designFormat: 'a4', studioPreset: 'a4' });
export const A5 = iso('a5', 'A5 (148 × 210 mm)', 148, 210, { designFormat: 'a5', studioPreset: 'a5' });
export const A3 = iso('a3', 'A3 (297 × 420 mm)', 297, 420, { designFormat: 'a3', studioPreset: 'a3' });
export const A6 = iso('a6', 'A6 (105 × 148 mm)', 105, 148, { studioPreset: 'a6' });
export const A2 = iso('a2', 'A2 (420 × 594 mm)', 420, 594, { studioPreset: 'a2' });
export const A1 = iso('a1', 'A1 (594 × 841 mm)', 594, 841);
export const A0 = iso('a0', 'A0 (841 × 1189 mm)', 841, 1189);
export const DL = pr('dl', 'DL (99 × 210 mm)', 99, 210, 'mm', { studioPreset: 'dl', note: 'One third of A4; fits a DL envelope.' });
export const LETTER = pr('us-letter', 'US Letter (8.5 × 11 in)', 8.5, 11, 'in', { market: 'US', designFormat: 'letter' });
export const SLIDE169 = px('slide-16-9', 'Slide 1920 × 1080 (16:9)', 1920, 1080, { status: 'industry-common', formats: ['PPTX', 'PDF', 'Google Slides'], studioPreset: 'slide-wide' });
