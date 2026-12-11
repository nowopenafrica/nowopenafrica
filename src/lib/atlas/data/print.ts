import { A0, A1, A2, A3, A4, A5, A6, cat, custom, DL, fam, iso, LETTER, lf, pr, px, sub, t } from '../build';

const OUTDOOR_NOTES = [
  'Seven words or fewer: a driver has about three seconds.',
  'Logo and brand colour readable from the full viewing distance; text height roughly 2.5 cm per metre of distance as a starting rule.',
  'Work at a scale (e.g. 1:10) at 100–150 dpi of the scaled size; the media owner’s spec sheet decides the final file.',
  'Plan for sun fade, rain and night: high contrast, no thin type, no fine detail near the edges.',
];
const FLEX_PRODUCTION = { methods: ['Large-format solvent/eco-solvent print'], materials: ['Frontlit flex', 'Backlit flex', 'Mesh', 'Self-adhesive vinyl', 'PVC'], finishes: ['Hemmed edges', 'Eyelets', 'Pole pockets'] };

export const PRINT = fam('B', 'print', 'Print design & production', 'Print',
  'Artwork for things that are printed: banners, billboards, flyers, posters, stationery, invitations and publications.',
  { medium: 'print', modes: ['template', 'design-editor', 'custom', 'production'], pricing: ['free-template', 'noc-template', 'fixed-package', 'quote'], packs: ['brand-basics', 'message', 'style', 'format', 'print', 'timing'], deliverables: ['Print-ready PDF (CMYK, bleed, crop marks)', 'PNG preview'], services: ['design-studio', 'print-production'], complexity: 1, days: [1, 3],
    notes: ['Design deliverable and printing are separate: the artwork can be bought without the print run.', 'CMYK, 300 dpi at final size, 3 mm bleed, text 4 mm inside the trim unless the printer says otherwise.'] },
  [
    cat('banners-flags', 'Banners, stands & flags', 'Portable and event banners for receptions, exhibitions, churches, shops and events.',
      { medium: 'large-format', packs: ['brand-basics', 'message', 'style', 'format', 'print', 'timing'], production: FLEX_PRODUCTION, services: ['print-production', 'design-studio'], notes: ['Logo and headline in the top two-thirds: the bottom of a stand is at ankle height and often hidden.'] },
      [
        sub('portable-displays', 'Portable display stands', [
          t('roll-up-banner', 'Roll-up banner', 'A pull-up banner on a retractable stand, about 2 m tall, for receptions, events and exhibitions.', {
            aka: ['pull up banner', 'rollup banner', 'roll up stand', 'pull-up stand', 'standing banner', 'retractable banner'], uses: ['Receptions', 'Conferences', 'Exhibitions', 'Church foyers', 'Product launches'], ind: ['corporate', 'religious', 'education', 'events', 'finance'],
            ex: ['roll up banner for our event', 'pull-up banner for the conference', 'standing banner for my shop entrance'],
            specs: [pr('rollup-850', '850 × 2000 mm', 850, 2000, 'mm', { dpi: 150, designFormat: 'rollup' }), pr('rollup-1000', '1000 × 2000 mm', 1000, 2000, 'mm', { dpi: 150 }), pr('rollup-1200', '1200 × 2000 mm', 1200, 2000, 'mm', { dpi: 150 })],
            notes: ['About 100 mm at the bottom goes into the cassette: nothing important there.'], legacy: { catalogueSubcategory: 'roll-up', createCategory: 'outdoor' }, rel: ['x-banner', 'pop-up-display', 'exhibition-stand'],
          }),
          t('x-banner', 'X-banner', 'A light banner held on an X-shaped frame; cheaper than a roll-up, for short use.', {
            aka: ['x stand banner', 'x-frame banner'], uses: ['Short events', 'Shop promotions'], ex: ['x banner for a promo'], specs: [pr('x-600', '600 × 1600 mm', 600, 1600, 'mm', { dpi: 150 }), pr('x-800', '800 × 1800 mm', 800, 1800, 'mm', { dpi: 150 })], rel: ['roll-up-banner'],
          }),
          t('pop-up-display', 'Pop-up display wall', 'A curved or straight fabric backwall on a folding frame for stands and press areas.', {
            aka: ['pop up stand', 'popup banner', 'fabric backwall', 'tension fabric display'], uses: ['Exhibition stands', 'Press walls'], ind: ['corporate', 'events'], ex: ['pop up display for an exhibition'],
            specs: [custom('popup-frame', 'Frame-specific graphic', { note: 'Each frame maker publishes its own template; use theirs.' })], complexity: 2, rel: ['exhibition-stand', 'step-and-repeat-banner'],
          }),
        ]),
        sub('flags', 'Flags', [
          t('feather-flag', 'Feather and teardrop flags', 'Tall fabric flags on a flexible pole for forecourts, events and roadside promotions.', {
            aka: ['teardrop flag', 'feather banner', 'beach flag', 'sail flag', 'blade flag'], uses: ['Shop forecourts', 'Events', 'Activations'], ind: ['retail', 'automotive', 'events', 'finance'], ex: ['teardrop flags for our activation', 'feather flags outside my shop'],
            specs: [custom('flag-template', 'Maker’s flag template', { note: 'Shapes and sizes differ by maker (small ~2 m to large ~5 m).', colour: 'CMYK' })], medium: 'textile', notes: ['Print reads in mirror on the back: avoid text-heavy designs.', 'Vertical layout, logo near the top.'], vars: ['Feather', 'Teardrop', 'Rectangle'], rel: ['roll-up-banner', 'street-activation-kit'],
          }),
          t('bunting-flags', 'Bunting and table flags', 'Strings of small flags and desk flags for branded spaces and events.', {
            aka: ['bunting', 'desk flag', 'table flag'], ex: ['branded bunting for our opening'], specs: [custom('bunting', 'Supplier template')], medium: 'textile',
          }),
        ]),
        sub('event-banners', 'Event backdrops', [
          t('step-and-repeat-banner', 'Step-and-repeat banner', 'A press and photo backdrop with repeated logos, for red carpets and media walls.', {
            aka: ['press wall', 'media wall', 'red carpet backdrop', 'logo wall', 'photo backdrop'], uses: ['Red carpets', 'Launches', 'Award nights', 'Weddings'], ind: ['events', 'entertainment', 'corporate'], ex: ['red carpet backdrop with our logos', 'press wall for the launch', 'photo backdrop for my wedding'],
            specs: [lf('sr-3x24', '3 × 2.4 m', 3000, 2400, 'mm', { status: 'industry-common' }), lf('sr-8x8', '8 × 8 ft', 8, 8, 'ft', { market: 'US', status: 'industry-common' })],
            notes: ['Logos repeated diagonally and small enough that two or three appear in any head-and-shoulders photo.', 'Matte material: gloss flashes in photographs.'], rel: ['event-backdrop', 'photo-booth-backdrop'],
          }),
          t('event-backdrop', 'Event backdrop banner', 'The large banner behind a stage, high table or podium that names the event.', {
            aka: ['stage backdrop', 'event banner', 'backdrop', 'high table banner', 'podium backdrop', 'church banner'], uses: ['Conferences', 'Church programmes', 'Weddings', 'Award nights', 'Graduations'], ind: ['events', 'religious', 'education', 'corporate', 'public-sector'],
            ex: ['backdrop banner for our programme', 'banner behind the stage', 'stage backdrop for church convention', 'banner for the high table'],
            specs: [lf('backdrop-4x2', '4 × 2 m', 4000, 2000, 'mm', { designFormat: 'backdrop', status: 'industry-common' }), lf('backdrop-6x3', '6 × 3 m', 6000, 3000, 'mm', { status: 'industry-common' }), lf('backdrop-site', 'Measured stage size', 0, 0, 'mm', { status: 'supplier', note: 'Measure the stage; LED-screen stages use the screen’s pixel map instead.' })],
            packs: ['brand-basics', 'event', 'style', 'format', 'print', 'timing'], notes: ['Keep the middle third clear at speaker head height: that is where the lectern and people stand.'], legacy: { catalogueSubcategory: 'banner', createCategory: 'events' }, rel: ['stage-branding', 'step-and-repeat-banner', 'led-stage-screen-content'],
          }),
        ]),
        sub('fabric-banners', 'Hanging and outdoor banners', [
          t('flex-banner', 'Flex banner', 'A printed flex banner with eyelets for fences, walls and building fronts; the workhorse of outdoor print in Nigeria.', {
            aka: ['flex', 'outdoor banner', 'vinyl banner', 'pvc banner', 'mesh banner', 'hanging banner', 'fence banner', 'shop banner'], uses: ['Shop openings', 'Church and event announcements', 'Construction hoardings', 'Political rallies'], ind: ['retail', 'religious', 'events', 'public-sector', 'real-estate'],
            ex: ['flex banner for my shop opening', 'banner to hang on our fence', 'outdoor banner for church crusade'],
            specs: [lf('flex-6x3ft', '6 × 3 ft', 6, 3, 'ft', { market: 'NG' }), lf('flex-10x4ft', '10 × 4 ft', 10, 4, 'ft', { market: 'NG' }), lf('flex-custom', 'Custom size', 0, 0, 'ft', { status: 'supplier' })],
            vars: [{ slug: 'frontlit', name: 'Frontlit flex' }, { slug: 'backlit', name: 'Backlit flex', note: 'Lit from behind; colours need more density.' }, { slug: 'mesh', name: 'Mesh', note: 'For windy sites and scaffolding.' }, { slug: 'vinyl-pvc', name: 'Vinyl / PVC' }],
            notes: OUTDOOR_NOTES.slice(0, 2), packs: ['brand-basics', 'message', 'style', 'outdoor', 'timing'], legacy: { catalogueSubcategory: 'banner', createCategory: 'outdoor' }, rel: ['event-backdrop', 'construction-hoarding', 'shopfront-sign'],
          }),
          t('directional-banner', 'Directional banner', 'Banners with arrows and venue names that guide people to an event or shop.', {
            aka: ['direction banner', 'this way banner', 'venue direction sign'], uses: ['Weddings', 'Conferences', 'New shops off main roads'], ind: ['events', 'religious', 'retail'], ex: ['banners to direct guests to the venue'],
            specs: [lf('dir-6x2ft', '6 × 2 ft', 6, 2, 'ft', { market: 'NG' })], notes: ['One arrow, one destination, readable from a moving car.'], rel: ['wayfinding-signage', 'flex-banner'],
          }),
          t('construction-hoarding', 'Construction hoarding graphics', 'Printed panels wrapping a building site, announcing the development.', {
            aka: ['site hoarding', 'hoarding panel', 'construction site banner'], uses: ['Estate and building sites'], ind: ['real-estate', 'public-sector'], ex: ['branding for our construction site fence'],
            specs: [custom('hoarding', 'Measured hoarding run')], medium: 'large-format', complexity: 2, rel: ['property-for-sale-sign', 'estate-launch-campaign'],
          }),
        ]),
      ]),

    cat('outdoor-advertising', 'Outdoor advertising (OOH)', 'Artwork for billboards, unipoles, gantries, walls, street furniture and lampposts.',
      { medium: 'large-format', packs: ['brand-basics', 'message', 'style', 'outdoor', 'timing'], required: ['site_dimensions'], notes: OUTDOOR_NOTES, production: { ...FLEX_PRODUCTION, installation: 'Installed by the media owner or their contractor; artwork deadlines come from them.' }, services: ['print-production', 'design-studio', 'marketing-campaigns'], complexity: 2, days: [2, 5], pricing: ['fixed-package', 'quote'], modes: ['template', 'design-editor', 'custom', 'production'] },
      [
        sub('billboards', 'Billboards', [
          t('static-billboard', 'Static billboard artwork', 'Print artwork for a roadside billboard face.', {
            aka: ['billboard', 'billboard design', 'roadside billboard', 'bill board', 'hoarding ad', '48 sheet', '96 sheet', 'outdoor advert'], uses: ['Roadside brand awareness', 'Product launches', 'Estate and political campaigns'], ind: ['real-estate', 'finance', 'manufacturing', 'technology', 'public-sector', 'religious'],
            ex: ['I need an advert for a billboard', 'billboard design for our launch', 'artwork for a roadside billboard in Lagos'],
            specs: [
              lf('ng-40x20', 'Lagos common 40 × 20 ft', 40, 20, 'ft', { market: 'NG', note: 'Common Nigerian size; faces vary by media owner.' }),
              lf('ng-20x10', '20 × 10 ft', 20, 10, 'ft', { market: 'NG' }),
              lf('ng-30x10', '30 × 10 ft', 30, 10, 'ft', { market: 'NG', designFormat: 'billboard' }),
              lf('uk-48-sheet', 'UK 48-sheet 6096 × 3048 mm', 6096, 3048, 'mm', { market: 'GB', status: 'industry-common', designFormat: 'board-48-sheet' }),
              lf('uk-96-sheet', 'UK 96-sheet 12192 × 3048 mm', 12192, 3048, 'mm', { market: 'GB', status: 'industry-common' }),
              lf('us-bulletin', 'US bulletin 14 × 48 ft', 48, 14, 'ft', { market: 'US', status: 'industry-common' }),
              lf('site-spec', 'Media owner’s spec', 0, 0, 'ft', { status: 'supplier' }),
            ],
            vars: ['Frontlit', 'Backlit', 'Portrait'], legacy: { catalogueSubcategory: ['billboard', 'billboard-48-sheet'], createCategory: 'outdoor' }, rel: ['unipole-billboard', 'digital-billboard-artwork', 'outdoor-campaign'],
          }),
          t('unipole-billboard', 'Unipole billboard artwork', 'Artwork for a large single-pole billboard, usually double-faced and seen from highways.', {
            aka: ['unipole', 'uni-pole', 'mega board', 'highway billboard'], uses: ['Highway awareness'], ind: ['finance', 'manufacturing', 'technology', 'real-estate'], ex: ['design for a unipole on the expressway'],
            specs: [lf('unipole-40x20', '40 × 20 ft face', 40, 20, 'ft', { market: 'NG' }), lf('unipole-spec', 'Media owner’s spec', 0, 0, 'ft', { status: 'supplier' })], notes: ['Viewed at speed from 100 m+: three to five words and a huge brand mark.'], vars: ['Single face', 'Double face (V or back-to-back)'], rel: ['static-billboard'],
          }),
          t('gantry-billboard', 'Bridge and gantry billboard artwork', 'Long, shallow artwork for panels on pedestrian bridges and road gantries.', {
            aka: ['bridge billboard', 'gantry', 'bridge panel', 'overhead bridge ad'], ind: ['finance', 'technology', 'manufacturing'], ex: ['artwork for a bridge panel'], specs: [lf('gantry-spec', 'Media owner’s spec (very wide format)', 0, 0, 'ft', { status: 'supplier' })], notes: ['Extreme wide ratio: one line of type and the logo at one end.'], rel: ['static-billboard'],
          }),
          t('rooftop-billboard', 'Rooftop billboard artwork', 'Artwork for a billboard mounted on a building roof.', { aka: ['rooftop', 'roof top board'], ex: ['billboard on a roof'], specs: [lf('rooftop-spec', 'Media owner’s spec', 0, 0, 'ft', { status: 'supplier' })], rel: ['static-billboard'] }),
          t('digital-billboard-artwork', 'Digital billboard (LED) artwork', 'Static or rotating artwork for an LED billboard, delivered in the screen’s exact pixel size.', {
            aka: ['led billboard', 'digital billboard', 'led screen advert', 'dooh', 'screen billboard'], uses: ['Rotating LED slots'], ind: ['finance', 'technology', 'retail', 'entertainment'], medium: 'screen',
            ex: ['artwork for an LED billboard', 'design for digital billboard in Lekki'],
            specs: [px('led-spec', 'Screen’s pixel map (from the operator)', 0, 0, { status: 'supplier', confirmWithSupplier: true, note: 'LED faces have odd pixel sizes; never guess.' }), px('led-example', 'Example 1600 × 600', 1600, 600, { status: 'market-common', confirmWithSupplier: true, designFormat: 'led' })],
            notes: ['Slots are 6–15 s and loop: the ad must work without motion and without the first second.', 'Very bright screens: avoid pure white fields.'], legacy: { catalogueSubcategory: 'billboard' }, rel: ['digital-billboard-animation', 'static-billboard'],
          }),
        ]),
        sub('walls-buildings', 'Walls and buildings', [
          t('wallscape', 'Wallscape advertising', 'Artwork painted or printed on the side of a building.', { aka: ['wall ad', 'wall painting ad', 'building side ad', 'wall branding'], ind: ['manufacturing', 'retail', 'finance'], ex: ['advert painted on a wall'], specs: [custom('wall-measured', 'Measured wall')], vars: ['Printed vinyl', 'Hand-painted'], rel: ['building-wrap', 'mural-design'] }),
          t('building-wrap', 'Building wrap advertising', 'A mesh wrap covering a building façade, often during construction.', { aka: ['building wrap', 'facade wrap', 'scaffold wrap'], ex: ['wrap our building with a banner'], specs: [custom('facade', 'Measured façade (mesh)')], complexity: 3, rel: ['wallscape'] }),
        ]),
        sub('street-furniture', 'Street furniture and transit', [
          t('bus-shelter-panel', 'Bus shelter advert', 'Backlit poster artwork for bus shelters and similar six-sheet street panels.', {
            aka: ['bus stop advert', 'six sheet', '6-sheet', 'adshel', 'transit shelter', 'street panel', 'mupi'], ind: ['finance', 'retail', 'technology'], ex: ['advert for bus stops', 'six sheet poster'],
            specs: [lf('six-sheet', 'Six-sheet 1200 × 1800 mm (visible 1160 × 1710)', 1200, 1800, 'mm', { status: 'industry-common', note: 'Frame covers the edge; confirm the visible area.' })], notes: ['Seen at walking distance: can carry more detail than a billboard.'], rel: ['static-billboard', 'bus-branding'],
          }),
          t('roadside-panel', 'Roadside advertising panel', 'Small to mid-size roadside signs and panels (e.g. 4 × 6 ft boards).', { aka: ['roadside sign', 'street board', 'road sign advert'], ex: ['small roadside boards for my business'], specs: [lf('roadside-6x4', '6 × 4 ft', 6, 4, 'ft', { market: 'NG' })], rel: ['property-for-sale-sign', 'directional-banner'] }),
        ]),
        sub('lamppost-street', 'Lamppost and street advertising', [
          t('lamppost-banner', 'Lamppost banner', 'Vertical banners hung on street lamp poles along a road, usually in long runs.', {
            aka: ['lamp post banner', 'lamppost advert', 'streetlight banner', 'pole banner', 'street pole banner', 'light pole banner', 'lamppost flag'], uses: ['Urban brand awareness', 'Events and festivals', 'Political and public campaigns', 'Estate launches'], ind: ['finance', 'public-sector', 'events', 'religious', 'real-estate', 'manufacturing'],
            ex: ['I want to advertise my business on streetlight poles', 'banners for the lamp posts on the road', 'lamppost advert for our festival'],
            specs: [lf('lamppost-example', 'Example 60 × 180 cm per side', 60, 180, 'cm', { market: 'NG', designFormat: 'street', note: 'Councils and concessionaires set sizes; confirm before artwork.' }), lf('lamppost-spec', 'Concessionaire’s spec', 0, 0, 'cm', { status: 'supplier' })],
            vars: [{ slug: 'single-sided', name: 'Single-sided' }, { slug: 'double-sided', name: 'Double-sided (pair on one pole)', note: 'Usually two banners facing opposite traffic.' }],
            notes: ['A tall narrow format seen from passing cars: logo top, one short line, nothing at the bottom edge.', 'Sold in runs: one design repeated, or a sequence that reads along the road.'], legacy: { catalogueSubcategory: 'banner', createCategory: 'outdoor' }, rel: ['static-billboard', 'outdoor-campaign', 'municipal-panel'],
          }),
          t('municipal-panel', 'Municipal and street promotional panel', 'Council-permitted street panels, kiosks and directional ad signs.', { aka: ['street panel', 'kiosk ad', 'council ad panel'], ex: ['ad panel on the street'], specs: [lf('municipal-spec', 'Council spec', 0, 0, 'mm', { status: 'supplier' })], rel: ['lamppost-banner'] }),
        ]),
      ]),

    cat('press-advertising', 'Press advertising', 'Adverts for newspapers and magazines.',
      { packs: ['brand-basics', 'message', 'style', 'timing'], notes: ['The publication sets the size in columns and centimetres and its own colour rules; always ask for its rate card and specs.'], complexity: 1 },
      [
        sub('press-ads', 'Newspaper and magazine adverts', [
          t('newspaper-advert', 'Newspaper advert', 'A display advert or notice for a newspaper page.', {
            aka: ['press ad', 'newspaper ad', 'full page ad', 'half page advert', 'congratulatory message ad', 'obituary advert', 'public notice'], uses: ['Announcements', 'Congratulatory and condolence messages', 'Recruitment', 'Public notices'], ind: ['corporate', 'public-sector', 'finance', 'religious'],
            ex: ['full page advert in the newspaper', 'congratulatory message for the paper', 'advert in Punch or Guardian'],
            specs: [custom('paper-spec', 'Publication’s size (columns × cm)', { unit: 'mm', colour: 'CMYK', dpi: 200, note: 'Newsprint spreads ink: avoid fine reversed text.' })], vars: ['Full page', 'Half page', 'Quarter page', 'Strip', 'Congratulatory', 'Condolence', 'Public notice'], rel: ['magazine-advert', 'advertorial'],
          }),
          t('magazine-advert', 'Magazine advert', 'A full or partial page advert for a printed magazine.', { aka: ['magazine ad', 'inflight magazine ad'], ex: ['full page in a magazine'], specs: [A4, custom('mag-spec', 'Publication’s trim and bleed')], rel: ['newspaper-advert'] }),
          t('advertorial', 'Advertorial layout', 'Paid editorial-style content laid out to the publication’s style and marked as advertising.', { aka: ['sponsored article layout', 'paid feature'], ex: ['layout for a paid feature in the newspaper'], specs: [custom('advertorial', 'Publication’s page')], complexity: 2, rel: ['native-ad-graphic'] }),
        ]),
      ]),

    cat('flyers-leaflets', 'Flyers & leaflets', 'Single-sheet promotional print for handing out, posting and pinning.',
      { packs: ['brand-basics', 'contact', 'message', 'style', 'format', 'print', 'timing'], notes: ['Headline, offer, proof, action: in that order, readable at arm’s length in two seconds.'] },
      [
        sub('flyers', 'Flyers', [
          t('promotional-flyer', 'Promotional flyer', 'A one-page flyer promoting a business, product, service or offer.', {
            aka: ['flyer', 'flier', 'leaflet', 'handbill', 'promo flyer', 'business flyer', 'advert flyer', 'sales flyer'], uses: ['Offers', 'Product and service promotion', 'Openings', 'Recruitment', 'Real estate listings'], ind: ['retail', 'hospitality', 'real-estate', 'beauty', 'education', 'healthcare', 'public-sector'],
            ex: ['I need a flyer for my business', 'design a flyer for our promo', 'restaurant opening flyer', 'flyer to advertise my salon'],
            specs: [A5, A4, DL, A6, LETTER], vars: ['Offer / sale', 'Product launch', 'Service', 'Opening', 'Recruitment', 'Property listing', 'Political campaign', 'Double-sided'],
            legacy: { catalogueSubcategory: ['flyer', 'offer-flyer'], createCategory: 'print' }, rel: ['event-flyer', 'whatsapp-flyer', 'instagram-post', 'promotional-poster'],
          }),
          t('event-flyer', 'Event flyer', 'A flyer announcing an event with date, time, venue and guests.', {
            aka: ['event flier', 'programme flyer', 'party flyer', 'church flyer', 'concert flyer', 'conference flyer'], uses: ['Concerts', 'Church services and crusades', 'Conferences', 'Parties', 'Festivals'], ind: ['events', 'religious', 'entertainment', 'education'],
            ex: ['flyer for our church programme', 'event flyer for a concert', 'flyer for my birthday party'],
            specs: [A5, A4, px('event-social', 'Social version 1080 × 1350', 1080, 1350, { colour: 'RGB', formats: ['PNG', 'JPG'] })], packs: ['brand-basics', 'event', 'message', 'style', 'format', 'print', 'timing'],
            vars: ['Luxury', 'Corporate', 'Music concert', 'Church conference', 'Minimal', 'Festival', 'Product launch'], legacy: { createCategory: 'events' }, rel: ['event-poster', 'facebook-event-cover', 'event-campaign'],
          }),
          t('handbill', 'Handbill', 'A small, low-cost flyer (often A6 or A5 on light paper) printed in thousands for street distribution.', { aka: ['hand bill', 'small flyer', 'street flyer'], uses: ['Street and market distribution', 'Political and religious outreach'], ind: ['public-sector', 'religious', 'retail'], ex: ['handbills to share on the street'], specs: [A6, A5], notes: ['Printed cheaply, often one colour: design must survive in black only.'], rel: ['promotional-flyer'] }),
        ]),
        sub('folded', 'Folded leaflets', [
          t('tri-fold-brochure', 'Tri-fold brochure', 'An A4 sheet folded twice into six panels.', { aka: ['trifold', 'tri fold leaflet', '3 fold brochure', 'z-fold'], uses: ['Services overviews', 'Clinic and school information'], ind: ['healthcare', 'education', 'corporate', 'hospitality'], ex: ['trifold brochure for my clinic'], specs: [{ ...A4, note: 'Inside panel is ~2 mm narrower so it folds in.' }, { ...LETTER, key: 'letter-trifold' }], packs: ['brand-basics', 'contact', 'message', 'style', 'print', 'timing'], vars: ['Roll fold', 'Z-fold'], complexity: 2, days: [2, 4], rel: ['bi-fold-brochure', 'multi-page-brochure'] }),
          t('bi-fold-brochure', 'Bi-fold brochure', 'A sheet folded once into four pages.', { aka: ['bifold', 'folded flyer', '4 page brochure'], ex: ['bi-fold brochure for our company'], specs: [{ ...A4, key: 'a4-folded-a5', label: 'A4 folded to A5' }, { ...A3, key: 'a3-folded-a4', label: 'A3 folded to A4' }], packs: ['brand-basics', 'contact', 'message', 'style', 'print', 'timing'], complexity: 2, rel: ['tri-fold-brochure'] }),
        ]),
      ]),

    cat('posters', 'Posters', 'Posters for walls, windows, notice boards and events.',
      { packs: ['brand-basics', 'message', 'style', 'format', 'print', 'timing'], notes: ['Designed to be read from 2–5 m: big headline, generous margins.'] },
      [
        sub('poster-types', 'Posters', [
          t('event-poster', 'Event poster', 'A poster announcing a concert, conference, crusade, show or festival.', { aka: ['concert poster', 'show poster', 'programme poster', 'crusade poster', 'conference poster'], ind: ['events', 'entertainment', 'religious', 'education'], ex: ['poster for our concert', 'conference poster'], specs: [A3, A2, A4], packs: ['brand-basics', 'event', 'message', 'style', 'format', 'print', 'timing'], legacy: { catalogueSubcategory: 'event-poster', createCategory: 'events' }, rel: ['event-flyer'] }),
          t('promotional-poster', 'Promotional and retail poster', 'A poster for a shop window, wall or notice board promoting an offer or product.', { aka: ['retail poster', 'shop poster', 'window poster', 'sale poster', 'campaign poster'], ind: ['retail', 'hospitality', 'finance'], ex: ['poster for my shop window', 'sale poster'], specs: [A3, A2, A1, A4], legacy: { catalogueSubcategory: 'poster', createCategory: 'print' }, rel: ['promotional-flyer', 'window-graphics'] }),
          t('awareness-poster', 'Awareness and educational poster', 'Information posters for public health, safety, classrooms and campaigns.', { aka: ['health poster', 'educational poster', 'awareness poster', 'safety poster', 'public enlightenment poster'], ind: ['healthcare', 'education', 'public-sector'], ex: ['health awareness poster for our clinic', 'classroom educational poster'], specs: [A3, A2, A4], notes: ['Plain language, one action, icons that survive low literacy and other languages.'], rel: ['public-awareness-campaign', 'infographic'] }),
          t('corporate-poster', 'Corporate and internal poster', 'Posters for offices: values, policies, internal campaigns.', { aka: ['office poster', 'internal communication poster', 'values poster'], ind: ['corporate'], ex: ['posters of our company values'], specs: [A3, A2], legacy: { catalogueSubcategory: 'notice' }, rel: ['internal-communication-video'] }),
          t('film-poster', 'Film poster', 'The key art poster for a film, series or stage play.', { aka: ['movie poster', 'nollywood poster', 'one sheet', 'key art'], ind: ['entertainment'], ex: ['poster for our movie', 'nollywood film poster'], specs: [pr('one-sheet', 'US one-sheet 27 × 40 in', 27, 40, 'in', { market: 'US' }), A1, px('film-social', 'Social 1080 × 1350', 1080, 1350, { colour: 'RGB', formats: ['PNG', 'JPG'] })], modes: ['custom'], complexity: 3, days: [3, 10], rel: ['film-trailer', 'film-promo-campaign'] }),
          t('art-print-poster', 'Art and inspirational print', 'Decorative typographic or illustrated prints for walls.', { aka: ['wall art', 'quote poster', 'inspirational poster', 'art print'], ex: ['inspirational quote poster for my office'], specs: [A3, A2, pr('8x10', '8 × 10 in', 8, 10, 'in')], rel: ['canvas-print'] }),
        ]),
      ]),

    cat('stationery', 'Corporate stationery', 'Cards, letterheads, envelopes, business forms and ID for an organisation.',
      { packs: ['brand-basics', 'contact', 'style', 'print', 'timing'], notes: ['Part of one system: the same logo placement, type and colour across every piece.'], services: ['branding-identity', 'design-studio', 'print-production'] },
      [
        sub('cards', 'Cards and ID', [
          t('business-card', 'Business card', 'A small card carrying a person’s and business’s contact details.', {
            aka: ['complimentary card', 'complementary card', 'call card', 'name card', 'visiting card', 'contact card'], uses: ['Networking', 'Client meetings', 'Shop counters'], ind: ['corporate', 'real-estate', 'beauty', 'retail', 'finance'],
            ex: ['I need a card to share my business details', 'design my complimentary card', 'business cards for our staff'],
            fields: ['person_name', 'job_title', 'sides', 'orientation'], required: ['person_name', 'phone'],
            specs: [pr('card-85x55', '85 × 55 mm', 85, 55, 'mm', { designFormat: 'business-card', studioPreset: 'business-card', safeMm: 4 }), pr('card-us', '3.5 × 2 in', 3.5, 2, 'in', { market: 'US' }), iso('card-cr80', 'CR80 / ISO 7810 ID-1 85.6 × 54 mm', 85.6, 54, { source: 'ISO/IEC 7810', bleedMm: 2 })],
            vars: [{ slug: 'standard', name: 'Standard' }, { slug: 'double-sided', name: 'Double-sided' }, { slug: 'luxury', name: 'Luxury (foil, spot UV, thick stock)' }, { slug: 'minimal', name: 'Minimal' }, { slug: 'portrait', name: 'Portrait' }],
            production: { methods: ['Digital print', 'Offset'], materials: ['350 gsm matte', '400 gsm silk', 'Textured', 'Plastic/PVC'], finishes: ['Matte lamination', 'Spot UV', 'Foil', 'Rounded corners', 'Embossing'] },
            notes: ['Type no smaller than 7 pt; phone number the most legible line.'], legacy: { catalogueSubcategory: 'business-card', createCategory: 'branding' }, rel: ['digital-business-card', 'letterhead', 'corporate-stationery-system', 'email-signature'],
          }),
          t('digital-business-card', 'Digital business card', 'A shareable contact card: a phone-sized image or link page with QR code, for WhatsApp and NFC cards.', { aka: ['e-card', 'virtual business card', 'qr business card', 'nfc card design'], medium: 'screen', packs: ['brand-basics', 'contact', 'style'], fields: ['person_name', 'job_title'], required: ['person_name'], ex: ['digital business card i can send on whatsapp'], specs: [px('ecard', 'Card 1080 × 1350', 1080, 1350)], production: undefined, rel: ['business-card'] }),
          t('id-card', 'Staff ID card', 'Photo identity cards for staff, students or members.', { aka: ['id card', 'staff card', 'student id', 'membership card', 'corporate id'], ind: ['corporate', 'education', 'healthcare', 'religious'], fields: ['person_name', 'job_title', 'images'], ex: ['id cards for our staff', 'student id card design'], specs: [iso('cr80-id', 'CR80 85.6 × 54 mm', 85.6, 54, { source: 'ISO/IEC 7810', bleedMm: 2 })], vars: ['Portrait', 'Landscape', 'With barcode/QR'], rel: ['visitor-pass', 'lanyard'] }),
          t('visitor-pass', 'Visitor and event pass', 'Passes and badges for visitors, delegates and event staff.', { aka: ['visitor badge', 'delegate badge', 'conference badge', 'access card', 'vip pass'], ind: ['corporate', 'events'], ex: ['badges for conference delegates', 'visitor passes'], specs: [pr('badge-a6', 'A6 badge 105 × 148 mm', 105, 148), pr('badge-cr80', 'CR80 85.6 × 54 mm', 85.6, 54)], rel: ['id-card', 'lanyard', 'conference-branding'] }),
        ]),
        sub('letter-mail', 'Letters and mail', [
          t('letterhead', 'Letterhead', 'The branded page used for letters and official documents, as print and as an editable Word file.', { aka: ['letter head', 'company letterhead', 'headed paper', 'corporate letterhead'], ind: ['corporate', 'education', 'religious', 'public-sector'], ex: ['letterhead for my company', 'headed paper in word'], specs: [{ ...A4, designFormat: 'letterhead' }, LETTER], deliverables: ['Print-ready PDF', 'Editable Word (DOCX) template'], notes: ['Footer carries registration (e.g. RC number) and addresses; leave the writing area clean.'], legacy: { catalogueSubcategory: 'letterhead', createCategory: 'branding' }, rel: ['compliment-slip', 'envelope', 'corporate-document-templates'] }),
          t('compliment-slip', 'Compliment slip', 'A one-third A4 slip sent with documents or goods.', { aka: ['with compliments slip', 'comp slip'], ex: ['compliment slips'], specs: [{ ...DL, designFormat: 'compliment-slip' }], rel: ['letterhead'] }),
          t('envelope', 'Envelope', 'Branded envelopes in standard sizes.', { aka: ['branded envelope', 'company envelope', 'dl envelope'], ex: ['company envelopes with our logo'], specs: [iso('env-dl', 'DL 110 × 220 mm', 220, 110), iso('env-c5', 'C5 162 × 229 mm', 229, 162), iso('env-c4', 'C4 229 × 324 mm', 324, 229)], notes: ['Printed on made-up envelopes: printers often cannot bleed; ask.'], rel: ['letterhead'] }),
        ]),
        sub('business-forms', 'Business forms', [
          t('invoice-template', 'Invoice template', 'A branded invoice layout, as print, PDF and editable file.', { aka: ['invoice', 'bill design', 'invoice design'], ex: ['invoice template for my business'], specs: [A4, A5], deliverables: ['Editable Word/Excel template', 'PDF'], legacy: { catalogueSubcategory: 'invoice' }, rel: ['receipt-book', 'quotation-form'] }),
          t('receipt-book', 'Receipt book', 'Numbered carbonless receipt books.', { aka: ['receipt', 'cash receipt booklet', 'ncr receipt'], ind: ['retail', 'hospitality', 'education', 'religious'], ex: ['receipt booklet for my shop'], specs: [A6, A5], production: { methods: ['Offset'], materials: ['NCR carbonless 2- or 3-part'], finishes: ['Numbering', 'Perforation', 'Binding'] }, rel: ['invoice-template'] }),
          t('quotation-form', 'Quotation and purchase order forms', 'Branded quotation, proforma, delivery note and purchase order forms.', { aka: ['quotation sheet', 'proforma invoice', 'purchase order', 'delivery note', 'waybill'], ex: ['quotation form and delivery note'], specs: [A4, A5], vars: ['Quotation', 'Proforma invoice', 'Purchase order', 'Delivery note / waybill'], rel: ['invoice-template'] }),
        ]),
        sub('desk-office', 'Desk and office', [
          t('notepad', 'Branded notepad', 'Tear-off notepads with the brand on every sheet.', { aka: ['jotter', 'writing pad', 'branded jotter'], ex: ['branded jotters for our conference'], specs: [A5, A6], rel: ['branded-gifts'] }),
          t('presentation-folder', 'Presentation folder', 'A folder with pockets for proposals and documents.', { aka: ['company folder', 'pocket folder', 'file jacket'], ind: ['corporate', 'real-estate', 'education'], ex: ['company folder with our logo'], specs: [custom('folder-dieline', 'Printer’s dieline (A4 folder)')], complexity: 2, rel: ['letterhead', 'company-profile'] }),
          t('company-stamp', 'Company stamp and seal', 'Artwork for a rubber or self-inking stamp and an embossed seal.', { aka: ['rubber stamp', 'company seal', 'office stamp'], medium: 'print', ex: ['design our company stamp'], specs: [pr('stamp-round', 'Round 40 mm', 40, 40, 'mm', { bleedMm: 0, colour: undefined, formats: ['Vector PDF'] })], notes: ['One colour, no gradients, lines at least 0.3 mm.'], rel: ['letterhead'] }),
        ]),
      ]),

    cat('event-print', 'Invitations & event print', 'Invitations, tickets, programmes and printed pieces for personal and corporate events.',
      { packs: ['event', 'style', 'print', 'timing'], services: ['design-studio', 'print-production'] },
      [
        sub('invitations', 'Invitations and cards', [
          t('wedding-invitation', 'Wedding invitation', 'Invitations and matching pieces for a wedding, engagement or traditional ceremony.', { aka: ['wedding card', 'wedding iv', 'traditional wedding invite', 'engagement invitation', 'introduction invite'], ind: ['events'], ex: ['wedding invitation card', 'IV for our traditional wedding'], specs: [pr('5x7', '5 × 7 in', 127, 178, 'mm', { studioPreset: 'invitation' }), A5, px('e-invite', 'E-invite 1080 × 1350', 1080, 1350, { colour: 'RGB', formats: ['PNG', 'JPG'] })], vars: ['Printed', 'E-invite', 'With RSVP card', 'Luxury (foil, vellum)'], legacy: { catalogueSubcategory: 'invitation', createCategory: 'events' }, rel: ['event-programme', 'thank-you-card', 'seating-chart'] }),
          t('event-invitation', 'Event and corporate invitation', 'Invitations for launches, galas, birthdays, anniversaries and VIP guests.', { aka: ['invite', 'invitation card', 'birthday invitation', 'corporate invite', 'vip invitation', 'e-invite'], ind: ['events', 'corporate', 'religious'], ex: ['invitation for my 50th birthday', 'invite for our product launch dinner', 'vip invitation card'], specs: [pr('5x7', '5 × 7 in', 127, 178, 'mm', { studioPreset: 'invitation' }), A5, DL, px('e-invite', 'E-invite 1080 × 1350', 1080, 1350, { colour: 'RGB', formats: ['PNG', 'JPG'] })], vars: ['Birthday', 'Corporate', 'VIP', 'Anniversary', 'Housewarming', 'Child dedication / naming'], rel: ['wedding-invitation'] }),
          t('greeting-card', 'Greeting and seasonal card', 'Branded cards for Christmas, Eid, Easter, New Year and thank-yous.', { aka: ['christmas card', 'sallah card', 'eid card', 'season’s greetings', 'thank you card', 'new year card'], ind: ['corporate', 'religious', 'finance'], ex: ['christmas cards for our clients', 'eid greeting card from the company'], specs: [pr('greeting-a5', 'A5 folded to A6', 148, 210), px('greeting-social', 'Social 1080 × 1080', 1080, 1080, { colour: 'RGB', formats: ['PNG'] })], rel: ['seasonal-campaign'] }),
          t('thank-you-card', 'Thank-you card', 'Cards to thank guests, customers or donors.', { aka: ['appreciation card'], ex: ['thank you cards for wedding guests'], specs: [pr('ty-a6', 'A6 / postcard 148 × 105 mm', 148, 105, 'mm', { designFormat: 'postcard', studioPreset: 'postcard' })], rel: ['product-insert'] }),
        ]),
        sub('on-the-day', 'On the day', [
          t('event-ticket', 'Event ticket', 'Numbered tickets with stub, tiers and security features.', { aka: ['ticket', 'gate pass', 'raffle ticket', 'concert ticket'], ind: ['events', 'entertainment', 'religious'], ex: ['tickets for our show', 'regular and vip tickets'], specs: [pr('ticket-210x74', '210 × 74 mm (A4/4) with stub', 210, 74), px('e-ticket', 'E-ticket 1080 × 1920', 1080, 1920, { colour: 'RGB', formats: ['PNG', 'PDF'] })], vars: ['Regular', 'VIP', 'Table', 'E-ticket with QR'], legacy: { catalogueSubcategory: 'ticket' }, rel: ['wristband'] }),
          t('event-programme', 'Event programme', 'The order of service or event programme booklet.', { aka: ['order of service', 'programme of event', 'church programme', 'event booklet', 'conference programme', 'graduation programme'], ind: ['events', 'religious', 'education', 'corporate'], ex: ['programme booklet for our event', 'order of service for church'], specs: [{ ...A5, key: 'a5-booklet', label: 'A5 booklet (A4 folded)' }, DL], packs: ['event', 'document', 'style', 'print', 'timing'], complexity: 2, rel: ['funeral-programme', 'conference-branding'] }),
          t('funeral-programme', 'Funeral and memorial programme', 'The burial or memorial programme, often with life story and photographs.', { aka: ['burial programme', 'funeral brochure', 'memorial booklet', 'order of burial'], ind: ['events', 'religious'], ex: ['burial programme for my father', 'funeral brochure design'], specs: [{ ...A5, key: 'a5-booklet', label: 'A5 booklet' }, A4], packs: ['document', 'style', 'print', 'timing'], fields: ['images'], notes: ['Handle with care: confirm spellings and dates with the family; photos are often old prints.'], complexity: 2, rel: ['obituary-poster', 'event-programme'] }),
          t('obituary-poster', 'Obituary and remembrance poster', 'Announcement posters and banners for a passing or remembrance.', { aka: ['obituary', 'condolence poster', 'remembrance poster', 'burial poster'], ind: ['events', 'religious'], ex: ['obituary poster for grandma'], specs: [A3, A2, lf('obit-flex', 'Flex 6 × 3 ft', 6, 3, 'ft', { market: 'NG' })], rel: ['funeral-programme', 'newspaper-advert'] }),
          t('table-card', 'Table cards and place cards', 'Table numbers, name place cards and table tents for events.', { aka: ['table number', 'place card', 'name card for table'], ind: ['events', 'hospitality'], ex: ['table numbers for the reception'], specs: [pr('tent-a6', 'A6 tent (A5 folded)', 148, 210)], rel: ['seating-chart', 'table-tent'] }),
          t('seating-chart', 'Seating chart', 'A large guest seating plan board.', { aka: ['seating plan', 'table plan'], ind: ['events'], ex: ['seating chart for our wedding'], specs: [A2, A1], rel: ['table-card'] }),
          t('certificate', 'Certificate', 'Certificates of completion, award, membership or appreciation.', { aka: ['award certificate', 'certificate of attendance', 'certificate of participation', 'certificate of appreciation', 'membership certificate'], ind: ['education', 'corporate', 'religious', 'public-sector'], fields: ['person_name'], ex: ['certificates for our graduates', 'certificate of appreciation design'], specs: [{ ...A4, key: 'a4-landscape', label: 'A4 landscape', w: 297, h: 210, studioPreset: 'certificate', designFormat: 'half-a4' }, LETTER], notes: ['Leave space and a clear style for names printed later, one by one.'], vars: ['Completion', 'Award', 'Appreciation', 'Membership', 'Attendance'], legacy: { catalogueSubcategory: 'certificate', createCategory: 'documents' }, rel: ['award-plaque'] }),
          t('award-plaque', 'Award plaque artwork', 'Artwork for engraved or printed plaques and award boards.', { aka: ['plaque', 'award plaque', 'appreciation plaque'], medium: 'print', ex: ['award plaque for our chairman'], specs: [custom('plaque', 'Plaque maker’s template', { formats: ['Vector PDF'] })], rel: ['certificate'] }),
          t('wristband', 'Event wristband', 'Printed wristbands for access control.', { aka: ['wrist band', 'event band'], ind: ['events'], ex: ['wristbands for the party'], specs: [custom('wristband', 'Supplier template (approx. 250 × 25 mm)')], rel: ['event-ticket'] }),
          t('lanyard', 'Lanyard', 'Printed lanyards for staff and delegates.', { aka: ['neck strap', 'id lanyard'], medium: 'textile', ex: ['branded lanyards'], specs: [custom('lanyard', 'Supplier template (e.g. 20 mm × 900 mm)')], rel: ['visitor-pass', 'id-card'] }),
        ]),
      ]),

    cat('retail-print', 'Retail & promotional print', 'Point-of-sale print: price tags, shelf talkers, vouchers, loyalty cards and inserts.',
      { packs: ['brand-basics', 'message', 'style', 'print', 'timing'], services: ['design-studio', 'print-production'] },
      [
        sub('pos', 'Point of sale', [
          t('price-tag', 'Price tag and price card', 'Shelf and product price tags, sale tags and price cards.', { aka: ['price label', 'sale tag', 'shelf price'], ind: ['retail'], ex: ['price tags for my supermarket'], specs: [pr('tag-60x40', '60 × 40 mm', 60, 40), pr('price-card-a6', 'A6 price card', 105, 148)], legacy: { catalogueSubcategory: 'price-list' }, rel: ['shelf-talker', 'clothing-label'] }),
          t('shelf-talker', 'Shelf talker and wobbler', 'Signs that stick out from a shelf to draw attention to a product.', { aka: ['shelf wobbler', 'shelf strip', 'shelf sign', 'shelf barker'], ind: ['retail', 'manufacturing'], ex: ['shelf talkers for our product in shoprite'], specs: [custom('talker-dieline', 'Die-cut shape from printer')], rel: ['counter-card', 'pos-display'] }),
          t('counter-card', 'Counter card and table tent', 'Free-standing cards for counters and tables.', { aka: ['counter display card', 'table tent', 'tent card', 'acrylic stand insert'], ind: ['retail', 'hospitality', 'finance'], ex: ['table tent for our restaurant', 'counter card with our qr code'], specs: [pr('a5-stand', 'A5 stand insert', 148, 210), pr('a4-stand', 'A4 stand insert', 210, 297)], rel: ['table-tent', 'shelf-talker'] }),
        ]),
        sub('cards-vouchers', 'Vouchers and cards', [
          t('gift-voucher', 'Gift voucher and gift card', 'Vouchers and gift cards with value, code and terms.', { aka: ['voucher', 'gift card', 'gift certificate'], ind: ['retail', 'beauty', 'hospitality'], ex: ['gift vouchers for my spa'], specs: [DL, pr('cr80-gift', 'Card 85.6 × 54 mm', 85.6, 54)], legacy: { catalogueSubcategory: 'gift-voucher' }, rel: ['coupon', 'loyalty-card'] }),
          t('coupon', 'Coupon and discount card', 'Discount coupons and cards with codes and expiry.', { aka: ['discount coupon', 'discount card', 'promo code card'], ind: ['retail', 'hospitality'], ex: ['discount coupons to share'], specs: [DL, A6], rel: ['gift-voucher'] }),
          t('loyalty-card', 'Loyalty card', 'Stamp and points cards for repeat customers.', { aka: ['stamp card', 'reward card', 'punch card'], ind: ['hospitality', 'beauty', 'retail'], ex: ['loyalty stamp card for my cafe'], specs: [pr('card-85x55', '85 × 55 mm', 85, 55)], rel: ['business-card'] }),
          t('product-insert', 'Product insert card', 'Cards inside an order or package: thank-you, instructions, review prompt.', { aka: ['package insert', 'thank you insert', 'order insert'], ind: ['retail', 'beauty', 'fashion'], ex: ['thank you card to put in my orders'], specs: [A6, pr('insert-85x55', '85 × 55 mm', 85, 55)], rel: ['thank-you-card', 'mailer-box'] }),
        ]),
      ]),

    cat('menus', 'Menus & hospitality print', 'Menus and printed pieces for restaurants, cafés, bars and hotels.',
      { packs: ['brand-basics', 'contact', 'style', 'print', 'timing'], fields: ['offer_details'], required: ['offer_details'] },
      [
        sub('menu-types', 'Menus', [
          t('restaurant-menu', 'Restaurant menu', 'A dine-in menu with sections, dishes and prices.', { aka: ['menu', 'food menu', 'menu card', 'drinks menu', 'cocktail menu', 'bar menu', 'price list for food'], ind: ['hospitality'], ex: ['menu for my restaurant', 'drinks menu for our lounge'], specs: [{ ...A4, studioPreset: 'menu' }, pr('menu-a3-fold', 'A3 folded to A4', 297, 420), pr('menu-dl', 'DL long menu', 99, 210)], notes: ['Prices aligned, no leader dots crowding; the dishes you most want sold top right of each section.'], vars: ['Single page', 'Folded', 'Booklet', 'Drinks', 'Takeaway'], legacy: { catalogueSubcategory: 'menu', createCategory: 'print' }, rel: ['digital-menu', 'table-tent', 'takeaway-packaging'] }),
          t('digital-menu', 'Digital and QR menu', 'A phone-first menu opened by QR code, or a menu image for WhatsApp.', { aka: ['qr menu', 'online menu', 'whatsapp menu'], medium: 'screen', ind: ['hospitality'], ex: ['menu people can scan with qr'], specs: [px('menu-phone', 'Phone 1080 × 1920', 1080, 1920), px('menu-pdf', 'PDF A4 at screen resolution', 1240, 1754, { formats: ['PDF'] })], rel: ['restaurant-menu', 'menu-board'] }),
          t('menu-board', 'Digital menu board', 'Menu and promotion screens for counters and drive-throughs, on TVs or digital signage.', { aka: ['menu screen', 'tv menu', 'digital signage menu', 'menu display'], medium: 'screen', ind: ['hospitality'], ex: ['menu on the tv screens above our counter'], specs: [px('menu-board-169', 'Landscape 1920 × 1080', 1920, 1080), px('menu-board-916', 'Portrait 1080 × 1920', 1080, 1920)], rel: ['digital-menu', 'promo-loop'] }),
          t('table-tent', 'Table tent', 'A folded card on dining tables for specials, Wi-Fi or QR menus.', { aka: ['table card', 'table talker'], ind: ['hospitality'], ex: ['table tents with our specials'], specs: [pr('tent-a5', 'A5 tent (A4 folded)', 148, 210)], rel: ['counter-card'] }),
          t('price-list', 'Price list and rate card', 'A clear list of services and prices for a salon, clinic, studio or shop.', { aka: ['rate card', 'service menu', 'pricelist', 'salon price list'], ind: ['beauty', 'healthcare', 'retail', 'media'], ex: ['price list for my salon', 'rate card for my studio'], specs: [A4, A3, px('price-social', 'Social 1080 × 1350', 1080, 1350, { colour: 'RGB', formats: ['PNG'] })], legacy: { catalogueSubcategory: ['price-list', 'rate-card'] }, rel: ['restaurant-menu', 'media-kit'] }),
        ]),
      ]),

    cat('labels-stickers', 'Stickers & labels', 'Stickers, decals and functional labels (product labels live under Packaging).',
      { packs: ['brand-basics', 'message', 'style', 'print', 'timing'] },
      [
        sub('stickers', 'Stickers', [
          t('die-cut-sticker', 'Die-cut sticker', 'Stickers cut to the shape of the design.', { aka: ['custom sticker', 'logo sticker', 'brand sticker', 'kiss cut sticker'], ex: ['stickers of my logo'], specs: [custom('sticker-cutline', 'Design with a cut line (spot colour)', { unit: 'mm', colour: 'CMYK', bleedMm: 2 })], production: { methods: ['Digital print + plotter cut'], materials: ['Paper', 'Vinyl', 'Clear', 'Holographic'] }, rel: ['promotional-sticker', 'packaging-sticker'] }),
          t('promotional-sticker', 'Promotional and car sticker', 'Bumper, car and campaign stickers for wide distribution.', { aka: ['car sticker', 'bumper sticker', 'campaign sticker', 'windscreen sticker'], ind: ['public-sector', 'religious', 'automotive'], ex: ['car stickers for our campaign', 'stickers for church members’ cars'], specs: [pr('bumper', 'Bumper 300 × 75 mm', 300, 75), pr('round-100', 'Round 100 mm', 100, 100)], rel: ['die-cut-sticker', 'vehicle-wrap'] }),
          t('window-sticker', 'Window decal', 'Small window and door decals: opening hours, payment marks, logo.', { aka: ['door sticker', 'opening hours sticker', 'glass sticker'], ind: ['retail', 'hospitality', 'healthcare'], ex: ['opening hours sticker for our door'], specs: [custom('decal', 'Measured glass')], rel: ['window-graphics'] }),
        ]),
        sub('functional-labels', 'Functional labels', [
          t('security-label', 'Security and hologram label', 'Tamper-evident and authenticity labels.', { aka: ['hologram sticker', 'tamper proof label', 'void label', 'authentication label'], ind: ['manufacturing', 'healthcare', 'beauty'], ex: ['security labels to stop fakes'], specs: [custom('security', 'Supplier template')], complexity: 2, rel: ['product-label'] }),
          t('barcode-label', 'Barcode and inventory label', 'Barcode, QR and inventory labels laid out for label printers.', { aka: ['barcode sticker', 'sku label', 'asset tag'], ind: ['retail', 'manufacturing'], ex: ['barcode labels for our products'], specs: [pr('label-50x25', '50 × 25 mm thermal', 50, 25, 'mm', { bleedMm: 0 })], notes: ['Barcodes must come from a registered GS1 number; we lay them out, we do not issue them.'], rel: ['product-label'] }),
        ]),
      ]),

    cat('books-editorial', 'Books & editorial', 'Covers and interiors for books, workbooks, journals and planners.',
      { medium: 'print', packs: ['book', 'style', 'print', 'timing'], services: ['design-studio', 'creative-services'], complexity: 3, days: [5, 15] },
      [
        sub('book-covers', 'Book covers', [
          t('book-cover', 'Book cover', 'Front, spine and back cover for a printed book.', { aka: ['paperback cover', 'hardcover cover', 'book jacket', 'cover design'], ind: ['media', 'religious', 'education'], ex: ['cover for my book', 'paperback cover design'], specs: [pr('6x9', '6 × 9 in trim', 6, 9, 'in'), pr('5x8', '5 × 8 in trim', 5, 8, 'in'), pr('b-format', 'B-format 129 × 198 mm', 129, 198), A5], required: ['title', 'spine_width'], notes: ['The spine width comes from the printer once page count and paper are fixed: never guess it.', 'Test the front at thumbnail size: most books are first seen online.'], vars: ['Paperback', 'Hardcover case', 'Dust jacket'], rel: ['ebook-cover', 'book-interior'] }),
          t('ebook-cover', 'E-book cover', 'A front cover for e-book stores and audiobooks.', { aka: ['kindle cover', 'ebook cover', 'audiobook cover'], medium: 'screen', ex: ['cover for my ebook'], specs: [px('ebook', 'E-book 1600 × 2560', 1600, 2560), px('audiobook', 'Audiobook 3000 × 3000', 3000, 3000)], rel: ['book-cover'] }),
        ]),
        sub('book-interiors', 'Interiors', [
          t('book-interior', 'Book interior layout', 'Typesetting and layout of a book’s pages.', { aka: ['typesetting', 'book layout', 'interior design for book', 'book formatting'], ex: ['typeset my book'], specs: [pr('6x9-int', '6 × 9 in pages', 6, 9, 'in')], deliverables: ['Print-ready PDF', 'InDesign package', 'EPUB'], rel: ['book-cover', 'magazine-layout'] }),
          t('childrens-book', 'Children’s book', 'Illustrated picture book: illustrations and layout together.', { aka: ['picture book', 'kids book', 'storybook'], ind: ['education', 'media'], ex: ['illustrations for my children’s book'], specs: [pr('8x10-landscape', '10 × 8 in landscape', 10, 8, 'in'), pr('8.5-square', '8.5 × 8.5 in', 8.5, 8.5, 'in')], complexity: 4, days: [15, 60], rel: ['childrens-illustration'] }),
          t('workbook', 'Workbook and educational material', 'Exercise books, workbooks and learning materials.', { aka: ['exercise book', 'workbook', 'textbook layout', 'lesson notes'], ind: ['education'], ex: ['workbook for our students'], specs: [A4, pr('b5', 'B5 176 × 250 mm', 176, 250)], rel: ['training-manual'] }),
          t('journal-planner', 'Journal, planner and notebook', 'Covers and inner pages for branded journals, diaries and planners.', { aka: ['diary', 'planner', 'notebook design', 'branded journal', 'year planner', 'calendar'], ind: ['corporate', 'finance', 'religious'], ex: ['company diaries for next year', 'branded notebooks', 'wall calendar design'], specs: [A5, pr('wall-cal', 'Wall calendar A3', 297, 420)], vars: ['Diary', 'Planner', 'Notebook', 'Wall calendar', 'Desk calendar'], rel: ['branded-gifts', 'notepad'] }),
        ]),
        sub('periodicals', 'Magazines and periodicals', [
          t('magazine-layout', 'Magazine design', 'Masthead, cover and page templates for a magazine.', { aka: ['magazine', 'magazine layout', 'magazine cover'], ind: ['media', 'religious', 'corporate'], ex: ['design our magazine', 'magazine cover and layout'], specs: [A4, pr('us-mag', '8.375 × 10.875 in', 8.375, 10.875, 'in', { market: 'US' })], complexity: 4, rel: ['printed-newsletter'] }),
          t('printed-newsletter', 'Printed newsletter', 'A periodic printed newsletter for members, staff or residents.', { aka: ['newsletter', 'bulletin', 'church bulletin', 'house journal'], ind: ['religious', 'corporate', 'education'], ex: ['monthly church bulletin', 'staff newsletter'], specs: [A4, A3], rel: ['newsletter-template', 'magazine-layout'] }),
          t('newspaper-layout', 'Newspaper layout', 'Masthead, grid and page templates for a newspaper or community paper.', { aka: ['newspaper design', 'tabloid layout'], ind: ['media'], ex: ['layout for a community newspaper'], specs: [pr('tabloid', 'Tabloid ~280 × 430 mm', 280, 430, 'mm', { status: 'industry-common', note: 'Each press has its own web width.' })], complexity: 4, rel: ['magazine-layout'] }),
          t('product-catalogue', 'Product catalogue', 'A multi-page catalogue of products with prices or codes.', { aka: ['catalogue', 'catalog', 'product book', 'lookbook catalogue'], ind: ['retail', 'manufacturing', 'fashion'], ex: ['catalogue of all our products'], specs: [A4, A5], fields: ['page_count', 'images'], packs: ['brand-basics', 'contact', 'document', 'style', 'print', 'timing'], complexity: 3, rel: ['interactive-catalogue', 'fashion-lookbook'] }),
          t('multi-page-brochure', 'Multi-page brochure', 'A stapled or bound brochure of 8+ pages.', { aka: ['booklet', 'corporate brochure', 'product brochure', 'prospectus brochure'], ind: ['corporate', 'education', 'real-estate'], ex: ['12 page brochure for our company', 'property brochure for our estate'], specs: [A4, A5], packs: ['brand-basics', 'contact', 'document', 'style', 'print', 'timing'], complexity: 3, rel: ['company-profile', 'tri-fold-brochure', 'school-prospectus'] }),
        ]),
      ]),

    cat('large-format-print', 'Large-format & display print', 'Rigid boards, canvas and fabric prints.',
      { medium: 'large-format', packs: ['brand-basics', 'message', 'style', 'format', 'print', 'timing'] },
      [
        sub('boards-art', 'Boards and art prints', [
          t('foam-board', 'Foam board and Correx sign', 'Rigid printed boards for displays, events and short-term signs.', { aka: ['foamboard', 'correx', 'coroplast', 'pvc board', 'forex board', 'mounted print'], ex: ['foam board for our display', 'correx signs'], specs: [A2, A1, A0, pr('board-24x36', '24 × 36 in', 24, 36, 'in')], rel: ['property-for-sale-sign', 'exhibition-panel'] }),
          t('canvas-print', 'Canvas and photographic print', 'Gallery canvas and large photographic prints.', { aka: ['canvas', 'photo print', 'gallery print', 'wall frame'], ex: ['canvas print of my photo'], specs: [pr('canvas-24x36', '24 × 36 in + 2 in wrap', 24, 36, 'in', { bleedMm: 50, colour: 'RGB+CMYK' }), A1], rel: ['art-print-poster', 'portrait-photography'] }),
          t('fabric-print', 'Fabric and textile print', 'Printed fabric for backdrops, table cloths and décor.', { aka: ['fabric banner', 'branded table cloth', 'textile print', 'sublimation fabric'], medium: 'textile', ex: ['branded tablecloth for our stand'], specs: [custom('fabric', 'Measured piece')], rel: ['exhibition-stand', 'textile-pattern'] }),
        ]),
      ]),
  ]);

