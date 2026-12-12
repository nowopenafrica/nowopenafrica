/**
 * Shared by the upload scripts: the plan for each Creative System upload,
 * the structural repairs, and the gate every listed design must pass.
 */
import { shapeGeometry, type DesignTemplate, type ShapeSpec, type ShapeTone, type SlotSpec } from '../../src/lib/designTemplates';
import type { PaletteRole } from '../../src/lib/design/palettes';
import { sampleBox, textSlotBox } from '../../src/lib/design/remix';
import { formatOf } from '../../src/lib/design/formats';
import { fits, minTextPx } from '../../src/lib/design/quality/checks/geometry';
import { isListRole, typePx } from '../../src/lib/designTemplates';
import { instagramCropProblems, shapeEdgeCrossings, textOverlaps, textRects } from '../../src/lib/design/quality/checks/flow';
import { LONG_BRAND, LONG_HEADLINE } from '../../src/lib/design/quality/checks/copy';
import { automatedCriticals } from '../../src/lib/design/quality/critical';
import { MANIFEST } from '../../src/lib/design/assetManifest';
import { DESIGN_TEMPLATES } from '../../src/lib/designTemplates';
import { sampleFor } from '../../src/lib/create/sampleCopy';

/**
 * Layout, which no colour can fix: the sample words must fit their boxes,
 * must not overlap, must not straddle a shape's edge, and the house
 * criticals (spec §9.1) must pass. Measured at the template's own canvas.
 */
export function layoutFailures(tpl: DesignTemplate, format: string | null): string[] {
  const f = (format && formatOf(format)) || { w: 1080, h: 1080 };
  const content = sampleFor(tpl);
  const out: string[] = [];
  const min = minTextPx(formatOf(format ?? '') ?? null);
  for (const x of fits(tpl, content, f.w, f.h)) if (x.fitted < min) out.push(`${x.where} squeezed to ${x.fitted.toFixed(0)} px (min ${min})`);
  out.push(...textOverlaps(tpl, content, f.w, f.h).map((x) => `overlap: ${x}`));
  out.push(...shapeEdgeCrossings(tpl, content, f.w, f.h).map((x) => `edge: ${x}`));
  out.push(...automatedCriticals(tpl, DESIGN_TEMPLATES, MANIFEST).map((c) => `${c.code}: ${c.detail}`));
  return out;
}

/**
 * The import fixed some shapes to white or black and set every word "on" the
 * ground. Under a look a fixed white pill stays white while the words take
 * the palette's ink, which on a dark palette is near white. Two repairs, both
 * structural: a white shape on a dark design (black on a light one) takes the
 * palette's ink role, which is that same near-white (or near-black); and words
 * that sit wholly on a shape are marked as sitting on that shape's role, so
 * they take the ink that reads on it. Nothing is moved or resized.
 */
const ROLE_OF: Partial<Record<ShapeTone, PaletteRole>> = {
  accent: 'primary', primary: 'primary', secondary: 'secondary', highlight: 'highlight', ink: 'ink', base: 'ground',
};
function covers(shape: ShapeSpec, x: number, y: number, w: number, h: number): boolean {
  if (shape.kind === 'ring') return false;
  const g = shapeGeometry(shape, w, h);
  if (g.kind === 'circle') return (x - g.cx) ** 2 + (y - g.cy) ** 2 <= g.r ** 2;
  if (g.kind === 'rect') return x >= g.x && x <= g.x + g.w && y >= g.y && y <= g.y + g.h;
  return false;
}
/**
 * A label set on a pill (a fully rounded rect of exactly its width) is the
 * pill's label: centred across it and down it. The import measured some of
 * these from the canvas foot while their pill was measured from the top, and
 * left them flush left, so the words sat on the pill's lower edge.
 */
function centreInPill(slot: SlotSpec, sh: ShapeSpec, w: number, h: number, changes: string[]): SlotSpec {
  /* Radius is a fraction of the short side: 0.5 and up reads as a pill. */
  if (sh.kind !== 'rect' || !(((sh as { radius?: number }).radius ?? 0) >= 0.5)) return slot;
  const r = sh as { x: number; y: number; w: number; h: number };
  if (Math.abs(r.x - slot.x) > 0.01 || Math.abs(r.w - (slot.w ?? 0)) > 0.01) return slot;
  const box = textSlotBox({ ...slot, fromBottom: false, y: 0 }, w, h);
  const y = r.y + r.h / 2 - box.h / h / 2;
  changes.push(`${slot.role} centred in its pill`);
  const { fromBottom: _drop, ...rest } = slot;
  return { ...rest, y, align: 'center' };
}

export function repair(tpl: DesignTemplate, format: string | null): { tpl: DesignTemplate; changes: string[] } {
  const changes: string[] = [];
  const fixed = tpl.scheme === 'dark' ? 'white' : 'black';
  const shapes = (tpl.shapes ?? []).map((s, i) => {
    if ('tone' in s && s.tone === fixed && !(s as { fill?: unknown }).fill) { changes.push(`shape ${i} ${fixed} -> ink`); return { ...s, tone: 'ink' as ShapeTone }; }
    return s;
  });
  const f = (format && formatOf(format)) || { w: 1080, h: 1080 };
  const slots = tpl.slots.map((slot): SlotSpec => {
    if (slot.role === 'qr' || slot.on || slot.treatment) return slot;
    const pts = sampleBox(textSlotBox(slot, f.w, f.h));
    /* The topmost shape under every sample point. */
    for (let i = shapes.length - 1; i >= 0; i -= 1) {
      const sh = shapes[i];
      if (!pts.every(([x, y]) => covers(sh, x, y, f.w, f.h))) continue;
      const role = 'tone' in sh ? ROLE_OF[sh.tone] : undefined;
      if (!role || role === 'ground' || ((sh as { alpha?: number }).alpha ?? 1) < 0.9) return slot;
      changes.push(`${slot.role} on ${role}`);
      return centreInPill({ ...slot, on: role }, sh, f.w, f.h, changes);
    }
    return slot;
  });
  return { tpl: { ...tpl, shapes, slots }, changes };
}

/** key → [deliverable slug (a need's), customer name, type pairings to try first]. */
export const PLAN: Record<string, [string, string, string[]]> = {
  'f2-card-front': ['business-card', 'Business card, front', ['modern', 'editorial']],
  'f2-card-back': ['business-card', 'Business card, back', ['modern', 'editorial']],
  'a2-invoice': ['invoice', 'Invoice', ['modern']],
  't01-bold-type': ['instagram-post', 'Bold type post', ['impact', 'statement']],
  't02-spotlight': ['instagram-post', 'Editorial spotlight post', ['editorial', 'luxury']],
  't06-community': ['instagram-post', 'Question post', ['warmth', 'modern']],
  't07-brand-square': ['instagram-post', 'Brand line post', ['luxury', 'editorial']],
  't09-business-week': ['instagram-post', 'Feature of the week post', ['modern', 'street']],
  't10-founder-quote': ['instagram-post', 'Quote post', ['editorial', 'luxury']],
  't16-feature-callout': ['instagram-post', 'Feature callout post', ['modern', 'impact']],
  't22-process-steps': ['instagram-post', 'Step-by-step post', ['modern', 'warmth']],
  't24-quick-tip': ['instagram-post', 'Quick tip post', ['warmth', 'modern']],
  't25-myth-fact': ['instagram-post', 'Myth and fact post', ['statement', 'modern']],
  't27-ugc-frame': ['instagram-post', 'Customer photo repost', ['street', 'modern']],
  't28-verified-quote': ['instagram-post', 'Testimonial post', ['editorial', 'luxury']],
  't29-verified-milestone': ['instagram-post', 'Milestone post', ['impact', 'statement']],
  't30-screenshot-proof': ['instagram-post', 'Screenshot post', ['modern']],
  't31-partner-announce': ['instagram-post', 'Partner announcement post', ['modern', 'editorial']],
  't32-ambassador': ['instagram-post', 'Team introduction post', ['warmth', 'editorial']],
  't35-launch-hero': ['instagram-post', 'Launch day post', ['impact', 'statement']],
  'b2-founder': ['instagram-post', 'Founder story post', ['editorial', 'warmth']],
  'f1-social-post': ['instagram-post', 'Business spotlight post', ['modern', 'street']],
  's1-launch-city': ['instagram-post', 'City launch post', ['statement', 'impact']],
  's1-launch-portrait': ['instagram-post', 'Launch hero post', ['impact', 'statement']],
  's2-found-craft': ['instagram-post', 'Maker post', ['warmth', 'street']],
  's2-found-market': ['instagram-post', 'Market post', ['street', 'warmth']],
  's3-heard-post': ['instagram-post', 'Services post', ['modern', 'street']],
  's4-make-post': ['instagram-post', 'Service intro post', ['modern', 'statement']],
  's5-open-series': ['instagram-post', 'Weekly series post', ['street', 'modern']],
  't03-claim': ['instagram-post', 'Checklist post', ['modern', 'warmth']],
  't14-category-chips': ['instagram-post', 'Categories post', ['street', 'modern']],
  't15-first-1000': ['instagram-post', 'Big number post', ['impact', 'statement']],
  't17-before-after': ['instagram-post', 'Before and after post', ['modern', 'editorial']],
  't18-channel-grid': ['instagram-post', 'Channels post', ['modern', 'street']],
  't19-placement-card': ['instagram-post', 'Offer card post', ['modern', 'warmth']],
  'k1-key-visual': ['instagram-post', 'Store opening post', ['statement', 'impact']],
  'k3-hiring-post': ['instagram-post', 'Hiring post', ['modern', 'warmth']],
  'b1-carousel-1': ['carousel', 'Carousel, first slide', ['editorial', 'modern']],
  'b1-carousel-3': ['carousel', 'Carousel, last slide', ['editorial', 'modern']],
  't05-carousel-cover': ['carousel', 'Carousel cover', ['statement', 'editorial']],
  't05-carousel-slide': ['carousel', 'Carousel slide', ['modern', 'editorial']],
  't08-pillar-triptych': ['carousel', 'Three-part carousel', ['modern', 'statement']],
  's1-launch-story': ['story', 'Launch story', ['impact', 'statement']],
  's2-found-story': ['story', 'Announcement story', ['warmth', 'street']],
  'f1-social-story': ['story', 'Spotlight story', ['modern', 'street']],
  't04-demo-story': ['story', 'Product demo story', ['modern']],
  't11-claim-checklist': ['story', 'Checklist story', ['modern', 'warmth']],
  't12-page-waiting': ['story', 'Call to action story', ['statement', 'modern']],
  't20-format-morph': ['story', 'Services story', ['modern', 'street']],
  't23-brief-prompt': ['story', 'Request story', ['warmth', 'modern']],
  't26-poll-story': ['story', 'Poll story', ['street', 'modern']],
  't34-countdown': ['story', 'Countdown story', ['impact', 'statement']],
  't36-live-story': ['story', 'We’re live story', ['statement', 'impact']],
  'b5-youtube': ['youtube-thumbnail', 'YouTube thumbnail', ['impact', 'statement']],
  'b3-whatsapp': ['sale-post', 'Offer card', ['warmth', 'street']],
  'c1-leaderboard': ['display-ad', 'Web banner ad, 728 × 90', ['modern', 'impact']],
  'c1-mpu': ['display-ad', 'Web ad, 300 × 250', ['modern', 'impact']],
  'l1-flyer-a5': ['flyer', 'A5 flyer', ['modern', 'street']],
  'c2-poster-a3': ['poster', 'A3 poster', ['statement', 'impact']],
  't33-co-event': ['instagram-post', 'Event post', ['street', 'statement']],
  't21-service-menu': ['instagram-post', 'Service menu post', ['warmth', 'editorial']],
  'c3-rollup': ['roll-up', 'Roll-up banner', ['modern', 'statement']],
  'c4-billboard': ['banner', 'Event banner', ['impact', 'statement']],
};
/**
 * What the house criticals ask of every listed template and an upload never
 * had: an art direction (C2) and sample words that say what goes where, in
 * place of "Your headline here" (C9). Written the way sampleCopy.ts writes
 * the code templates': instructions to the customer, never invented facts.
 */
export type Sample = Partial<Record<'eyebrow' | 'headline' | 'subline' | 'meta' | 'cta' | 'brand', string>>;
export const EXTRA: Record<string, { direction: string; sample: Sample }> = {
  'b2-founder': { direction: 'editorial', sample: { eyebrow: 'Meet the founder', headline: 'Your name and trade', subline: 'Why you started, in one or two lines.' } },
  'c1-leaderboard': { direction: 'bold', sample: { headline: 'Your offer, in a few words', cta: 'Shop now' } },
  'c4-billboard': { direction: 'bold', sample: { brand: 'Your business', headline: 'Your one big message' } },
  'f2-card-back': { direction: 'minimal', sample: { headline: 'Your business name' } },
  'f2-card-front': { direction: 'corporate', sample: { headline: 'Your full name', meta: 'Your job title' } },
  'k1-key-visual': { direction: 'bold', sample: { headline: 'Now open', subline: 'Where you are, and what you sell.', cta: 'Visit us' } },
  'k1-window': { direction: 'bold', sample: { headline: 'Now open', meta: 'Your opening hours' } },
  't05-carousel-slide': { direction: 'contemporary', sample: { eyebrow: 'Point two', headline: 'One idea per slide', subline: 'Explain it in a line or two.' } },
  's2-found-craft': { direction: 'playful', sample: { eyebrow: 'Made by hand', headline: 'What you make', subline: 'How it is made, and who it is for.' } },
  't05-carousel-cover': { direction: 'editorial', sample: { eyebrow: 'Swipe through', headline: 'What this carousel covers', subline: 'Why it is worth a swipe.' } },
  't06-community': { direction: 'playful', sample: { headline: 'Your question to followers', subline: 'Ask them to answer in the comments.' } },
  't08-pillar-triptych': { direction: 'contemporary', sample: { headline: 'Three things you do', subline: 'One line on each.' } },
  't16-feature-callout': { direction: 'contemporary', sample: { eyebrow: 'New', headline: 'Your feature or product', subline: 'What it does for the customer.' } },
  't24-quick-tip': { direction: 'playful', sample: { eyebrow: 'Quick tip', headline: 'Your tip in a few words', subline: 'How to do it, in one or two lines.' } },
  't25-myth-fact': { direction: 'contemporary', sample: { eyebrow: 'Myth or fact', headline: 'The myth you hear', subline: 'The fact, from your own trade.' } },
  't28-verified-quote': { direction: 'editorial', sample: { eyebrow: 'In their words', headline: 'Your customer quote', subline: 'Paste a real review here, never one you wrote.' } },
  't29-verified-milestone': { direction: 'bold', sample: { eyebrow: 'Milestone', headline: 'Your number', subline: 'What you reached, and when.' } },
  't30-screenshot-proof': { direction: 'contemporary', sample: { eyebrow: 'From our inbox', headline: 'What the message shows', subline: 'Add your own screenshot, with permission.' } },
  'a2-invoice': { direction: 'corporate', sample: { headline: 'Invoice', subline: 'Who it is for, and what it is for.' } },
  't01-bold-type': { direction: 'bold', sample: { headline: 'Your message in a few big words', subline: 'One line that backs it up.' } },
  't02-spotlight': { direction: 'editorial', sample: { eyebrow: 'In the spotlight', headline: 'Who or what you are featuring', subline: 'Why they are worth knowing.' } },
  't07-brand-square': { direction: 'luxury', sample: { headline: 'Your brand line', subline: 'What you stand for, in one line.' } },
  't09-business-week': { direction: 'contemporary', sample: { eyebrow: 'Feature of the week', headline: 'The product or partner you feature', subline: 'One line on why.' } },
  't10-founder-quote': { direction: 'editorial', sample: { eyebrow: 'From the founder', headline: 'A line you actually said', subline: 'Your name and role.' } },
  't22-process-steps': { direction: 'contemporary', sample: { eyebrow: 'How it works', headline: 'Your process, step by step' } },
  't27-ugc-frame': { direction: 'playful', sample: { eyebrow: 'From our customers', headline: 'Repost a customer photo', subline: 'Ask before you share it, and credit them.' } },
  't31-partner-announce': { direction: 'corporate', sample: { eyebrow: 'New partner', headline: 'Who you are working with', subline: 'What it means for your customers.' } },
  't32-ambassador': { direction: 'playful', sample: { eyebrow: 'Meet the team', headline: 'Their name and role', subline: 'What they do for your customers.' } },
  't35-launch-hero': { direction: 'bold', sample: { eyebrow: 'Launch day', headline: 'What you are launching', subline: 'Where and when to get it.' } },
  'f1-social-post': { direction: 'contemporary', sample: { eyebrow: 'Spotlight', headline: 'What you want people to know', subline: 'One line of detail.' } },
  'f1-social-story': { direction: 'contemporary', sample: { eyebrow: 'Spotlight', headline: 'What you want people to see' } },
  's1-launch-city': { direction: 'bold', sample: { eyebrow: 'Now in your city', headline: 'Where you have opened', subline: 'The address, or how to find you.' } },
  's1-launch-portrait': { direction: 'bold', sample: { eyebrow: 'Now open', headline: 'What you have launched', subline: 'Where and when to come.' } },
  's1-launch-story': { direction: 'bold', sample: { eyebrow: 'Now open', headline: 'What you have launched', subline: 'Where and when to come.' } },
  's2-found-market': { direction: 'playful', sample: { eyebrow: 'At the market', headline: 'What you sell', subline: 'Where to find your stall, and when.' } },
  's2-found-story': { direction: 'playful', sample: { eyebrow: 'News', headline: 'What you are announcing', subline: 'One line of detail.' } },
  's3-heard-post': { direction: 'contemporary', sample: { eyebrow: 'What we do', headline: 'Your main service' } },
  's4-make-post': { direction: 'contemporary', sample: { eyebrow: 'Our service', headline: 'The service you offer', subline: 'Who it is for.' } },
  's5-open-series': { direction: 'playful', sample: { eyebrow: 'This week', headline: 'The topic for this week' } },
  't03-claim': { direction: 'contemporary', sample: { eyebrow: 'Checklist', headline: 'What the list helps with' } },
  't14-category-chips': { direction: 'playful', sample: { eyebrow: 'What we cover', headline: 'Your categories' } },
  't15-first-1000': { direction: 'bold', sample: { eyebrow: 'Milestone', headline: 'Your number', subline: 'What it counts, and when you reached it.' } },
  't17-before-after': { direction: 'contemporary', sample: { eyebrow: 'Before and after', headline: 'What changed', subline: 'Use your own photos of real work.' } },
  't18-channel-grid': { direction: 'contemporary', sample: { eyebrow: 'Find us', headline: 'Where to reach you' } },
  't19-placement-card': { direction: 'contemporary', sample: { eyebrow: 'Offer', headline: 'What you are offering', subline: 'Terms and dates, in one line.' } },
  'k3-hiring-post': { direction: 'corporate', sample: { eyebrow: 'We are hiring', headline: 'The role you are filling', subline: 'How to apply, and by when.' } },
  'b1-carousel-1': { direction: 'editorial', sample: { eyebrow: 'Swipe through', headline: 'What this carousel covers' } },
  'b1-carousel-3': { direction: 'editorial', sample: { headline: 'What to do next', subline: 'How to reach you.' } },
  't04-demo-story': { direction: 'contemporary', sample: { eyebrow: 'How it works', headline: 'What you are showing' } },
  't11-claim-checklist': { direction: 'contemporary', sample: { eyebrow: 'Checklist', headline: 'What the list is for' } },
  't12-page-waiting': { direction: 'bold', sample: { headline: 'What you want them to do', subline: 'Why now.' } },
  't20-format-morph': { direction: 'contemporary', sample: { eyebrow: 'What we offer', headline: 'Your services' } },
  't23-brief-prompt': { direction: 'playful', sample: { eyebrow: 'Tell us', headline: 'What you want to hear from them' } },
  't26-poll-story': { direction: 'playful', sample: { eyebrow: 'Poll', headline: 'Your question', subline: 'Add the poll sticker in the app.' } },
  't34-countdown': { direction: 'bold', sample: { eyebrow: 'Coming soon', headline: 'What is coming', subline: 'The date it starts.' } },
  't36-live-story': { direction: 'bold', sample: { eyebrow: 'Live now', headline: 'What you are showing live' } },
  'b5-youtube': { direction: 'bold', sample: { headline: 'Your video title in a few words' } },
  'b3-whatsapp': { direction: 'playful', sample: { eyebrow: 'Offer', headline: 'What you are offering', subline: 'Terms and dates, in one line.' } },
  'c1-mpu': { direction: 'bold', sample: { headline: 'Your offer, in a few words', cta: 'Shop now' } },
  'l1-flyer-a5': { direction: 'contemporary', sample: { eyebrow: 'What we do', headline: 'Your main offer', subline: 'Who it is for, and how to book.' } },
  'c2-poster-a3': { direction: 'bold', sample: { eyebrow: 'Event', headline: 'Your event or offer', subline: 'Date, time and place.' } },
  't33-co-event': { direction: 'playful', sample: { eyebrow: 'Event', headline: 'Your event name', subline: 'Date, time and place.' } },
  't21-service-menu': { direction: 'editorial', sample: { eyebrow: 'Our menu', headline: 'What you serve' } },
  'c3-rollup': { direction: 'corporate', sample: { headline: 'Your business, in a line', subline: 'What you do, and for whom.' } },
};

/** Passed the checks, failed the eye. */
export const HOLD: Record<string, string> = {
  't05-carousel-slide': 'its meta slot (the web address) was imported at heading size and is cut off at the right edge',
  's2-found-story': 'its headline draws at about a third of its designed size, and the subline was imported as a narrow side note beside the button',
  'c4-billboard': 'drawn in the browser, its contact line runs off the foot of the canvas',
  'a2-invoice': 'its line items run into each other across the row and the totals block is an empty bar',
};

/** Not offered: nothing on the Create page asks for them. */
export const SKIP: Record<string, string> = {
  'a3-id-front': 'staff ID card: no need on the Create page asks for one',
  'a3-id-back': 'staff ID card: no need on the Create page asks for one',
  'd1-email-newsletter': 'email newsletter: no canvas size and no need',
  'd5-virtual-bg': 'video call background: no need on the Create page asks for one',
  'a1-deck-cover': 'presentation cover on the X post canvas: no product on the Create page uses it',
  'b4-linkedin': 'LinkedIn post canvas (1200 x 627): no product on the Create page uses it',
  's1-launch-linkedin': 'LinkedIn post canvas (1200 x 627): no product on the Create page uses it',
  'k1-window': 'half-A4 window poster: the notice product is A4 and half-A4 is only for certificates',
};
export const PAIRINGS = ['modern', 'editorial', 'statement', 'impact', 'street', 'warmth', 'luxury'];


/* ── Layout repairs ─────────────────────────────────────────────────────── */

const GAP = 0.03;

/**
 * The name line is set on one line, so it needs the free run of its row.
 * The import sized every brand box to the word it was drawn with and lost
 * its alignment (a footer brand sat flush right, the box said left), so a
 * real business name either shrank to the 9px floor or was cut off. The
 * box is widened, never narrowed, across the room its row leaves: up to the
 * content margins and short of every neighbour's words (measured with the
 * long real-world copy the house check uses) and every small shape.
 */
export function widenBrand(tpl: DesignTemplate, format: string | null, changes: string[]): DesignTemplate {
  const f = (format && formatOf(format)) || { w: 1080, h: 1080 };
  const i = tpl.slots.findIndex((s) => s.role === 'brand');
  if (i < 0) return tpl;
  const brand = tpl.slots[i];
  const others = tpl.slots.filter((s, k) => k !== i && s.role !== 'qr');
  if (!others.length) return tpl;
  const L = Math.min(...others.map((s) => s.x));
  const R = Math.max(...others.map((s) => s.x + s.w));
  const band = textSlotBox(brand, f.w, f.h);
  const inBand = (y: number, hh: number) => y < band.y + band.h && y + hh > band.y;
  const long = { ...sampleFor(tpl), brand: LONG_BRAND, headline: LONG_HEADLINE };
  const obstacles: { x0: number; x1: number }[] = [];
  /* Neighbours' words, and their boxes too: the fitter measures boxes. */
  for (const r of textRects({ ...tpl, slots: tpl.slots.filter((_, k) => k !== i) }, long, f.w, f.h)) {
    if (inBand(r.y, r.h)) obstacles.push({ x0: r.x / f.w, x1: (r.x + r.w) / f.w });
  }
  for (const o of others) {
    const b = textSlotBox(o, f.w, f.h);
    if (inBand(b.y, b.h)) obstacles.push({ x0: o.x, x1: o.x + o.w });
  }
  for (const sh of tpl.shapes ?? []) {
    if (sh.kind === 'ring') continue;
    const g = shapeGeometry(sh, f.w, f.h);
    if (g.kind !== 'rect') continue;
    /* A shape the name sits wholly inside is its ground, not an obstacle. */
    const holds = g.y <= band.y && g.y + g.h >= band.y + band.h && g.x <= band.x && g.x + g.w >= band.x + band.w;
    if (!holds && inBand(g.y, g.h)) obstacles.push({ x0: g.x / f.w, x1: (g.x + g.w) / f.w });
  }
  const right = brand.x + brand.w;
  const centre = brand.x + brand.w / 2;
  /* The import wrote "left" on names drawn flush right; the box says where it sat. */
  const align = Math.abs(centre - 0.5) < 0.03 ? 'center'
    : right >= R - 0.02 && brand.x > 0.5 ? 'right' : 'left';
  let x0: number; let x1: number;
  if (align === 'right') {
    x1 = Math.min(right, R);
    x0 = Math.max(L, ...obstacles.filter((o) => o.x1 <= centre).map((o) => o.x1 + GAP));
  } else if (align === 'left') {
    x0 = Math.max(brand.x, L);
    x1 = Math.min(R, ...obstacles.filter((o) => o.x0 >= centre).map((o) => o.x0 - GAP));
  } else {
    let half = Math.min(centre - L, R - centre);
    for (const o of obstacles) {
      if (o.x1 <= centre) half = Math.min(half, centre - o.x1 - GAP);
      else if (o.x0 >= centre) half = Math.min(half, o.x0 - centre - GAP);
    }
    x0 = centre - half; x1 = centre + half;
  }
  const slots = [...tpl.slots];
  if (x1 - x0 > brand.w + 1e-6) {
    changes.push(`brand widened ${brand.w.toFixed(2)} -> ${(x1 - x0).toFixed(2)} (${align})`);
    slots[i] = { ...brand, x: x0, w: x1 - x0, align };
  }
  /* Drawn on one line (TemplateSurface sets it nowrap); say so, so it is fitted to one. */
  slots[i] = { ...slots[i], maxLines: 1 };
  return { ...tpl, slots };
}

/**
 * A 4:5 post is also seen through the square crop, so its headline and call
 * to act must clear the band 0.1-0.9 (Ruling AN). These layouts set a footer
 * bar (the pill, its label, the name, a rule above) in the bottom margin. The
 * whole footer moves up together by just enough, so the bar stays one row.
 */
export function liftFooter(tpl: DesignTemplate, format: string | null, changes: string[]): DesignTemplate {
  const f = (format && formatOf(format)) || { w: 1080, h: 1080 };
  if (f.h <= f.w) return tpl;
  const cta = textRects(tpl, sampleFor(tpl), f.w, f.h).find((r) => r.role === 'cta');
  const ctaSlot = tpl.slots.find((s) => s.role === 'cta');
  if (!cta || !ctaSlot) return tpl;
  const ctaBox = textSlotBox(ctaSlot, f.w, f.h);
  /* The pill the label sits on, if any: the footer's true top and bottom. */
  const pill = (tpl.shapes ?? []).map((s) => (s.kind === 'ring' ? null : shapeGeometry(s, f.w, f.h)))
    .find((g) => g && g.kind === 'rect' && g.x <= ctaBox.x + 1 && g.x + g.w >= ctaBox.x + ctaBox.w - 1
      && g.y <= ctaBox.y + ctaBox.h && g.y + g.h >= ctaBox.y);
  const bottom = Math.max(cta.y + cta.h, pill && pill.kind === 'rect' ? pill.y + pill.h : 0) / f.h;
  if (bottom <= 0.9) return tpl;
  const delta = bottom - 0.895;
  const top = Math.min(cta.y, pill && pill.kind === 'rect' ? pill.y : Infinity) / f.h - 0.035;
  const slots = tpl.slots.map((s) => {
    const b = textSlotBox(s, f.w, f.h);
    if (b.y / f.h < top) return s;
    return s.fromBottom ? { ...s, y: s.y + delta } : { ...s, y: s.y - delta };
  });
  const shapes = (tpl.shapes ?? []).map((s) => {
    if (s.kind === 'ring' || !('y' in s)) return s;
    const g = shapeGeometry(s, f.w, f.h);
    const gy = g.kind === 'rect' ? g.y : g.kind === 'circle' ? g.cy - g.r : Infinity;
    return gy / f.h < top ? s : { ...s, y: (s as { y: number }).y - delta };
  });
  /* Lifted into something it did not carry (a card, a photo, words): leave it. */
  const lifted = { ...tpl, slots, shapes };
  const content = sampleFor(tpl);
  const fresh = (t: DesignTemplate) => new Set([...textOverlaps(t, content, f.w, f.h), ...shapeEdgeCrossings(t, content, f.w, f.h)]);
  const had = fresh(tpl);
  if ([...fresh(lifted)].some((p) => !had.has(p))) return tpl;
  changes.push(`footer lifted ${delta.toFixed(3)} into the square crop band`);
  return lifted;
}

/**
 * The fitter reads a `fromBottom` slot's anchor as its top, but the anchor
 * is the slot's bottom edge, so a one-line name anchored near the foot is
 * given almost no room and shrinks to the 9px floor. Re-anchoring it from
 * the top at the very same place draws it identically and gives it its room.
 */
export function anchorFromTop(tpl: DesignTemplate, format: string | null, changes: string[]): DesignTemplate {
  const f = (format && formatOf(format)) || { w: 1080, h: 1080 };
  const long = { ...sampleFor(tpl), brand: LONG_BRAND, headline: LONG_HEADLINE };
  const sizes = (t: DesignTemplate) => [sampleFor(t), long].flatMap((c) => fits(t, c, f.w, f.h).map((x) => x.fitted));
  const clashes = (t: DesignTemplate) => new Set([sampleFor(t), long].flatMap((c) => [
    ...textOverlaps(t, c, f.w, f.h), ...shapeEdgeCrossings(t, c, f.w, f.h), ...instagramCropProblems(t, c, f.w, f.h)]));
  let t = tpl;
  for (let i = 0; i < t.slots.length; i += 1) {
    const s = t.slots[i];
    if (!s.fromBottom || s.role === 'qr' || isListRole(s.role)) continue;
    const b = textSlotBox(s, f.w, f.h);
    const { fromBottom: _drop, ...rest } = s;
    const slots = [...t.slots];
    slots[i] = { ...rest, y: b.y / f.h };
    const next = { ...t, slots };
    const before = sizes(t); const after = sizes(next);
    const had = clashes(t);
    if (after.every((v, k) => v >= before[k]) && after.some((v, k) => v > before[k])
      && [...clashes(next)].every((c) => had.has(c))) {
      changes.push(`${s.role} anchored from the top`);
      t = next;
    }
  }
  return t;
}

/** Every layout repair, in order. */
export function repairLayout(tpl: DesignTemplate, format: string | null, subcategory: string, changes: string[]): DesignTemplate {
  let t = seatListOnShapes(tpl, format, changes);
  if (subcategory === 'instagram-post') t = liftFooter(t, format, changes);
  t = anchorFromTop(t, format, changes);
  t = widenBrand(t, format, changes);
  t = widenCentredLabels(t, format, changes);
  return t;
}

/**
 * A centred eyebrow or meta imported at the width of the demo word it held
 * ("NEW", 12% of the canvas) breaks any real label onto two lines. Give it
 * the headline's measure when it is centred on the headline, and keep the
 * change only if it adds no overlap or edge crossing, with demo or long copy.
 */
export function widenCentredLabels(tpl: DesignTemplate, format: string | null, changes: string[]): DesignTemplate {
  const f = (format && formatOf(format)) || { w: 1080, h: 1080 };
  const head = tpl.slots.find((s) => s.role === 'headline');
  if (!head) return tpl;
  const clashes = (t: DesignTemplate) => {
    const out = new Set<string>();
    for (const c of [sampleFor(t), { ...sampleFor(t), brand: LONG_BRAND, headline: LONG_HEADLINE }]) {
      for (const x of [...textOverlaps(t, c, f.w, f.h), ...shapeEdgeCrossings(t, c, f.w, f.h)]) out.add(x);
    }
    return out;
  };
  let t = tpl;
  for (const role of ['eyebrow', 'meta']) {
    const i = t.slots.findIndex((s) => s.role === role);
    if (i < 0) continue;
    const s = t.slots[i];
    const centre = s.x + s.w / 2;
    if ((s.align ?? 'left') !== 'center' || s.w >= head.w - 0.01 || Math.abs(centre - (head.x + head.w / 2)) > 0.02) continue;
    const next = { ...t, slots: t.slots.map((z, k) => (k === i ? { ...z, x: head.x, w: head.w } : z)) };
    const before = clashes(t);
    if ([...clashes(next)].some((x) => !before.has(x))) continue;
    changes.push(`${role} widened ${s.w.toFixed(2)} -> ${head.w.toFixed(2)} (centred on the headline)`);
    t = next;
  }
  return t;
}

/**
 * A list drawn on painted rows or chips. The import kept the rows (five bars
 * of a menu, three chips of a strip) but not how the words sit in them, so
 * the rows bunched at the top of the first bar, or a strip's words sat on
 * the chips' top edges. A column list steps exactly one bar per row and is
 * centred down each bar; a row list's cells are centred on its chips. The
 * list then says it sits on the bars' colour, so it takes the ink for it.
 */
export function seatListOnShapes(tpl: DesignTemplate, format: string | null, changes: string[]): DesignTemplate {
  const f = (format && formatOf(format)) || { w: 1080, h: 1080 };
  type R = { x: number; y: number; w: number; h: number; tone: ShapeTone };
  const rects: R[] = (tpl.shapes ?? []).flatMap((s) => (s.kind === 'rect' && !(s as { fill?: unknown }).fill
    && ((s as { alpha?: number }).alpha ?? 1) >= 0.9 && ROLE_OF[s.tone] && ROLE_OF[s.tone] !== 'ground'
    ? [{ x: s.x, y: s.y, w: s.w, h: s.h, tone: s.tone }] : []));
  const near = (a: number, b: number, tol: number) => Math.abs(a - b) <= tol;
  const slots = tpl.slots.map((slot): SlotSpec => {
    if (!isListRole(slot.role) || slot.on) return slot;
    const size = typePx(slot.size, f.w, f.h);
    const lineH = (1.4 * size) / f.h;
    const top = textSlotBox(slot, f.w, f.h).y / f.h;
    if (slot.direction === 'row') {
      const n = slot.max ?? 3;
      const row = rects.filter((r) => r.y <= top + 0.03 && r.y + r.h >= top - 0.01 && r.x >= slot.x - 0.02 && r.x + r.w <= slot.x + slot.w + 0.02)
        .sort((a, b) => a.x - b.x);
      if (row.length !== n || n < 2) return slot;
      const [a, b] = row;
      if (!row.every((r) => r.tone === a.tone && near(r.w, a.w, 0.01) && near(r.h, a.h, 0.005) && near(r.y, a.y, 0.005))) return slot;
      const g = b.x - (a.x + a.w);
      if (g < -0.001) return slot;
      changes.push(`${slot.role} row centred on its ${n} chips`);
      const { fromBottom: _drop, ...rest } = slot;
      return { ...rest, x: a.x - g / 2, w: n * (a.w + g), y: a.y + (a.h - lineH) / 2, align: 'center', on: ROLE_OF[a.tone] };
    }
    const stack = rects.filter((r) => near(r.x, slot.x, 0.02) && near(r.w, slot.w, 0.03) && r.y >= top - 0.03)
      .sort((p, q) => p.y - q.y);
    const bars: R[] = [];
    for (const r of stack) {
      const prev = bars[bars.length - 1];
      if (!prev) { if (r.y <= top + 0.03) bars.push(r); continue; }
      if (r.tone === prev.tone && near(r.h, prev.h, prev.h * 0.1) && near(r.y, prev.y + prev.h, 0.01)) bars.push(r);
      else break;
    }
    if (bars.length < 2) return slot;
    const barH = bars[0].h;
    const pad = 0.03;
    changes.push(`${slot.role} set one row per bar (${bars.length} bars)`);
    const { fromBottom: _drop, ...rest } = slot;
    return {
      ...rest,
      x: bars[0].x + pad, w: bars[0].w - 2 * pad,
      y: bars[0].y + (barH - lineH) / 2,
      gap: (barH * f.h) / size,
      max: Math.min(slot.max ?? bars.length, bars.length),
      on: ROLE_OF[bars[0].tone],
    };
  });
  return { ...tpl, slots };
}
