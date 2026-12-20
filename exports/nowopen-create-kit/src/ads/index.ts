import { type MotionTemplate, type SizeVariant, SIZE, type TemplateField } from '../engine.ts';
import type { Box } from '../templates/videoKit.ts';
import { type Archetype, type Industry, INDUSTRIES, type LaunchArchetype } from './industries.ts';
import { LAUNCH_LAYOUTS, type Layout } from './layouts.ts';
import { SHOWCASE_LAYOUTS } from './showcase.ts';
import { SHOWCASE_COPY } from './showcaseCopy.ts';

/** Every layout, launch and showcase, by archetype. */
export const LAYOUTS: Record<Archetype, Layout> = { ...LAUNCH_LAYOUTS, ...SHOWCASE_LAYOUTS };

// Launch campaigns: ten layouts for every industry in industries.ts, and the
// product showcase: five layouts that put one product (or two, compared) at
// the centre. Each design is a motion template (animated, for social and
// digital screens); designs with a `print` entry are also, through src/print,
// a print design (posters, flyers, billboards, banners). The same layout draws
// both, so the printed piece and the animation match.

export interface ArchetypeDef {
  key: Archetype;
  slug: string;
  name: string;
  /** What it is for, used in every description. */
  purpose: string;
  sizes: SizeVariant[];
  durations: number[];
  duration: number;
  loop: boolean;
  posterTime: number;
  /** When a still (thumbnail or print) is taken, given the length d. */
  stillAt: (d: number) => number;
  deliverable: (ind: Industry) => string;
  alsoFits: (ind: Industry) => string[];
  keys: string[];
  media: 'product' | 'lifestyle' | 'range' | 'pair';
  /** Launch campaign or product showcase. */
  set: 'launch' | 'showcase';
  /** Field labels that differ from the shared ones for this layout. */
  labels?: Record<string, [string, number, string?]>;
  /** The printed counterpart, named as the catalogue's related static product. Motion only when absent. */
  print?: { kind: string; papers: PaperId[] | 'custom'; orientation: 'portrait' | 'landscape' | 'wide' | 'tall' };
}

export type PaperId = 'A5' | 'A4' | 'A3' | 'A2' | 'A1';

const POSTER = { durations: [6, 10, 15], duration: 10, loop: false, posterTime: 5, stillAt: () => 6 };
const OFFER = 'digital.digital-campaign-advertising.animated-promotional-offer';
const LAUNCH_AD = 'digital.digital-campaign-advertising.product-launch-advertisement';
const FINANCE: Industry['id'][] = ['bank', 'telecom', 'cars'];

export const ARCHETYPES: ArchetypeDef[] = [
  {
    key: 'launch', set: 'launch', slug: 'launch-poster', name: 'Launch Poster', ...POSTER,
    purpose: 'a launch poster: the product rises into a spotlight, then the name, tagline, launch date and call to action',
    sizes: [SIZE.portrait('social-feed-4x5'), SIZE.vertical('ig-story'), SIZE.square('social-feed-1x1')],
    deliverable: () => 'social.animated-flyers-and-posters.animated-product-launch-flyer',
    alsoFits: (ind) => [LAUNCH_AD, ...ind.alsoFits],
    keys: ['kicker', 'headline', 'tagline', 'date', 'cta', 'contact', 'legal'], media: 'product',
    print: { kind: 'Printed poster', papers: ['A4', 'A3', 'A2', 'A1'], orientation: 'portrait' },
  },
  {
    key: 'billboard', set: 'launch', slug: 'billboard', name: 'Billboard',
    purpose: 'a billboard: a few big words beside a big product, the headline giving way to a second line half way and coming back so the loop is seamless',
    sizes: [SIZE.landscape('dooh-landscape'), SIZE.vertical('dooh-portrait')],
    durations: [10, 15], duration: 10, loop: true, posterTime: 1, stillAt: () => 1,
    deliverable: () => 'outdoor.billboard-advertising.animated-billboard-product-advertisement',
    alsoFits: () => ['outdoor.billboard-advertising.animated-billboard-brand-awareness-campaign'],
    keys: ['headline', 'line2', 'cta', 'legal'], media: 'product',
    print: { kind: 'Printed billboard (static artwork)', papers: 'custom', orientation: 'wide' },
  },
  {
    key: 'offer', set: 'launch', slug: 'offer-flyer', name: 'Offer Flyer', ...POSTER,
    purpose: 'an offer flyer: a title and dates, then up to six items, each with its price, then the call to action',
    sizes: [SIZE.portrait('social-feed-4x5'), SIZE.vertical('whatsapp-status'), SIZE.square('social-feed-1x1')],
    deliverable: () => 'social.animated-flyers-and-posters.animated-promotional-poster',
    alsoFits: () => [OFFER],
    keys: ['title', 'items', 'valid', 'cta', 'contact', 'legal'], media: 'product',
    print: { kind: 'Printed flyer', papers: ['A5', 'A4'], orientation: 'portrait' },
  },
  {
    key: 'features', set: 'launch', slug: 'feature-poster', name: 'Feature Poster', ...POSTER,
    purpose: 'a feature poster: the product in the middle and four labelled call-outs drawn to it, with the price and call to action',
    sizes: [SIZE.portrait('social-feed-4x5'), SIZE.vertical('ig-reel'), SIZE.landscape('social-landscape-16x9')],
    deliverable: () => 'product.product-advertising.product-feature-animation',
    alsoFits: (ind) => ind.alsoFits,
    keys: ['headline', 'features', 'price', 'cta', 'legal'], media: 'product',
    print: { kind: 'Printed poster', papers: ['A4', 'A3', 'A2'], orientation: 'portrait' },
  },
  {
    key: 'teaser', set: 'launch', slug: 'teaser', name: 'Coming Soon Teaser', ...POSTER,
    purpose: 'a coming-soon teaser: the product in shadow with a band of light sweeping over it, the launch date filling in and a days-to-go count',
    sizes: [SIZE.vertical('ig-story'), SIZE.portrait('social-feed-4x5'), SIZE.square('social-feed-1x1')],
    deliverable: () => 'social.instagram.stories.countdown-story',
    alsoFits: () => [LAUNCH_AD],
    keys: ['kicker', 'headline', 'date', 'days', 'cta', 'contact'], media: 'product',
    print: { kind: 'Printed poster', papers: ['A3', 'A2', 'A1'], orientation: 'portrait' },
  },
  {
    key: 'lifestyle', set: 'launch', slug: 'lifestyle-ad', name: 'Lifestyle Ad', ...POSTER,
    purpose: 'a lifestyle ad: your photo full-bleed, the headline over a soft scrim and a pack shot on a card',
    sizes: [SIZE.portrait('social-feed-4x5'), SIZE.square('social-feed-1x1'), SIZE.vertical('social-story-9x16')],
    deliverable: () => 'digital.digital-campaign-advertising.animated-digital-campaign',
    alsoFits: (ind) => ind.alsoFits,
    keys: ['headline', 'sub', 'cta', 'contact', 'legal'], media: 'lifestyle',
    print: { kind: 'Printed poster', papers: ['A3', 'A2', 'A1'], orientation: 'portrait' },
  },
  {
    key: 'lineup', set: 'launch', slug: 'range-lineup', name: 'Range Line-up', ...POSTER,
    purpose: 'a range line-up: up to four variants (flavours, colours, plans, cards) drop onto a shelf, each with its name',
    sizes: [SIZE.square('social-feed-1x1'), SIZE.portrait('social-feed-4x5'), SIZE.landscape('social-landscape-16x9')],
    deliverable: () => LAUNCH_AD,
    alsoFits: (ind) => ind.alsoFits,
    keys: ['headline', 'sub', 'items', 'colors', 'cta', 'contact'], media: 'range',
    print: { kind: 'Printed poster', papers: ['A4', 'A3', 'A2'], orientation: 'landscape' },
  },
  {
    key: 'bignum', set: 'launch', slug: 'big-offer', name: 'Big Offer', ...POSTER,
    purpose: 'a big-figure offer: one figure (a discount, a rate, double data) counts up over a burst, with the terms always in view',
    sizes: [SIZE.portrait('social-feed-4x5'), SIZE.vertical('social-story-9x16'), SIZE.square('social-feed-1x1')],
    deliverable: (ind) => (FINANCE.includes(ind.id) ? OFFER : 'social.animated-flyers-and-posters.animated-sale-poster'),
    alsoFits: (ind) => (FINANCE.includes(ind.id) ? [] : [OFFER]),
    keys: ['kicker', 'figure', 'label', 'headline', 'terms', 'cta', 'contact'], media: 'product',
    print: { kind: 'Printed poster', papers: ['A4', 'A3', 'A2'], orientation: 'portrait' },
  },
  {
    key: 'event', set: 'launch', slug: 'launch-event', name: 'Launch Event Flyer', ...POSTER,
    purpose: 'an event flyer for a launch, opening, workshop or pop-up: a date tile, time and venue, what happens, and the RSVP',
    sizes: [SIZE.portrait('social-feed-4x5'), SIZE.vertical('ig-story'), SIZE.square('social-feed-1x1')],
    deliverable: () => 'social.animated-flyers-and-posters.animated-event-flyer',
    alsoFits: () => [],
    keys: ['kicker', 'headline', 'date', 'time', 'venue', 'details', 'cta', 'contact'], media: 'product',
    print: { kind: 'Printed flyer', papers: ['A5', 'A4'], orientation: 'portrait' },
  },
  {
    key: 'story', set: 'launch', slug: 'story-ad', name: 'Story Ad',
    purpose: 'a three-beat story ad: the problem, the product, then the offer and the button. The last frame keeps all three, so it also prints as a tall banner',
    sizes: [SIZE.vertical('social-story-9x16')],
    durations: [10, 15], duration: 10, loop: false, posterTime: 9.5, stillAt: (d) => d,
    deliverable: () => OFFER,
    alsoFits: () => [LAUNCH_AD],
    keys: ['beat1', 'beat2', 'beat3', 'cta', 'contact', 'legal'], media: 'product',
    print: { kind: 'Printed lamppost banner', papers: 'custom', orientation: 'tall' },
  },
];

const SHOWCASE = { set: 'showcase' as const, durations: [8, 12, 15], duration: 12, loop: false, posterTime: 7.5, stillAt: () => 7.5 };
const SHOWCASE_DEF = 'product.product-advertising.product-showcase';

ARCHETYPES.push(
  {
    key: 'spotlight', slug: 'spotlight', name: 'Product Spotlight', ...SHOWCASE,
    purpose: 'a product spotlight: the product rises and turns under a spotlight, three selling points pop in around it, then the price tag swings in beside the button',
    sizes: [SIZE.portrait('social-feed-4x5'), SIZE.vertical('ig-reel'), SIZE.landscape('social-landscape-16x9')],
    deliverable: () => SHOWCASE_DEF,
    alsoFits: (ind) => ['product.product-advertising.product-reveal', ...ind.alsoFits],
    keys: ['kicker', 'headline', 'specs', 'price', 'cta', 'contact', 'legal'], media: 'product',
    print: { kind: 'Printed poster', papers: ['A4', 'A3', 'A2'], orientation: 'portrait' },
  },
  {
    key: 'closeup', slug: 'closeup', name: 'Detail Close-up', ...SHOWCASE,
    purpose: 'a detail close-up: a magnifying lens moves over three parts of the product, each explained in turn, and numbered markers stay so the finished frame reads on its own',
    sizes: [SIZE.portrait('social-feed-4x5'), SIZE.square('social-feed-1x1'), SIZE.vertical('ig-story')],
    deliverable: () => 'product.e-commerce.product-detail-showcase',
    alsoFits: () => [SHOWCASE_DEF],
    keys: ['headline', 'details', 'price', 'cta', 'contact', 'legal'], media: 'product',
    labels: { details: ['Details (one per line: Part — what it does, up to 3; the lens visits them in order)', 240] },
  },
  {
    key: 'colours', slug: 'colours', name: 'Colours & Options', ...SHOWCASE,
    purpose: 'a colours-and-options reveal: the product switches through its colours, sizes or plans with a circular wipe from each swatch, and settles on the first',
    sizes: [SIZE.square('social-feed-1x1'), SIZE.portrait('social-feed-4x5'), SIZE.vertical('ig-story')],
    deliverable: () => 'product.e-commerce.new-arrival-announcement',
    alsoFits: () => ['product.e-commerce.product-image-slideshow', SHOWCASE_DEF],
    keys: ['headline', 'swatches', 'colors', 'price', 'cta', 'contact'], media: 'range',
  },
  {
    key: 'shopcard', slug: 'shop-card', name: 'Shop Card', ...SHOWCASE,
    purpose: 'a shop card: the product listing builds up (badge, name, price, options, delivery), the button is tapped and the cart count goes up',
    sizes: [SIZE.square('social-feed-1x1'), SIZE.portrait('social-feed-4x5'), SIZE.vertical('ig-story')],
    deliverable: () => 'product.e-commerce.product-listing-animation',
    alsoFits: () => ['product.e-commerce.product-discount-animation', 'product.e-commerce.online-store-promotion'],
    keys: ['badge', 'headline', 'rating', 'reviews', 'price', 'was', 'options', 'delivery', 'cta', 'contact', 'legal'], media: 'product',
    labels: { headline: ['Product name', 60] },
  },
  {
    key: 'compare', slug: 'compare', name: 'Side-by-side Compare', ...SHOWCASE,
    purpose: 'a side-by-side comparison of two products or plans: both rise in, then a table fills row by row, with both prices and one button',
    sizes: [SIZE.portrait('social-feed-4x5'), SIZE.vertical('ig-reel'), SIZE.landscape('social-landscape-16x9')],
    deliverable: () => 'product.product-advertising.product-comparison',
    alsoFits: () => [SHOWCASE_DEF],
    keys: ['title', 'nameA', 'nameB', 'rows', 'priceA', 'priceB', 'cta', 'contact', 'legal'], media: 'pair',
    labels: { title: ['Title', 50] },
    print: { kind: 'Printed poster', papers: ['A4', 'A3', 'A2'], orientation: 'portrait' },
  },
);

const LABEL: Record<string, [string, number, string?]> = {
  kicker: ['Kicker (small line above the headline)', 40],
  headline: ['Headline', 60],
  tagline: ['Tagline', 70],
  date: ['Date', 40],
  cta: ['Call to action', 30],
  contact: ['Website, phone or social handle', 50],
  legal: ['Small print', 160, 'Keep required statements here (terms, licence numbers, allergens). It stays on the design in a readable size.'],
  line2: ['Second line (replaces the headline half way)', 60],
  title: ['Title', 40],
  items: ['Items (one per line: Name — price — note, up to 6)', 360, 'Show the full price a customer pays.'],
  valid: ['When the offer is valid', 50],
  features: ['Features (one per line: Title — detail, up to 4)', 280],
  price: ['Price', 40, 'The full price a customer pays.'],
  days: ['Days to go (a number or short text)', 20],
  sub: ['Supporting line', 90],
  figure: ['Big figure', 10],
  label: ['Word under the figure', 14],
  terms: ['Terms (always shown)', 200, 'Who qualifies, when it ends and any conditions. Required for any offer.'],
  time: ['Time', 30],
  venue: ['Venue', 70],
  details: ['What happens (one per line, up to 4)', 200],
  beat1: ['Beat 1: the hook', 50],
  beat2: ['Beat 2: the product', 60],
  beat3: ['Beat 3: the offer', 40],
  colors: ['Product colours (optional: up to 4 hex codes, e.g. #FFC21A, #C2185B)', 60],
  specs: ['Selling points (one per line, up to 3)', 120],
  swatches: ['Colours, sizes or plans (one per line: Name — note, up to 4)', 200],
  rating: ['Star rating (optional, e.g. 4.6)', 4, 'Only a real average from real reviews. Leave empty to hide the stars.'],
  reviews: ['Number of reviews (optional)', 10, 'Only the real number of reviews behind the rating.'],
  was: ['Was price (optional)', 30, 'Only a price you really charged before. Leave empty if there is no discount.'],
  badge: ['Badge (e.g. NEW, -15%)', 16],
  options: ['Options (one per line, up to 4; the first is shown selected)', 120],
  delivery: ['Delivery or availability line', 60],
  nameA: ['First product', 24],
  nameB: ['Second product', 24],
  rows: ['Comparison rows (one per line: What — first — second, up to 4)', 320],
  priceA: ['First price', 30, 'The full price a customer pays.'],
  priceB: ['Second price', 30, 'The full price a customer pays.'],
};

const LONG = new Set(['items', 'features', 'details', 'specs', 'swatches', 'options', 'rows']);

const REGULATED: Industry['id'][] = ['bank', 'telecom', 'cars', 'pharmacy', 'airline', 'hospital', 'insurance', 'realestate', 'jewellery', 'appliances'];
/** Extra help on the small print for industries with advertising rules. */
const REG_HELP: Partial<Record<Industry['id'], string>> = {
  pharmacy: 'Do not advertise prescription-only medicines. Adverts for medicines and health products may need approval from your medicines regulator; add your premises or registration details where required.',
  airline: 'Show the full fare including taxes and charges, the route and the main conditions (bags, dates, seats available).',
  hospital: 'Do not promise outcomes or cures. Add your facility registration details where required, and use patient stories or photos only with written consent.',
  insurance: 'Add your licence statement. Show real quotes, or mark prices as examples, and name the main exclusions.',
  jewellery: 'State the metal and purity (for example 18-carat gold) and stone details only as hallmarked or certified. Show the full price; gold-rate prices must say when the rate was set.',
  appliances: 'State energy ratings, capacities and warranty terms exactly as the manufacturer gives them. Instalment plans need the full price, the number of payments and any fees.',
  realestate: 'Mark drawings as an artist’s impression. Show the real price and payment plan, the title or approval status, and “subject to contract”.',
};

function fieldsFor(a: ArchetypeDef, ind: Industry): TemplateField[] {
  const media: TemplateField[] =
    a.media === 'lifestyle'
      ? [
          { key: 'photo', label: 'Lifestyle photo (fills the frame)', type: 'image' },
          { key: 'pack', label: 'Product photo for the card (optional; replaces the drawing)', type: 'image' },
        ]
      : a.media === 'range'
        ? [1, 2, 3, 4].map((i) => ({ key: `photo${i}`, label: `${a.set === 'showcase' ? `Option ${i}` : `Product ${i}`} photo (optional; replaces the drawing)`, type: 'image' as const }))
        : a.media === 'pair'
          ? [
              { key: 'photo1', label: 'First product photo (optional; replaces the drawing)', type: 'image' },
              { key: 'photo2', label: 'Second product photo (optional; replaces the drawing)', type: 'image' },
            ]
          : [{ key: 'photo', label: 'Product photo (optional; replaces the drawing)', type: 'image' }];
  const copy = a.set === 'launch' ? ind.copy[a.key as LaunchArchetype] : SHOWCASE_COPY[ind.id][a.key as keyof (typeof SHOWCASE_COPY)['drinks']];
  const text: TemplateField[] = a.keys.map((k) => {
    const [label, maxLength, help0] = a.labels?.[k] ?? LABEL[k];
    const longtext = LONG.has(k);
    let help = help0;
    if ((k === 'legal' || k === 'terms') && REGULATED.includes(ind.id)) help = `${help0 ?? ''} Use your own published rates, prices and terms, and your licence statement where the law asks for it. ${REG_HELP[ind.id] ?? ''}`.trim();
    if (k === 'figure') help = 'Short: a discount (30%), a rate (12%), a multiplier (2×) or a price. Back it up in the terms.';
    return { key: k, label, type: longtext ? 'longtext' : 'text', default: copy[k] ?? '', maxLength, ...(help ? { help } : {}) };
  });
  return [
    ...media,
    { key: 'logo', label: 'Logo (optional)', type: 'image' },
    { key: 'brand', label: 'Brand name', type: 'text', default: ind.brand, maxLength: 30 },
    ...text,
    { key: 'accent', label: 'Accent colour', type: 'color', default: ind.accent },
    { key: 'background', label: 'Background', type: 'color', default: ind.bg },
  ];
}

/** Content area for the animated sizes: story sizes keep clear of app UI. */
function motionArea(a: ArchetypeDef, shape: string, w: number, h: number): Box {
  // Stories: keep clear of the progress bar and profile name at the top and
  // the reply bar at the bottom.
  if (shape === 'vertical' && a.key !== 'billboard') return { x: 70, y: 210, w: w - 140, h: h - 210 - 300 };
  const m = Math.round(Math.min(w, h) * 0.065);
  return { x: m, y: m, w: w - 2 * m, h: h - 2 * m };
}

const ART_NOUN: Record<Industry['art'], string> = {
  can: 'can',
  phone: 'phone',
  sneaker: 'running shoe',
  bag: 'grocery bag',
  card: 'bank card',
  sim: 'SIM card',
  burger: 'burger',
  lipstick: 'lipstick',
  car: 'car',
  handbag: 'tote bag',
  bottle: 'vitamin bottle',
  tv: 'TV',
  plane: 'plane',
  hospital: 'hospital',
  shield: 'shield',
  tower: 'apartment tower',
  ring: 'ring',
  sofa: 'sofa',
  washer: 'washing machine',
};

export interface AdDesign {
  id: string;
  industry: Industry;
  archetype: ArchetypeDef;
}

export const AD_DESIGNS: AdDesign[] = INDUSTRIES.flatMap((industry) => ARCHETYPES.map((archetype) => ({ id: `${industry.id}-${archetype.slug}`, industry, archetype })));

export function adTemplate({ id, industry: ind, archetype: a }: AdDesign): MotionTemplate {
  const sizes = a.sizes;
  const fields = fieldsFor(a, ind);
  const sizeNames = sizes.map((z) => z.label.replace(/ \d+:\d+$/, '').toLowerCase()).join(', ');
  const media =
    a.media === 'lifestyle'
      ? 'Add your own lifestyle photo, and a product photo for the card.'
      : a.media === 'range'
        ? `Add a photo for each ${a.set === 'showcase' ? 'option' : 'product'}, or keep the drawn ${ART_NOUN[ind.art]}s in your colours.`
        : a.media === 'pair'
          ? `Add a photo of each product, or keep the drawn ${ART_NOUN[ind.art]}s.`
          : `Add your own product photo, or keep the drawn ${ART_NOUN[ind.art]}.`;
  const lengths = `Choose ${a.durations.slice(0, -1).join(', ')}${a.durations.length > 1 ? ' or ' : ''}${a.durations[a.durations.length - 1]} seconds${a.loop ? '; it loops' : ''}.`;
  return {
    id,
    name: `${ind.short} ${a.name}`,
    description: `For ${ind.label.toLowerCase()}: ${a.purpose}. ${media} The brand and words are placeholders to replace with your own. Sizes: ${sizeNames}. ${lengths}${a.print ? ' A matching print version is in Print designs.' : ''}`,
    deliverableId: a.deliverable(ind),
    alsoFits: [...new Set(a.alsoFits(ind))].filter((x) => x !== a.deliverable(ind)),
    specId: sizes[0].specId,
    width: sizes[0].width,
    height: sizes[0].height,
    sizes,
    fps: 30,
    duration: a.duration,
    durations: a.durations,
    loop: a.loop,
    posterTime: a.posterTime,
    fields,
    render({ ctx, w, h, t, d, shape, v, img }) {
      LAYOUTS[a.key]({ ctx, w, h, t, d, v, img, ind, S: motionArea(a, shape, w, h) });
    },
  };
}

export const AD_TEMPLATES: MotionTemplate[] = AD_DESIGNS.map(adTemplate);

/** Kit and gallery grouping: "Launch campaigns: Drinks & beverages". */
export const AD_GROUPS = INDUSTRIES.map((ind) => ({ industry: ind, ids: AD_DESIGNS.filter((x) => x.industry.id === ind.id && x.archetype.set === 'launch').map((x) => x.id) }));

/** Kit and gallery grouping: "Product showcase: Product Spotlight", every industry. */
export const SHOWCASE_GROUPS = ARCHETYPES.filter((a) => a.set === 'showcase').map((a) => ({ archetype: a, ids: AD_DESIGNS.filter((x) => x.archetype.key === a.key).map((x) => x.id) }));

