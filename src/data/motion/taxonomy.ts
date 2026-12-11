// NowOpen Motion Graphics Bible — Layer 1: what is being created.
//
// Family → Category → (Subcategory) → Deliverable. Every leaf is a real thing a
// client commissions. Techniques (fade, glitch, 3D…) are NOT classified here;
// they live in dimensions.ts and attach to deliverables as a separate layer.
//
// Authoring conventions (scripts/motion/build.mjs expands these):
//   • A deliverable is a string, or an object when it needs synonyms or overrides.
//   • A leading "+" marks a deliverable added beyond the original brief because
//     real commissioning needs it (mostly African market formats). It is listed
//     in the coverage report as an addition.
//   • specs / form / apps / mode set on a category apply to everything below it
//     unless a subcategory or deliverable overrides them.
//   • Durations in names ("30-Second") become the deliverable's exact duration.
//   • Stable IDs are path slugs (family.category.subcategory.deliverable). Renaming
//     a deliverable changes its ID, so rename by adding a synonym instead.

/** How the deliverable is best produced on NowOpen Create. */
export type DeliveryMode =
  | 'template'      // can become a native, editable motion template
  | 'commissioned'  // needs a professional production; templates can cover parts
  | 'pre_rendered'  // specialised (3D, anamorphic, projection) — rendered asset, limited editing
  | 'asset'         // reusable production asset used inside other projects
  | 'package';      // a coordinated group of deliverables

export interface DeliverableSrc {
  name: string;
  synonyms?: string[];
  specs?: string[];
  form?: string;
  mode?: DeliveryMode;
  note?: string;
}
export type D = string | DeliverableSrc;

interface Defaults {
  specs?: string[];
  form?: string;
  apps?: string[];
  mode?: DeliveryMode;
  synonyms?: string[];
  /** Static (non-animated) products people may mean by the same words. */
  relatedStatic?: string[];
  /** Extra facts worth storing for this group (display technology etc.). */
  attributes?: Record<string, string>;
}
export interface SubcategorySrc extends Defaults { name: string; description?: string; deliverables: D[] }
export interface CategorySrc extends Defaults { name: string; description: string; subcategories?: SubcategorySrc[]; deliverables?: D[] }
export interface FamilySrc {
  code: string;
  name: string;
  short: string;            // slug root
  description: string;
  customerFacing: boolean;  // false = internal production asset catalogue
  industries: string[];     // INDUSTRIES ids
  categories: CategorySrc[];
}

const ALL_IND = ['food-and-hospitality', 'retail-and-commerce', 'technology-and-media', 'health-and-wellness', 'professional-services', 'trades-and-industry', 'education-and-community', 'arts-and-entertainment', 'government-and-public-sector', 'media-and-broadcasting'];
const BANNER_SPECS = ['iab-mrec', 'iab-leaderboard', 'iab-half-page', 'iab-mobile-banner'];

export const FAMILIES: FamilySrc[] = [
  // =========================================================================
  {
    code: '01', name: 'Digital & Online Advertising', short: 'digital',
    description: 'Animated communications for websites, online ad placements, email and indoor digital screens.',
    customerFacing: true, industries: ALL_IND,
    categories: [
      {
        name: 'Website Advertising Banners', description: 'Animated display ads sold on websites and ad networks.',
        specs: BANNER_SPECS, form: 'display-ad', apps: ['programmatic-display', 'website'], mode: 'template',
        synonyms: ['web banner', 'display ad', 'banner ad', 'google ad banner', 'online banner'],
        relatedStatic: ['Static web banner (JPG/PNG)'],
        deliverables: [
          { name: 'Animated Website Leaderboard', specs: ['iab-leaderboard'], synonyms: ['728x90', 'leaderboard banner'] },
          { name: 'Animated Medium Rectangle', specs: ['iab-mrec'], synonyms: ['300x250', 'mpu', 'mrec'] },
          { name: 'Animated Large Rectangle', specs: ['iab-large-rect'], synonyms: ['336x280'] },
          { name: 'Animated Half Page', specs: ['iab-half-page'], synonyms: ['300x600', 'half page ad'] },
          { name: 'Animated Skyscraper', specs: ['iab-skyscraper'], synonyms: ['120x600'] },
          { name: 'Animated Wide Skyscraper', specs: ['iab-wide-skyscraper'], synonyms: ['160x600'] },
          { name: 'Animated Mobile Banner', specs: ['iab-mobile-banner'], synonyms: ['320x50', 'mobile leaderboard'] },
          { name: 'Animated Mobile Interstitial', specs: ['iab-mobile-interstitial'], synonyms: ['320x480', 'interstitial ad'] },
          { name: 'Animated Full-Screen Ad', specs: ['iab-mobile-interstitial', 'web-hero-16x9'] },
          { name: 'Animated Billboard Display Ad', specs: ['iab-billboard'], synonyms: ['970x250'], note: '“Billboard” here is the IAB web size, not an outdoor billboard.' },
          'Animated Website Promotional Banner',
          { name: 'Animated Hero Banner', specs: ['web-hero-16x9'] },
          'Animated Website Announcement Strip',
          'Animated Website Sale Banner',
          'Animated Product Advertisement',
          'Animated Website CTA',
          { name: 'Animated HTML5 Display Ad', synonyms: ['html5 banner', 'rich media ad'], note: 'Delivered as an HTML5 package through a separate export workflow, not as video.' },
        ],
      },
      {
        name: 'Website & Landing Page Motion', description: 'Motion that lives on the brand\'s own website.',
        specs: ['web-hero-16x9', 'web-ui-lottie'], form: 'web-motion', apps: ['website'], mode: 'template',
        deliverables: [
          { name: 'Animated Website Hero Section', synonyms: ['hero video', 'homepage video'] },
          'Animated Landing Page Introduction', 'Animated Product Feature Section',
          { name: 'Animated Website Background', synonyms: ['website background video'] },
          'Animated Promotional Header', 'Animated Website Explainer', 'Animated Feature Demonstration',
          { name: 'Animated Website Loading Screen', specs: ['web-ui-lottie'], synonyms: ['loader', 'preloader animation'] },
          { name: 'Animated UI Illustration', specs: ['web-ui-lottie'] },
          'Animated Call-to-Action Section',
        ],
      },
      {
        name: 'Digital Campaign Advertising', description: 'Campaign creative built to run across several online placements.',
        specs: ['social-feed-1x1', 'social-feed-4x5', 'social-story-9x16', 'iab-mrec'], form: 'social-video', apps: ['paid-social-advertising', 'programmatic-display'], mode: 'template',
        deliverables: [
          'Animated Digital Campaign', 'Promotional Display Advertisement', 'Product Launch Advertisement', 'Brand Awareness Advertisement',
          { name: 'Retargeting Advertisement', synonyms: ['remarketing ad'] }, 'Seasonal Campaign Advertisement', 'Discount Campaign Animation',
          'Animated Promotional Offer', 'Lead Generation Advertisement', { name: 'App Download Advertisement', synonyms: ['app install ad'] }, 'Animated Campaign End Card',
        ],
      },
      {
        name: 'Email & Direct Digital Communication', description: 'Animation inside emails, newsletters and direct digital messages.',
        specs: ['email-header-gif'], form: 'email-motion', apps: ['email'], mode: 'template',
        deliverables: [
          'Animated Email Header', 'Animated Promotional Email Banner', { name: 'Animated Email Signature', specs: ['email-signature'] }, 'Animated Newsletter Header',
          'Animated Announcement Banner', 'Animated Product Launch Email Graphic', { name: 'Animated Email Event Invitation', synonyms: ['animated event invitation', 'e-invite'] }, { name: 'Animated Promotional GIF', synonyms: ['promo gif'] },
        ],
      },
      {
        name: 'Digital Screens & Presentation Advertising', description: 'Indoor screens owned or rented by a business.',
        specs: ['info-screen', 'dooh-portrait'], form: 'in-store-screen', apps: ['mall-and-retail', 'internal-communications'], mode: 'template',
        synonyms: ['digital signage', 'screen advert', 'tv screen in shop'],
        deliverables: [
          'Digital Screen Advert', { name: 'Digital Menu Board Animation', specs: ['menu-board'], synonyms: ['menu board', 'digital menu'] }, 'Digital Retail Display',
          'Animated Reception Screen', 'Animated Corporate Display', 'Animated Promotional Screen', 'Digital Information Screen', 'Animated Waiting Room Display',
        ],
      },
    ],
  },

  // =========================================================================
  {
    code: '02', name: 'Social Media & Content Platforms', short: 'social',
    description: 'Animated content classified by platform, placement and deliverable.',
    customerFacing: true, industries: ALL_IND,
    categories: [
      {
        name: 'Instagram', description: 'Stories, Reels and feed placements on Instagram.', mode: 'template',
        subcategories: [
          {
            name: 'Stories', specs: ['ig-story'], form: 'social-story', apps: ['social-story-status'],
            synonyms: ['ig story', 'insta story', 'story animation'],
            deliverables: [
              { name: 'Animated Instagram Story', synonyms: ['instagram story', 'animated story'] },
              { name: 'Product Promotion Story', synonyms: ['product story'] }, 'Business Announcement Story', 'Event Announcement Story',
              { name: 'Countdown Story', synonyms: ['countdown'] }, { name: 'Sale and Discount Story', synonyms: ['sale story', 'discount story', 'promo story'] },
              'Testimonial Story', 'Quote Story', { name: 'Question and Poll Story', synonyms: ['poll story'] }, 'New Product Story', 'Service Promotion Story',
              'Event Reminder Story', 'Brand Introduction Story', 'Animated Story Sequence',
              { name: '+Restaurant & Shop Opening Story', synonyms: ['opening story', 'grand opening story', 'restaurant opening story', 'store opening story'] },
            ],
          },
          {
            name: 'Reels', specs: ['ig-reel'], form: 'social-video', apps: ['short-form-vertical-video'],
            synonyms: ['reel', 'ig reel', 'insta reel'],
            deliverables: [
              'Reels Intro', 'Reels Outro', 'Reels Title Sequence', 'Reels Promotional Template', 'Reels Product Showcase', { name: 'Reels Advertisement', synonyms: ['reels ad'] },
              'Reels Explainer', 'Reels Testimonial', 'Reels Photo Montage', 'Reels Event Recap', 'Reels Text Animation', 'Reels Branded End Card',
            ],
          },
          {
            name: 'Feed', specs: ['social-feed-4x5', 'social-feed-1x1'], form: 'social-post', apps: ['social-feed'],
            synonyms: ['instagram post', 'ig post'],
            deliverables: [
              'Animated Instagram Post', 'Animated Announcement', 'Animated Promotional Post', 'Animated Product Post', 'Animated Quote Post',
              { name: 'Animated Carousel', synonyms: ['carousel'] }, 'Animated Testimonial', 'Animated Statistics Post', 'Animated Brand Introduction', 'Animated Campaign Post',
            ],
          },
        ],
      },
      {
        name: 'TikTok', description: 'Vertical video for TikTok organic and ads.', specs: ['tiktok-video'], form: 'social-video', apps: ['short-form-vertical-video'], mode: 'template',
        synonyms: ['tik tok', 'tiktok video'],
        deliverables: [
          'TikTok Intro', 'TikTok Outro', 'TikTok Promotional Video', { name: 'TikTok Product Advertisement', synonyms: ['tiktok ad'] }, 'TikTok Brand Announcement',
          'TikTok Text Animation', 'TikTok Explainer', 'TikTok Slideshow', 'TikTok Product Showcase', 'TikTok Campaign Creative', 'TikTok End Card',
        ],
      },
      {
        name: 'YouTube', description: 'Channel branding and video graphics for YouTube.', specs: ['yt-landscape'], form: 'channel-branding', apps: ['long-form-online-video'], mode: 'template',
        synonyms: ['youtube channel'],
        deliverables: [
          { name: 'Animated YouTube Intro', synonyms: ['youtube intro', 'channel intro', 'vlog intro'] }, { name: 'Animated YouTube Outro', synonyms: ['youtube outro'] },
          'Channel Ident', { name: 'Channel Trailer', form: 'social-video' }, { name: 'Subscribe Animation', synonyms: ['subscribe button animation'] }, 'Notification Animation',
          { name: 'Animated End Screen', synonyms: ['end screen'] }, 'Video Title Card', 'Chapter Introduction', 'Video Lower Third', 'Animated Video Background',
          { name: 'YouTube Shorts Intro', specs: ['yt-shorts'] }, { name: 'YouTube Shorts Outro', specs: ['yt-shorts'] },
          { name: 'YouTube Promotional Advertisement', form: 'social-video', synonyms: ['youtube ad', 'pre-roll ad'] }, 'Animated Channel Banner Concept',
        ],
      },
      {
        name: 'Facebook', description: 'Feed, story, reel and ad placements on Facebook.', specs: ['social-feed-4x5', 'social-feed-1x1'], form: 'social-post', apps: ['social-feed', 'paid-social-advertising'], mode: 'template',
        deliverables: [
          { name: 'Animated Facebook Story', specs: ['social-story-9x16'], form: 'social-story' }, 'Animated Facebook Feed Post',
          { name: 'Animated Facebook Cover Concept', specs: ['social-landscape-16x9'] }, { name: 'Animated Facebook Advertisement', form: 'social-video', synonyms: ['facebook ad'] },
          'Animated Facebook Event Promotion', 'Animated Facebook Product Promotion', { name: 'Animated Facebook Reel', specs: ['ig-reel'], form: 'social-video' }, 'Animated Campaign Announcement',
        ],
      },
      {
        name: 'LinkedIn', description: 'Professional and company content on LinkedIn.', specs: ['social-feed-1x1', 'social-landscape-16x9', 'social-feed-4x5'], form: 'social-post', apps: ['social-feed'], mode: 'template',
        deliverables: [
          'Animated Corporate Announcement', 'Animated Business Promotion', 'Animated Company Update', { name: 'Animated Recruitment Post', synonyms: ['hiring post', 'we are hiring'] },
          { name: 'Animated Infographic', form: 'data-viz' }, { name: 'Animated Business Statistics', form: 'data-viz' }, 'Animated Corporate Carousel',
          'Animated Professional Event Promotion', 'Animated Company Milestone',
        ],
      },
      {
        name: 'WhatsApp & Messaging Platforms', description: 'Status updates, broadcasts and stickers on messaging apps.', specs: ['whatsapp-status'], form: 'social-story', apps: ['messaging-apps', 'social-story-status'], mode: 'template',
        synonyms: ['whatsapp', 'status'],
        deliverables: [
          { name: 'Animated WhatsApp Status', synonyms: ['whatsapp status video'] }, 'Animated Business Status', 'Animated Promotional Status', 'Animated Product Announcement',
          { name: 'Animated WhatsApp Event Invitation', synonyms: ['animated event invitation', 'whatsapp invite'] }, 'Animated Discount Announcement', 'Animated Service Promotion', 'Animated Greeting Animation',
          { name: 'Animated GIF Sticker', specs: ['messaging-sticker'], synonyms: ['sticker', 'whatsapp sticker'] }, 'Animated Business Greeting',
        ],
      },
      {
        name: '+Animated Flyers & Posters', description: 'Flyer and poster designs brought to life for sharing on WhatsApp, Instagram and screens.',
        specs: ['social-feed-4x5', 'ig-story', 'whatsapp-status'], form: 'social-post', apps: ['messaging-apps', 'social-feed'], mode: 'template',
        synonyms: ['animated flyer', 'motion flyer', 'video flyer', 'moving flyer', 'animated poster'],
        relatedStatic: ['Printed flyer', 'Static social flyer (JPG/PNG)', 'Printed poster'],
        deliverables: [
          'Animated Event Flyer', 'Animated Birthday Flyer', 'Animated Concert Poster', 'Animated Club Flyer', { name: 'Animated Church Flyer', form: 'worship' },
          'Animated Conference Flyer', 'Animated Product Launch Flyer', 'Animated Corporate Poster', 'Animated Recruitment Poster', 'Animated Promotional Poster', 'Animated Sale Poster',
        ],
      },
      {
        name: 'X & Other Social Platforms', description: 'X (Twitter) and other networks.', specs: ['social-landscape-16x9', 'social-feed-1x1'], form: 'social-post', apps: ['social-feed'], mode: 'template',
        synonyms: ['twitter'],
        deliverables: [
          'Animated X Post', 'Animated X Campaign Graphic', 'Animated Social Announcement', 'Animated Promotional Graphic', 'Animated Community Update',
          { name: 'Animated Social Advertisement', form: 'social-video' }, 'Animated Campaign Loop',
        ],
      },
    ],
  },

  // =========================================================================
  {
    code: '03', name: 'Outdoor Advertising & Out-of-Home Motion', short: 'outdoor',
    description: 'Motion for digital screens in public spaces. A printed billboard or banner is a static design deliverable; only its digital-screen equivalent belongs here.',
    customerFacing: true, industries: ALL_IND,
    categories: [
      {
        name: 'Billboard Advertising', description: 'Digital LED billboards by roads, on buildings and in city centres.',
        specs: ['dooh-led-custom', 'dooh-landscape'], form: 'dooh', apps: ['roadside-and-highway'], mode: 'template',
        synonyms: ['billboard', 'led billboard', 'digital billboard', 'electronic billboard', 'led screen advert', 'dooh'],
        relatedStatic: ['Printed billboard (static artwork)', 'Billboard flex / vinyl print'],
        attributes: { display_technology: 'LED', audio: 'Not allowed on roadside screens', playback: 'Looping slot in a shared rotation' },
        deliverables: [
          'Digital LED Billboard Advertisement', 'Large-Format Digital Billboard', 'Urban Digital Billboard', 'Highway Digital Billboard', 'Roadside Digital Billboard',
          'Building-Mounted LED Billboard', { name: 'Digital Building Wrap', specs: ['dooh-spectacular'] }, { name: 'Digital Spectacular Display', specs: ['dooh-spectacular'] },
          'Animated Billboard Campaign', 'Animated Billboard Product Advertisement', 'Animated Billboard Brand Awareness Campaign',
          { name: 'Animated Billboard Countdown', note: 'Count to a real date shown on screen.' }, 'Animated Billboard Event Announcement', 'Animated Billboard Promotional Loop',
        ],
      },
      {
        name: 'Lamppost & Street Pole Advertising', description: 'Screens mounted on lampposts and smart poles along streets.',
        specs: ['dooh-portrait', 'dooh-led-custom'], form: 'dooh', apps: ['urban-street-furniture'], mode: 'template',
        synonyms: ['lamppost', 'lamp post', 'street pole', 'smart pole', 'pole screen'],
        relatedStatic: ['Printed lamppost banner'],
        attributes: { display_technology: 'LED / LCD', orientation: 'Usually portrait', sequencing: 'Runs can play in sequence along a street' },
        deliverables: [
          { name: 'Digital Lamppost Screen Advertisement', synonyms: ['lamppost screen advert', 'digital lamppost advert'] }, 'Animated Street Pole Display', 'Animated Smart Pole Advertisement',
          'Animated Streetlight Screen Campaign', { name: 'Sequential Digital Lamppost Campaign', note: 'A story told across consecutive poles.' }, 'Multi-Screen Street Pole Campaign',
        ],
      },
      {
        name: 'Street Furniture Digital Advertising', description: 'Bus shelters, kiosks and public information screens.',
        specs: ['dooh-portrait'], form: 'dooh', apps: ['urban-street-furniture'], mode: 'template',
        relatedStatic: ['Printed bus shelter poster (6-sheet)'],
        deliverables: [
          { name: 'Digital Bus Shelter Advertisement', synonyms: ['bus stop screen', 'bus shelter advert'] }, 'Digital Street Kiosk Advertisement', 'Digital Street Furniture Display',
          'Digital Public Information Screen', 'Animated Street Furniture Campaign', 'Animated Urban Display Advertisement',
        ],
      },
      {
        name: 'Transit Advertising', description: 'Screens in and on vehicles, stations and terminals.',
        specs: ['dooh-landscape', 'dooh-portrait'], form: 'dooh', apps: ['transit'], mode: 'template',
        relatedStatic: ['Vehicle wrap (printed)', 'Printed station poster'],
        deliverables: [
          'Digital Bus Advertising', 'Digital Bus Interior Screen', 'Digital Bus Exterior Screen', 'Digital Train Advertising', 'Digital Railway Station Display',
          'Digital Metro Advertising', { name: 'Digital Airport Advertising', synonyms: ['airport screen'] }, 'Digital Taxi Screen Advertising', { name: 'Digital Ride-Hailing Screen Advertisement', synonyms: ['uber screen', 'bolt screen', 'ride hailing', 'in-car screen', 'car screen'] },
          'Digital Transport Terminal Display', { name: '+Minibus Taxi / Matatu Screen Advertisement', synonyms: ['matatu screen', 'danfo screen', 'trotro screen', 'minibus screen'] },
          { name: '+BRT Station Screen Advertisement', synonyms: ['brt screen'] },
        ],
      },
      {
        name: 'Mall & Retail Outdoor Displays', description: 'Screens in and around shopping centres and storefronts.',
        specs: ['dooh-portrait', 'dooh-landscape', 'dooh-led-custom'], form: 'dooh', apps: ['mall-and-retail'], mode: 'template',
        deliverables: [
          { name: 'Shopping Mall LED Advertisement', synonyms: ['mall screen', 'mall led'] }, 'Mall Entrance Digital Display', 'Shopping Mall Atrium Screen', 'Digital Storefront Display',
          'Retail Window LED Animation', 'Digital Escalator Display', { name: 'Digital Lift Screen Advertisement', synonyms: ['elevator screen'] }, 'Digital Shopping Centre Directory Animation',
          { name: '+Petrol Station Forecourt Screen Advertisement', synonyms: ['filling station screen', 'fuel station screen'] },
        ],
      },
      {
        name: 'Large-Scale Architectural Displays', description: 'Facades, landmarks, projection and anamorphic content.',
        specs: ['dooh-spectacular'], form: 'dooh', apps: ['architectural-and-landmark'], mode: 'pre_rendered',
        deliverables: [
          'Building Facade LED Animation', 'Architectural LED Screen Advertising', { name: 'Building Projection Mapping Content', specs: ['projection-map'], synonyms: ['projection mapping'] },
          'Animated Landmark Display', { name: '3D Anamorphic Billboard Content', specs: ['dooh-anamorphic'], synonyms: ['anamorphic billboard', '3d billboard', 'forced perspective billboard'] },
          'Large-Scale Digital Installation', { name: 'Architectural Brand Projection', specs: ['projection-map'] },
        ],
      },
      {
        name: 'Airport & Public Infrastructure Displays', description: 'Airports, hospitals, campuses and public information networks.',
        specs: ['dooh-landscape', 'dooh-portrait', 'info-screen'], form: 'dooh', apps: ['airport', 'public-information'], mode: 'template',
        deliverables: [
          'Airport LED Advertising', 'Airport Arrival Display', 'Airport Departure Display', 'Airport Baggage Hall Advertising', 'Airport Digital Wayfinding',
          'Public Transport Information Screen', { name: 'Government Public Information Screen', form: 'public-info' }, 'Hospital Digital Information Display', 'University Digital Campus Display',
        ],
      },
      {
        name: '+Stadium & Sports Venue Displays', description: 'Perimeter boards and big screens at stadiums and arenas.',
        specs: ['dooh-led-custom'], form: 'dooh', apps: ['live-event-stage'], mode: 'template',
        synonyms: ['stadium', 'pitch side', 'perimeter board'],
        deliverables: [
          { name: '+Stadium LED Perimeter Board Animation', synonyms: ['pitch-side led', 'perimeter led'] }, '+Stadium Big Screen Advertisement', '+Arena Concourse Screen Advertisement',
        ],
      },
    ],
  },

  // =========================================================================
  {
    code: '04', name: 'Broadcast, Television & Radio Visuals', short: 'broadcast',
    description: 'Commercials, programme graphics and station identity for TV, plus visuals for radio and podcasts.',
    customerFacing: true, industries: ALL_IND,
    categories: [
      {
        name: 'Television Commercials', description: 'Paid spots sold in exact lengths.',
        specs: ['tv-hd-25', 'tv-hd-2997'], form: 'tv-commercial', apps: ['television-broadcast'], mode: 'commissioned',
        synonyms: ['tv advert', 'tv ad', 'tv commercial', 'television advert', 'tvc'],
        deliverables: [
          '5-Second TV Commercial', '10-Second TV Commercial', '15-Second TV Commercial', '20-Second TV Commercial', '30-Second TV Commercial',
          '45-Second TV Commercial', '60-Second TV Commercial', 'TV Product Advertisement', 'TV Brand Awareness Commercial', 'TV Corporate Advertisement',
          'TV Retail Advertisement', { name: 'TV Public Service Announcement', form: 'public-info', synonyms: ['psa'] }, 'TV Campaign Commercial', 'TV Promotional Spot',
          { name: 'TV Station Promotional Advert', synonyms: ['station promo'] },
          { name: '+TV Sponsorship Billboard', synonyms: ['sponsor tag', 'brought to you by'], note: 'Short sponsor credit around a programme.' },
          { name: '+Squeezeback / L-Band Advertisement', specs: ['broadcast-graphics-alpha'], synonyms: ['l-band', 'squeeze back'] },
        ],
      },
      {
        name: 'Television Programme Graphics', description: 'On-air graphics for shows, news and sport.',
        specs: ['broadcast-graphics-alpha', 'tv-hd-25'], form: 'broadcast-graphics', apps: ['television-broadcast', 'livestream'], mode: 'template',
        deliverables: [
          { name: 'TV Programme Opening Sequence', synonyms: ['show opener', 'programme intro'] }, 'Programme Title Animation', 'Programme Closing Sequence', 'Programme Transition',
          'Programme Segment Opener', 'Presenter Introduction', 'Guest Introduction', { name: 'Interview Name Strap', synonyms: ['name strap', 'name super'] },
          { name: 'Lower Third', synonyms: ['lower third', 'name strap', 'chyron', 'caption bar', 'super'] }, 'News Headline Graphic', { name: 'News Ticker', synonyms: ['ticker', 'crawl'] },
          'Breaking News Graphic', 'Weather Graphics', 'Sports Graphics', 'Programme Credits', { name: 'TV Station Ident', synonyms: ['station ident', 'channel ident'] },
          'Channel Logo Animation', { name: '+On-Screen Channel Bug', synonyms: ['dog', 'logo bug', 'watermark'] },
        ],
      },
      {
        name: 'Broadcast Packages', description: 'Matching sets of broadcast graphics for a show or channel.',
        specs: ['broadcast-graphics-alpha', 'tv-hd-25'], form: 'broadcast-graphics', apps: ['television-broadcast'], mode: 'package',
        deliverables: [
          'Complete News Graphics Package', 'Complete TV Programme Package', 'Sports Broadcast Package', 'Talk Show Graphics Package', 'Magazine Programme Package',
          'Entertainment Programme Package', 'Documentary Graphics Package', 'Television Station Branding Package', 'Broadcast Transition Package',
        ],
      },
      {
        name: 'Radio & Audio-First Promotions', description: 'Audio-led work with optional visual components.',
        specs: ['audiogram-square', 'audiogram-vertical'], form: 'audio-visual', apps: ['radio-and-podcast'], mode: 'template',
        deliverables: [
          'Radio Station Visual Ident', { name: 'Animated Radio Advert', note: 'Visual version of a radio spot for social and screens; the spot itself is an audio deliverable.' },
          'Podcast Intro', 'Podcast Outro', 'Podcast Guest Introduction', 'Podcast Episode Announcement', 'Audio Visualiser', { name: 'Music Promotion Video', form: 'social-video' },
          { name: 'Animated Audiogram', synonyms: ['audiogram'] }, 'Waveform Video', 'Radio Programme Promotional Video',
          { name: '+Radio Jingle / Audio Spot', specs: ['audio-only'], mode: 'commissioned', synonyms: ['jingle', 'radio ad'], note: 'Audio-only deliverable.' },
        ],
      },
    ],
  },

  // =========================================================================
  {
    code: '05', name: 'Film, Cinema & Video Production', short: 'film',
    description: 'Titles, promotion and storytelling graphics for films and documentaries.',
    customerFacing: true, industries: ['arts-and-entertainment', 'media-and-broadcasting', 'education-and-community'],
    categories: [
      {
        name: 'Film Titles', description: 'Openings, credits and title cards.', specs: ['film-hd-24', 'cinema-flat', 'cinema-scope'], form: 'film-titles', apps: ['cinema', 'streaming-and-festivals'], mode: 'template',
        deliverables: [
          { name: 'Cinematic Film Opening', synonyms: ['film intro'] }, { name: 'Main Title Sequence', synonyms: ['title sequence'], mode: 'commissioned' }, 'Film Logo Ident',
          'Opening Credits', { name: 'Closing Credits', synonyms: ['end credits', 'credit roll'] }, 'End Title', 'Chapter Title', 'Scene Introduction',
          'Documentary Title Sequence', 'Short Film Opener', { name: 'Feature Film Opener', mode: 'commissioned' }, { name: 'Film Production Company Ident', synonyms: ['production company logo'] },
        ],
      },
      {
        name: 'Film Promotional Materials', description: 'Trailers, teasers and release announcements.', specs: ['film-hd-24', 'ig-reel', 'social-feed-4x5'], form: 'film-titles', apps: ['streaming-and-festivals', 'social-feed'], mode: 'commissioned',
        deliverables: [
          { name: 'Movie Trailer', synonyms: ['trailer'] }, { name: 'Teaser Trailer', synonyms: ['teaser'] }, { name: 'Official Film Announcement', mode: 'template' }, { name: 'Film Release Announcement', mode: 'template' },
          'Character Introduction', { name: 'Cast Introduction', mode: 'template' }, 'Behind-the-Scenes Opener', { name: 'Film Premiere Announcement', mode: 'template' },
          'Film Festival Submission Promo', { name: 'Film Review Graphic', mode: 'template' },
        ],
      },
      {
        name: 'Cinematic Visual Effects & Motion Elements', description: 'Cinematic elements used inside film and video edits.', specs: ['asset-overlay-hd', 'film-hd-24'], form: 'film-titles', apps: ['production-asset'], mode: 'template',
        deliverables: [
          'Cinematic Logo Reveal', 'Title Reveal', 'Cinematic Text Reveal', 'Cinematic Frame',
          { name: 'Letterbox Treatment', synonyms: ['letterbox', 'cinema bars'] }, 'Camera HUD Graphics', 'Timecode Overlay', { name: 'Film Countdown', synonyms: ['film leader'] }, 'Cinematic Mask Transition',
        ],
      },
      {
        name: 'Documentary & Storytelling', description: 'Graphics that carry a documentary\'s story.', specs: ['film-hd-24', 'tv-hd-25'], form: 'film-titles', apps: ['streaming-and-festivals', 'television-broadcast'], mode: 'template',
        deliverables: [
          'Documentary Opening', 'Documentary Chapter Card', 'Documentary Lower Third', 'Location Introduction', 'Interview Graphics',
          { name: 'Animated Map Sequence', form: 'data-viz' }, { name: 'Documentary Data Visualisation', form: 'data-viz' }, 'Documentary End Credits', 'Documentary Promotional Teaser',
        ],
      },
    ],
  },

  // =========================================================================
  {
    code: '06', name: 'Corporate, Business & Institutional Motion', short: 'corporate',
    description: 'Identity, communication, sales and presentation motion for organisations.',
    customerFacing: true, industries: ALL_IND,
    categories: [
      {
        name: 'Corporate Identity', description: 'Animated logos and identity systems.', specs: ['yt-landscape', 'social-feed-1x1', 'ig-story'], form: 'logo-animation', apps: ['long-form-online-video', 'presentation', 'social-feed'], mode: 'template',
        synonyms: ['logo animation', 'animated logo', 'logo reveal', 'logo sting', 'logo intro'],
        relatedStatic: ['Logo design (static)', 'Brand identity design'],
        deliverables: [
          { name: 'Animated Corporate Logo', synonyms: ['animated logo'] }, { name: 'Corporate Brand Ident', synonyms: ['brand ident'] }, { name: 'Corporate Logo Sting', synonyms: ['logo sting', 'logo stinger'] },
          { name: 'Brand Story Animation', form: 'corporate' }, 'Corporate Identity Reveal', 'Company Name Animation', 'Brand Tagline Animation', 'Corporate Closing Sequence',
        ],
      },
      {
        name: 'Corporate Communication', description: 'News, culture and people communications.', specs: ['social-landscape-16x9', 'social-feed-1x1', 'presentation-16x9'], form: 'corporate', apps: ['internal-communications', 'social-feed'], mode: 'template',
        deliverables: [
          'Corporate Announcement', 'Company Introduction', { name: 'Company Profile Video', mode: 'commissioned', synonyms: ['company profile', 'corporate video'] }, 'Corporate Overview',
          'Corporate Milestone Announcement', 'Corporate Achievement Video', 'Corporate News Update', 'Internal Communication Video', 'Employee Announcement',
          { name: 'Recruitment Campaign Animation', synonyms: ['recruitment video', 'hiring video'] }, 'Corporate Testimonial',
        ],
      },
      {
        name: 'Business Development & Sales', description: 'Motion that wins customers and investors.', specs: ['presentation-16x9', 'social-landscape-16x9'], form: 'corporate', apps: ['presentation', 'website'], mode: 'template',
        deliverables: [
          'Product Sales Presentation', 'Service Introduction', 'Animated Service Catalogue', 'Business Pitch Video', { name: 'Investor Pitch Video', synonyms: ['investor video'] },
          'Startup Pitch Presentation', 'Animated Business Proposal', { name: 'Business Explainer', form: 'explainer' }, 'Sales Process Animation', 'Customer Journey Animation',
          { name: 'Company Statistics Animation', form: 'data-viz' },
        ],
      },
      {
        name: 'Corporate Presentations', description: 'Animated decks and slides.', specs: ['presentation-16x9'], form: 'presentation', apps: ['presentation'], mode: 'template',
        synonyms: ['pitch deck', 'slides', 'powerpoint animation', 'presentation'],
        relatedStatic: ['Static slide deck design'],
        deliverables: [
          'Animated Presentation Opener', 'Animated Presentation Transition', 'Animated Section Divider', 'Animated Infographic Slide', { name: 'Animated Data Chart', form: 'data-viz' },
          { name: 'Animated Financial Report', form: 'data-viz' }, { name: 'Animated Annual Report', form: 'data-viz' }, { name: 'Animated Investor Presentation', synonyms: ['animated pitch deck', 'investor pitch deck'] },
          'Corporate Event Presentation', 'Corporate Closing Slide',
        ],
      },
    ],
  },

  // =========================================================================
  {
    code: '07', name: 'Product, Retail & E-Commerce Motion', short: 'product',
    description: 'Motion that sells physical and digital products online and in store.',
    customerFacing: true, industries: ['retail-and-commerce', 'food-and-hospitality', 'technology-and-media', 'health-and-wellness', 'trades-and-industry'],
    categories: [
      {
        name: 'Product Advertising', description: 'Launches, reveals and product stories.', specs: ['social-feed-4x5', 'ig-reel', 'social-landscape-16x9'], form: 'product-video', apps: ['paid-social-advertising', 'website'], mode: 'template',
        deliverables: [
          { name: 'Product Launch Video', synonyms: ['launch video'] }, 'Product Reveal', 'Product Feature Animation', 'Product Demonstration', 'Product Benefits Animation', 'Product Comparison',
          { name: 'Product Explainer', form: 'explainer' }, 'Product Showcase', { name: 'Product Promotional Loop', specs: ['dooh-landscape', 'social-feed-1x1'] }, 'Product Testimonial', 'Product Announcement',
        ],
      },
      {
        name: 'E-Commerce', description: 'Product listings and online store promotion.', specs: ['social-feed-1x1', 'social-feed-4x5', 'ig-story'], form: 'product-video', apps: ['website', 'paid-social-advertising'], mode: 'template',
        deliverables: [
          'E-Commerce Product Video', 'Product Listing Animation', { name: 'Product Image Slideshow', form: 'slideshow' }, 'Product Detail Showcase', 'Product Discount Animation',
          'Shopping Campaign Animation', 'New Arrival Announcement', 'Limited Offer Animation', { name: 'Flash Sale Animation', synonyms: ['flash sale'] }, 'Online Store Promotion',
        ],
      },
      {
        name: 'Retail & In-Store Displays', description: 'Screens inside shops, supermarkets and restaurants.', specs: ['menu-board', 'dooh-portrait'], form: 'in-store-screen', apps: ['mall-and-retail'], mode: 'template',
        deliverables: [
          'Digital Retail Screen Advertisement', { name: 'Store Opening Announcement', synonyms: ['grand opening', 'shop opening'] }, 'Promotional Digital Menu', 'Retail Price Promotion',
          'Product Feature Screen', 'Digital Shelf Display', 'Seasonal Retail Campaign', 'Retail Brand Video',
        ],
      },
      {
        name: 'Industry-Specific Product Motion', description: 'Product commercials shaped by an industry\'s conventions.', specs: ['social-landscape-16x9', 'ig-reel', 'tv-hd-25'], form: 'product-video', apps: ['paid-social-advertising', 'television-broadcast'], mode: 'commissioned',
        deliverables: [
          'Food & Beverage Product Commercial', 'Fashion Product Commercial', 'Beauty Product Commercial', { name: 'Cosmetic Product Showcase', mode: 'template' }, 'Electronics Product Commercial',
          'Technology Product Demonstration', 'Automobile Product Advertisement', { name: 'Furniture Product Showcase', mode: 'template' }, 'Luxury Product Commercial', 'Consumer Goods Advertisement',
        ],
      },
    ],
  },

  // =========================================================================
  {
    code: '08', name: 'Events, Entertainment & Live Experiences', short: 'events',
    description: 'Promotion before, screens during and recaps after events and celebrations.',
    customerFacing: true, industries: ['arts-and-entertainment', 'food-and-hospitality', 'education-and-community', 'professional-services', 'technology-and-media'],
    categories: [
      {
        name: 'Event Promotion', description: 'Getting people to the event and thanking them after.', specs: ['ig-story', 'social-feed-4x5', 'ig-reel'], form: 'event-promo', apps: ['social-feed', 'social-story-status'], mode: 'template',
        deliverables: [
          'Event Announcement Video', 'Event Teaser', { name: 'Event Countdown', note: 'Count to the real event date, shown on screen.' }, 'Event Invitation', 'Event Registration Promotion',
          'Event Schedule Animation', 'Event Speaker Introduction', 'Event Sponsor Introduction', 'Event Reminder', { name: 'Event Recap', form: 'slideshow', synonyms: ['aftermovie', 'recap video'] },
          { name: 'Event Highlights', form: 'slideshow' }, 'Event Thank-You Video',
        ],
      },
      {
        name: 'Conference & Exhibition', description: 'Screens and graphics for conferences, summits and expos.', specs: ['stage-led-16x9', 'stage-led-custom', 'broadcast-graphics-alpha'], form: 'stage-screens', apps: ['conference-and-exhibition', 'live-event-stage'], mode: 'template',
        synonyms: ['conference screens', 'conference screen', 'conference led screen', 'conference led', 'summit graphics'],
        deliverables: [
          'Conference Opening Sequence', 'Conference Stage Opener', 'Conference Countdown', 'Speaker Lower Third', 'Speaker Introduction', 'Session Introduction',
          { name: 'Exhibition Screen Loop', synonyms: ['booth screen', 'stand loop'] }, 'Sponsor Screen Animation', 'Conference Transition', 'Conference Closing Sequence',
          { name: 'Conference Motion Graphics Package', mode: 'package', synonyms: ['conference package', 'event screen graphics'] },
        ],
      },
      {
        name: 'Stage & LED Screen Content', description: 'Content for main stages and LED walls.', specs: ['stage-led-custom', 'stage-led-16x9'], form: 'stage-screens', apps: ['live-event-stage'], mode: 'template',
        synonyms: ['led wall', 'stage screen', 'stage visuals', 'screen content'],
        deliverables: [
          'Main Stage LED Opener', { name: 'LED Wall Background Loop', synonyms: ['stage background'] }, 'Stage Countdown', 'Speaker Presentation Background', 'Event Logo Animation',
          'Stage Transition', 'Performance Visuals', { name: 'Concert LED Visuals', synonyms: ['vj loops', 'concert visuals'] }, 'Award Ceremony Opener', 'Award Winner Announcement',
          'Stage Sponsor Loop', 'Event Closing Visual',
        ],
      },
      {
        name: 'Entertainment & Celebrations', description: 'Concerts, festivals and personal milestones.', specs: ['ig-story', 'social-feed-4x5', 'whatsapp-status'], form: 'event-promo', apps: ['social-feed', 'messaging-apps'], mode: 'template',
        deliverables: [
          'Concert Promotion', 'Music Event Promotion', 'Festival Announcement', { name: 'Birthday Animation', synonyms: ['birthday video'] }, { name: 'Wedding Invitation Animation', synonyms: ['wedding e-invite', 'animated wedding invite'] },
          'Wedding Opening Sequence', 'Anniversary Animation', 'Graduation Animation', 'Celebration Announcement', 'Award Announcement', 'Holiday Greeting Animation',
          { name: '+Traditional Wedding Invitation Animation', synonyms: ['introduction ceremony', 'engagement ceremony invite', 'traditional marriage'] },
          { name: '+Naming Ceremony Animation', synonyms: ['child dedication'] },
          { name: '+Memorial & Funeral Announcement Animation', synonyms: ['obituary video', 'burial announcement', 'celebration of life'] },
        ],
      },
    ],
  },

  // =========================================================================
  {
    code: '09', name: 'Religious, Worship & Community Motion', short: 'faith',
    description: 'Motion for churches, mosques, ministries, charities and community organisations.',
    customerFacing: true, industries: ['education-and-community'],
    categories: [
      {
        name: 'Church & Ministry', description: 'Service graphics and promotion for churches and ministries.', specs: ['stage-led-16x9', 'ig-story', 'social-feed-4x5'], form: 'worship', apps: ['worship-service', 'social-feed', 'livestream'], mode: 'template',
        synonyms: ['church', 'ministry', 'sunday service'],
        deliverables: [
          'Church Service Opener', { name: 'Sunday Service Countdown', synonyms: ['service countdown'] }, { name: 'Worship Background Loop', synonyms: ['worship background', 'worship motion'] },
          'Sermon Series Opener', 'Sermon Title Animation', 'Scripture Animation', 'Bible Verse Animation', 'Prayer Session Background', 'Church Announcement', 'Church Event Invitation',
          'Church Conference Opener', 'Church Anniversary Animation', 'Church Testimony Video', 'Church Promotional Video', 'Ministry Brand Ident', 'Church Closing Sequence',
        ],
      },
      {
        name: 'Worship & Live Presentation', description: 'Screens during live worship and church conferences.', specs: ['stage-led-16x9', 'broadcast-graphics-alpha'], form: 'worship', apps: ['worship-service', 'livestream'], mode: 'template',
        deliverables: [
          { name: 'Worship Lyrics Animation', synonyms: ['lyrics slides'], note: 'Lyrics must be licensed (e.g. through a church copyright licence) or public domain.' },
          'Scripture Lower Third', 'Worship Speaker Introduction', 'Worship Night Opener', 'Stage LED Background', 'Prayer Countdown', 'Conference Speaker Graphics', 'Service Schedule Animation',
        ],
      },
      {
        name: 'Other Religious & Community Institutions', description: 'Other faiths, charities and community groups.', specs: ['social-feed-4x5', 'ig-story', 'social-landscape-16x9'], form: 'public-info', apps: ['social-feed', 'public-information'], mode: 'template',
        deliverables: [
          { name: '+Mosque Programme Announcement', form: 'worship' }, { name: '+Ramadan & Eid Greeting Animation', form: 'worship', synonyms: ['eid mubarak', 'ramadan kareem'] },
          'Community Event Announcement', 'Charity Campaign Animation', 'NGO Campaign Video', { name: 'Fundraising Campaign', synonyms: ['fundraiser'] },
          'Public Awareness Animation', 'Community Development Explainer', 'Social Impact Campaign',
        ],
      },
    ],
  },

  // =========================================================================
  {
    code: '10', name: 'Education, Training & Explainer Motion', short: 'education',
    description: 'Explainers, lessons, tutorials and instructional animation.',
    customerFacing: true, industries: ['education-and-community', 'technology-and-media', 'professional-services', 'health-and-wellness', 'government-and-public-sector'],
    categories: [
      {
        name: 'Explainer Videos', description: 'Short videos that explain one thing clearly.', specs: ['social-landscape-16x9', 'social-feed-1x1', 'ig-reel'], form: 'explainer', apps: ['website', 'social-feed'], mode: 'template',
        synonyms: ['explainer', 'explainer video', 'animated explainer'],
        deliverables: [
          '15-Second Explainer', '30-Second Explainer', '60-Second Explainer', { name: '90-Second Explainer', mode: 'commissioned' }, 'Product Explainer Video', 'Service Explainer',
          'Business Explainer Video', 'Technology Explainer', 'Process Explainer', { name: 'Animated Story Explainer', mode: 'commissioned' },
        ],
      },
      {
        name: 'Education', description: 'Teaching, courses and school promotion.', specs: ['presentation-16x9', 'social-landscape-16x9'], form: 'explainer', apps: ['classroom-and-e-learning'], mode: 'template',
        deliverables: [
          'Educational Lesson Opener', 'Training Video Opener', 'Animated Teaching Slides', { name: 'Educational Infographics', form: 'data-viz' }, 'Course Introduction', 'Course Lesson Introduction',
          'Tutorial Video Opener', 'Educational Diagram Animation', 'Animated Learning Module', 'Online Course Promotion', 'Academic Presentation',
          { name: 'School Promotional Video', mode: 'commissioned' }, { name: 'University Promotional Video', mode: 'commissioned' },
        ],
      },
      {
        name: 'Instructional & Demonstration', description: 'Step-by-step guidance and procedures.', specs: ['social-landscape-16x9', 'presentation-16x9'], form: 'explainer', apps: ['classroom-and-e-learning', 'internal-communications'], mode: 'template',
        deliverables: [
          'Step-by-Step Tutorial', { name: 'How-To Animation', synonyms: ['how to video'] }, 'Product Instruction', 'Process Demonstration', { name: 'Safety Instruction', synonyms: ['safety video', 'hse video'] },
          'Animated Workflow', { name: 'Software Tutorial Animation', form: 'app-demo' }, 'Training Procedure', 'Animated User Guide',
        ],
      },
    ],
  },

  // =========================================================================
  {
    code: '11', name: 'Infographics, Data & Information Visualisation', short: 'data',
    description: 'Charts, figures, maps and timelines in motion. Data should stay editable rather than baked into video.',
    customerFacing: true, industries: ALL_IND,
    categories: [
      {
        name: 'Animated Data & Statistics', description: 'Numbers, charts and dashboards.', specs: ['social-landscape-16x9', 'social-feed-1x1', 'presentation-16x9'], form: 'data-viz', apps: ['presentation', 'social-feed', 'website'], mode: 'template',
        synonyms: ['infographic', 'chart animation', 'data animation'],
        relatedStatic: ['Static infographic'],
        deliverables: [
          'Animated Statistics', 'Animated Numbers', { name: 'Animated Counters', synonyms: ['counter', 'number counter'] }, 'Animated Percentage', 'Animated Bar Chart', 'Animated Pie Chart',
          'Animated Line Chart', 'Animated Comparison', 'Animated Financial Data', 'Animated Business Performance', 'Animated Research Findings', 'Animated Survey Results',
          'Animated Population Data', 'Animated Dashboard', 'Animated Report Graphics',
        ],
      },
      {
        name: 'Processes, Timelines & Maps', description: 'Sequences, flows and places.', specs: ['social-landscape-16x9', 'presentation-16x9'], form: 'data-viz', apps: ['presentation', 'website'], mode: 'template',
        deliverables: [
          'Animated Timeline', 'Animated Process Diagram', 'Animated Flowchart', { name: 'Animated Geographic Map', synonyms: ['map animation'] }, 'Animated Location Map', 'Animated Historical Timeline',
        ],
      },
    ],
  },

  // =========================================================================
  {
    code: '12', name: 'Typography, Text & Editorial Motion', short: 'type',
    description: 'Text as the main creative product. Typography is also a technique used across every other family.',
    customerFacing: true, industries: ALL_IND,
    categories: [
      {
        name: 'Kinetic & Display Typography', description: 'Words that carry the whole piece.', specs: ['social-feed-1x1', 'ig-reel', 'social-landscape-16x9'], form: 'typography', apps: ['social-feed', 'short-form-vertical-video'], mode: 'template',
        synonyms: ['kinetic type', 'text animation', 'motion typography'],
        deliverables: [
          { name: 'Kinetic Typography Video', synonyms: ['kinetic typography'] }, 'Animated Headlines', { name: 'Animated Quotes', synonyms: ['quote video'] }, 'Animated Statements',
          'Word-by-Word Animation', 'Letter-by-Letter Animation', 'Typewriter Animation', 'Text Mask Reveal', { name: '3D Typography Animation', mode: 'pre_rendered' },
          'Liquid Typography', 'Glitch Typography', 'Rotating Typography', 'Editorial Typography', 'Animated Dates', { name: 'Lyric Typography', synonyms: ['lyric video'], note: 'Lyrics must be the client\'s own, licensed or public domain.' },
          'Text Collage', 'Text-Based Storytelling', 'Typography Logo Animation',
        ],
      },
      {
        name: 'Captions & Subtitles', description: 'Accessible on-screen text for speech.', specs: ['ig-reel', 'yt-landscape', 'broadcast-graphics-alpha'], form: 'typography', apps: ['short-form-vertical-video', 'long-form-online-video'], mode: 'template',
        deliverables: [{ name: 'Animated Captions', synonyms: ['captions', 'burned-in captions', 'tiktok captions'] }, { name: 'Animated Subtitles', synonyms: ['subtitles'] }],
      },
    ],
  },

  // =========================================================================
  {
    code: '13', name: 'Photo, Image & Slideshow Motion', short: 'photo',
    description: 'Motion built from the client\'s own photos and clips.',
    customerFacing: true, industries: ALL_IND,
    categories: [
      {
        name: 'Slideshows & Montages', description: 'Sequences of photos set to music.', specs: ['social-landscape-16x9', 'ig-reel', 'social-feed-1x1'], form: 'slideshow', apps: ['social-feed', 'long-form-online-video', 'live-event-stage'], mode: 'template',
        synonyms: ['slideshow', 'photo video', 'montage'],
        deliverables: [
          'Cinematic Photo Slideshow', 'Wedding Photo Slideshow', 'Birthday Photo Slideshow', 'Event Photo Montage', 'Corporate Photo Montage', 'Travel Photo Montage',
          'Product Photo Showcase', 'Fashion Photo Montage', 'Magazine-Style Photo Sequence', { name: 'Memories Video', synonyms: ['memories'] }, 'Photo-to-Video Montage',
          { name: '+Funeral & Memorial Tribute Slideshow', synonyms: ['tribute video', 'in loving memory'] },
        ],
      },
      {
        name: 'Frames, Layouts & Reveals', description: 'Animated ways to present one or a few images.', specs: ['social-feed-4x5', 'ig-story', 'social-landscape-16x9'], form: 'slideshow', apps: ['social-feed', 'social-story-status'], mode: 'template',
        deliverables: [
          'Polaroid Animation', 'Filmstrip Animation', 'Photo Collage Animation', { name: 'Split-Screen Photo Sequence', synonyms: ['split screen'] }, 'Animated Photo Frame',
          'Animated Image Gallery', { name: 'Picture-in-Picture', synonyms: ['pip'] }, { name: 'Before-and-After Animation', synonyms: ['before and after', 'before and after photo', 'before and after photos', 'before and after picture', 'before and after pictures'] }, 'Photo Reveal', 'Image Mask Reveal',
        ],
      },
      {
        // Added: customers bring several phone clips and want them on screen
        // together, which none of the photo-based entries above describe.
        name: '+Multi-Clip Video Layouts', description: 'Several of the client\'s own video clips on screen together or cut into one piece: grids, split screens, before-and-after and montages.',
        specs: ['ig-reel', 'social-feed-4x5', 'social-feed-1x1', 'social-landscape-16x9'], form: 'slideshow', apps: ['social-feed', 'social-story-status'], mode: 'template',
        synonyms: ['multi clip video', 'several clips'],
        deliverables: [
          { name: 'Video Collage', synonyms: ['collage video', 'video grid', 'grid video', 'clip collage', 'collage of clips', 'collage of videos'] },
          { name: 'Split-Screen Video', synonyms: ['split screen', 'split screen video', 'side by side video', 'duet video'] },
          { name: 'Before-and-After Video', synonyms: ['before and after video', 'transformation video'] },
          { name: 'Multi-Clip Video Montage', synonyms: ['clip montage', 'video montage', 'highlight montage'] },
        ],
      },
    ],
  },

  // =========================================================================
  {
    code: '14', name: 'Real Estate, Property & Architecture', short: 'property',
    description: 'Selling, launching and visualising property and buildings.',
    customerFacing: true, industries: ['professional-services', 'trades-and-industry'],
    categories: [
      {
        name: 'Property Marketing', description: 'Listings, launches and agent promotion.', specs: ['ig-reel', 'social-feed-4x5', 'social-landscape-16x9'], form: 'property', apps: ['social-feed', 'website'], mode: 'template',
        synonyms: ['real estate', 'property video', 'house for sale'],
        deliverables: [
          'Property Promotional Video', { name: 'Property Listing Video', synonyms: ['listing video'] }, 'Property Launch Announcement', 'Real Estate Advertisement', 'Property Feature Showcase',
          'Real Estate Agent Introduction', 'Property Investment Explainer', 'Development Project Introduction', { name: 'Property Location Map', form: 'data-viz' },
          'Estate Promotional Animation', 'Real Estate Statistics Animation',
        ],
      },
      {
        name: 'Architecture & Construction', description: 'Showing buildings, interiors and progress.', specs: ['social-landscape-16x9', 'yt-4k'], form: 'property', apps: ['website', 'presentation'], mode: 'commissioned',
        deliverables: [
          { name: 'Architectural Walkthrough', mode: 'pre_rendered', synonyms: ['3d walkthrough', 'flythrough'] }, { name: 'Interior Design Showcase', mode: 'template' },
          { name: 'Exterior Building Showcase', mode: 'template' }, 'Construction Progress Video', { name: 'Architectural 3D Visualisation', mode: 'pre_rendered', synonyms: ['3d render video'] },
        ],
      },
    ],
  },

  // =========================================================================
  {
    code: '15', name: 'Fashion, Beauty, Food & Lifestyle', short: 'lifestyle',
    description: 'Industry-led motion for fashion, beauty, hospitality and travel.',
    customerFacing: true, industries: ['retail-and-commerce', 'health-and-wellness', 'food-and-hospitality', 'arts-and-entertainment'],
    categories: [
      {
        name: 'Fashion', description: 'Collections, shows and fashion brands.', specs: ['ig-reel', 'social-feed-4x5'], form: 'product-video', apps: ['social-feed', 'short-form-vertical-video'], mode: 'template',
        deliverables: [
          { name: 'Fashion Campaign Video', mode: 'commissioned' }, 'Fashion Collection Reveal', { name: 'Fashion Show Opener', specs: ['stage-led-16x9'] }, 'Fashion Brand Ident',
          { name: 'Lookbook Animation', synonyms: ['lookbook'] }, 'Fashion Product Showcase', 'Clothing Launch Announcement', 'Fashion Sale Animation',
        ],
      },
      {
        name: 'Beauty', description: 'Cosmetics, skincare, salons and beauty services.', specs: ['ig-reel', 'ig-story', 'social-feed-4x5'], form: 'product-video', apps: ['social-feed', 'short-form-vertical-video'], mode: 'template',
        deliverables: [
          { name: 'Beauty Product Commercial Video', mode: 'commissioned' }, 'Cosmetic Product Reveal', 'Skincare Product Animation', 'Beauty Brand Ident',
          { name: 'Salon Promotional Video', synonyms: ['salon video', 'barbershop video'] }, 'Beauty Service Advertisement', 'Makeup Tutorial Opener',
        ],
      },
      {
        name: 'Food & Hospitality', description: 'Restaurants, food brands and hotels.', specs: ['ig-reel', 'ig-story', 'menu-board'], form: 'product-video', apps: ['social-feed', 'mall-and-retail'], mode: 'template',
        synonyms: ['restaurant', 'food', 'hotel'],
        deliverables: [
          { name: 'Restaurant Promotional Video', synonyms: ['restaurant video'] }, { name: 'Food Product Commercial', mode: 'commissioned' },
          { name: 'Animated Food Menu', specs: ['menu-board'], form: 'in-store-screen', synonyms: ['menu animation'] }, { name: 'Restaurant Opening Announcement', synonyms: ['restaurant opening'] },
          { name: 'Hotel Promotional Video', mode: 'commissioned' }, 'Hospitality Service Showcase', { name: 'Food Delivery Advertisement', synonyms: ['delivery ad'] },
          'Chef Introduction', { name: 'Recipe Animation', synonyms: ['recipe video'] }, 'Hospitality Campaign',
        ],
      },
      {
        name: 'Travel & Tourism', description: 'Destinations, hotels and travel services.', specs: ['ig-reel', 'social-landscape-16x9'], form: 'product-video', apps: ['social-feed', 'long-form-online-video'], mode: 'template',
        deliverables: [
          { name: 'Destination Promotional Video', mode: 'commissioned' }, 'Tourism Campaign', 'Hotel Showcase', 'Travel Agency Promotion', 'Travel Itinerary Animation',
          { name: 'Destination Map Animation', form: 'data-viz' }, 'Cultural Tourism Video', { name: 'Travel Recap', form: 'slideshow' },
        ],
      },
    ],
  },

  // =========================================================================
  {
    code: '16', name: 'Technology, Software & Digital Products', short: 'tech',
    description: 'Promoting and explaining apps, platforms and digital services by showing them in use.',
    customerFacing: true, industries: ['technology-and-media', 'professional-services'],
    categories: [
      {
        name: 'App & Software Motion', description: 'Screens of the product in use.', specs: ['social-landscape-16x9', 'ig-reel', 'web-ui-lottie'], form: 'app-demo', apps: ['website', 'paid-social-advertising'], mode: 'template',
        synonyms: ['app video', 'saas video', 'product demo', 'app demo'],
        deliverables: [
          'App Promotional Video', 'Software Promotional Video', { name: 'SaaS Product Explainer', synonyms: ['saas explainer'] }, 'App Feature Demonstration', 'Website Walkthrough',
          'UI/UX Demonstration', { name: 'App Onboarding Animation', specs: ['web-ui-lottie'] }, 'Mobile Screen Mockup Animation', 'Dashboard Demonstration', 'Software Tutorial',
          'Product Interface Reveal', 'Technology Brand Ident', 'AI Product Explainer', 'Digital Platform Launch Video', { name: 'Technology Product Commercial', mode: 'commissioned' },
          { name: '+Fintech & Mobile Money Promotion', synonyms: ['mobile money', 'payment app ad', 'ussd promo'] },
        ],
      },
    ],
  },

  // =========================================================================
  {
    code: '17', name: 'Transitions, Effects & Motion Assets', short: 'assets',
    description: 'Reusable production assets used inside other projects. An internal catalogue, not something most customers commission on its own.',
    customerFacing: false, industries: ALL_IND,
    categories: [
      {
        name: 'Transitions', description: 'Scene-to-scene transitions.', specs: ['asset-overlay-hd'], form: 'asset', apps: ['production-asset'], mode: 'asset',
        deliverables: ['Fade Transition', 'Dissolve Transition', 'Crossfade Transition', 'Wipe Transition', 'Slide Transition', 'Zoom Transition', 'Whip Pan Transition', 'Glitch Transition',
          'Blur Transition', 'Light Leak Transition', 'Film Burn Transition', 'Shape Transition', 'Mask Transition', 'Morph Transition', 'Seamless Transition', '3D Transition'],
      },
      {
        name: 'Overlays', description: 'Layers composited over footage.', specs: ['asset-overlay-hd'], form: 'asset', apps: ['production-asset'], mode: 'asset',
        deliverables: ['Film Grain', 'Dust', 'Smoke', 'Fog', 'Rain', 'Snow', 'Sparks', 'Particles', 'Light Leaks', 'Lens Flares', 'Vignette', 'Scanlines', 'Glitch Texture', 'Film Burn', 'Bokeh', 'Glow']
          .map((n) => `${n} Overlay`),
      },
      {
        name: 'Backgrounds', description: 'Looping backgrounds.', specs: ['asset-background-4k'], form: 'asset', apps: ['production-asset', 'live-event-stage'], mode: 'asset',
        deliverables: ['Animated Gradients', 'Abstract Backgrounds', 'Geometric Loops', 'Digital Grid', 'Particle Backgrounds', 'Organic Motion', 'Liquid Backgrounds', 'Cinematic Atmosphere', 'Ambient Backgrounds', 'Seamless Loops']
          .map((n) => `${n} (Background)`),
      },
      {
        name: 'Motion Elements', description: 'Graphic building blocks.', specs: ['asset-overlay-hd', 'web-ui-lottie'], form: 'asset', apps: ['production-asset'], mode: 'asset',
        deliverables: ['Animated Shapes', 'Animated Lines', 'Animated Arrows', 'Animated Callouts', 'Animated Frames', 'Animated Borders', 'Animated Icons', 'Animated Stickers (Element)', 'Decorative Elements', 'UI Components'],
      },
    ],
  },

  // =========================================================================
  {
    code: '18', name: '2D, 3D, CGI & Specialised Animation', short: 'animation',
    description: 'Character, illustration, 3D and specialist techniques sold as their own deliverables.',
    customerFacing: true, industries: ALL_IND,
    categories: [
      {
        name: '2D Animation', description: 'Drawn and illustrated animation.', specs: ['social-landscape-16x9', 'ig-reel'], form: 'animation-special', apps: ['social-feed', 'website'], mode: 'commissioned',
        synonyms: ['cartoon', '2d animation', 'animated cartoon'],
        deliverables: [
          'Character Animation', 'Character Introduction Animation', { name: 'Animated Mascot', synonyms: ['mascot'] }, 'Illustrated Explainer', { name: 'Animated Illustration', mode: 'template' },
          { name: '2D Logo Animation', mode: 'template' }, '2D Scene Animation', { name: '2D Icon Animation', mode: 'template' }, { name: 'Animated Sticker', specs: ['messaging-sticker'], mode: 'template' }, 'Motion Comic',
        ],
      },
      {
        name: '3D & CGI', description: 'Modelled, lit and rendered 3D.', specs: ['social-landscape-16x9', 'yt-4k', 'ig-reel'], form: 'animation-special', apps: ['paid-social-advertising', 'television-broadcast'], mode: 'pre_rendered',
        synonyms: ['3d', 'cgi', '3d animation'],
        deliverables: [
          { name: '3D Logo Reveal', synonyms: ['3d logo'] }, '3D Typography', '3D Product Reveal', '3D Product Commercial', '3D Packaging Animation', '3D Object Rotation', '3D Abstract Animation',
          '3D Environment Animation', 'CGI Product Advertisement', '3D Architectural Visualisation', '3D Brand Environment', '3D Object Transition',
        ],
      },
      {
        name: 'Specialised Animation', description: 'Specialist techniques and formats.', specs: ['social-landscape-16x9'], form: 'animation-special', apps: ['paid-social-advertising', 'architectural-and-landmark'], mode: 'pre_rendered',
        deliverables: [
          'Stop-Motion Style Animation', 'Claymation Style Animation', 'Cutout Animation', 'Morphing Animation', 'Rotoscope-Style Animation', 'Motion Capture-Based Animation',
          { name: 'Projection Mapping Show Content', specs: ['projection-map'] }, { name: 'Anamorphic 3D Advertising Content', specs: ['dooh-anamorphic'] },
        ],
      },
    ],
  },

  // =========================================================================
  {
    code: '19', name: 'Public Information, Government & Social Impact', short: 'public',
    description: 'Campaigns that inform, protect or mobilise the public.',
    customerFacing: true, industries: ['government-and-public-sector', 'education-and-community', 'health-and-wellness'],
    categories: [
      {
        name: 'Public Information & Campaigns', description: 'Government, health, civic and NGO communication.', specs: ['social-feed-1x1', 'ig-reel', 'tv-hd-25', 'dooh-landscape'], form: 'public-info', apps: ['public-information', 'social-feed', 'television-broadcast'], mode: 'template',
        synonyms: ['psa', 'awareness campaign', 'sensitisation'],
        deliverables: [
          { name: 'Public Service Announcement', synonyms: ['public service announcement', 'psa'] }, 'Government Campaign Video', 'Public Health Awareness Animation', 'Road Safety Campaign',
          'Environmental Awareness Animation', { name: 'Emergency Information Graphic', note: 'Only with words from the issuing authority.' }, 'Public Information Screen Content',
          'Census Awareness Video', { name: 'Civic Education Animation', synonyms: ['voter education'] }, 'Community Campaign', 'NGO Awareness Video', 'Charity Fundraising Video',
          'Social Impact Explainer', 'Development Programme Announcement', 'Public Event Announcement',
        ],
      },
    ],
  },

  // =========================================================================
  {
    code: '20', name: 'Complete Motion Branding & Campaign Systems', short: 'packages',
    description: 'Coordinated groups of deliverables that share one identity. Each package links to its parts.',
    customerFacing: true, industries: ALL_IND,
    categories: [
      {
        name: 'Motion Packages', description: 'Multi-deliverable systems.', form: 'campaign-package', apps: ['social-feed', 'television-broadcast', 'live-event-stage'], mode: 'package',
        synonyms: ['package', 'campaign', 'full campaign', 'brand kit'],
        deliverables: [
          { name: 'Corporate Motion Identity System', synonyms: ['corporate motion identity package', 'motion identity', 'motion branding'] }, { name: 'Product Launch Campaign Package', synonyms: ['launch campaign'] },
          { name: 'Event Motion Package', synonyms: ['event package'] }, { name: 'Broadcast Identity Package', synonyms: ['channel branding package'] },
          'Social Media Motion Package', 'Advertising Campaign Motion Package', 'Retail Promotion Package', 'Channel Branding Package (Online)',
        ],
      },
    ],
  },
];

/** Package contents: package deliverable name → names of deliverables it bundles. */
export const PACKAGE_COMPONENTS: Record<string, string[]> = {
  'Corporate Motion Identity System': ['Animated Corporate Logo', 'Corporate Brand Ident', 'Programme Transition', 'Lower Third', 'Corporate Closing Sequence', 'Animated Instagram Post', 'Animated Presentation Opener'],
  'Product Launch Campaign Package': ['Teaser Trailer', 'Product Reveal', 'Product Feature Animation', 'Product Promotion Story', 'Reels Promotional Template', 'Animated Website Promotional Banner', 'Animated Billboard Product Advertisement', 'Animated Campaign End Card'],
  'Event Motion Package': ['Event Announcement Video', 'Event Countdown', 'Main Stage LED Opener', 'Speaker Introduction', 'Stage Transition', 'LED Wall Background Loop', 'Stage Sponsor Loop', 'Conference Closing Sequence'],
  'Broadcast Identity Package': ['TV Station Ident', 'TV Programme Opening Sequence', 'Lower Third', 'Programme Transition', 'News Ticker', 'Programme Credits'],
  'Social Media Motion Package': ['Animated Instagram Story', 'Reels Intro', 'Reels Outro', 'Animated Instagram Post', 'TikTok End Card', 'Animated WhatsApp Status'],
  'Advertising Campaign Motion Package': ['30-Second TV Commercial', 'Reels Advertisement', 'Animated Medium Rectangle', 'Digital LED Billboard Advertisement', 'Animated Campaign End Card'],
  'Retail Promotion Package': ['Flash Sale Animation', 'Sale and Discount Story', 'Digital Retail Screen Advertisement', 'Animated Website Sale Banner', 'Animated Discount Announcement'],
  'Channel Branding Package (Online)': ['Animated YouTube Intro', 'Animated YouTube Outro', 'Subscribe Animation', 'Animated End Screen', 'Video Lower Third', 'YouTube Shorts Intro'],
  'Conference Motion Graphics Package': ['Conference Opening Sequence', 'Conference Countdown', 'Speaker Lower Third', 'Session Introduction', 'Sponsor Screen Animation', 'Conference Closing Sequence'],
  'Complete News Graphics Package': ['TV Programme Opening Sequence', 'News Headline Graphic', 'Lower Third', 'News Ticker', 'Breaking News Graphic', 'Programme Transition'],
};

/** Industry vocabulary that means the same thing. Used by search and the classifier. */
export const TERM_SYNONYMS: string[][] = [
  ['digital billboard', 'led billboard', 'electronic billboard', 'dooh billboard', 'screen billboard'],
  ['tv advert', 'tv commercial', 'tv ad', 'television commercial', 'tvc'],
  ['logo sting', 'logo reveal', 'logo stinger', 'logo animation', 'animated logo', 'logo intro'],
  ['story animation', 'animated instagram story', 'ig story', 'insta story'],
  ['lower third', 'name strap', 'name super', 'chyron', 'caption bar'],
  ['motion flyer', 'animated flyer', 'video flyer', 'moving flyer'],
  ['led wall', 'stage screen', 'stage led', 'screen wall'],
  ['digital signage', 'digital display advertising', 'screen advert', 'dooh'],
  ['explainer', 'explainer video', 'animated explainer'],
  ['reel', 'reels', 'instagram reel'],
  ['whatsapp status', 'status video', 'status'],
  ['slideshow', 'photo montage', 'photo video'],
  ['lamppost', 'lamp post', 'street light pole', 'smart pole'],
  ['matatu', 'danfo', 'trotro', 'minibus taxi'],
  ['web banner', 'display ad', 'banner ad', 'online banner'],
  ['intro', 'opener', 'opening sequence'],
  ['outro', 'end card', 'closing sequence'],
];

/** Words that make a request clearly motion, and words that make it clearly static. */
export const MOTION_SIGNALS = ['reveal', 'stinger', 'animated', 'animation', 'animate', 'motion', 'moving', 'video', 'reel', 'gif', 'led', 'digital', 'screen', 'loop', 'intro', 'outro', 'sting', 'commercial', 'tvc', 'second', 'seconds', 'sec', 'countdown', 'trailer', 'teaser', 'ident', 'lower third', 'ticker', 'visualiser', 'explainer', 'slideshow', 'montage', '3d', 'cgi', 'tiktok', 'status', 'story', 'stories'];
export const STATIC_SIGNALS = ['print', 'printed', 'flex', 'vinyl', 'poster', 'flyer', 'banner print', 'jpg', 'png', 'pdf', 'static', 'artwork for print'];
