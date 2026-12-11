import { cat, custom, fam, px, sub, t, V169, V4K, V916 } from '../build';

export const CAMPAIGNS = fam('M', 'campaigns', 'Advertising campaigns & creative strategy', 'Campaigns',
  'Campaign concepts and their adaptations across channels: one idea, many deliverables.',
  { medium: 'strategy', modes: ['custom'], pricing: ['quote', 'retainer'], packs: ['brand-basics', 'campaign', 'message', 'style', 'timing'], deliverables: ['Campaign concept', 'Key visual', 'Adaptations per channel', 'Media and rollout plan on request'], services: ['marketing-campaigns'], complexity: 5, days: [10, 45],
    notes: ['A campaign is a package of typed deliverables: each adaptation is ordered as its own Atlas type, with its own spec.', 'Claims must be true and provable; regulated sectors (finance, health, alcohol, politics) need approval before release.'] },
  [
    cat('campaign-types', 'Campaign types', 'Campaigns by objective.',
      {},
      [
        sub('by-objective', 'By objective', [
          t('brand-awareness-campaign', 'Brand awareness campaign', 'A campaign to make a brand known and remembered.', { specRule: 'per-component', aka: ['awareness campaign', 'brand campaign'], ex: ['campaign to make people know our brand'], rel: ['integrated-campaign', 'outdoor-campaign'] }),
          t('product-launch-campaign', 'Product launch campaign', 'Teaser, launch and sustain creative for a new product.', { specRule: 'per-component', aka: ['launch campaign', 'new product campaign'], ind: ['manufacturing', 'technology', 'beauty', 'retail'], ex: ['campaign to launch our new product'], rel: ['product-launch-video', 'campaign-key-visual'] }),
          t('business-opening-campaign', 'Business opening campaign', 'Everything to announce a new shop, branch or restaurant, online and on the street.', { specRule: 'per-component', aka: ['grand opening campaign', 'opening promotion', 'launch of new branch'], ind: ['hospitality', 'retail', 'beauty', 'healthcare'], ex: ['I need something to promote my restaurant opening on the streets and online', 'promote the opening of our new branch'], rel: ['instagram-post', 'promotional-flyer', 'flex-banner', 'promo-reel'] }),
          t('seasonal-campaign', 'Seasonal and holiday campaign', 'Creative for festive seasons: Christmas, Easter, Ramadan and Eid, Independence, Valentine’s, Black Friday.', { specRule: 'per-component', aka: ['festive campaign', 'christmas campaign', 'ramadan campaign', 'black friday campaign', 'detty december'], ind: ['retail', 'hospitality', 'finance'], ex: ['christmas promo campaign', 'black friday sale creatives'], rel: ['greeting-card', 'retail-campaign'] }),
          t('retail-campaign', 'Retail promotion campaign', 'Sales, price and promo campaigns for stores and brands.', { specRule: 'per-component', aka: ['sales promotion', 'promo campaign', 'consumer promo', 'buy and win promo'], ind: ['retail', 'manufacturing'], ex: ['promo campaign in supermarkets'], rel: ['in-store-campaign', 'seasonal-campaign'] }),
          t('public-awareness-campaign', 'Public awareness campaign', 'Health, safety and civic campaigns for governments and NGOs.', { specRule: 'per-component', aka: ['awareness campaign', 'public enlightenment campaign', 'health campaign', 'sensitisation campaign'], ind: ['public-sector', 'healthcare'], ex: ['campaign to raise awareness about malaria'], rel: ['awareness-poster', 'radio-commercial'] }),
          t('political-campaign', 'Political campaign creative', 'Lawful election and advocacy materials: posters, banners, flyers, social and outdoor.', { specRule: 'per-component', aka: ['election campaign', 'campaign posters', 'political posters', 'candidate branding', 'campaign materials'], ind: ['public-sector'], ex: ['campaign posters for my election', 'branding for a governorship candidate'], notes: ['Follow the electoral commission’s timelines and content rules (e.g. INEC in Nigeria); no misleading or defamatory content.'], rel: ['event-logo', 'handbill', 'lamppost-banner', 'branded-tshirt'] }),
          t('event-campaign', 'Event campaign', 'Promotion of an event before, during and after.', { specRule: 'per-component', aka: ['event promotion', 'event marketing', 'concert promotion', 'church programme publicity'], ind: ['events', 'religious', 'entertainment'], ex: ['publicity for our crusade', 'promote our concert everywhere'], rel: ['event-flyer', 'motion-flyer', 'event-backdrop', 'conference-branding'] }),
          t('recruitment-campaign', 'Recruitment campaign', 'Employer-brand and hiring campaigns.', { specRule: 'per-component', aka: ['hiring campaign', 'we are hiring campaign'], ind: ['corporate', 'technology'], ex: ['campaign to hire 50 sales agents'], rel: ['recruitment-graphic', 'recruitment-video'] }),
          t('admission-campaign', 'School admission campaign', 'Admissions and enrolment campaigns for schools and universities.', { specRule: 'per-component', aka: ['admission campaign', 'enrolment drive', 'admission flyer', 'admission is ongoing'], ind: ['education'], ex: ['admission campaign for our school', 'admission ongoing flyer and banner'], rel: ['school-prospectus', 'promotional-flyer', 'flex-banner'] }),
          t('fundraising-campaign', 'Fundraising campaign', 'Appeals for charities, churches and causes.', { specRule: 'per-component', aka: ['donation campaign', 'appeal', 'building fund campaign', 'crowdfunding campaign'], ind: ['public-sector', 'religious'], ex: ['campaign for our church building fund'], rel: ['impact-report'] }),
          t('estate-launch-campaign', 'Real estate launch campaign', 'Launch creative for an estate or development: billboards, brochures, site signage, ads, visuals.', { specRule: 'per-component', aka: ['estate launch', 'property launch', 'off plan campaign'], ind: ['real-estate'], ex: ['campaign to launch our new estate'], rel: ['architectural-visualisation', 'static-billboard', 'multi-page-brochure', 'construction-hoarding', 'illustrated-map'] }),
          t('church-anniversary-branding', 'Church programme and anniversary branding', 'Theme identity and rollout for a convention, anniversary or sermon series.', { specRule: 'per-component', aka: ['church anniversary', 'convention branding', 'church theme design', 'crusade branding'], ind: ['religious'], ex: ['branding for our church anniversary', 'theme design for our annual convention'], rel: ['event-logo', 'sermon-series-graphics', 'event-backdrop', 'conference-branding'] }),
          t('sermon-series-graphics', 'Sermon series graphics', 'A title graphic system for a sermon or teaching series across slides, social and screens.', { aka: ['series artwork', 'sermon graphic', 'message series design'], ind: ['religious'], ex: ['graphics for our new sermon series'], medium: 'screen', modes: ['template', 'design-editor', 'custom'], complexity: 2, days: [2, 5], specs: [px('series-169', 'Title 1920 × 1080', 1920, 1080), px('series-square', 'Social 1080 × 1080', 1080, 1080)], rel: ['church-presentation', 'youtube-thumbnail'] }),
          t('fashion-campaign', 'Fashion campaign', 'A collection launch across shoot, lookbook, social and print.', { specRule: 'per-component', aka: ['collection campaign'], ind: ['fashion'], ex: ['campaign for our new collection'], rel: ['fashion-photography', 'fashion-lookbook'] }),
          t('film-promo-campaign', 'Film promotional campaign', 'Poster, trailer, social and outdoor for a film or series release.', { specRule: 'per-component', aka: ['movie campaign', 'film marketing'], ind: ['entertainment'], ex: ['promotion for our movie release'], rel: ['film-poster', 'film-trailer'] }),
        ]),
      ]),
    cat('campaign-by-channel', 'Campaigns by channel', 'Campaigns planned around one channel or all of them.',
      {},
      [
        sub('channels', 'Channels', [
          t('integrated-campaign', 'Integrated marketing campaign', 'One idea across TV, radio, outdoor, digital, print and activation.', { specRule: 'per-component', aka: ['360 campaign', 'full campaign', 'ATL BTL campaign', 'multichannel campaign'], ex: ['full 360 campaign for our brand'], rel: ['tv-commercial', 'radio-commercial', 'outdoor-campaign', 'digital-campaign'] }),
          t('outdoor-campaign', 'Outdoor advertising campaign', 'Creative and adaptation for a set of OOH sites.', { specRule: 'per-component', aka: ['ooh campaign', 'billboard campaign', 'outdoor campaign'], ind: ['finance', 'manufacturing', 'technology', 'real-estate'], ex: ['billboard campaign across Lagos'], rel: ['static-billboard', 'lamppost-banner', 'bus-shelter-panel', 'unipole-billboard'] }),
          t('digital-campaign', 'Digital advertising campaign', 'Paid social, search and display creative with versions to test.', { specRule: 'per-component', aka: ['online campaign', 'social ads campaign', 'performance campaign'], ex: ['online ad campaign for our app'], rel: ['social-ad-creative', 'display-ad-set', 'social-media-commercial'] }),
          t('social-media-management', 'Monthly social media creative management', 'Ongoing monthly design and posting of a brand’s social content.', { specRule: 'per-component', aka: ['social media management', 'handle my social media', 'content management', 'monthly retainer'], ex: ['manage our instagram every month', 'monthly social media design and posting'], pricing: ['retainer'], rel: ['content-pack', 'social-media-kit'] }),
        ]),
      ]),
    cat('campaign-assets', 'Campaign creative assets', 'The core creative and its adaptations.',
      { complexity: 4 },
      [
        sub('assets', 'Assets', [
          t('campaign-key-visual', 'Campaign key visual', 'The master image and line from which every campaign piece is adapted.', { aka: ['key visual', 'kv', 'master visual', 'hero visual'], ex: ['key visual for our campaign'], medium: 'screen', specs: [px('kv-master', 'Master at large size (e.g. 6000 px wide)', 6000, 3375, { status: 'industry-common', formats: ['PSD/AI', 'PDF'] })], rel: ['campaign-adaptations'] }),
          t('campaign-adaptations', 'Campaign adaptations', 'Resizing and reworking a key visual for every format and site.', { aka: ['adaptations', 'resizes', 'artwork adaptation', 'versioning'], ex: ['adapt our campaign to all sizes'], specRule: 'per-component', medium: 'screen', modes: ['custom', 'design-editor'], complexity: 2, days: [2, 7], rel: ['campaign-key-visual', 'video-versioning'] }),
          t('campaign-brand-system', 'Campaign brand system', 'Look, type, tone and template rules for a long-running campaign.', { specRule: 'per-component', aka: ['campaign toolkit', 'campaign guidelines'], ex: ['guidelines for our year-long campaign'], rel: ['brand-guidelines'] }),
          t('recruitment-graphic', 'Recruitment graphic', 'We-are-hiring posts and adverts.', { aka: ['we are hiring', 'job advert', 'vacancy flyer', 'hiring post'], medium: 'screen', modes: ['template', 'design-editor', 'custom'], ind: ['corporate', 'hospitality', 'retail', 'technology'], ex: ['we are hiring post', 'job vacancy flyer'], specs: [px('hiring-45', '1080 × 1350', 1080, 1350), px('hiring-li', '1200 × 627', 1200, 627)], complexity: 1, days: [1, 2], rel: ['linkedin-post', 'recruitment-campaign'] }),
        ]),
      ]),
  ]);

const RENDER = custom('render', 'Render at final use size (e.g. 4000 px stills, 4K video)', { unit: 'px', colour: 'RGB', formats: ['PNG/TIFF', 'EXR', 'MP4'], status: 'industry-common', confirmWithSupplier: false });

export const CGI = fam('N', '3d', '3D, CGI & visualisation', '3D & CGI',
  '3D product renders and animation, architectural visualisation, 3D characters and environments.',
  { medium: '3d', modes: ['custom'], pricing: ['quote', 'fixed-package'], packs: ['brand-basics', 'style', 'timing'], fields: ['references', 'images'], deliverables: ['Rendered stills/video', 'Source scene on request'], services: ['creative-services', 'video-motion'], complexity: 4, days: [7, 30],
    notes: ['Accurate references (drawings, dimensions, materials) decide the quality more than rendering does.'] },
  [
    cat('product-3d', '3D product', '3D product renders, animation and mock-ups.',
      {},
      [
        sub('product-cgi', 'Product CGI', [
          t('3d-product-render', '3D product render', 'Photoreal renders of a product without a photoshoot.', { aka: ['product render', 'cgi packshot', '3d product image', '3d product render'], ind: ['manufacturing', 'beauty', 'technology', 'retail'], ex: ['3d render of our new bottle', 'cgi image of my product'], specs: [RENDER], rel: ['product-photography', 'packaging-visualisation'] }),
          t('3d-product-animation', '3D product animation', 'Animated product films in CGI.', { aka: ['3d animation', 'product cgi video', 'cgi advert'], ex: ['3d animated advert for our product'], specs: [V169, V916, V4K], medium: 'motion', rel: ['product-animation-ad', 'cgi-advertising'] }),
          t('cgi-advertising', 'CGI advertising', 'CGI and FOOH (fake out-of-home) ad films.', { aka: ['cgi ad', 'fooh', 'fake ooh', '3d billboard illusion'], ind: ['technology', 'manufacturing', 'finance'], ex: ['cgi video of our product on a building'], specs: [V916, V169], medium: 'motion', complexity: 5, notes: ['Label CGI as CGI where a viewer could mistake it for a real event.'], rel: ['3d-product-animation'] }),
          t('product-mockup', 'Product mock-up', 'Placing a design on a realistic product, device or package.', { aka: ['mockup', 'mock-up', 'branding mockup', 'device mockup'], ex: ['mockup of my logo on a shirt and cup'], complexity: 1, days: [1, 2], modes: ['template', 'custom'], specs: [RENDER], rel: ['packaging-visualisation', 'brand-application-kit'] }),
          t('virtual-showroom', 'Virtual showroom and 360', 'Interactive 3D or 360° showrooms and product viewers.', { aka: ['360 view', '3d viewer', 'virtual tour', 'virtual showroom'], ind: ['real-estate', 'retail', 'automotive'], ex: ['virtual tour of our show apartment'], specRule: 'per-brief', medium: 'screen', complexity: 5, rel: ['interior-visualisation', 'digital-twin'] }),
        ]),
      ]),
    cat('arch-viz', 'Architectural visualisation', 'Exterior and interior visualisation of buildings and spaces.',
      {},
      [
        sub('archviz', 'Visualisation', [
          t('architectural-visualisation', 'Architectural visualisation', 'Photoreal exterior renders and fly-throughs of buildings and estates.', { aka: ['3d building render', 'archviz', 'architectural render', 'estate 3d', 'walkthrough animation', 'fly through'], ind: ['real-estate'], ex: ['3d images of the estate we are building', 'render of our building for the billboard'], specs: [RENDER], vars: ['Still exterior', 'Aerial', 'Walk-through / fly-through animation'], rel: ['estate-launch-campaign', 'interior-visualisation'] }),
          t('interior-visualisation', 'Interior visualisation', 'Photoreal renders of interiors.', { aka: ['interior render', 'interior 3d', 'room render'], ind: ['real-estate', 'hospitality'], ex: ['3d of our apartment interiors'], specs: [RENDER], rel: ['architectural-visualisation'] }),
          t('digital-twin', 'Digital twin visualisation', 'Interactive 3D models of real sites and facilities.', { specRule: 'per-brief', aka: ['digital twin', 'site model', '3d site map'], ind: ['real-estate', 'manufacturing', 'public-sector'], ex: ['interactive 3d model of our facility'], complexity: 5, rel: ['virtual-showroom'] }),
        ]),
      ]),
    cat('3d-design', '3D design & characters', '3D logos, type, characters, environments and compositing.',
      {},
      [
        sub('3d-assets', '3D assets', [
          t('3d-logo', '3D logo', 'A three-dimensional version of a logo for screens and motion.', { aka: ['3d logo', 'logo in 3d', 'metallic logo'], ex: ['3d version of my logo'], specs: [RENDER], rel: ['logo-reveal', 'primary-logo'] }),
          t('3d-typography', '3D typography', 'Dimensional type for campaigns and titles.', { aka: ['3d text', '3d lettering', '3d title'], ex: ['3d text for our campaign title'], specs: [RENDER], rel: ['film-title-sequence'] }),
          t('3d-character', '3D character', 'Modelled, textured and rigged 3D characters.', { aka: ['3d mascot', '3d avatar', '3d cartoon character'], ex: ['3d mascot for our brand'], specs: [RENDER], complexity: 5, rel: ['character-illustration'] }),
          t('3d-environment', '3D environment', 'Built 3D sets and scenes for ads, games and events.', { aka: ['3d scene', '3d set', 'virtual set'], ex: ['virtual set for our tv show'], specs: [RENDER], rel: ['concept-art'] }),
          t('photorealistic-compositing', 'Photoreal CGI compositing', 'Combining CGI with photography or footage.', { aka: ['cgi compositing', 'cgi into photo', 'cg integration'], ex: ['put our 3d product into a real photo'], specs: [RENDER], rel: ['image-compositing', 'visual-effects'] }),
        ]),
      ]),
  ]);

const AUDIO_OUT = custom('audio-master', 'WAV 48 kHz / 24-bit master + MP3', { formats: ['WAV', 'MP3'], status: 'industry-common', confirmWithSupplier: false });

export const AUDIO = fam('O', 'audio', 'Audio, podcast & sound identity', 'Audio',
  'Podcast artwork and editing, radio ads, jingles, voice-overs, sonic logos and sound design.',
  { medium: 'audio', modes: ['custom', 'production'], pricing: ['fixed-package', 'quote'], packs: ['brand-basics', 'audio', 'timing'], deliverables: ['WAV master', 'MP3'], services: ['video-motion', 'creative-services'], complexity: 3, days: [3, 10],
    notes: ['Licensed music and voices only; voice talent signs a usage agreement.'] },
  [
    cat('podcast', 'Podcast', 'Artwork and production for podcasts.',
      { medium: 'screen', modes: ['template', 'design-editor', 'custom'], packs: ['brand-basics', 'message', 'style', 'timing'], deliverables: ['PNG/JPG'], complexity: 1, days: [1, 4] },
      [
        sub('podcast-visuals', 'Podcast visuals', [
          t('podcast-cover-art', 'Podcast cover artwork', 'The square show artwork for Spotify, Apple Podcasts and YouTube.', { aka: ['podcast cover', 'podcast logo', 'podcast artwork', 'show art'], ind: ['media', 'religious', 'corporate'], ex: ['cover art for my podcast'], specs: [px('podcast', 'Square 3000 × 3000', 3000, 3000, { note: 'Directories ask for square art between 1400 and 3000 px.' })], notes: ['Legible at 55 px in a phone list: show name only.'], rel: ['podcast-episode-graphics', 'podcast-youtube-graphics', 'album-cover'] }),
          t('podcast-episode-graphics', 'Podcast episode graphics', 'Per-episode artwork, guest cards and quote cards.', { aka: ['episode cover', 'guest announcement graphic', 'podcast quote card'], ind: ['media'], ex: ['graphics for each podcast episode'], specs: [px('episode-sq', 'Square 1080 × 1080', 1080, 1080), px('episode-story', 'Story 1080 × 1920', 1080, 1920)], rel: ['podcast-cover-art'] }),
          t('podcast-video-graphics', 'Podcast video graphics and audiograms', 'Audiograms and animated clips that turn audio into shareable video.', { aka: ['audiogram', 'podcast clips', 'waveform video'], medium: 'motion', ind: ['media', 'religious'], ex: ['audiogram clips from our podcast'], specs: [V916, V169], rel: ['audio-visualiser'] }),
          t('album-cover', 'Album and single cover artwork', 'Cover artwork for albums, EPs and singles.', { aka: ['album art', 'single cover', 'ep cover', 'cover art', 'mixtape cover'], ind: ['entertainment', 'religious'], ex: ['cover art for my single', 'album cover design'], specs: [px('album', 'Square 3000 × 3000', 3000, 3000, { note: 'Distributors reject blurry art, URLs and some text on covers; check yours.' })], rel: ['music-video', 'podcast-cover-art'] }),
        ]),
      ]),
    cat('audio-advertising', 'Audio advertising', 'Radio commercials, jingles and voice-overs.',
      { packs: ['brand-basics', 'message', 'audio', 'timing'], required: ['script'] },
      [
        sub('radio', 'Radio and audio ads', [
          t('radio-commercial', 'Radio commercial', 'A produced radio spot: script, voices, music and mix.', { aka: ['radio advert', 'radio jingle advert', 'radio spot', 'radio ad'], ind: ['finance', 'retail', 'public-sector', 'religious', 'healthcare'], ex: ['radio advert for our promo', 'radio jingle for our business'], specs: [{ ...AUDIO_OUT, durationSec: [15, 30, 45, 60] }], notes: ['Broadcast adverts are vetted in many markets (e.g. ARCON in Nigeria).'], vars: ['English', 'Pidgin', 'Yoruba', 'Hausa', 'Igbo'], rel: ['jingle', 'voiceover', 'tv-commercial'] }),
          t('audio-ad', 'Digital audio ad', 'Ads for streaming and podcast platforms.', { aka: ['spotify ad', 'podcast ad', 'streaming audio ad'], ex: ['audio advert for spotify'], specs: [{ ...AUDIO_OUT, durationSec: [15, 30] }], rel: ['radio-commercial'] }),
          t('jingle', 'Jingle', 'A short song or musical signature for a brand.', { aka: ['brand jingle', 'advert song', 'theme song'], ex: ['a jingle for my brand'], specs: [AUDIO_OUT], complexity: 4, rel: ['sonic-logo', 'radio-commercial'] }),
          t('voiceover', 'Voice-over production', 'Recorded professional voice-over for ads, explainers, IVR and narration.', { aka: ['voice over', 'vo', 'narration', 'ivr recording', 'voice recording'], ex: ['voice over for our video', 'IVR greeting recording'], specs: [AUDIO_OUT], complexity: 2, days: [1, 4], rel: ['radio-commercial', 'motion-explainer'] }),
        ]),
      ]),
    cat('sonic-identity', 'Sonic identity & sound', 'Audio logos, sonic branding and sound design.',
      {},
      [
        sub('sound', 'Sound', [
          t('sonic-logo', 'Audio logo', 'A short sound signature (2–4 seconds) for the brand.', { aka: ['sound logo', 'audio logo', 'sonic logo', 'mnemonic', 'sound sting'], ex: ['a sound for our logo animation'], specs: [AUDIO_OUT], rel: ['logo-reveal', 'sonic-branding'] }),
          t('sonic-branding', 'Sonic brand identity', 'A full sonic identity: audio logo, music themes, voice and guidelines.', { aka: ['sonic branding', 'sound identity', 'audio branding'], ex: ['complete sound identity for our brand'], specs: [AUDIO_OUT], complexity: 5, rel: ['sonic-logo', 'brand-identity-system'] }),
          t('sound-design', 'Sound design', 'Effects and atmospheres for films, apps, games and spaces.', { aka: ['sfx', 'sound effects', 'ui sounds'], ex: ['sound effects for our app'], specs: [AUDIO_OUT], rel: ['sound-design-video'] }),
          t('audio-mixing', 'Podcast editing and audio mixing', 'Editing, cleaning and mastering spoken-word and music audio.', { aka: ['podcast editing', 'audio editing', 'mixing and mastering', 'noise removal'], ex: ['edit my podcast episodes', 'clean up our recorded sermon audio'], specs: [AUDIO_OUT], complexity: 2, days: [1, 3], rel: ['podcast-cover-art', 'sound-design-video'] }),
          t('audio-visualiser', 'Audio visualiser', 'Animated visuals that react to music or speech.', { aka: ['visualizer', 'music visualiser', 'waveform animation'], medium: 'motion', ind: ['entertainment', 'media'], ex: ['visualizer video for my song'], specs: [V169, V916], rel: ['music-video', 'podcast-video-graphics'] }),
        ]),
      ]),
  ]);
