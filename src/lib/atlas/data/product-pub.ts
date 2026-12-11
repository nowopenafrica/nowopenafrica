import { A4, A5, cat, custom, fam, px, sub, t, SLIDE169 } from '../build';

export const UIUX = fam('J', 'ui-ux', 'UI/UX & digital product design', 'UI/UX',
  'Interfaces for websites, apps, dashboards and SaaS, from research and wireframes to design systems.',
  { medium: 'screen', specRule: 'per-brief', modes: ['custom'], pricing: ['fixed-package', 'quote'], packs: ['brand-basics', 'digital-product', 'timing'], deliverables: ['Figma file', 'Prototype link', 'Exported assets'], services: ['business-digital'], complexity: 4, days: [10, 40],
    notes: ['Design for the phone first: most African traffic is mobile, often on slow connections.', 'WCAG AA contrast and 44 px touch targets.'] },
  [
    cat('interface-design', 'Interface design', 'Visual design of websites, apps and software.',
      {},
      [
        sub('interfaces', 'Interfaces', [
          t('website-ui-design', 'Website UI design', 'The page designs of a website, desktop and mobile.', { aka: ['website design', 'web design', 'website mockup', 'figma website'], ind: ['corporate', 'hospitality', 'real-estate', 'education'], ex: ['design my website', 'website design for my company'], specs: [px('desktop', 'Desktop 1440 wide', 1440, 900, { status: 'industry-common' }), px('mobile', 'Mobile 390 wide', 390, 844, { status: 'industry-common' })], rel: ['landing-page-design', 'website-hero-banner'] }),
          t('landing-page-design', 'Landing page design', 'A single conversion-focused page.', { aka: ['landing page', 'sales page', 'campaign page design'], ex: ['landing page for our campaign'], complexity: 3, days: [3, 10], rel: ['landing-page-graphics'] }),
          t('mobile-app-ui', 'Mobile app UI design', 'Screens and flows of an iOS or Android app.', { aka: ['app design', 'app ui', 'mobile app design'], ind: ['technology', 'finance'], ex: ['design the screens of our app'], specs: [px('iphone', 'iPhone 393 × 852', 393, 852, { status: 'industry-common' })], rel: ['app-icon', 'design-system'] }),
          t('dashboard-design', 'Dashboard and SaaS interface', 'Data-heavy dashboards and web application interfaces.', { aka: ['dashboard ui', 'admin panel design', 'saas design', 'web app design'], ind: ['technology', 'finance'], ex: ['design our admin dashboard'], rel: ['data-visualisation', 'design-system'] }),
          t('ecommerce-ui', 'E-commerce interface design', 'Shop, product, cart and checkout pages.', { aka: ['online store design', 'shop website design', 'checkout design'], ind: ['retail', 'fashion'], ex: ['design our online shop'], rel: ['website-ui-design'] }),
          t('product-interface-illustration', 'Product interface illustration', 'Stylised product screenshots and UI illustrations for marketing.', { aka: ['ui illustration', 'device mockup', 'app screenshot mockup'], ex: ['nice mockups of our app for the website'], complexity: 2, rel: ['app-store-screenshots'] }),
          t('interface-icons', 'Interface icon set', 'Icons for navigation and actions inside a product.', { aka: ['ui icons', 'app icons set'], ex: ['icons for our app interface'], rel: ['icon-system'] }),
        ]),
      ]),
    cat('ux', 'UX & product structure', 'Research, flows, wireframes, prototypes and systems.',
      {},
      [
        sub('ux-work', 'UX work', [
          t('wireframes', 'Wireframes', 'Low-fidelity layouts that settle structure before visuals.', { aka: ['wireframe', 'low fidelity', 'page structure'], ex: ['wireframes for our new platform'], complexity: 3, rel: ['interactive-prototype'] }),
          t('interactive-prototype', 'Interactive prototype', 'A clickable prototype for testing and pitching.', { aka: ['prototype', 'clickable mockup', 'figma prototype'], ex: ['clickable prototype to show investors'], rel: ['wireframes', 'pitch-deck'] }),
          t('user-journey-map', 'User journey map', 'A map of a customer’s steps, needs and pain points.', { aka: ['customer journey', 'user flow', 'journey map'], medium: 'strategy', ex: ['map our customer journey'], rel: ['ux-research'] }),
          t('ux-research', 'UX research deliverables', 'Interviews, usability tests and their findings.', { aka: ['user research', 'usability testing', 'ux audit'], medium: 'strategy', ex: ['test our app with real users'], rel: ['user-journey-map'] }),
          t('application-onboarding-ux', 'Application onboarding design', 'The first-run experience of an app or service.', { aka: ['onboarding flow', 'sign up flow'], ex: ['improve our app sign up flow'], rel: ['app-onboarding-illustrations'] }),
          t('design-system', 'Design system', 'Components, tokens and rules for a product’s interface.', { aka: ['ui kit', 'component library', 'design tokens'], ex: ['a design system for our products'], complexity: 5, days: [20, 60], rel: ['brand-identity-system'] }),
        ]),
      ]),
  ]);

const APPAREL = custom('print-area', 'Print area (e.g. front up to ~30 × 40 cm)', { unit: 'cm', colour: 'CMYK', formats: ['Vector PDF/AI', 'PNG 300 dpi transparent'], status: 'industry-common', note: 'Decorator confirms the maximum area per garment size.' });

export const MERCH = fam('K', 'merch', 'Merchandise, apparel & fashion graphics', 'Merch',
  'Graphics for T-shirts, uniforms, jerseys, caps, bags, branded gifts and fashion labels.',
  { medium: 'textile', modes: ['template', 'design-editor', 'custom', 'production'], pricing: ['fixed-package', 'quote'], packs: ['brand-basics', 'apparel', 'style', 'timing'], deliverables: ['Print-ready vector artwork', 'Mock-up'], services: ['print-production', 'design-studio'], complexity: 2, days: [2, 7],
    notes: ['Limit colours for screen print; check thin lines for embroidery (minimum ~1 mm).'] },
  [
    cat('apparel', 'Apparel graphics', 'Graphics and designs for garments.',
      {},
      [
        sub('garments', 'Garments', [
          t('branded-tshirt', 'T-shirt and polo graphics', 'Front, back and sleeve graphics for T-shirts and polos.', { aka: ['t-shirt design', 'tshirt print', 'polo branding', 'branded shirts', 'campaign t-shirts', 'church t-shirts', 'event shirts'], ind: ['events', 'religious', 'public-sector', 'corporate', 'sports'], ex: ['t-shirts for our church programme', 'branded polos for staff', 'campaign shirts'], specs: [APPAREL], legacy: { catalogueSubcategory: 'merch', createCategory: 'merchandise' }, rel: ['hoodie-graphics', 'corporate-apparel', 'street-activation-kit'] }),
          t('hoodie-graphics', 'Hoodie and sweatshirt graphics', 'Graphics for hoodies and sweatshirts.', { aka: ['hoodie design', 'sweater design'], ex: ['hoodie design for our brand'], specs: [APPAREL], rel: ['branded-tshirt'] }),
          t('jersey-design', 'Jersey design', 'Sports kits and jerseys, usually sublimated.', { aka: ['football jersey', 'kit design', 'sports jersey', 'team kit'], ind: ['sports', 'corporate', 'education'], ex: ['jersey for our football team'], specs: [custom('kit-template', 'Manufacturer’s pattern pieces')], rel: ['sports-graphics'] }),
          t('uniform-design', 'Uniform design', 'Work and school uniforms designed with the brand.', { specRule: 'per-brief', aka: ['staff uniform', 'school uniform design', 'work uniform'], ind: ['hospitality', 'education', 'healthcare', 'retail'], ex: ['design uniforms for our waiters'], rel: ['uniform-identity', 'corporate-apparel'] }),
          t('corporate-apparel', 'Corporate apparel', 'Branded shirts, jackets and workwear for teams.', { aka: ['corporate wear', 'branded workwear', 'company shirts'], ind: ['corporate', 'finance'], ex: ['branded shirts for our team'], specs: [APPAREL], rel: ['branded-tshirt', 'uniform-design'] }),
          t('cap-graphics', 'Cap and headwear graphics', 'Embroidered or printed caps and headwear.', { aka: ['cap design', 'face cap', 'branded caps', 'hat embroidery'], ex: ['caps with our logo'], specs: [custom('cap-front', 'Cap front panel (approx. 10 × 5 cm)')], rel: ['embroidery-artwork'] }),
          t('embroidery-artwork', 'Embroidery artwork', 'Artwork prepared (and digitised) for embroidery.', { specRule: 'per-brief', aka: ['embroidery design', 'digitising', 'embroidered logo'], ex: ['convert my logo for embroidery'], deliverables: ['DST/PES stitch file', 'Vector'], rel: ['cap-graphics'] }),
        ]),
      ]),
    cat('fashion', 'Fashion graphics', 'Labels, tags, prints and lookbooks for fashion brands.',
      { packs: ['brand-basics', 'style', 'print', 'timing'] },
      [
        sub('fashion-branding', 'Fashion branding', [
          t('clothing-label', 'Clothing label and tag', 'Woven neck labels, care labels and swing/hang tags.', { aka: ['hang tag', 'swing tag', 'neck label', 'woven label', 'care label', 'clothing tag'], ind: ['fashion'], ex: ['labels for my clothing line', 'hang tags for my brand'], specs: [custom('label', 'Label maker’s size (e.g. woven 50 × 15 mm)'), { ...APPAREL, key: 'hang-tag', label: 'Hang tag 50 × 90 mm', w: 50, h: 90, unit: 'mm' }], vars: ['Woven neck label', 'Printed care label', 'Hang / swing tag'], legacy: { catalogueSubcategory: 'hang-tag' }, rel: ['shopping-bag'] }),
          t('textile-pattern', 'Textile print design', 'Prints for fabric: ankara-style, adire-inspired, florals and brand prints.', { specRule: 'per-brief', aka: ['fabric design', 'ankara design', 'aso ebi fabric design', 'textile print', 'custom fabric print'], ind: ['fashion', 'events', 'corporate'], ex: ['custom fabric print for our family event', 'print for my fashion collection'], deliverables: ['Repeat tile at print resolution'], complexity: 4, rel: ['pattern-design', 'brand-pattern'] }),
          t('fashion-lookbook', 'Fashion lookbook', 'A lookbook of a collection for buyers and press.', { aka: ['lookbook', 'collection book', 'line sheet'], ind: ['fashion'], ex: ['lookbook for my new collection'], medium: 'document', specs: [A4, px('lookbook-screen', 'Screen 1920 × 1080', 1920, 1080, { formats: ['PDF'] })], complexity: 3, rel: ['fashion-photography', 'product-catalogue'] }),
          t('fashion-show-invitation', 'Fashion show invitation and branding', 'Invitations, programmes and backdrops for a fashion show.', { specRule: 'per-component', aka: ['runway invite', 'fashion week branding'], ind: ['fashion', 'events'], ex: ['invitation for my fashion show'], rel: ['event-invitation', 'stage-branding'] }),
        ]),
      ]),
    cat('promotional-merchandise', 'Promotional merchandise', 'Branded items and gifts.',
      { medium: 'print' },
      [
        sub('merch-items', 'Branded items', [
          t('tote-bag', 'Tote bag', 'Printed cotton or jute tote bags.', { aka: ['tote', 'jute bag', 'canvas bag', 'event bag', 'conference bag'], ind: ['events', 'retail', 'corporate'], ex: ['tote bags for our conference'], specs: [APPAREL], rel: ['shopping-bag'] }),
          t('branded-gifts', 'Branded gifts and corporate gifts', 'Mugs, pens, flasks, diaries and gift items with the brand.', { aka: ['corporate gifts', 'branded mugs', 'branded pens', 'souvenirs', 'customised items', 'end of year gifts', 'christmas gifts branding'], ind: ['corporate', 'events', 'religious', 'finance'], ex: ['branded mugs for our clients', 'souvenirs for our party', 'end of year corporate gifts'], specs: [custom('item-template', 'Supplier’s print area per item')], vars: ['Mugs', 'Pens', 'Flasks', 'Diaries', 'Umbrellas', 'Keyholders', 'Fans'], rel: ['journal-planner', 'gift-box'] }),
          t('merchandise-pack', 'Merchandise collection', 'A designed merch range for an artist, church, school or brand.', { aka: ['merch line', 'merch collection', 'artist merch'], ind: ['entertainment', 'religious', 'education', 'sports'], ex: ['merch range for my music tour'], specRule: 'per-component', complexity: 3, rel: ['branded-tshirt', 'tote-bag', 'cap-graphics'] }),
        ]),
      ]),
  ]);

const DOC = ['brand-basics', 'message', 'document', 'style', 'timing'];

export const PUBLISHING = fam('L', 'publishing', 'Publishing, presentation & information design', 'Documents',
  'Decks, company profiles, reports, proposals, media kits, manuals and educational materials.',
  { medium: 'document', modes: ['template', 'design-editor', 'custom'], pricing: ['noc-template', 'fixed-package', 'quote'], packs: DOC, deliverables: ['PDF', 'Editable source (PPTX / DOCX / InDesign)'], services: ['design-studio', 'business-digital'], complexity: 3, days: [3, 10],
    notes: ['Structure before decoration: one idea per page or slide, headings that read as a summary.', 'Digital and print versions differ: RGB, hyperlinks and screen sizes vs CMYK, bleed and paper.'] },
  [
    cat('presentations', 'Presentations', 'Slide decks for pitching, selling and reporting.',
      {},
      [
        sub('decks', 'Decks', [
          t('pitch-deck', 'Pitch deck', 'A deck that pitches a business to investors, partners or clients.', { aka: ['investor deck', 'startup pitch', 'pitch presentation', 'fundraising deck'], ind: ['technology', 'finance', 'agriculture', 'corporate'], ex: ['pitch deck for investors', 'design our startup pitch'], specs: [SLIDE169], vars: ['Investor', 'Sales', 'Partnership'], rel: ['corporate-presentation', 'animated-presentation', 'business-proposal'] }),
          t('corporate-presentation', 'Corporate presentation', 'Company and sales presentations.', { aka: ['company presentation', 'powerpoint design', 'slides', 'sales deck', 'keynote'], ind: ['corporate', 'finance', 'technology'], ex: ['powerpoint for our board meeting', 'redesign our company slides'], specs: [SLIDE169], rel: ['presentation-template', 'pitch-deck'] }),
          t('presentation-template', 'Presentation template', 'A branded master template for a team to build its own decks.', { aka: ['powerpoint template', 'slide template', 'google slides template', 'master slides'], ind: ['corporate'], ex: ['powerpoint template with our branding'], specs: [SLIDE169], deliverables: ['PPTX master', 'Google Slides'], rel: ['corporate-document-templates'] }),
          t('church-presentation', 'Church service slides', 'Song lyric, sermon and announcement slides for services.', { aka: ['sermon slides', 'lyrics slides', 'church projection slides', 'announcement slides'], ind: ['religious'], ex: ['slides for our church service', 'sermon series slides'], specs: [SLIDE169], rel: ['sermon-series-graphics', 'youtube-live-graphics'] }),
        ]),
      ]),
    cat('business-documents', 'Business documents', 'Profiles, proposals, media kits and case studies.',
      {},
      [
        sub('profiles-proposals', 'Profiles and proposals', [
          t('company-profile', 'Company profile', 'A document presenting a company: services, track record, team and credentials.', { aka: ['corporate profile', 'company brochure', 'business profile', 'company portfolio', 'capability statement', 'corporate portfolio'], ind: ['corporate', 'manufacturing', 'real-estate', 'technology', 'agriculture'], ex: ['company profile for tenders', 'design our corporate profile'], specs: [A4, SLIDE169], vars: ['Print', 'Digital PDF', 'Interactive'], legacy: { catalogueSubcategory: 'company-profile', createCategory: 'documents' }, rel: ['company-profile-video', 'multi-page-brochure', 'presentation-folder'] }),
          t('business-proposal', 'Business proposal', 'A proposal or tender document laid out to win.', { aka: ['proposal', 'tender document', 'bid document', 'quotation document', 'digital proposal'], ind: ['corporate', 'technology', 'public-sector'], ex: ['design our proposal for a client', 'tender document design'], specs: [A4], legacy: { catalogueSubcategory: 'proposal' }, rel: ['company-profile', 'pitch-deck'] }),
          t('media-kit', 'Media kit and rate card', 'A media or press kit with audience, rates and assets.', { aka: ['press kit', 'epk', 'influencer media kit', 'advertising rate card'], ind: ['media', 'entertainment'], ex: ['media kit for my blog', 'epk for my music'], specs: [A4, SLIDE169], rel: ['price-list'] }),
          t('case-study', 'Case study', 'A designed case study of a project or client result.', { aka: ['project case study', 'success story'], ex: ['case study document for our project'], specs: [A4, SLIDE169], rel: ['customer-story-video'] }),
          t('interactive-catalogue', 'Digital brochure and interactive catalogue', 'A linked, screen-first brochure or catalogue (PDF or flipbook).', { aka: ['digital brochure', 'flipbook', 'interactive pdf', 'e-catalogue'], ind: ['retail', 'real-estate', 'hospitality'], ex: ['digital brochure we can send on whatsapp'], specs: [px('screen-a4', 'Screen A4 1240 × 1754', 1240, 1754, { formats: ['PDF'] }), SLIDE169], rel: ['product-catalogue', 'multi-page-brochure'] }),
        ]),
      ]),
    cat('reports', 'Reports & publications', 'Annual, research and impact reports and white papers.',
      { complexity: 4, days: [7, 21] },
      [
        sub('report-types', 'Reports', [
          t('annual-report', 'Annual report', 'The yearly report: narrative, financial statements and governance.', { aka: ['annual report design', 'yearly report', 'integrated report'], ind: ['finance', 'corporate', 'public-sector'], ex: ['design our annual report'], specs: [A4], vars: ['Print', 'Digital'], rel: ['infographic-report', 'report-cover'] }),
          t('research-report', 'Research report and white paper', 'Research findings, white papers and policy briefs.', { aka: ['white paper', 'policy brief', 'research publication', 'survey report'], ind: ['public-sector', 'technology', 'finance'], ex: ['layout for our research report'], specs: [A4], rel: ['infographic-report'] }),
          t('impact-report', 'Impact and sustainability report', 'CSR, ESG and NGO impact reports.', { aka: ['csr report', 'esg report', 'ngo report', 'donor report'], ind: ['public-sector', 'corporate', 'finance'], ex: ['impact report for our donors'], specs: [A4], rel: ['annual-report'] }),
          t('infographic-report', 'Infographic report', 'A report told mainly through charts and visuals.', { aka: ['data report', 'visual report'], ex: ['turn our data into a visual report'], specs: [A4, SLIDE169], rel: ['infographic', 'data-visualisation'] }),
          t('report-cover', 'Report cover', 'A cover for a report, thesis or document.', { aka: ['cover page', 'document cover', 'project cover page', 'thesis cover'], ex: ['cover page for my report'], specs: [A4], complexity: 1, days: [1, 2], modes: ['template', 'design-editor', 'custom'], legacy: { catalogueSubcategory: 'report-cover' }, rel: ['annual-report'] }),
        ]),
      ]),
    cat('learning', 'Learning & training materials', 'Manuals, guides, prospectuses and educational materials.',
      {},
      [
        sub('learning-docs', 'Learning', [
          t('training-manual', 'Training manual and handbook', 'Staff handbooks, SOPs, manuals and guides.', { aka: ['manual', 'handbook', 'employee handbook', 'sop document', 'user guide', 'instruction manual'], ind: ['corporate', 'healthcare', 'manufacturing'], ex: ['design our staff handbook', 'user manual for our product'], specs: [A4], rel: ['training-video', 'technical-illustration'] }),
          t('educational-material', 'Educational material', 'Lesson notes, flashcards, charts and teaching aids.', { aka: ['teaching aids', 'flashcards', 'lesson materials', 'classroom charts'], ind: ['education'], ex: ['flashcards for our pupils'], specs: [A4], rel: ['workbook', 'awareness-poster'] }),
          t('school-prospectus', 'School prospectus', 'A prospectus or admissions brochure for a school or university.', { aka: ['prospectus', 'admission brochure', 'school brochure'], ind: ['education'], ex: ['prospectus for our school'], specs: [A4, A5], rel: ['admission-campaign', 'multi-page-brochure'] }),
        ]),
      ]),
  ]);
