/*
 * Template Bank: write src/lib/create/templateBankData.ts, the catalogue the
 * Create page lists, from the canvases' own board list and the converter's
 * report.
 *
 *   node scripts/template-bank/catalogue.cjs <canvas dir> <report.jsonl> [<canvas dir> <report.jsonl> ...]
 *
 * APPEND=1 keeps every design already in templateBankData.ts and adds or
 * replaces only the ones in these reports (a new handoff on its own).
 *
 * A board is listed only if the converter's fidelity check passed it (85 or
 * more, nothing cut off or wrapped differently): the brief's quality gate.
 * Titles are the canvas's own ("IG post · E · Weekly deal (Mama Pot)").
 * A card's front and back are one design with two sides.
 */
const fs = require('fs');
const path = require('path');

const MIN_SCORE = 85;
const REPO = path.resolve(__dirname, '../..');
const OUT = path.join(REPO, 'src/lib/create/templateBankData.ts');

/* The canvas's piece names, as Creative Atlas types (src/lib/atlas/data). */
const ATLAS = {
  // Batch 01-04 core set
  'IG post': 'instagram-post', 'YT thumbnail': 'youtube-thumbnail', 'Billboard': 'static-billboard',
  'Lamppost': 'lamppost-banner', 'Card': 'business-card', 'Menu': 'restaurant-menu',
  'Takeaway box': 'takeaway-packaging', 'Meal box': 'takeaway-packaging', 'Gift box': 'gift-box',
  'Mailer box': 'mailer-box', 'Cake box': 'food-box',
  // Digital
  'IG carousel': 'instagram-carousel', 'Social carousel': 'instagram-carousel', 'IG story': 'instagram-story',
  'LinkedIn post': 'linkedin-post', 'YouTube thumbnail': 'youtube-thumbnail',
  'YouTube channel art': 'youtube-channel-art', 'Channel art': 'youtube-channel-art', 'End screen': 'youtube-end-screen',
  'Display ad': 'display-ad-set', 'Display set': 'display-ad-set', 'Social single + story': 'social-ad-creative',
  'Email header': 'email-header', 'Email signature': 'email-signature', 'Newsletter': 'newsletter-template',
  'Website hero': 'website-hero-banner', 'Web hero': 'website-hero-banner',
  // Print and stationery
  'Flyer A5': 'promotional-flyer', 'Poster A3': 'promotional-poster', 'Trifold A4': 'tri-fold-brochure',
  'Letterhead A4': 'letterhead', 'Compliment slip': 'compliment-slip', 'Envelope DL': 'envelope',
  'Invoice A4': 'invoice-template', 'Staff ID badge': 'id-card', 'Programme': 'event-programme',
  'Magazine cover': 'magazine-layout', 'Book wrap': 'book-cover', 'Book spread': 'book-interior',
  'Report': 'annual-report', 'Deck slide': 'pitch-deck', 'Title slide': 'presentation-template',
  'Art print': 'art-print-poster', 'Sticker sheet': 'die-cut-sticker',
  // Brand and packaging
  'Brand identity sheet': 'brand-identity-system', 'Wrap pattern': 'brand-pattern',
  'Pouch front': 'snack-packaging', 'Wrap label': 'product-label', 'Seal sticker': 'packaging-sticker',
  'Cup wrap': 'takeaway-packaging', 'Carrier bag': 'shopping-bag',
  // Signs and spaces
  'Fascia': 'shopfront-sign', 'Blade sign': 'shopfront-sign', 'A-board': 'shopfront-sign',
  'Window vinyl': 'window-graphics', 'Wayfinding': 'wayfinding-signage', 'Mural': 'mural-design',
  'Roll-up 850\u00d72000': 'roll-up-banner', 'Bus shelter 6-sheet': 'bus-shelter-panel',
  // Motion and video (each board is the key frame of the piece)
  'Logo sting': 'logo-reveal', 'Kinetic type': 'animated-social-post', 'Countdown': 'animated-social-post',
  'Animated story': 'animated-story', 'Animated banner': 'display-ad-animation', 'Lower third': 'lower-thirds',
  'TVC storyboard': 'storyboard', 'AV script': 'corporate-document-templates', 'Call sheet': 'corporate-document-templates',
  'Teaser sequence': 'film-trailer', 'Countdown teaser': 'film-trailer', 'Slate & titles': 'film-title-sequence',
  'Opening title': 'film-title-sequence', 'Production slate': 'film-title-sequence', 'Chapter title': 'film-title-sequence',
  'Episode title': 'programme-opener',
  // Photo and art
  'Photo collage': 'photo-based-artwork', 'Photo frame': 'photo-based-artwork', 'Before / after': 'photo-based-artwork',
  'Mood board': 'concept-art',
  // Interfaces
  'App screen': 'mobile-app-ui', 'Sign-in': 'mobile-app-ui', 'Dashboard': 'dashboard-design',
  'Checkout / booking': 'ecommerce-ui', 'System states': 'design-system', 'UI kit': 'design-system',
  // Merchandise
  'T-shirt': 'branded-tshirt', 'Cap': 'cap-graphics', 'Tote': 'tote-bag', 'Mug wrap': 'branded-gifts', 'Apron': 'uniform-design',
  // Campaigns
  'Key visual': 'campaign-key-visual', 'Adaptation sheet': 'campaign-adaptations', 'Creative brief': 'campaign-brand-system',
  'Story ad': 'social-ad-creative', 'Outdoor teaser': 'outdoor-campaign',
  // 3D
  'Render hero': '3d-product-render', 'Multi-angle sheet': '3d-product-render', 'Exploded view': '3d-product-render',
  'Turntable sheet': '3d-product-render', 'Knolling flat-lay': '3d-product-render',
  'Material board': 'product-mockup', 'Isometric scene': '3d-environment', '3D type poster': '3d-typography',
  // Audio
  'Cover art': 'podcast-cover-art', 'Episode card': 'podcast-episode-graphics', 'Guest announcement': 'podcast-episode-graphics',
  'Audiogram': 'podcast-video-graphics', 'Show banner': 'podcast-youtube-graphics', 'Playlist sleeve': 'album-cover',
  // Promotion kits (canvas F-H, "Promotions · <sector> (<brand>)"): "Launch poster · A2 (Brisa)"
  'Launch poster': 'promotional-poster', 'Flyer': 'promotional-flyer', 'Bus shelter': 'bus-shelter-panel',
  'Instagram post': 'instagram-post', 'Instagram story': 'instagram-story', 'Story': 'instagram-story',
  'Launch email': 'email-campaign-layout', 'Email': 'email-campaign-layout', 'Display banner set': 'display-ad-set',
  'Website page': 'landing-page-design', 'Fridge shelf wobbler': 'shelf-talker', 'In-store demo table card': 'table-card',
  'Store window vinyl': 'window-graphics', 'Counter tester display': 'pos-display', 'Showroom roll-up banner': 'roll-up-banner',
  'Digital menu board': 'menu-board', 'ATM idle screen': 'product-interface-illustration', 'For-sale board': 'property-for-sale-sign',
  'Swing tag & shopping bag': 'shopping-bag', 'Boarding pass & bag tag': 'event-ticket', 'In-room tent card & key card': 'table-tent',
};

const args = process.argv.slice(2);
if (!args.length || args.length % 2) { console.error('usage: catalogue.cjs <canvas dir> <report.jsonl> [...]'); process.exit(2); }

const designs = [];
const refused = [];
for (let i = 0; i < args.length; i += 2) {
  const canvas = JSON.parse(fs.readFileSync(path.join(args[i], 'canvas.json'), 'utf8'));
  const pageTitle = Object.fromEntries(canvas.pages.map((p) => [p.id, p.title ?? p.name]));
  const first = canvas.pages[0].id;
  const report = fs.readFileSync(args[i + 1], 'utf8').trim().split('\n').map((l) => JSON.parse(l));
  for (const r of report) {
    const board = canvas.boards[r.file];
    if (!board) throw new Error(`${r.file} is not on the canvas`);
    if (r.score < MIN_SCORE || r.problems.length) { refused.push(`${r.id} (${r.score})`); continue; }
    /* "Card · B · Black & brass luxury · front" / "IG post · E · Weekly deal (Mama Pot)" */
    /*
     * Two-sided pieces: "Card · B · Black & brass luxury — front", and the
     * tri-folds, "Trifold A4 · C · inside · Events & private hire (Ember & Yam)".
     * The outside of a fold is its front.
     */
    let base = board.title;
    let side = null;
    const sided = base.match(/^(.*?)\s+[\u2014\u00b7]\s+(front|back)$/);
    if (sided) { base = sided[1]; side = sided[2]; }
    const folded = base.match(/\s\u00b7\s(inside|outside)(?=\s\u00b7\s|\s*\(|$)/);
    if (folded) { base = base.replace(folded[0], ''); side = folded[1] === 'outside' ? 'front' : 'back'; }
    const pageNames = folded ? ['Outside', 'Inside'] : undefined;
    const parts = base.split(' \u00b7 ');
    let [type, direction] = parts;
    /* "Trifold A4 (Harbour & Hale)": no direction, no design name. */
    const bare = parts.length === 1 && type.match(/^(.*?)\s*(\(.+\))$/);
    if (bare) { type = bare[1]; direction = ''; parts.push(''); }
    let rest = parts.slice(2).join(' · ');
    /* Later batches: "Countdown · A (Ember & Yam)" names no design; the piece is its name. */
    const short = parts.length === 2 && direction.match(/^([A-H])\s*(\(.+\))$/);
    if (short) { direction = short[1]; rest = `${type} ${short[2]}`; }
    /* Promotion kits: "Launch poster · A2 (Brisa)", a size, not a direction. */
    const sized = parts.length === 2 && !short && direction.match(/^(.+?)\s*(\(.+\))$/);
    if (sized) { direction = ''; rest = `${type} ${sized[2]}`; }
    if (bare) rest = `${type} ${bare[2]}`;
    const m = rest.match(/^(.*?)\s*\(([^)]+)\)\s*$/);
    const atlasType = ATLAS[type];
    if (!atlasType) throw new Error(`No Atlas type for "${type}" (${r.file})`);
    designs.push({
      id: r.id, side, title: board.title, key: base, pageNames,
      name: (m ? m[1] : rest).trim(), brand: m ? m[2].trim() : null,
      direction, batch: pageTitle[board.page || first].replace(/^Batch\s+/, ''), atlasType,
      width: r.w, height: r.h,
    });
  }
}

/* One design per card: the front, carrying its back as a second side. */
const byKey = new Map();
const out = [];
for (const d of designs) {
  if (!d.side) { out.push(d); continue; }
  const key = d.key;
  if (!byKey.has(key)) byKey.set(key, {});
  byKey.get(key)[d.side] = d;
}
for (const [key, { front, back }] of byKey) {
  if (!front) { refused.push(`${key}: no front`); continue; }
  out.push({ ...front, title: key, ...(back ? { sides: [back.id], ...(front.pageNames ? { pageNames: front.pageNames } : {}) } : {}) });
}

/* Some card titles name no brand ("Card · A · Bold warm"); the card shows none rather than a guess. */
if (process.env.APPEND === '1') {
  const have = new Set(out.map((d) => d.id));
  const kept = fs.readFileSync(OUT, 'utf8').split(/\r?\n/).filter((l) => l.startsWith('  {')).map((l) => JSON.parse(l.trim().replace(/,$/, '')));
  for (const k of kept) if (!have.has(k.id) && !(k.sides || []).some((id) => have.has(id))) out.push({ ...k, kept: true });
}
const rows = out
  .sort((a, b) => a.atlasType.localeCompare(b.atlasType) || a.direction.localeCompare(b.direction))
  .map((d) => {
    if (d.kept) { const { kept, ...row } = d; return `  ${JSON.stringify(row)},`; }
    const row = {
      id: d.id, title: d.title, name: d.name, brand: d.brand ?? '', direction: d.direction, batch: d.batch,
      atlasType: d.atlasType, width: d.width, height: d.height, ...(d.sides ? { sides: d.sides } : {}), ...(d.pageNames ? { pageNames: d.pageNames } : {}),
    };
    return `  ${JSON.stringify(row)},`;
  });

fs.writeFileSync(OUT, [
  '// GENERATED by scripts/template-bank/catalogue.cjs from the Claude Design canvases',
  '// and the converter\'s fidelity report. Do not edit by hand: re-run the script.',
  '//',
  '// Every design is drawn for a fictional demo brand and marked DEMO BRAND on the',
  '// design itself. Bracketed words ([PRICE], [DATE]) are the owner\'s to fill in.',
  "import type { BankDesign } from './templateBank';",
  '',
  'export const BANK_DESIGNS: readonly BankDesign[] = [',
  ...rows,
  '];',
  '',
].join('\n'));
console.log(`wrote ${out.length} designs to ${path.relative(REPO, OUT)}; refused: ${refused.length ? refused.join(', ') : 'none'}`);
