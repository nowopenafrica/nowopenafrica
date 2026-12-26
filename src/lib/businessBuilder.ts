/**
 * Data layer for the AI Business Builder: /admin/builder/:businessId and the
 * owner's /dashboard/assistant/:businessId.
 *
 * builder_* is read directly (RLS: each side sees its own) and changed only
 * through builder_* database functions. Nothing here writes to a business:
 * builder_approve() is the one door onto the live page.
 * Design: docs/superpowers/specs/2026-12-25-ai-business-builder-design.md
 */

import { supabase } from './supabase';
import { profileCompleteness, type Completeness } from './businessProfile';
import { picturesOf, repeatedPictures } from '../../supabase/functions/_shared/businessBuilder';
import { embedCanCover, type FoundMedia } from '../../supabase/functions/_shared/builderMedia';

export type ItemKind = 'field' | 'service' | 'product' | 'project' | 'gallery' | 'logo' | 'cover';
export type SourceKind = 'image' | 'pdf_page' | 'website' | 'instagram' | 'note' | 'document' | 'video' | 'embed';

export interface BuilderSession {
  id: string;
  business_id: string;
  /** Whose workspace: null is NowOpen's, for an unclaimed listing. */
  owner_id: string | null;
  supplied_by_business: boolean;
  message: string | null;
  reading_until: string | null;
  drafted_at: string | null;
}

export interface BuilderSource {
  id: string;
  session_id: string;
  kind: SourceKind;
  label: string;
  storage_path: string | null;
  read_path: string | null;
  url: string | null;
  input_text: string | null;
  width: number | null;
  height: number | null;
  thumb: string | null;
  keep_both: boolean;
  /** Set on a logo cut from another material. */
  derived_from: string | null;
  status: 'waiting' | 'read' | 'failed';
  error: string | null;
  model: string | null;
  reading: {
    text: string;
    image: { role: string; subject: string; confidence: number } | null;
    namesBusiness: boolean | null;
    dropped: string[];
  } | null;
}

export interface BuilderItem {
  id: string;
  kind: ItemKind;
  field: string | null;
  value: Record<string, unknown>;
  origin: 'found' | 'written';
  source_ids: string[];
  evidence: string;
  confidence: number;
  needs_choice: boolean;
  note: string;
  alternatives: { value: unknown; source_id: string }[];
  status: 'pending' | 'approved' | 'rejected';
  edited: boolean;
  /** The words are a person's own. */
  typed: boolean;
  base: unknown;
  applied: Record<string, unknown> | null;
}

/** What is on the page today, for the preview. */
export interface PageContent {
  services: OfferRow[]; products: OfferRow[];
  projects: { id: string; title: string; summary: string | null; cover_url: string | null; cover_video_url?: string | null; images?: unknown[] | null; created_at?: string }[];
  gallery: { id: string; image_url: string; caption: string | null; created_at?: string }[];
}
export interface OfferRow { id: string; name: string; description: string | null; price: string | null; image_url: string | null; created_at?: string }
export interface PageCounts { services: number; products: number; projects: number; gallery: number }

/* ── Sections ───────────────────────────────────────────────────────────── */

export type SectionId = 'identity' | 'brand' | 'about' | 'services' | 'products' | 'portfolio' | 'gallery' | 'contact';

export const SECTIONS: { id: SectionId; label: string; kinds: ItemKind[]; fields: string[] }[] = [
  { id: 'identity', label: 'Identity', kinds: [], fields: ['tagline', 'description'] },
  { id: 'brand', label: 'Logo and cover', kinds: ['logo', 'cover'], fields: [] },
  { id: 'about', label: 'About', kinds: [], fields: ['about', 'story', 'mission', 'vision', 'core_values', 'why_us', 'faqs', 'founded_year'] },
  { id: 'services', label: 'Services', kinds: ['service'], fields: [] },
  { id: 'products', label: 'Products', kinds: ['product'], fields: [] },
  { id: 'portfolio', label: 'Portfolio', kinds: ['project'], fields: [] },
  { id: 'gallery', label: 'Gallery', kinds: ['gallery'], fields: [] },
  {
    id: 'contact', label: 'Contact and hours', kinds: [],
    fields: ['phone', 'whatsapp', 'email', 'website', 'address', 'opening_hours', 'service_area', 'payment_methods', 'languages',
      'social_links.instagram', 'social_links.facebook', 'social_links.tiktok', 'social_links.youtube', 'social_links.linkedin', 'social_links.x'],
  },
];

export const FIELD_LABEL: Record<string, string> = {
  tagline: 'Tagline', description: 'Short description', about: 'About', story: 'Our story', mission: 'Mission', vision: 'Vision',
  core_values: 'Values', why_us: 'Why choose us', faqs: 'Questions and answers', founded_year: 'Year founded',
  phone: 'Phone', whatsapp: 'WhatsApp', email: 'Email', website: 'Website', address: 'Address', opening_hours: 'Opening hours',
  service_area: 'Areas served', payment_methods: 'Payment methods', languages: 'Languages',
  'social_links.instagram': 'Instagram', 'social_links.facebook': 'Facebook', 'social_links.tiktok': 'TikTok',
  'social_links.youtube': 'YouTube', 'social_links.linkedin': 'LinkedIn', 'social_links.x': 'X',
};
export const KIND_LABEL: Record<ItemKind, string> = {
  field: 'Detail', service: 'Service', product: 'Product', project: 'Portfolio', gallery: 'Gallery photo', logo: 'Logo', cover: 'Cover photo',
};
export const LIST_FIELDS = ['core_values', 'why_us', 'payment_methods', 'languages'];
export const WRITTEN_FIELDS = ['tagline', 'description', 'about', 'why_us', 'faqs'];

export function sectionOf(i: Pick<BuilderItem, 'kind' | 'field'>): SectionId {
  const s = SECTIONS.find((x) => (i.kind === 'field' ? x.fields.includes(i.field ?? '') : x.kinds.includes(i.kind)));
  return s?.id ?? 'identity';
}

const filled = (v: unknown) =>
  (typeof v === 'string' && v.trim() !== '') || typeof v === 'number' || (Array.isArray(v) && v.length > 0);

export type SectionState = 'empty' | 'on_page' | 'review' | 'choose';

/** The most urgent true thing about a section. */
export function sectionState(id: SectionId, business: Record<string, unknown>, counts: PageCounts, items: BuilderItem[]): SectionState {
  const mine = items.filter((i) => i.status === 'pending' && sectionOf(i) === id);
  if (mine.some((i) => i.needs_choice)) return 'choose';
  if (mine.length) return 'review';
  const social = (business.social_links ?? {}) as Record<string, unknown>;
  const onPage = {
    services: counts.services > 0, products: counts.products > 0, portfolio: counts.projects > 0, gallery: counts.gallery > 0,
    brand: filled(business.logo_url) || filled(business.image_url),
  } as Partial<Record<SectionId, boolean>>;
  const fields = SECTIONS.find((s) => s.id === id)!.fields;
  return onPage[id] ?? fields.some((f) => filled(f.startsWith('social_links.') ? social[f.slice(13)] : business[f])) ? 'on_page' : 'empty';
}

/* ── What the page would be ─────────────────────────────────────────────── */

export interface ProjectedPage {
  business: Record<string, unknown>;
  services: BuilderItem[]; products: BuilderItem[]; projects: BuilderItem[]; gallery: BuilderItem[];
  logo: BuilderItem | null; cover: BuilderItem | null;
}

/** The page as it would look with every pending item approved. Undecided choices are left out. */
export function projectPage(business: Record<string, unknown>, items: BuilderItem[]): ProjectedPage {
  const next: Record<string, unknown> = { ...business, social_links: { ...((business.social_links as object) ?? {}) } };
  const ready = items.filter((i) => i.status === 'pending' && !i.needs_choice);
  for (const i of ready) {
    if (i.kind !== 'field' || !i.field) continue;
    if (i.field.startsWith('social_links.')) (next.social_links as Record<string, unknown>)[i.field.slice(13)] = i.value.value;
    else next[i.field] = i.field === 'founded_year' ? Number(i.value.value) : i.value.value;
  }
  const of = (k: ItemKind) => ready.filter((i) => i.kind === k);
  return {
    business: next, services: of('service'), products: of('product'), projects: of('project'), gallery: of('gallery'),
    logo: of('logo')[0] ?? null, cover: of('cover')[0] ?? null,
  };
}

/**
 * Two scores by the dashboard's own rule. `now` counts only what is on the
 * page, so AI text earns nothing until an admin has approved it.
 */
export function builderScores(business: Record<string, unknown>, counts: PageCounts, items: BuilderItem[]): { now: Completeness; ifApproved: Completeness } {
  const p = projectPage(business, items);
  const score = (b: Record<string, unknown>, c: PageCounts) =>
    profileCompleteness({ ...b, productCount: c.products, serviceCount: c.services, galleryCount: c.gallery });
  return {
    now: score(business, counts),
    ifApproved: score(
      { ...p.business, logo_url: p.logo ? 'draft' : business.logo_url, image_url: p.cover ? 'draft' : business.image_url },
      { services: counts.services + p.services.length, products: counts.products + p.products.length,
        projects: counts.projects + p.projects.length, gallery: counts.gallery + p.gallery.length },
    ),
  };
}

export interface NextStep { key: string; title: string; hint: string; /** Null = the assistant cannot do this one; the page editor can. */ section: SectionId | null }

const STEP_SECTION: Record<string, SectionId> = {
  logo: 'brand', cover: 'brand', tagline: 'identity', about: 'about', story: 'about', mission: 'about', vision: 'about', values: 'about', why_us: 'about', faqs: 'about', founded: 'about',
  hours: 'contact', phone: 'contact', payments: 'contact', catalogue: 'services', gallery: 'gallery',
};
const STALE_DAYS = 90;
const HOURS_DAYS = 180;
const hasHours = (b: Record<string, unknown>) => !!(b.opening_hours || b.hours);

/** What an owner should do next: the gaps that cost most, then what has gone quiet. */
export function nextSteps(business: Record<string, unknown>, missing: Completeness['missing'], page: PageContent, now = Date.now()): NextStep[] {
  const steps: NextStep[] = [...missing].sort((a, b) => b.weight - a.weight).slice(0, 5)
    .map((f) => ({ key: f.key, title: f.label, hint: f.hint, section: STEP_SECTION[f.key] ?? null }));
  // Only when a date is on record: "we do not know" is not a reason to nag.
  const checked = Date.parse(String(business.hours_last_verified ?? ''));
  if (hasHours(business) && now - checked > HOURS_DAYS * 86_400_000) {
    steps.push({ key: 'old_hours', title: 'Check your opening hours', hint: 'They were last confirmed over six months ago. Edit them if they have changed.', section: null });
  }
  const dates = [...page.services, ...page.products, ...page.projects, ...page.gallery].map((r) => Date.parse(r.created_at ?? '')).filter(Number.isFinite);
  const newest = Math.max(...dates);
  if (dates.length && now - newest > STALE_DAYS * 86_400_000) {
    const since = new Date(newest).toLocaleDateString('en-GB', { month: 'long', year: 'numeric' });
    steps.push({ key: 'stale', title: 'Something new', hint: `Nothing has been added since ${since}. Add recent work or photos.`, section: 'gallery' });
  }
  return steps;
}

/** The same picture or offer, put somewhere else on the page. */
export function moveValue(i: Pick<BuilderItem, 'value'>, to: ItemKind): Record<string, unknown> {
  const v = i.value;
  const words = String(v.name ?? v.title ?? v.caption ?? '').trim();
  const pic = { image_source: v.image_source ?? null };
  if (to === 'service' || to === 'product') return { name: words, description: String(v.description ?? v.summary ?? ''), price: String(v.price ?? ''), ...pic };
  if (to === 'project') return { title: words, summary: String(v.summary ?? v.description ?? ''), ...pic };
  return { caption: words, ...pic };
}

export const placeLabel = (k: ItemKind, film: boolean) => (film && k === 'gallery' ? 'Gallery video' : film && k === 'cover' ? 'Cover video' : KIND_LABEL[k]);

/** Where a material may go. The database refuses the rest. */
export function placesFor(kind: string, url: string | null): ItemKind[] {
  if (kind === 'video' || (kind === 'embed' && embedCanCover(url ?? ''))) return ['gallery', 'cover', 'project'];
  return kind === 'embed' ? ['gallery'] : ['logo', 'cover', 'gallery', 'project', 'product', 'service'];
}

/** The item with one of its alternatives put in place. */
export function chooseValue(i: Pick<BuilderItem, 'kind' | 'value'>, alt: unknown): Record<string, unknown> {
  if (i.kind === 'field') return { ...i.value, value: alt };
  if (i.kind === 'service' || i.kind === 'product') return { ...i.value, price: alt };
  return { ...i.value, image_source: alt };
}

const placedPictures = (items: BuilderItem[]) =>
  new Set(items.filter((i) => i.status === 'approved' || (i.edited && i.status === 'pending')).flatMap((i) => picturesOf(i.value)));

/** Pictures that repeat another one, and which copy is used. The reader applies the same rule. */
export const repeatsOf = (sources: BuilderSource[], items: BuilderItem[]) => repeatedPictures(
  sources.filter((s) => s.kind === 'image' && !s.derived_from).map((s) => ({ ...s, text: s.reading?.text })), placedPictures(items));

/** Pictures a collection may use: its own, and any not already chosen for something else. */
export function collectionChoices(sources: BuilderSource[], items: BuilderItem[], own: string[] = []): BuilderSource[] {
  const repeats = repeatsOf(sources, items);
  const busy = new Set(items.filter((i) => i.status === 'approved' || (i.status === 'pending' && !(i.kind === 'gallery'
    || (i.kind === 'project' && i.origin === 'written' && !i.typed && picturesOf(i.value).length === 1)))).flatMap((i) => picturesOf(i.value)));
  return sources.filter((s) => s.kind === 'image' && !s.derived_from && s.status === 'read' && s.reading?.image?.role !== 'logo' && (own.includes(s.id) || (!busy.has(s.id) && !repeats.has(s.id))));
}

/** Safe to approve together: read from the materials, nothing to choose, no AI wording. */
export const canBulkApprove = (i: BuilderItem) =>
  i.status === 'pending' && i.origin === 'found' && !i.typed && !i.needs_choice && !i.value.description_written;

/**
 * An Instagram profile from "@name" or a profile link. Null when it is not
 * Instagram at all; throws for a post or story, which names no account.
 */
export function instagramHandle(raw: string): string | null {
  const s = raw.trim();
  const at = s.match(/^@([A-Za-z0-9._]{1,30})$/);
  if (at) return at[1].toLowerCase();
  const m = s.match(/^(?:https?:\/\/)?(?:www\.|m\.)?instagram\.com(?:\/([^/?#]*))?/i);
  if (!m) return null;
  const h = (m[1] ?? '').replace(/^@/, '');
  if (!/^[A-Za-z0-9._]{1,30}$/.test(h) || /^(p|reel|reels|tv|stories|explore|accounts|share)$/i.test(h)) {
    throw new Error('Paste the link to the Instagram profile, not to a post or story.');
  }
  return h.toLowerCase();
}

/* ── Reading status ─────────────────────────────────────────────────────── */

export type ReadingPhase = 'idle' | 'reading' | 'continue' | 'wait' | 'blocked';

/** The session's message is "<code>: <words>"; the code says what happens next. */
export function readingPhase(s: BuilderSession | null, now = Date.now()): { phase: ReadingPhase; words: string } {
  if (!s) return { phase: 'idle', words: '' };
  if (s.reading_until && Date.parse(s.reading_until) > now) return { phase: 'reading', words: '' };
  const m = (s.message ?? '').match(/^(more|busy|daily|stopped|note): (.*)$/s);
  if (!m) return { phase: s.reading_until ? 'continue' : 'idle', words: '' };
  const phase = ({ more: 'continue', busy: 'wait', daily: 'blocked', stopped: 'blocked', note: 'idle' } as const)[m[1] as 'more'];
  return { phase, words: m[2] };
}

/* ── Reads ──────────────────────────────────────────────────────────────── */

function ok<T>(r: { data: T | null; error: { message: string } | null }): T {
  if (r.error) throw new Error(r.error.message);
  return r.data as T;
}

export async function openBuilder(businessId: string): Promise<string> {
  return ok(await supabase.rpc('builder_open', { p_business: businessId })) as string;
}

export interface BuilderData {
  business: Record<string, unknown>;
  counts: PageCounts;
  page: PageContent;
  session: BuilderSession;
  sources: BuilderSource[];
  items: BuilderItem[];
}

export async function loadBuilder(businessId: string, sessionId: string): Promise<BuilderData> {
  const rows = (t: string, cols: string) => supabase.from(t).select(cols).eq('business_id', businessId).eq('published', true).order('created_at');
  const [b, s, src, it, sv, pr, pj, ga] = await Promise.all([
    supabase.from('businesses').select('*').eq('id', businessId).single(),
    supabase.from('builder_sessions').select('*').eq('id', sessionId).single(),
    supabase.from('builder_sources').select('*').eq('session_id', sessionId).order('created_at'),
    supabase.from('builder_items').select('*').eq('session_id', sessionId).order('created_at').order('id'),
    rows('business_services', 'id, name, description, price, image_url, created_at'), rows('business_products', 'id, name, description, price, image_url, created_at'),
    rows('business_projects', 'id, title, summary, cover_url, cover_video_url, images, created_at'), rows('business_gallery', 'id, image_url, caption, created_at'),
  ]);
  const page = { services: ok(sv), products: ok(pr), projects: ok(pj), gallery: ok(ga) } as unknown as PageContent;
  return {
    business: ok(b) as Record<string, unknown>,
    session: ok(s) as BuilderSession,
    sources: ok(src) as BuilderSource[],
    items: ok(it) as BuilderItem[],
    page,
    counts: { services: page.services.length, products: page.products.length, projects: page.projects.length, gallery: page.gallery.length },
  };
}

/* ── Actions ────────────────────────────────────────────────────────────── */

async function callFn<T = unknown>(body: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.functions.invoke('ai-business-builder', { body });
  if (error) {
    const res = (error as { context?: Response }).context;
    const said = await res?.json?.().catch(() => null) as { error?: string } | null;
    throw new Error(said?.error ?? 'The AI service could not be reached. Try again.');
  }
  if (data && data.ok === false) throw new Error(String(data.error));
  return data as T;
}
/** `file` is null when only a link can be added; `pass` is the reader's permission slip for an Instagram file. */
export type LinkedMedia = FoundMedia & { file: string | null; pass: string };
/** What a picker looks behind: a material, or any other page (no id), whose words are never read. */
export interface LinkToOpen { id?: string; kind: string; label: string; url: string | null }
export const findLinkedMedia = async (sessionId: string, from: LinkToOpen) =>
  (await callFn<{ media: LinkedMedia[] }>({ action: 'find', session_id: sessionId, ...(from.id ? { source_id: from.id } : { url: from.url }) })).media;
export async function fetchLinkedFile(sessionId: string, url: string, pass = ''): Promise<Blob> {
  const data = await callFn<Blob>({ action: 'fetch', session_id: sessionId, url, pass });
  if (!(data instanceof Blob)) throw new Error('The file did not arrive. Try again.');
  return data;
}
export const startReading = (sessionId: string) => callFn({ action: 'read', session_id: sessionId });
export const rewriteField = (sessionId: string, field: string) => callFn({ action: 'write', session_id: sessionId, field });

const call = async (fn: string, args: Record<string, unknown>) => ok(await supabase.rpc(fn, args));
export const setSupplied = (p_session: string, p_supplied: boolean) => call('builder_set_supplied', { p_session, p_supplied });
export const retrySource = (p_source: string) => call('builder_retry_source', { p_source });
export const updateItem = (p_item: string, p_value: Record<string, unknown>, p_kind?: ItemKind) =>
  call('builder_update_item', { p_item, p_value, p_kind: p_kind ?? null });
export const rejectItem = (p_item: string, p_rejected = true) => call('builder_reject', { p_item, p_rejected });
/** Null when the same file or link was already added. */
export const addSource = async (p_session: string, p: Record<string, unknown>) =>
  await call('builder_add_source', { p_session, p }) as string | null;

export type Decision = { ok: true } | { ok: false; reason: string; current?: unknown };
export const approveItem = async (p_item: string, p_image_url: string | null, p_images: string[] = []) =>
  await call('builder_approve', { p_item, p_image_url, ...(p_images.length ? { p_images } : {}) }) as Decision;
export const keepPicture = (p_source: string, p_keep: boolean) => call('builder_keep_picture', { p_source, p_keep });
export const placeMedia = (p_source: string, p_kind: ItemKind, p_caption: string) => call('builder_place_media', { p_source, p_kind, p_caption });
export const makeCollection = (p_session: string, p_title: string, p_pictures: string[]) =>
  call('builder_make_collection', { p_session, p_title, p_pictures });
/** Returns the files of an earlier cut that this one replaced. */
export const saveLogoRow = async (p_from: string, p: Record<string, unknown>) => await call('builder_use_logo', { p_from, p }) as string[];
export const undoItem = async (p_item: string) => await call('builder_undo', { p_item }) as Decision;
export const removeSourceRow = async (p_source: string) => await call('builder_remove_source', { p_source }) as string[];
/** Clears the draft and its materials, never the page. Returns the files to delete. */
export const startOverRow = async (p_session: string) => await call('builder_start_over', { p_session }) as string[];
