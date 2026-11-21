/*
 * GENERATED FILE — DO NOT EDIT.
 *
 * Derived from src/lib/spotlight/types.ts by scripts/sync-spotlight-edge.mjs.
 * Edit the source and run `npm run sync:spotlight-edge`; `npm run verify`
 * fails if this file and its source have drifted.
 */

/**
 * Spotlight Studio document types.
 *
 * The workspace edits facts, copy, media and design as plain fields; every
 * format (four PNG sizes, the PDF and the MP4) is drawn from them, so a
 * headline changed once is changed everywhere.
 */

export const SPOTLIGHT_STATUSES = [
  'researching', 'draft', 'needs_review', 'approved', 'exported', 'sent', 'archived',
] as const;
export type SpotlightStatus = (typeof SPOTLIGHT_STATUSES)[number];

export const STATUS_LABEL: Record<SpotlightStatus, string> = {
  researching: 'Researching',
  draft: 'Draft',
  needs_review: 'Needs review',
  approved: 'Approved',
  exported: 'Exported',
  sent: 'Sent to Brand Social',
  archived: 'Archived',
};

export type FactSource = 'instagram' | 'website' | 'listing' | 'admin' | 'caption';

export const SOURCE_LABEL: Record<FactSource, string> = {
  instagram: 'Instagram profile',
  website: 'Website',
  listing: 'NowOpen listing',
  admin: 'Added by admin',
  caption: 'Instagram caption',
};

export interface Fact<T = string> {
  value: T;
  source: FactSource;
  sourceUrl?: string | null;
  confirmed: boolean;
}

export const TEXT_FACT_KEYS = [
  'name', 'category', 'city', 'address', 'phone', 'email', 'whatsapp',
  'website', 'instagram', 'hours', 'bio',
] as const;
export type TextFactKey = (typeof TEXT_FACT_KEYS)[number];
export type ListFactKey = 'services' | 'products';
export type FactKey = TextFactKey | ListFactKey;

export const FACT_LABEL: Record<FactKey, string> = {
  name: 'Business name',
  category: 'Category',
  city: 'City',
  address: 'Address',
  phone: 'Phone',
  email: 'Email',
  whatsapp: 'WhatsApp',
  website: 'Website',
  instagram: 'Instagram',
  hours: 'Opening hours',
  bio: 'Description',
  services: 'Services',
  products: 'Products',
};

export type SpotlightFacts = Partial<Record<TextFactKey, Fact<string>>> & {
  services?: Fact<string[]>;
  products?: Fact<string[]>;
};

export const COPY_KEYS = ['headline', 'dek', 'intro', 'about', 'offer', 'question', 'cta'] as const;
export type CopyKey = (typeof COPY_KEYS)[number];

export const COPY_LABEL: Record<CopyKey, string> = {
  headline: 'Headline',
  dek: 'Standfirst',
  intro: 'Introduction',
  about: 'About',
  offer: 'What they offer',
  question: 'Audience question',
  cta: 'Call to action',
};

export interface CopySection {
  /** Alternatives to choose from. `offer` keeps one item per line. */
  options: string[];
  chosen: number;
  edited?: string | null;
  generatedBy: 'ai' | 'rules' | 'admin';
}
export type SpotlightCopy = Partial<Record<CopyKey, CopySection>>;

export type MediaRole = 'hero' | 'gallery' | 'video' | 'logo';
export type MediaKind = 'image' | 'video';
export type MediaProvenance = 'listing' | 'business_supplied' | 'direct_url' | 'instagram_logo_copy' | 'platform_link';

/** A video that plays from its own platform (Instagram, YouTube, TikTok, Vimeo, Facebook), never copied. */
export interface MediaEmbed { platform: 'youtube' | 'tiktok' | 'instagram' | 'vimeo' | 'facebook'; id: string; embedUrl: string; originalUrl: string }

export interface MediaItem {
  id: string;
  role: MediaRole;
  kind: MediaKind;
  /** Storage path in business-images. Preferred: it survives a CDN change. */
  storagePath?: string | null;
  /** Public URL, for listing images that live outside our storage paths. */
  url?: string | null;
  width?: number | null;
  height?: number | null;
  durationMs?: number | null;
  /** 0..100, the point the crop keeps in view. */
  focalX: number;
  focalY: number;
  provenance: MediaProvenance;
  note?: string | null;
  /** For a still captured from a video: the video item it came from. */
  posterOf?: string | null;
  /** Set for a platform video: it plays from the platform's own player and has no file of ours. */
  embed?: MediaEmbed | null;
  addedBy?: string | null;
  addedAt: string;
}

export interface SpotlightDesign {
  accent?: string | null;
  headlineFace: 'editorial' | 'serif' | 'heavy';
  issue?: number | null;
  showClaimCta: boolean;
  /** A Review-queue candidate was filed because no live listing existed. */
  candidateFiled?: boolean;
  /** Instagram Reel/post link: shown as "Watch on Instagram", never copied. */
  reelUrl?: string | null;
  /** The name the Instagram account gave, kept to catch a handle that belongs to someone else. */
  igName?: string | null;
  /** When contact details were last fetched automatically (so it runs once, not on every open). */
  contactsFetchedAt?: string | null;
}

export interface SpotlightQuality {
  score?: number;
  blocking?: string[];
  warnings?: string[];
  checkedAt?: string;
}

export interface SpotlightProject {
  id: string;
  businessId: string | null;
  instagramHandle: string | null;
  websiteUrl: string | null;
  title: string;
  status: SpotlightStatus;
  templateKey: string;
  facts: SpotlightFacts;
  copy: SpotlightCopy;
  media: MediaItem[];
  design: SpotlightDesign;
  quality: SpotlightQuality;
  approvedBy: string | null;
  approvedAt: string | null;
  approvalNote: string | null;
  version: number;
  createdBy: string | null;
  createdAt: string;
  updatedAt: string;
}

export const DEFAULT_DESIGN: SpotlightDesign = { headlineFace: 'editorial', showClaimCta: true };

const obj = (v: unknown): Record<string, unknown> =>
  v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
const str = (v: unknown): string | null => (typeof v === 'string' ? v : null);

/** A database row (snake_case, jsonb possibly null) as a project. */
export function readProject(row: Record<string, unknown>): SpotlightProject {
  const status = SPOTLIGHT_STATUSES.includes(row.status as SpotlightStatus)
    ? (row.status as SpotlightStatus) : 'draft';
  return {
    id: String(row.id ?? ''),
    businessId: str(row.business_id),
    instagramHandle: str(row.instagram_handle),
    websiteUrl: str(row.website_url),
    title: str(row.title) ?? 'Untitled spotlight',
    status,
    templateKey: str(row.template_key) ?? 'brand_spotlight',
    facts: obj(row.facts) as SpotlightFacts,
    copy: obj(row.copy) as SpotlightCopy,
    media: Array.isArray(row.media) ? (row.media as MediaItem[]) : [],
    design: { ...DEFAULT_DESIGN, ...(obj(row.design) as Partial<SpotlightDesign>) },
    quality: obj(row.quality) as SpotlightQuality,
    approvedBy: str(row.approved_by),
    approvedAt: str(row.approved_at),
    approvalNote: str(row.approval_note),
    version: typeof row.version === 'number' ? row.version : 1,
    createdBy: str(row.created_by),
    createdAt: str(row.created_at) ?? '',
    updatedAt: str(row.updated_at) ?? '',
  };
}

/** The text a section currently shows: an edit wins over the chosen option. */
export function copyText(copy: SpotlightCopy, key: CopyKey): string {
  const s = copy[key];
  if (!s) return '';
  if (typeof s.edited === 'string' && s.edited.trim()) return s.edited.trim();
  return (s.options[s.chosen] ?? s.options[0] ?? '').trim();
}

/** `offer` as a list: one item per line, bullets stripped. */
export function offerItems(copy: SpotlightCopy): string[] {
  return copyText(copy, 'offer')
    .split('\n')
    .map((l) => l.replace(/^[\s•\-*·]+/, '').trim())
    .filter(Boolean);
}

export function factText(facts: SpotlightFacts, key: TextFactKey): string {
  return (facts[key]?.value ?? '').trim();
}

export function heroOf(media: MediaItem[]): MediaItem | null {
  return media.find((m) => m.role === 'hero' && m.kind === 'image')
    ?? media.find((m) => m.role === 'gallery' && m.kind === 'image')
    ?? null;
}

export function videoOf(media: MediaItem[]): MediaItem | null {
  return media.find((m) => m.kind === 'video') ?? null;
}

export function logoOf(media: MediaItem[]): MediaItem | null {
  return media.find((m) => m.role === 'logo') ?? null;
}
