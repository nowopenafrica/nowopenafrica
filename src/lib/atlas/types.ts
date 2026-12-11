/**
 * NowOpen Creative Atlas: the data model.
 *
 * One spine for every creative request: family → category → subcategory →
 * creative type → variation. The taxonomy says WHAT someone wants; templates,
 * services and editors are the solutions attached to it (kept separate, joined
 * by the type id).
 *
 * The master data in ./data is the SEED: it is exported to JSON/CSV/SQL by
 * scripts/atlas/export-atlas.ts and loaded into the creative_atlas_* tables,
 * where admins edit it without a code change. Nothing in a component may
 * hard-code a category list: read it through ./atlas.ts (seed) or the tables.
 */

/** What the finished thing physically is. Decides which spec units are legal. */
export type Medium =
  | 'screen'        // pixels on a screen: social, web, app, email
  | 'document'      // multi-page digital or office document (deck, report, PDF)
  | 'print'         // sheet-fed print, held in the hand
  | 'large-format'  // banners, billboards, wall and window graphics
  | 'spatial'       // built signage, booths, interiors, vehicles
  | 'packaging'     // dielines, labels on a 3D product
  | 'textile'       // apparel and fabric
  | 'motion'        // animated graphics
  | 'video'         // filmed or edited video
  | 'photo'         // photography production
  | 'audio'         // sound, voice, music
  | '3d'            // CGI and visualisation
  | 'strategy';     // campaigns, systems, research: a plan, not one file

/** How a request can be fulfilled. Deliverable ≠ service (founder rule 2). */
export type CreationMode =
  | 'template'      // start from an editable template
  | 'design-editor' // blank canvas in the design editor
  | 'video-editor'  // the motion/video timeline
  | 'custom'        // a designer makes the artwork to a brief
  | 'production';   // physical or filmed production (print, install, shoot)

export type PricingModel = 'free-template' | 'noc-template' | 'fixed-package' | 'quote' | 'retainer';

/**
 * How far a size can be trusted. Never present a non-standard size as official.
 *  - iso-standard     defined by a published standard (ISO 216 paper, ISO 7810 cards)
 *  - platform-common  widely used for a platform; platforms change without notice
 *  - industry-common  conventional trade size; printers vary
 *  - market-common    common in a named market (e.g. Lagos outdoor); confirm with the site owner
 *  - supplier         given by a named supplier or media owner
 */
export type SpecStatus = 'iso-standard' | 'platform-common' | 'industry-common' | 'market-common' | 'supplier';

export type Unit = 'px' | 'mm' | 'cm' | 'in' | 'ft' | 'm';

export interface SpecPreset {
  key: string;
  label: string;
  w?: number;
  h?: number;
  unit?: Unit;
  /** For print: target resolution at final size. Large format uses far less. */
  dpi?: number;
  bleedMm?: number;
  safeMm?: number;
  colour?: 'RGB' | 'CMYK' | 'RGB+CMYK';
  /** Export formats for this preset. */
  formats?: string[];
  /** Motion and video. */
  fps?: number;
  durationSec?: number[];
  codec?: string;
  maxFileMb?: number;
  /** ISO country code or region; omitted = global. */
  market?: string;
  status: SpecStatus;
  /** Size must be confirmed with the printer, media owner or site before artwork is final. */
  confirmWithSupplier?: boolean;
  source?: string;
  verifiedAt?: string;
  note?: string;
  /** Link to the existing registries, so editors open at the right canvas. */
  designFormat?: string;  // src/lib/design/formats.ts FORMATS key
  studioPreset?: string;  // src/lib/studio/formats.ts PRESETS id
}

export interface Production {
  methods?: string[];
  materials?: string[];
  finishes?: string[];
  installation?: string;
}

/** Level 5: a meaningful variation of a type (not padding). */
export interface Variation {
  slug: string;
  name: string;
  note?: string;
}

/** Fields shared by a category (defaults) and a type (overrides). */
export interface Intelligence {
  medium?: Medium;
  modes?: CreationMode[];
  pricing?: PricingModel[];
  /** Field-pack keys from ./fields.ts. */
  packs?: string[];
  /** Extra field keys from ./fields.ts. */
  fields?: string[];
  /** Field keys that become required for this type. */
  required?: string[];
  deliverables?: string[];
  /** Design intelligence: what a professional checks for this product. */
  notes?: string[];
  production?: Production;
  /** Service catalogue category slugs (public.service_categories). */
  services?: string[];
  complexity?: 1 | 2 | 3 | 4 | 5;
  /**
   * When a type has no size of its own (applicability rule, brief §4):
   *  - per-component  a set; sizes come from the component types it bundles
   *  - per-brief      sized by the job (an illustration, a UX flow)
   */
  specRule?: 'per-component' | 'per-brief';
  /** Typical working days for design, not including printing. An estimate. */
  days?: [number, number];
}

export interface CreativeType extends Intelligence {
  /** Stable dotted id: family.category.subcategory.type. Never reused. */
  id: string;
  slug: string;
  name: string;
  aka: string[];
  description: string;
  /** Real-world applications ("where and how it is used"). */
  uses: string[];
  industries: string[];
  /** How customers actually ask for it. Feeds the classifier and tests. */
  examples: string[];
  platforms?: string[];
  specs: SpecPreset[];
  variations: Variation[];
  related: string[];
  /** Legacy keys so the existing catalogue keeps resolving. */
  legacy?: { catalogueSubcategory?: string | string[]; createCategory?: string };
  status: 'published' | 'draft' | 'deprecated';
}

export interface Subcategory {
  id: string;
  slug: string;
  name: string;
  description?: string;
  types: CreativeType[];
}

export interface Category {
  id: string;
  slug: string;
  name: string;
  description: string;
  defaults: Intelligence;
  subcategories: Subcategory[];
}

export interface Family {
  id: string;
  slug: string;
  letter: string;
  name: string;
  short: string;
  description: string;
  defaults: Intelligence;
  categories: Category[];
}

/** A type with everything it inherits resolved. What screens and the classifier read. */
export interface ResolvedType extends Omit<CreativeType, keyof Intelligence>, Required<Pick<Intelligence, 'medium' | 'modes' | 'pricing' | 'packs' | 'fields' | 'required' | 'deliverables' | 'notes' | 'services'>> {
  production?: Production;
  complexity?: Intelligence['complexity'];
  days?: Intelligence['days'];
  specRule?: Intelligence['specRule'];
  familyId: string;
  categoryId: string;
  subcategoryId: string;
  path: [string, string, string, string];
}
