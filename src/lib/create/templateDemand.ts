/**
 * The order the Create page offers templates in (founder, 2026-12-20:
 * "arranged according to best use and real life requests").
 *
 * The Creative Atlas files work the way a studio would (Digital, Print,
 * Spaces ...). A shop owner asks differently: "a flyer", "my menu", "a post
 * for my status". So the shelves are filtered by those everyday requests,
 * ranked by how often a small business needs them: the requests Create
 * already treats as most common (needs.ts POPULAR) come first, the
 * specialist work (UI kits, 3D, concept art) last.
 *
 * Every template lands somewhere: anything no request claims goes to the
 * last bucket, so nothing in the library is hidden by the arrangement.
 */

export interface DemandCategory {
  id: string;
  label: string;
}

/* ── designs (Template Bank, by Creative Atlas type slug) ───────────────── */

const DESIGN_REQUESTS: { id: string; label: string; types: string[] }[] = [
  { id: 'social', label: 'Social posts', types: ['instagram-post', 'instagram-story', 'instagram-carousel', 'social-ad-creative', 'linkedin-post', 'animated-social-post', 'animated-story'] },
  { id: 'flyers', label: 'Flyers & posters', types: ['promotional-flyer', 'promotional-poster', 'art-print-poster'] },
  { id: 'menus', label: 'Menus', types: ['restaurant-menu', 'menu-board', 'table-tent', 'table-card'] },
  { id: 'cards', label: 'Cards & stationery', types: ['business-card', 'letterhead', 'compliment-slip', 'envelope', 'invoice-template', 'id-card', 'email-signature', 'corporate-document-templates'] },
  { id: 'signs', label: 'Signs & banners', types: ['shopfront-sign', 'window-graphics', 'roll-up-banner', 'lamppost-banner', 'wayfinding-signage', 'pos-display', 'property-for-sale-sign', 'shelf-talker'] },
  { id: 'billboards', label: 'Billboards', types: ['static-billboard', 'bus-shelter-panel', 'outdoor-campaign'] },
  { id: 'packaging', label: 'Packaging & labels', types: ['takeaway-packaging', 'product-label', 'shopping-bag', 'snack-packaging', 'packaging-sticker', 'food-box', 'gift-box', 'mailer-box', 'die-cut-sticker'] },
  { id: 'events', label: 'Events', types: ['event-programme', 'event-ticket'] },
  { id: 'brand', label: 'Brand & merch', types: ['brand-identity-system', 'brand-pattern', 'branded-tshirt', 'branded-gifts', 'cap-graphics', 'tote-bag', 'uniform-design'] },
  { id: 'online', label: 'Web & email', types: ['website-hero-banner', 'display-ad-set', 'display-ad-animation', 'email-header', 'email-campaign-layout', 'newsletter-template', 'youtube-thumbnail', 'youtube-channel-art', 'youtube-end-screen', 'podcast-youtube-graphics', 'landing-page-design'] },
  { id: 'documents', label: 'Decks & documents', types: ['pitch-deck', 'annual-report', 'presentation-template', 'tri-fold-brochure', 'book-cover', 'book-interior', 'magazine-layout'] },
];
const DESIGN_REST: DemandCategory = { id: 'more', label: 'Creative & more' };

const DESIGN_BY_TYPE = new Map<string, string>();
for (const r of DESIGN_REQUESTS) for (const t of r.types) DESIGN_BY_TYPE.set(t, r.id);

/* Inside a request, its kinds in the order listed: the everyday one first (a post before a kinetic-type reel). */
const DESIGN_KIND_RANK = new Map<string, number>();
for (const r of DESIGN_REQUESTS) r.types.forEach((t, i) => DESIGN_KIND_RANK.set(t, i));
const designKindRank = (t: string) => DESIGN_KIND_RANK.get(t) ?? 999;

export function designRequestOf(atlasType: string): string {
  return DESIGN_BY_TYPE.get(atlasType) ?? DESIGN_REST.id;
}

/* ── videos (motion templates, by group "Family: sub") ──────────────────── */

const VIDEO_REQUESTS: { id: string; label: string; families: string[] }[] = [
  { id: 'products', label: 'Products & shop', families: ['Product showcase', 'Product showcase & e-commerce'] },
  { id: 'launches', label: 'Launches & ads', families: ['Launch campaigns', 'Industry advertising', 'Business & brand'] },
  { id: 'food', label: 'Food & drink', families: ['Restaurants & food'] },
  { id: 'events', label: 'Events & weddings', families: ['Events & celebrations', 'Weddings & birthdays'] },
  { id: 'church', label: 'Church', families: ['Church & faith'] },
  { id: 'beauty', label: 'Beauty & fashion', families: ['Salons & beauty', 'Fashion'] },
  { id: 'property', label: 'Property & travel', families: ['Real estate', 'Hotels & hospitality', 'Travel & tourism'] },
  { id: 'social', label: 'Social & collages', families: ['Social video', 'Animated (no footage)', 'Photo & clip collages', 'Multi-clip layouts'] },
  { id: 'services', label: 'Services', families: ['Services', 'Healthcare', 'Gyms & fitness', 'Schools & education', 'Logistics & transport'] },
];
const VIDEO_REST: DemandCategory = { id: 'more', label: 'More' };

const VIDEO_BY_FAMILY = new Map<string, string>();
for (const r of VIDEO_REQUESTS) for (const f of r.families) VIDEO_BY_FAMILY.set(f, r.id);

const familyOf = (group: string) => { const i = group.indexOf(': '); return i === -1 ? group : group.slice(0, i); };

const VIDEO_FAMILY_RANK = new Map<string, number>();
for (const r of VIDEO_REQUESTS) r.families.forEach((f, i) => VIDEO_FAMILY_RANK.set(f, i));
const videoKindRank = (group: string) => VIDEO_FAMILY_RANK.get(familyOf(group)) ?? 999;

export function videoRequestOf(group: string): string {
  return VIDEO_BY_FAMILY.get(familyOf(group)) ?? VIDEO_REST.id;
}

/* ── shared ──────────────────────────────────────────────────────────────── */

export interface DemandShelf<T> {
  /** The requests that have at least one template, in demand order. */
  categories: (DemandCategory & { count: number })[];
  /** Every template, one request at a time in demand order: the "Popular" view. */
  popular: T[];
  /** The templates for one request, its own kinds taken in turn. */
  of: (id: string) => T[];
}

function arrange<T>(
  items: readonly T[],
  ranked: readonly DemandCategory[],
  rest: DemandCategory,
  requestOf: (t: T) => string,
  kindOf: (t: T) => string,
  /** Where a kind stands inside its request: lower comes first. Unranked kinds follow, in catalogue order. */
  kindRank: (kind: string) => number,
  /**
   * Shuffle (founder, 2026-12-20: "always shuffle the templates"): a random
   * source, so every visit deals a fresh order. Each kind's templates, the
   * kinds inside a request and the requests' turn in Popular are shuffled;
   * the rotation itself stays, so a row still mixes kinds rather than
   * showing three of one. The chips keep demand order: they are a menu.
   * Without it the order is the fixed demand order (tests, search results).
   */
  random?: () => number,
): DemandShelf<T> {
  const buckets = new Map<string, Map<string, T[]>>();
  for (const t of items) {
    const r = requestOf(t);
    if (!buckets.has(r)) buckets.set(r, new Map());
    const kinds = buckets.get(r)!;
    const k = kindOf(t);
    if (!kinds.has(k)) kinds.set(k, []);
    kinds.get(k)!.push(t);
  }
  const order = [...ranked, rest];
  const lists = new Map<string, T[]>();
  for (const c of order) {
    const kinds = buckets.get(c.id);
    if (!kinds) continue;
    const ordered = random
      ? shuffled([...kinds.values()].map((l) => shuffled(l, random)), random)
      : [...kinds.entries()]
        .map(([k, list], i) => ({ list, rank: kindRank(k), i }))
        .sort((a, b) => a.rank - b.rank || a.i - b.i)
        .map((o) => o.list);
    lists.set(c.id, roundRobin(ordered));
  }
  const categories = order.filter((c) => lists.has(c.id)).map((c) => ({ id: c.id, label: c.label, count: lists.get(c.id)!.length }));
  return {
    categories,
    popular: roundRobin((random ? shuffled(categories, random) : categories).map((c) => lists.get(c.id)!)),
    of: (id) => lists.get(id) ?? [],
  };
}

/** A shuffled copy (Fisher-Yates); the input is left as it was. */
export function shuffled<T>(list: readonly T[], random: () => number): T[] {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/** One from each list in turn, keeping each list's own order. */
export function roundRobin<T>(lists: readonly (readonly T[])[]): T[] {
  const out: T[] = [];
  const total = lists.reduce((n, l) => n + l.length, 0);
  for (let i = 0; out.length < total; i += 1) for (const l of lists) if (i < l.length) out.push(l[i]);
  return out;
}

export function arrangeDesigns<T extends { atlasType: string }>(designs: readonly T[], random?: () => number): DemandShelf<T> {
  return arrange(designs, DESIGN_REQUESTS, DESIGN_REST, (d) => designRequestOf(d.atlasType), (d) => d.atlasType, designKindRank, random);
}

export function arrangeVideos<T extends { group: string }>(templates: readonly T[], random?: () => number): DemandShelf<T> {
  return arrange(templates, VIDEO_REQUESTS, VIDEO_REST, (t) => videoRequestOf(t.group), (t) => t.group, videoKindRank, random);
}
