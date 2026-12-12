import { FAMILY_BY_ID, typeBySlug } from '../atlas/atlas';
import type { BankDesign } from './templateBank';

/** Where a design sits in the Creative Atlas: family, category and type names. */
export function placeOf(slug: string): { family: string; familyId: string; category: string; type: string } {
  const t = typeBySlug(slug);
  return t
    ? { family: t.path[0], familyId: t.familyId, category: t.path[1], type: t.path[3] }
    : { family: '', familyId: '', category: '', type: slug };
}

/*
 * The order families are shown in: what a small business asks for most
 * often, first. Social posts and flyers before signs and packaging, those
 * before brand systems, video and 3D. A family the Atlas adds later goes at
 * the end, never nowhere.
 */
export const FAMILY_ORDER = [
  'digital', 'print', 'environmental', 'packaging', 'branding', 'publishing',
  'merch', 'motion', 'video', 'ui-ux', 'campaigns', 'photo', 'illustration', '3d', 'audio',
];
const familyRank = (id: string) => {
  const i = FAMILY_ORDER.indexOf(id);
  return i < 0 ? FAMILY_ORDER.length : i;
};

/*
 * Inside a family, the kinds asked for most lead: a restaurant wants its
 * menu and a post before a leaderboard ad. Types not listed follow, the
 * ones with the most designs first.
 */
export const TYPE_ORDER = [
  'instagram-post', 'instagram-story', 'instagram-carousel', 'youtube-thumbnail', 'linkedin-post', 'email-header',
  'promotional-flyer', 'restaurant-menu', 'business-card', 'promotional-poster', 'letterhead', 'invoice-template',
  'shopfront-sign', 'roll-up-banner', 'static-billboard', 'window-graphics',
  'takeaway-packaging', 'product-label', 'shopping-bag', 'snack-packaging',
  'brand-identity-system', 'pitch-deck', 'branded-tshirt', 'logo-reveal', 'website-hero-banner', 'mobile-app-ui',
  'campaign-key-visual', 'podcast-cover-art',
];
const typeRank = (slug: string) => {
  const i = TYPE_ORDER.indexOf(slug);
  return i < 0 ? TYPE_ORDER.length : i;
};

export interface TypeGroup { slug: string; label: string; family: string; familyId: string; designs: BankDesign[] }
export interface FamilyGroup { id: string; label: string; name: string; designs: BankDesign[]; types: TypeGroup[] }

export function groupByType(designs: readonly BankDesign[]): TypeGroup[] {
  const groups = new Map<string, TypeGroup>();
  for (const d of designs) {
    const place = placeOf(d.atlasType);
    if (!groups.has(d.atlasType)) groups.set(d.atlasType, { slug: d.atlasType, label: place.type, family: place.family, familyId: place.familyId, designs: [] });
    groups.get(d.atlasType)!.designs.push(d);
  }
  /* Family in demand order, then the most-asked type, then the type with the most designs. */
  return [...groups.values()].sort((a, b) => familyRank(a.familyId) - familyRank(b.familyId)
    || typeRank(a.slug) - typeRank(b.slug) || b.designs.length - a.designs.length || a.label.localeCompare(b.label));
}

/** Families in demand order, each holding its types; designs mixed across its types. */
export function groupByFamily(designs: readonly BankDesign[]): FamilyGroup[] {
  const out = new Map<string, FamilyGroup>();
  for (const g of groupByType(designs)) {
    const fam = FAMILY_BY_ID.get(g.familyId);
    if (!out.has(g.familyId)) out.set(g.familyId, { id: g.familyId, label: fam?.short ?? g.family, name: fam?.name ?? g.family, designs: [], types: [] });
    out.get(g.familyId)!.types.push(g);
  }
  for (const f of out.values()) f.designs = interleaveGroups(f.types.map((t) => t.designs));
  return [...out.values()];
}

function interleaveGroups(groups: BankDesign[][]): BankDesign[] {
  const total = groups.reduce((n, g) => n + g.length, 0);
  const out: BankDesign[] = [];
  for (let i = 0; out.length < total; i++) for (const g of groups) if (g[i]) out.push(g[i]);
  return out;
}

/**
 * Every design, one family at a time in turn (each family itself one kind at
 * a time), so the first row on Create shows the range (a post, a flyer, a
 * shop sign, a box ...) rather than twelve social posts.
 */
export function interleaved(designs: readonly BankDesign[]): BankDesign[] {
  return interleaveGroups(groupByFamily(designs).map((f) => f.designs));
}
