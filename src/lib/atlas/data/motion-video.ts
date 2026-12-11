import { cat, custom, fam, px, sub, t, V11, V169, V45, V4K, V916, vid } from '../build';

const ALPHA = vid('alpha-1080', 'With transparency 1920 × 1080 (ProRes 4444 / WebM)', 1920, 1080, { codec: 'ProRes 4444', formats: ['MOV', 'WebM'] });
const SOCIAL_VIDEO = [V916, V45, V11];
const MOTION_NOTES = ['Reads with the sound off: key words on screen.', 'Motion supports the message; the first second must already show the brand or the hook.'];

export const MOTION = fam('F', 'motion', 'Motion graphics & animation', 'Motion',
  'Animated logos, social motion, animated ads, broadcast graphics and animated explainers.',
  { medium: 'motion', modes: ['template', 'video-editor', 'custom'], pricing: ['noc-template', 'fixed-package', 'quote'], packs: ['brand-basics', 'message', 'style', 'video', 'timing'], deliverables: ['MP4 (H.264)', 'Source project on request'], services: ['video-motion'], complexity: 3, days: [3, 10], notes: MOTION_NOTES },
  [
    cat('brand-motion', 'Brand motion', 'Animated versions of the brand: logo animations and brand idents.',
      { packs: ['brand-basics', 'style', 'timing'], fields: ['duration', 'music'] },
      [
        sub('logo-animation', 'Logo animation', [
          t('logo-reveal', 'Animated logo reveal', 'A short animation that reveals the logo, for video intros, ends and screens.', {
            aka: ['animated logo', 'logo animation', 'logo intro', 'moving logo', 'logo sting', 'logo outro'], uses: ['Video openers and closers', 'Social intros', 'Event screens'], ind: ['corporate', 'media', 'religious', 'entertainment', 'technology'],
            ex: ['I want an animated version of my logo', 'logo animation for my videos', 'make my logo move'],
            specs: [{ ...V169, durationSec: [3, 5, 8] }, { ...V916, durationSec: [3, 5] }, ALPHA], vars: ['Minimal', 'Cinematic', 'With sound sting', 'Loop'], rel: ['primary-logo', 'brand-ident', 'youtube-intro', 'sonic-logo'],
          }),
          t('brand-ident', 'Brand ident animation', 'A longer animated brand signature used across campaigns and channels.', { aka: ['ident', 'brand animation', 'brand sting'], ind: ['media', 'corporate'], ex: ['brand ident for our tv adverts'], specs: [{ ...V169, durationSec: [5, 10] }, V4K], complexity: 4, rel: ['logo-reveal', 'tv-channel-ident'] }),
          t('animated-brand-elements', 'Animated brand elements', 'Animated patterns, icons and transitions for a brand’s videos.', { aka: ['motion toolkit', 'animated icons', 'brand transitions'], ex: ['animated elements for our brand videos'], specs: [ALPHA], deliverables: ['MOV with alpha', 'Lottie JSON'], complexity: 4, rel: ['brand-identity-system'] }),
        ]),
      ]),

    cat('social-motion', 'Social motion', 'Animated posts, stories, carousels and motion flyers for social feeds.',
      { packs: ['brand-basics', 'message', 'style', 'social', 'timing'], complexity: 2, days: [1, 4] },
      [
        sub('animated-social', 'Animated social', [
          t('animated-social-post', 'Animated social post', 'A short animated post or loop for the feed.', { aka: ['motion post', 'animated post', 'gif post', 'moving post'], ind: ['retail', 'hospitality', 'beauty', 'religious', 'finance'], ex: ['animated post for instagram', 'make my flyer move'], specs: SOCIAL_VIDEO.map((s) => ({ ...s, durationSec: [6, 10, 15] })), rel: ['instagram-post', 'motion-flyer'] }),
          t('motion-flyer', 'Motion flyer', 'An event or promo flyer brought to life with animation and music.', { aka: ['animated flyer', 'flyer video', 'moving flyer', 'video flyer'], ind: ['events', 'religious', 'entertainment', 'hospitality'], ex: ['animated flyer for our church event', 'video flyer for my party'], specs: [{ ...V916, durationSec: [10, 15, 30] }, { ...V45, durationSec: [10, 15] }], rel: ['event-flyer', 'animated-story'] }),
          t('animated-story', 'Animated story', 'Animated full-screen stories for Instagram, Facebook and WhatsApp.', { aka: ['story animation', 'animated status'], ex: ['animated whatsapp status'], specs: [{ ...V916, durationSec: [5, 10, 15] }], rel: ['instagram-story', 'whatsapp-status'] }),
          t('animated-carousel', 'Animated carousel', 'A carousel with motion slides.', { aka: ['motion carousel'], ex: ['carousel with animated slides'], specs: [{ ...V45, durationSec: [5, 10] }], rel: ['instagram-carousel'] }),
          t('reels-graphics', 'Reels graphics pack', 'Titles, captions styles and overlays for Reels and TikToks.', { aka: ['reel templates', 'caption styles', 'tiktok overlays', 'reels text animation'], ex: ['graphics pack for my reels'], specs: [ALPHA, V916], rel: ['instagram-reel', 'lower-thirds'] }),
          t('promo-loop', 'Promotional loop', 'A seamless looping animation for screens in-store, at events or online.', { aka: ['screen loop', 'in-store screen ad', 'looping video', 'tv screen promo'], ind: ['retail', 'hospitality', 'finance', 'healthcare'], ex: ['video to loop on the tv in my shop'], specs: [{ ...V169, durationSec: [10, 15, 30] }, V916], rel: ['menu-board'] }),
        ]),
      ]),

    cat('advertising-motion', 'Advertising motion', 'Animated ads for display, digital billboards and campaigns.',
      { packs: ['brand-basics', 'message', 'style', 'video', 'timing'], required: ['call_to_action'] },
      [
        sub('animated-ads', 'Animated ads', [
          t('display-ad-animation', 'Animated display ads (HTML5)', 'HTML5 or GIF animated banners for display networks.', { aka: ['html5 banners', 'animated banner ads', 'gif banners', 'rich media banner'], ind: ['finance', 'technology', 'retail'], ex: ['animated banner ads in all sizes'], specs: [px('html5-mpu', 'HTML5 300 × 250 (≤150 KB, ≤30 s)', 300, 250, { formats: ['HTML5 zip', 'GIF'], maxFileMb: 0.15, durationSec: [15, 30], status: 'industry-common' })], deliverables: ['HTML5 zip per size', 'GIF backup'], rel: ['display-ad-set'] }),
          t('digital-billboard-animation', 'Digital billboard animation', 'Motion artwork for LED billboards and DOOH screens, to the operator’s slot rules.', { aka: ['led billboard video', 'dooh animation', 'animated billboard'], ind: ['finance', 'technology', 'retail', 'entertainment'], ex: ['animated advert for an led billboard'], specs: [{ ...vid('led-map', 'Operator’s pixel map and slot length', 0, 0, { status: 'supplier', confirmWithSupplier: true }), durationSec: [6, 8, 10, 15] }], notes: ['Operators often forbid fast motion near roads; ask for their rules.'], rel: ['digital-billboard-artwork'] }),
          t('product-animation-ad', 'Product advert animation', 'An animated product advert built from product shots or 3D.', { aka: ['animated product ad', 'product motion ad'], ind: ['retail', 'manufacturing', 'beauty', 'technology'], ex: ['animated advert for my product'], specs: [...SOCIAL_VIDEO, V169].map((s) => ({ ...s, durationSec: [6, 15, 30] })), rel: ['3d-product-animation', 'product-commercial'] }),
          t('motion-explainer', 'Animated explainer video', 'A 2D animated video that explains a product, service or process.', { aka: ['explainer video', 'animated explainer', 'whiteboard animation', 'motion graphics video', '2d animation'], ind: ['technology', 'finance', 'healthcare', 'education', 'public-sector'], ex: ['animated video explaining how our app works', 'explainer video for our service'], specs: [{ ...V169, durationSec: [60, 90, 120] }, V916], packs: ['brand-basics', 'message', 'style', 'video', 'timing'], complexity: 4, days: [10, 25], rel: ['corporate-explainer', 'service-explainer'] }),
        ]),
      ]),

    cat('broadcast-motion', 'Broadcast motion', 'Channel identities, programme titles, lower thirds and broadcast packages.',
      { packs: ['brand-basics', 'style', 'video', 'timing'], fields: ['broadcast_specs'], notes: [...MOTION_NOTES, 'Deliver to the broadcaster’s spec sheet (frame rate, loudness, safe areas).'], complexity: 4 },
      [
        sub('broadcast', 'Broadcast graphics', [
          t('tv-channel-ident', 'TV channel identity', 'Channel idents, bumpers and promos for a TV or online channel.', { aka: ['channel ident', 'station ident', 'channel branding', 'tv bumper'], ind: ['media', 'religious'], ex: ['idents for our tv channel'], specs: [{ ...V169, fps: 25, durationSec: [5, 10, 20] }], rel: ['broadcast-package'] }),
          t('programme-opener', 'Programme opener and closer', 'Title sequences and end boards for a show.', { aka: ['show intro', 'programme intro', 'title opener', 'show outro'], ind: ['media', 'religious', 'entertainment'], ex: ['intro for our tv show', 'opener for our sunday programme'], specs: [{ ...V169, durationSec: [10, 20, 30] }], vars: ['Opener', 'Closer', 'Break bumper'], rel: ['film-title-sequence'] }),
          t('lower-thirds', 'Lower thirds', 'Name and title captions that animate on and off over video.', { aka: ['name strap', 'name caption', 'lower third', 'title bar'], ind: ['media', 'religious', 'corporate', 'events'], ex: ['name captions for our speakers', 'lower thirds for church livestream'], specs: [ALPHA], deliverables: ['MOV with alpha', 'Editable template (MOGRT / project)'], complexity: 2, rel: ['youtube-live-graphics', 'broadcast-package'] }),
          t('news-graphics', 'News graphics', 'Headline straps, tickers, map and data graphics for news.', { aka: ['news ticker', 'breaking news graphic', 'news package'], ind: ['media'], ex: ['graphics for our news bulletin'], specs: [ALPHA], rel: ['broadcast-package'] }),
          t('sports-graphics', 'Sports graphics', 'Scorebugs, line-ups and match graphics for sports broadcasts and socials.', { aka: ['scoreboard graphic', 'matchday graphics', 'line up graphic', 'score bug'], ind: ['sports', 'media'], ex: ['matchday graphics for our club'], specs: [ALPHA, px('matchday-social', 'Matchday 1080 × 1350', 1080, 1350)], rel: ['jersey-design'] }),
          t('broadcast-package', 'Broadcast graphics package', 'A full package: opener, lower thirds, transitions, end boards and screens.', { aka: ['broadcast package', 'show package', 'graphics package'], ind: ['media', 'religious'], ex: ['full graphics package for our programme'], specRule: 'per-component', complexity: 5, days: [15, 40], rel: ['programme-opener', 'lower-thirds', 'tv-channel-ident'] }),
        ]),
      ]),

    cat('presentation-motion', 'Presentation & data motion', 'Animated presentations, infographics and data stories.',
      { packs: ['brand-basics', 'message', 'document', 'style', 'timing'] },
      [
        sub('animated-info', 'Animated information', [
          t('animated-presentation', 'Animated presentation', 'A presentation with animated builds, exported as video or delivered as PowerPoint/Keynote.', { aka: ['animated slides', 'motion presentation', 'animated pitch'], ind: ['corporate', 'technology', 'finance'], ex: ['animate our pitch deck', 'video version of our presentation'], specs: [V169], deliverables: ['PPTX with animation', 'MP4'], rel: ['pitch-deck'] }),
          t('data-animation', 'Animated infographic and data visualisation', 'Charts and statistics that build and move.', { aka: ['animated infographic', 'animated chart', 'data video'], ind: ['finance', 'public-sector', 'media'], ex: ['animate the numbers from our annual report'], specs: [V169, V916], rel: ['infographic', 'data-visualisation'] }),
          t('corporate-explainer', 'Corporate explainer animation', 'An animated piece explaining a company, process or policy to staff or stakeholders.', { aka: ['process animation', 'policy explainer', 'internal explainer'], ind: ['corporate', 'finance', 'public-sector'], ex: ['animation explaining our new process to staff'], specs: [V169], complexity: 4, rel: ['motion-explainer', 'training-video'] }),
        ]),
      ]),
  ]);

const VIDEO_PACKS = ['brand-basics', 'message', 'style', 'video', 'timing'];

export const VIDEO = fam('G', 'video', 'Video, film & commercial production', 'Video',
  'Filmed and edited video: commercials, short-form content, corporate films, events, product videos, film and post-production.',
  { medium: 'video', modes: ['custom', 'production', 'video-editor'], pricing: ['quote', 'fixed-package'], packs: VIDEO_PACKS, deliverables: ['MP4 masters per aspect ratio', 'Subtitled versions on request'], services: ['video-motion'], complexity: 4, days: [7, 30],
    production: { methods: ['Pre-production (brief, script, storyboard)', 'Shoot', 'Edit', 'Grade', 'Sound mix'] },
    notes: ['A video template and a filmed production are different products: say which is being bought.', 'Release forms for everyone recognisable on camera; licensed music only.'] },
  [
    cat('commercials', 'Commercial advertising', 'TV and online commercials, brand films and campaign films.',
      { required: ['objective'], fields: ['objective', 'broadcast_specs'] },
      [
        sub('commercial', 'Commercials', [
          t('tv-commercial', 'TV commercial', 'A broadcast commercial delivered to the station’s technical spec.', { aka: ['tvc', 'tv advert', 'television commercial', 'tv ad'], ind: ['finance', 'manufacturing', 'technology', 'retail', 'public-sector'], ex: ['TV advert for our bank', 'television commercial'], specs: [{ ...V169, fps: 25, durationSec: [15, 30, 45, 60], note: 'Stations set loudness and file rules; Nigeria broadcast is 25 fps.' }], notes: ['Broadcast content needs regulator approval in many markets (e.g. ARCON vetting in Nigeria).'], complexity: 5, days: [20, 60], rel: ['social-media-commercial', 'radio-commercial', 'integrated-campaign'] }),
          t('social-media-commercial', 'Social media commercial', 'A short commercial made for social feeds, cut in vertical, square and wide.', { aka: ['social ad video', 'instagram video ad', 'facebook video ad', 'digital commercial'], ind: ['retail', 'beauty', 'hospitality', 'fashion', 'technology'], ex: ['video ad for instagram', 'short video advert for facebook'], specs: SOCIAL_VIDEO.map((s) => ({ ...s, durationSec: [6, 15, 30] })), complexity: 3, days: [5, 15], rel: ['social-ad-creative', 'product-commercial'] }),
          t('product-commercial', 'Product commercial', 'A short commercial that sells one product.', { aka: ['product advert', 'product video ad', 'short product video', 'promo video for product'], ind: ['retail', 'manufacturing', 'beauty', 'technology'], ex: ['I need a short video to promote my new product', 'commercial for our new drink'], specs: [...SOCIAL_VIDEO, V169].map((s) => ({ ...s, durationSec: [15, 30] })), vars: ['Short-form product advert', 'Hero product film'], rel: ['product-demo', 'product-animation-ad', 'product-launch-video'] }),
          t('service-commercial', 'Service commercial', 'A commercial for a service business: bank, clinic, school, logistics.', { aka: ['service advert', 'business promo video'], ind: ['finance', 'healthcare', 'education', 'automotive'], ex: ['promo video for my clinic'], specs: [V169, V916], rel: ['service-explainer'] }),
          t('youtube-pre-roll', 'YouTube pre-roll ad', 'In-stream video ads: skippable, non-skippable and 6-second bumpers.', { aka: ['pre roll', 'bumper ad', 'youtube ad', 'in-stream ad'], platforms: ['YouTube'], ex: ['youtube ad before videos'], specs: [{ ...V169, durationSec: [6, 15, 30] }], notes: ['Brand and hook in the first 5 seconds, before Skip appears.'], vars: ['Skippable', 'Non-skippable 15 s', 'Bumper 6 s'], rel: ['tv-commercial'] }),
          t('brand-film', 'Brand film', 'A longer cinematic film telling the brand’s story.', { aka: ['brand story video', 'manifesto film', 'brand documentary'], ind: ['corporate', 'fashion', 'hospitality', 'finance'], ex: ['a film that tells our brand story'], specs: [{ ...V169, durationSec: [60, 120, 180] }, V4K], complexity: 5, rel: ['company-profile-video', 'corporate-documentary'] }),
          t('campaign-film', 'Digital campaign film', 'The hero film of a campaign with cut-downs for each channel.', { aka: ['campaign video', 'hero film', 'cutdowns'], ex: ['hero film and cutdowns for our campaign'], specs: [V169, V916, V45, V11], complexity: 5, rel: ['campaign-adaptations', 'integrated-campaign'] }),
        ]),
      ]),

    cat('short-form', 'Short-form content', 'Reels, TikToks, Shorts and quick promotional videos.',
      { complexity: 2, days: [2, 7], packs: ['brand-basics', 'message', 'video', 'social', 'timing'], modes: ['video-editor', 'custom', 'production'] },
      [
        sub('short-video', 'Short video', [
          t('instagram-reel', 'Instagram Reel', 'A vertical short video for Instagram Reels.', { aka: ['reel', 'reels video', 'ig reel'], platforms: ['Instagram'], ex: ['make a reel for my business', 'edit my instagram reel'], specs: [{ ...V916, durationSec: [15, 30, 60, 90] }], rel: ['tiktok-video', 'youtube-short', 'instagram-reels-cover'] }),
          t('tiktok-video', 'TikTok video', 'A vertical short video for TikTok.', { aka: ['tiktok', 'tiktok content'], platforms: ['TikTok'], ex: ['tiktok videos for my brand'], specs: [{ ...V916, durationSec: [15, 30, 60] }], rel: ['instagram-reel'] }),
          t('youtube-short', 'YouTube Short', 'A vertical video under a minute for YouTube Shorts.', { aka: ['shorts', 'yt shorts'], platforms: ['YouTube'], ex: ['youtube shorts from our videos'], specs: [{ ...V916, durationSec: [15, 30, 60] }], rel: ['instagram-reel', 'video-versioning'] }),
          t('promo-reel', 'Promotional reel', 'A fast promotional video for a business, offer or location.', { aka: ['promo video', 'business reel', 'promotional video', 'advert video'], ind: ['hospitality', 'retail', 'real-estate', 'beauty'], ex: ['short promo video for my restaurant opening'], specs: SOCIAL_VIDEO.map((s) => ({ ...s, durationSec: [15, 30, 60] })), rel: ['social-media-commercial'] }),
          t('product-showcase-video', 'Product showcase video', 'Short clips showing a product from every angle, in use.', { aka: ['product video', 'product clips', 'unboxing video'], ind: ['retail', 'fashion', 'beauty'], ex: ['video showing my products'], specs: SOCIAL_VIDEO, rel: ['product-demo', 'ecommerce-photography'] }),
          t('announcement-video', 'Announcement video', 'A short video announcing news, a launch, opening or hire.', { aka: ['announcement reel', 'news video', 'coming soon video'], ex: ['video to announce our new branch'], specs: SOCIAL_VIDEO, rel: ['motion-flyer'] }),
          t('ugc-video', 'UGC-style creator video', 'Creator-style talking or demo videos for ads and social.', { aka: ['ugc', 'influencer video', 'testimonial style ad', 'creator content'], ind: ['beauty', 'retail', 'technology'], ex: ['ugc videos for our ads'], specs: [V916], notes: ['Paid creator content must be disclosed as an ad.'], rel: ['testimonial-video'] }),
        ]),
      ]),

    cat('corporate-video', 'Corporate video', 'Company profiles, interviews, recruitment, training and internal films.',
      {},
      [
        sub('corporate', 'Corporate films', [
          t('company-profile-video', 'Company profile video', 'A film introducing a company: who, what, proof and people.', { aka: ['corporate video', 'company video', 'about us video', 'corporate profile video'], ind: ['corporate', 'manufacturing', 'finance', 'real-estate', 'education'], ex: ['company profile video for our website', 'corporate video about our firm'], specs: [{ ...V169, durationSec: [60, 120, 180] }], rel: ['company-profile', 'brand-film'] }),
          t('corporate-interview', 'Corporate interview', 'Filmed interviews with leaders, staff or experts.', { aka: ['ceo interview', 'talking head video', 'leadership video'], ind: ['corporate', 'finance'], ex: ['film an interview with our MD'], specs: [V169], rel: ['testimonial-video'] }),
          t('recruitment-video', 'Recruitment video', 'Employer-brand films to attract applicants.', { aka: ['hiring video', 'careers video', 'employer brand video'], ind: ['corporate', 'technology'], ex: ['video for our careers page'], specs: [V169, V916], rel: ['recruitment-graphic', 'recruitment-campaign'] }),
          t('training-video', 'Training video', 'Instructional videos for staff, customers or students.', { aka: ['training film', 'how to video', 'e-learning video', 'tutorial video'], ind: ['corporate', 'education', 'healthcare'], ex: ['training videos for new staff'], specs: [V169], rel: ['training-manual', 'corporate-explainer'] }),
          t('internal-communication-video', 'Internal communication video', 'Videos for staff: town halls, announcements, culture.', { aka: ['internal video', 'staff video', 'town hall video'], ind: ['corporate'], ex: ['video message from the MD to staff'], specs: [V169], rel: ['corporate-poster'] }),
          t('corporate-documentary', 'Corporate documentary', 'A documentary-style film about a company, project or impact.', { aka: ['impact video', 'csr documentary', 'project documentary'], ind: ['corporate', 'public-sector', 'agriculture'], ex: ['documentary about our csr project'], specs: [V169, V4K], complexity: 5, days: [20, 60], rel: ['brand-film'] }),
        ]),
      ]),

    cat('event-production', 'Event production', 'Coverage, highlight films and livestreams for events.',
      { packs: ['event', 'video', 'timing'], required: ['event_date'] },
      [
        sub('event-video', 'Event video', [
          t('event-highlight-film', 'Event highlight film', 'A short edited film of an event’s best moments, for social and archives.', { aka: ['event recap', 'event highlights', 'event coverage video', 'recap video', 'aftermovie'], ind: ['events', 'corporate', 'religious', 'entertainment', 'education'], ex: ['highlight video of our conference', 'recap video for our launch event'], specs: [V169, V916], vars: ['Same-day edit', 'Recap 60–90 s', 'Full coverage'], rel: ['event-photography', 'conference-coverage'] }),
          t('conference-coverage', 'Conference coverage', 'Multi-camera recording of sessions with edited talks.', { aka: ['conference recording', 'session recording', 'multicam coverage'], ind: ['events', 'corporate', 'religious', 'education'], ex: ['record all the sessions at our summit'], specs: [V169], rel: ['livestream-package'] }),
          t('wedding-film', 'Wedding film', 'Cinematic wedding videography: highlight film and full ceremony.', { aka: ['wedding video', 'wedding videography', 'traditional wedding video', 'introduction video'], ind: ['events'], ex: ['video coverage of our wedding'], specs: [V169, V4K], rel: ['wedding-invitation', 'event-photography'] }),
          t('concert-film', 'Concert film', 'Filmed concert or performance with mixed audio.', { aka: ['concert video', 'live performance video', 'gospel concert recording'], ind: ['entertainment', 'religious'], ex: ['film our concert'], specs: [V169, V4K], complexity: 5, rel: ['event-poster'] }),
          t('livestream-package', 'Livestream production', 'Multi-camera live streaming with graphics to YouTube, Facebook or a website.', { aka: ['live streaming', 'livestream', 'live broadcast', 'church livestream'], ind: ['religious', 'events', 'corporate', 'education'], ex: ['stream our church service live', 'livestream our conference'], specs: [V169], fields: ['venue', 'event_date'], rel: ['youtube-live-graphics', 'lower-thirds'] }),
        ]),
      ]),

    cat('product-service-video', 'Product & service video', 'Demos, explainers, launches, testimonials and customer stories.',
      {},
      [
        sub('product-video', 'Product and service', [
          t('product-demo', 'Product demonstration video', 'A filmed or screen-recorded demonstration of a product in use.', { aka: ['product demo', 'how it works video', 'app demo video', 'screen recording demo'], ind: ['technology', 'manufacturing', 'retail'], ex: ['demo video of our app', 'video showing how our product works'], specs: [V169, V916], rel: ['product-explainer', 'product-showcase-video'] }),
          t('product-explainer', 'Product explainer video', 'A filmed or mixed-media explainer for one product.', { aka: ['product explainer'], ex: ['explainer for our new device'], specs: [V169], rel: ['motion-explainer', 'product-demo'] }),
          t('product-launch-video', 'Product launch video', 'The reveal film for a new product launch.', { aka: ['launch video', 'reveal video', 'teaser for product'], ind: ['technology', 'manufacturing', 'beauty', 'fashion'], ex: ['launch video for our new product'], specs: [V169, V916, V45], rel: ['product-commercial', 'product-launch-campaign'] }),
          t('service-explainer', 'Service explainer video', 'A video explaining how a service works and how to get it.', { aka: ['how it works video', 'service video'], ind: ['finance', 'healthcare', 'public-sector', 'technology'], ex: ['video explaining how to open an account with us'], specs: [V169, V916], rel: ['motion-explainer'] }),
          t('testimonial-video', 'Testimonial video', 'Customers or clients speaking about their experience.', { aka: ['customer testimonial', 'review video', 'client testimonial'], ex: ['testimonial videos from our customers'], specs: [V169, V916], notes: ['Real customers only, with written consent; never scripted as if spontaneous.'], rel: ['customer-story-video', 'ugc-video'] }),
          t('customer-story-video', 'Customer story video', 'A case-study film following one customer’s problem and result.', { aka: ['case study video', 'success story video'], ind: ['finance', 'technology', 'corporate'], ex: ['case study video with one of our clients'], specs: [V169], rel: ['testimonial-video', 'case-study'] }),
        ]),
      ]),

    cat('film-entertainment', 'Film & entertainment', 'Short films, trailers, title sequences, credits and film promotion.',
      { complexity: 5 },
      [
        sub('film', 'Film', [
          t('short-film', 'Short film', 'A narrative or documentary short.', { aka: ['short movie', 'skit', 'web series episode'], ind: ['entertainment', 'media'], ex: ['produce a short film', 'skit for our brand'], specs: [V169, V4K], rel: ['film-trailer'] }),
          t('film-trailer', 'Trailer and teaser', 'A trailer or teaser for a film, series or event.', { aka: ['movie trailer', 'teaser', 'promo trailer'], ind: ['entertainment', 'events'], ex: ['trailer for our movie', 'teaser video for our concert'], specs: [V169, V916], vars: ['Teaser', 'Trailer', 'Social cutdowns'], rel: ['film-poster', 'film-promo-campaign'] }),
          t('film-title-sequence', 'Title sequence', 'The opening titles of a film or series.', { aka: ['opening titles', 'main titles'], ind: ['entertainment'], ex: ['opening titles for our film'], specs: [V169, V4K], medium: 'motion', rel: ['programme-opener', 'credits-design'] }),
          t('credits-design', 'Credits design', 'End credits and credit blocks.', { aka: ['end credits', 'credit roll', 'billing block'], ind: ['entertainment'], ex: ['end credits for our film'], specs: [V169], medium: 'motion', complexity: 2, rel: ['film-title-sequence'] }),
          t('music-video', 'Music video', 'A music video for an artist or song.', { aka: ['music video', 'official video', 'visualizer'], ind: ['entertainment', 'religious'], ex: ['music video for my new single'], specs: [V169, V916], vars: ['Performance', 'Narrative', 'Lyric video', 'Visualizer'], rel: ['album-cover', 'audio-visualiser'] }),
        ]),
      ]),

    cat('post-production', 'Video editing & post-production', 'Editing, grading, effects, subtitles, sound and versioning of existing footage.',
      { modes: ['video-editor', 'custom'], packs: ['video', 'timing'], required: ['footage'], complexity: 2, days: [2, 7], pricing: ['fixed-package', 'quote'] },
      [
        sub('post', 'Post-production', [
          t('video-editing', 'Video editing', 'Editing supplied footage into a finished video.', { aka: ['edit my video', 'video editor', 'cut my video', 'edit footage'], ex: ['edit my video for youtube', 'I have footage, I need it edited'], specs: [V169, V916], rel: ['colour-grading', 'subtitling', 'video-versioning'] }),
          t('colour-grading', 'Colour grading', 'Correcting and grading the colour of footage.', { aka: ['color grading', 'colour correction', 'grade my video'], ex: ['colour grade our film'], specs: [V169, V4K], rel: ['video-editing'] }),
          t('visual-effects', 'Visual effects and compositing', 'VFX, compositing, clean-up, screen replacement and motion tracking.', { aka: ['vfx', 'compositing', 'green screen', 'motion tracking', 'rotoscoping', 'screen replacement'], ex: ['remove the background in my green screen video'], specs: [V169, V4K], complexity: 4, rel: ['photorealistic-compositing'] }),
          t('subtitling', 'Subtitles and captions', 'Subtitles, burnt-in captions and translations.', { aka: ['captions', 'subtitles', 'srt file', 'translation subtitles', 'closed captions'], ex: ['add captions to my videos', 'subtitles in french'], deliverables: ['SRT/VTT', 'Burnt-in MP4'], specRule: 'per-component', complexity: 1, days: [1, 3], rel: ['video-editing', 'video-versioning'] }),
          t('sound-design-video', 'Sound design and audio mix for video', 'Sound effects, music edit and final mix to loudness standards.', { aka: ['audio mixing', 'sound mixing', 'sound for video', 'audio cleanup'], ex: ['clean up the audio in my video'], medium: 'audio', specs: [custom('loudness', 'Loudness target (e.g. −23 LUFS broadcast, −14 LUFS online)', { status: 'industry-common', confirmWithSupplier: false })], rel: ['sound-design', 'audio-mixing'] }),
          t('video-versioning', 'Video resizing and versioning', 'Re-cutting one video into every aspect ratio, length and language needed.', { aka: ['resize video', 'cutdowns', 'reformat video', 'vertical version'], ex: ['make vertical and square versions of our ad'], specs: [V169, V916, V45, V11], rel: ['campaign-adaptations'] }),
        ]),
      ]),
  ]);
