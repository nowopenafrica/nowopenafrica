/**
 * Icons as editable design objects (Create 2.0 stage 2).
 *
 * ── SOURCE AND LICENCE ───────────────────────────────────────────────────
 *
 * Lucide (lucide-react, already a dependency), ISC licence: free for
 * commercial use, no attribution required in the output. 1,435 icons in the
 * installed version. Never Freepik/Flaticon-style sources: customers print
 * and sell what they make here.
 *
 * ── WHY THE SHAPES ARE STORED IN THE DOCUMENT ────────────────────────────
 *
 * An icon object carries its own vector elements (a few hundred bytes), not a
 * name to look up. So a design renders without loading the 1,435-icon
 * library, and a later Lucide upgrade that redraws or renames an icon cannot
 * change a design somebody already printed.
 *
 * ── WHY EVERY ELEMENT IS WHITELISTED ─────────────────────────────────────
 *
 * The elements come out of a jsonb column and are drawn as live SVG. Only
 * these tags and these geometry attributes survive; anything else (script,
 * href, style, on*) is dropped, so a hand-edited document cannot inject
 * markup into the page.
 */

export const ICON_TAGS = ['path', 'circle', 'rect', 'line', 'polyline', 'polygon', 'ellipse'] as const;
export type IconTag = (typeof ICON_TAGS)[number];

const ATTRS: Record<IconTag, readonly string[]> = {
  path: ['d'],
  circle: ['cx', 'cy', 'r'],
  rect: ['x', 'y', 'width', 'height', 'rx', 'ry'],
  line: ['x1', 'y1', 'x2', 'y2'],
  polyline: ['points'],
  polygon: ['points'],
  ellipse: ['cx', 'cy', 'rx', 'ry'],
};

/** Numbers, path commands, separators. No letters beyond path commands, no url(), no quotes. */
const SAFE_VALUE = /^[MmLlHhVvCcSsQqTtAaZz0-9eE.,\s+-]{1,4000}$/;

export type IconElement = [IconTag, Record<string, string>];

export function sanitiseIconElements(raw: unknown): IconElement[] {
  if (!Array.isArray(raw)) return [];
  const out: IconElement[] = [];
  for (const item of raw.slice(0, 64)) {
    if (!Array.isArray(item) || typeof item[0] !== 'string') continue;
    const tag = item[0].toLowerCase() as IconTag;
    if (!(ICON_TAGS as readonly string[]).includes(tag)) continue;
    const attrs = (item[1] && typeof item[1] === 'object' ? item[1] : {}) as Record<string, unknown>;
    const clean: Record<string, string> = {};
    for (const name of ATTRS[tag]) {
      const v = attrs[name];
      const s = typeof v === 'number' ? String(v) : typeof v === 'string' ? v.trim() : '';
      if (s && SAFE_VALUE.test(s)) clean[name] = s;
    }
    if (Object.keys(clean).length) out.push([tag, clean]);
  }
  return out;
}

/** Read the elements out of a rendered <svg> (the icon browser's own preview). */
export function elementsFromSvg(svg: SVGElement): IconElement[] {
  const raw: [string, Record<string, string>][] = [];
  for (const child of Array.from(svg.children)) {
    const attrs: Record<string, string> = {};
    for (const a of Array.from(child.attributes)) attrs[a.name] = a.value;
    raw.push([child.tagName.toLowerCase(), attrs]);
  }
  return sanitiseIconElements(raw);
}

/** "ShoppingCart" -> "Shopping cart", for labels and search. */
export function iconLabel(name: string): string {
  const words = name.replace(/([a-z0-9])([A-Z])/g, '$1 $2').replace(/([A-Za-z])(\d)/g, '$1 $2').toLowerCase();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/**
 * Curated starting shelves, so a first-time user sees useful icons before
 * typing anything. Names are Lucide's; a name missing from the installed
 * version is simply skipped by the browser.
 */
export const ICON_SHELVES: { key: string; label: string; names: string[] }[] = [
  { key: 'business', label: 'Business', names: ['Briefcase', 'Building2', 'Store', 'Handshake', 'BadgeCheck', 'Award', 'TrendingUp', 'BarChart3', 'PieChart', 'Target', 'Rocket', 'Lightbulb', 'Calendar', 'Clock', 'Truck', 'Package'] },
  { key: 'contact', label: 'Contact', names: ['Phone', 'PhoneCall', 'Mail', 'MapPin', 'Globe', 'MessageCircle', 'MessageSquare', 'Send', 'AtSign', 'Navigation', 'Map', 'Smartphone'] },
  { key: 'shop', label: 'Shopping & money', names: ['ShoppingCart', 'ShoppingBag', 'Tag', 'Tags', 'Percent', 'Gift', 'CreditCard', 'Wallet', 'Banknote', 'Receipt', 'Coins', 'Ticket'] },
  { key: 'food', label: 'Food & drink', names: ['UtensilsCrossed', 'Utensils', 'ChefHat', 'Coffee', 'Pizza', 'Cake', 'Wine', 'Beer', 'Soup', 'Salad', 'IceCream', 'Croissant'] },
  { key: 'beauty', label: 'Beauty & wellness', names: ['Scissors', 'Sparkles', 'Heart', 'Flower2', 'Leaf', 'Sun', 'Droplet', 'Gem', 'Crown', 'Smile', 'Dumbbell', 'Stethoscope'] },
  { key: 'events', label: 'Events', names: ['PartyPopper', 'Music', 'Mic', 'Camera', 'Video', 'Star', 'CalendarDays', 'Ticket', 'Megaphone', 'Trophy', 'Flag', 'Bell'] },
  { key: 'arrows', label: 'Arrows & marks', names: ['ArrowRight', 'ArrowLeft', 'ArrowUp', 'ArrowDown', 'ArrowUpRight', 'ChevronRight', 'ChevronsRight', 'MoveRight', 'Check', 'CheckCircle2', 'X', 'Plus'] },
  { key: 'social', label: 'Social', names: ['Instagram', 'Facebook', 'Twitter', 'Youtube', 'Linkedin', 'Share2', 'ThumbsUp', 'Users', 'UserPlus', 'Link', 'Wifi', 'QrCode'] },
];

/* ── favourites and recently used ──────────────────────────────────────── */

/**
 * Kept in this browser. A design asset choice is low-stakes, and local storage
 * needs no table or round trip; syncing across devices can come with the
 * asset library's own account storage later.
 */
export interface StorageLike {
  getItem(k: string): string | null;
  setItem(k: string, v: string): void;
}

const FAV_KEY = 'nowopen.studio.icons.favourites.v1';
const RECENT_KEY = 'nowopen.studio.icons.recent.v1';
export const RECENT_MAX = 24;
export const FAV_MAX = 200;
const NAME = /^[A-Za-z0-9]{1,60}$/;

const store = (): StorageLike | null => {
  try { return typeof window !== 'undefined' ? window.localStorage : null; } catch { return null; }
};

function readList(key: string, s: StorageLike | null): string[] {
  if (!s) return [];
  try {
    const v = JSON.parse(s.getItem(key) ?? '[]');
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string' && NAME.test(x)) : [];
  } catch {
    return [];
  }
}

function writeList(key: string, list: string[], s: StorageLike | null) {
  try { s?.setItem(key, JSON.stringify(list)); } catch { /* full or blocked: the list just is not kept */ }
}

export const favourites = (s: StorageLike | null = store()) => readList(FAV_KEY, s);
export const recent = (s: StorageLike | null = store()) => readList(RECENT_KEY, s);

export function toggleFavourite(name: string, s: StorageLike | null = store()): string[] {
  if (!NAME.test(name)) return favourites(s);
  const list = favourites(s);
  const next = list.includes(name) ? list.filter((n) => n !== name) : [name, ...list].slice(0, FAV_MAX);
  writeList(FAV_KEY, next, s);
  return next;
}

export function markUsed(name: string, s: StorageLike | null = store()): string[] {
  if (!NAME.test(name)) return recent(s);
  const next = [name, ...recent(s).filter((n) => n !== name)].slice(0, RECENT_MAX);
  writeList(RECENT_KEY, next, s);
  return next;
}

/** Search names by every word typed: "shop cart" finds ShoppingCart. */
export function searchIcons(all: string[], query: string, limit = 120): string[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  const scored: [string, number][] = [];
  for (const name of all) {
    const label = iconLabel(name).toLowerCase();
    if (!words.every((w) => label.includes(w))) continue;
    /* Whole-word and prefix matches first. */
    const score = (label === words.join(' ') ? 0 : label.startsWith(words[0]) ? 1 : 2) * 1000 + label.length;
    scored.push([name, score]);
  }
  return scored.sort((a, b) => a[1] - b[1]).slice(0, limit).map(([n]) => n);
}
