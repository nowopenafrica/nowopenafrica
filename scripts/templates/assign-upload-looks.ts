/**
 * Give the uploaded templates (the Creative System import, design_templates)
 * a look, a need and a customer-facing name, so the Create page lists them.
 *
 *   npx vite-node scripts/templates/assign-upload-looks.ts <rows.json> <out.json>
 *
 * <rows.json> is the published rows as read from the table. Every look is
 * found by search and kept only if lib/design/lookAudit passes it: the same
 * suite every hand-made look passes (five sizes, every style, 60 remixes,
 * 33 brand palettes). Palettes are spread so the set is not one colour.
 * Writes the plan; the SQL that applies it is made from the plan, reviewed,
 * and run by hand.
 */
import { readFileSync, writeFileSync } from 'node:fs';

import { codeEntries, entryFromRow, normaliseRow } from '../../src/lib/create/templateCatalogue';
import type { TemplateRow } from '../../src/lib/create/templateCatalogue';
import { PALETTES } from '../../src/lib/design/palettes';
import { lookFailures } from '../../src/lib/design/lookAudit';
import type { Look } from '../../src/lib/design/look';
import { shapeGeometry, type DesignTemplate, type ShapeSpec, type ShapeTone, type SlotSpec } from '../../src/lib/designTemplates';
import type { PaletteRole } from '../../src/lib/design/palettes';
import { sampleBox, textSlotBox } from '../../src/lib/design/remix';
import { formatOf } from '../../src/lib/design/formats';
import { registerUploadedDeliverable } from '../../src/lib/design/deliverables';
import { fits, minTextPx } from '../../src/lib/design/quality/checks/geometry';
import { shapeEdgeCrossings, textOverlaps } from '../../src/lib/design/quality/checks/flow';
import { automatedCriticals } from '../../src/lib/design/quality/critical';
import { MANIFEST } from '../../src/lib/design/assetManifest';
import { DESIGN_TEMPLATES } from '../../src/lib/designTemplates';
import { directionOverflow, distinctnessIssues } from '../../src/lib/design/composition';
import { sampleFor } from '../../src/lib/create/sampleCopy';

/**
 * Layout, which no colour can fix: the sample words must fit their boxes,
 * must not overlap, must not straddle a shape's edge, and the house
 * criticals (spec §9.1) must pass. Measured at the template's own canvas.
 */
function layoutFailures(tpl: DesignTemplate, format: string | null): string[] {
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
  if (sh.kind !== 'rect' || !((sh as { radius?: number }).radius! >= 1)) return slot;
  const r = sh as { x: number; y: number; w: number; h: number };
  if (Math.abs(r.x - slot.x) > 0.01 || Math.abs(r.w - (slot.w ?? 0)) > 0.01) return slot;
  const box = textSlotBox({ ...slot, fromBottom: false, y: 0 }, w, h);
  const y = r.y + r.h / 2 - box.h / h / 2;
  changes.push(`${slot.role} centred in its pill`);
  const { fromBottom: _drop, ...rest } = slot;
  return { ...rest, y, align: 'center' };
}

function repair(tpl: DesignTemplate, format: string | null): { tpl: DesignTemplate; changes: string[] } {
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
const PLAN: Record<string, [string, string, string[]]> = {
  'f2-card-front': ['business-card', 'Business card, front', ['modern', 'editorial']],
  'f2-card-back': ['business-card', 'Business card, back', ['modern', 'editorial']],
  'a2-invoice': ['invoice', 'Invoice', ['modern']],
  'a1-deck-cover': ['deck-cover', 'Presentation cover', ['modern', 'editorial']],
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
  'b4-linkedin': ['instagram-post', 'LinkedIn post', ['modern', 'editorial']],
  's1-launch-linkedin': ['instagram-post', 'LinkedIn announcement post', ['modern', 'statement']],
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
  'k1-window': ['notice', 'Window poster', ['statement', 'modern']],
  't33-co-event': ['event-poster', 'Event post', ['street', 'statement']],
  't21-service-menu': ['price-list', 'Service menu', ['warmth', 'editorial']],
  'c3-rollup': ['roll-up', 'Roll-up banner', ['modern', 'statement']],
  'c4-billboard': ['billboard-48-sheet', '48-sheet billboard', ['impact', 'statement']],
};
/**
 * What the house criticals ask of every listed template and an upload never
 * had: an art direction (C2) and sample words that say what goes where, in
 * place of "Your headline here" (C9). Written the way sampleCopy.ts writes
 * the code templates': instructions to the customer, never invented facts.
 */
type Sample = Partial<Record<'eyebrow' | 'headline' | 'subline' | 'meta' | 'cta' | 'brand', string>>;
const EXTRA: Record<string, { direction: string; sample: Sample }> = {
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
};

/** Passed the checks, failed the eye. */
const HOLD: Record<string, string> = {
  't05-carousel-slide': 'its meta slot (the web address) was imported at heading size and is cut off at the right edge',
};

/** Not offered: nothing on the Create page asks for them. */
const SKIP: Record<string, string> = {
  'a3-id-front': 'staff ID card: no need on the Create page asks for one',
  'a3-id-back': 'staff ID card: no need on the Create page asks for one',
  'd1-email-newsletter': 'email newsletter: no canvas size and no need',
  'd5-virtual-bg': 'video call background: no need on the Create page asks for one',
};
const PAIRINGS = ['modern', 'editorial', 'statement', 'impact', 'street', 'warmth', 'luxury'];

const [rowsPath, outPath] = process.argv.slice(2);
const rows = JSON.parse(readFileSync(rowsPath, 'utf8')) as TemplateRow[];
const taken = new Set(codeEntries().map((e) => e.template.key));
const used = new Map<string, number>();
const plan: { key: string; id: string; subcategory: string; name: string; look: Look; was: string; repairs: string[]; shapes: unknown; slots: unknown; direction: string; sample: Sample }[] = [];
const problems: string[] = [];

for (const row of rows) {
  if (SKIP[row.key]) continue;
  const p = PLAN[row.key];
  if (!p) { problems.push(`${row.key}: not in the plan`); continue; }
  const read = entryFromRow(normaliseRow(row), taken);
  if (!read.ok) { problems.push(`${row.key}: ${read.why}`); continue; }
  if (HOLD[row.key]) { problems.push(`${row.key}: ${HOLD[row.key]}; not listed`); continue; }
  const extra = EXTRA[row.key];
  if (!extra) { problems.push(`${row.key}: layout fails the house criticals (overlap, clipping or text across a shape edge); not listed`); continue; }
  const base = { ...read.entry.template, direction: extra.direction as DesignTemplate['direction'], sample: extra.sample };
  const repaired = repair(base, row.format ?? null);
  const tpl = repaired.tpl;
  const [subcategory, name, prefer] = p;
  registerUploadedDeliverable(row.key, { category: row.category as never, name, subcategory, ...(row.format ? { format: row.format } : {}) } as never);
  const layout = layoutFailures({ ...tpl, subcategory, look: { palette: 'paper-ink', type: prefer[0] } }, row.format ?? null);
  if (layout.length) { problems.push(`${row.key}: layout: ${layout.join(' | ')}`); continue; }
  const pairings = [...prefer, ...PAIRINGS.filter((x) => !prefer.includes(x))];
  /* Least-used palettes of the template's scheme first, so the set spreads. */
  const palettes = PALETTES.filter((x) => x.scheme === tpl.scheme)
    .sort((a, b) => (used.get(a.key) ?? 0) - (used.get(b.key) ?? 0) || a.key.localeCompare(b.key));
  let found: Look | null = null;
  outer: for (const type of pairings.slice(0, 3)) {
    for (const pal of palettes) {
      const look: Look = { palette: pal.key, type };
      if (lookFailures({ ...tpl, look }, { remixes: 20 }).length === 0) { found = look; break outer; }
    }
  }
  if (!found) { problems.push(`${row.key}: no look passes the audit`); continue; }
  used.set(found.palette, (used.get(found.palette) ?? 0) + 1);
  plan.push({
    key: row.key, id: row.id, subcategory, name, look: found, was: row.label,
    repairs: repaired.changes, shapes: tpl.shapes, slots: tpl.slots, direction: extra.direction, sample: extra.sample,
  });
  console.log(`${row.key} -> ${subcategory} "${name}" ${found.palette}/${found.type}${repaired.changes.length ? `  [${repaired.changes.join('; ')}]` : ''}`);
}

/*
 * The planned set against itself and the code catalogue: C13 sees one upload
 * at a time, so two uploads that share a layout would both pass it. Accept
 * greedily, most useful first, and hold back any that sits too close to one
 * already accepted (or overfills a direction in its product).
 */
const FIRST = ['t28-verified-quote', 't05-carousel-cover', 't05-carousel-slide', 'c1-leaderboard'];
const rank = (k: string) => (FIRST.includes(k) ? FIRST.indexOf(k) : FIRST.length);
{
  const rowsByKey = new Map(rows.map((r) => [r.key, r]));
  const accepted: DesignTemplate[] = [];
  const kept: typeof plan = [];
  for (const p of [...plan].sort((a, b) => rank(a.key) - rank(b.key))) {
    const read = entryFromRow(normaliseRow(rowsByKey.get(p.key)!), taken);
    if (!read.ok) throw new Error(p.key);
    const t = { ...read.entry.template, shapes: p.shapes, slots: p.slots, direction: p.direction, sample: p.sample, subcategory: p.subcategory, look: p.look } as DesignTemplate;
    const all = [...DESIGN_TEMPLATES, ...accepted, t];
    const clash = distinctnessIssues(all).find((i) => i.a === t.key || i.b === t.key);
    const over = directionOverflow(all).find((o) => o.keys.includes(t.key));
    if (clash) { problems.push(`${t.key}: too close to ${clash.a === t.key ? clash.b : clash.a} in ${clash.subcategory} (distance ${clash.distance}); not listed`); continue; }
    if (over) { problems.push(`${t.key}: ${over.direction} would appear ${over.keys.length} times in ${over.subcategory}; not listed`); continue; }
    accepted.push(t); kept.push(p);
  }
  plan.splice(0, plan.length, ...kept);
}

writeFileSync(outPath, JSON.stringify({ plan, skipped: SKIP, problems }, null, 2));
console.log(`\n${plan.length} planned, ${Object.keys(SKIP).length} skipped, ${problems.length} problems`);
for (const p of problems) console.log('PROBLEM', p);
