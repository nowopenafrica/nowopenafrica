import { cat, fam, px, sub, t, V169 } from '../build';

const SOCIAL_NOTES = [
  'Readable at thumb size: one idea, few words, large type.',
  'Keep text and faces out of the edges the app covers (profile row, buttons, captions).',
  'Platform sizes change without notice; the user can always set a custom size.',
];
const STORY_SAFE = 'Keep text 250 px clear of the top and bottom: the app’s controls cover them.';

export const DIGITAL = fam('A', 'digital', 'Digital design & communication', 'Digital',
  'Graphics made for screens: websites, social media, YouTube, online ads, email and apps.',
  { medium: 'screen', modes: ['template', 'design-editor', 'custom'], pricing: ['free-template', 'noc-template', 'fixed-package'], packs: ['brand-basics', 'message', 'style', 'format', 'timing'], deliverables: ['PNG', 'JPG'], services: ['design-studio'], complexity: 1, days: [1, 3] },
  [
    cat('website-graphics', 'Website graphics', 'Banners, sliders and section graphics for a website or landing page.',
      { packs: ['brand-basics', 'message', 'style', 'format', 'timing'], deliverables: ['PNG', 'JPG', 'WebP', 'SVG where vector'], notes: ['Design the desktop crop and the phone crop together; a hero that only works wide fails on most visits.', 'Export WebP under ~300 KB for page speed.'], services: ['design-studio', 'business-digital'] },
      [
        sub('banners', 'Website banners', [
          t('website-hero-banner', 'Website hero banner', 'The large first image and headline across the top of a homepage or landing page.', {
            aka: ['hero image', 'homepage banner', 'header banner', 'hero section graphic', 'website main banner'], uses: ['Homepage first screen', 'Landing page above the fold'], ind: ['corporate', 'retail', 'hospitality', 'real-estate'],
            ex: ['I need a banner for the top of my website', 'design my homepage hero image', 'main picture for my website header'],
            specs: [px('desktop-hero', 'Desktop hero 1920 × 600', 1920, 600, { status: 'industry-common', studioPreset: 'web-hero', designFormat: 'website-banner' }), px('desktop-hero-tall', 'Desktop hero 1920 × 1080', 1920, 1080, { status: 'industry-common' }), px('mobile-hero', 'Mobile hero 1080 × 1350', 1080, 1350, { status: 'industry-common' })],
            notes: ['Leave a calm area behind the headline; the site’s own HTML text often sits on top.'], vars: ['Static', 'With product cut-out', 'Video background still'], rel: ['website-slider', 'landing-page-graphics', 'website-ui-design'], legacy: { createCategory: 'social' },
          }),
          t('website-promo-banner', 'Website promotional banner', 'An in-page banner announcing an offer, sale or event on an existing website.', {
            aka: ['promo strip', 'sale banner for website', 'announcement bar graphic'], uses: ['Sales and seasonal offers', 'Event announcements on a site'], ind: ['retail', 'hospitality', 'education'],
            ex: ['banner for a sale on my website', 'promo banner for our online store'],
            specs: [px('wide-promo', 'Wide promo 1200 × 400', 1200, 400, { status: 'industry-common' }), px('strip', 'Announcement strip 1920 × 120', 1920, 120, { status: 'industry-common' })], rel: ['website-hero-banner', 'display-ad-set'],
          }),
          t('website-slider', 'Website slider', 'A set of rotating hero slides that share one layout system.', {
            aka: ['carousel banner', 'homepage slider', 'slideshow banner'], uses: ['Several offers on one homepage'], ind: ['retail', 'education', 'corporate'],
            ex: ['three slides for my homepage slider', 'rotating banners for website'],
            specs: [px('slide', 'Slide 1920 × 800', 1920, 800, { status: 'industry-common' })], fields: ['item_count'], rel: ['website-hero-banner'],
          }),
        ]),
        sub('page-graphics', 'Page and section graphics', [
          t('landing-page-graphics', 'Landing page graphics', 'The set of visuals for a single campaign landing page: hero, feature icons, section images.', {
            aka: ['landing page design graphics', 'campaign page visuals'], uses: ['Ad campaign destination', 'Product launch page'], ind: ['technology', 'finance', 'education'],
            ex: ['graphics for my landing page', 'images for my campaign page'], complexity: 2, days: [2, 5], specs: [px('section', 'Section image 1440 × 900', 1440, 900, { status: 'industry-common' })], rel: ['landing-page-design', 'website-hero-banner'],
          }),
          t('website-popup', 'Website pop-up graphic', 'An overlay shown on a website to capture emails or announce an offer.', {
            aka: ['popup', 'modal graphic', 'newsletter popup'], uses: ['Email capture', 'Exit offers'], ind: ['retail'], ex: ['design a popup for my website', 'newsletter signup popup image'],
            specs: [px('popup', 'Pop-up 600 × 600', 600, 600, { status: 'industry-common' }), px('popup-wide', 'Pop-up 800 × 500', 800, 500, { status: 'industry-common' })], rel: ['email-header'],
          }),
          t('website-cta-graphic', 'Website call-to-action graphic', 'A button-adjacent block or card that drives one action, such as booking or downloading.', {
            aka: ['cta banner', 'call to action image'], uses: ['Booking prompts', 'Download prompts'], ex: ['a call to action graphic for my site'],
            specs: [px('cta', 'CTA block 1200 × 300', 1200, 300, { status: 'industry-common' })],
          }),
          t('website-section-illustration', 'Website section illustration', 'Custom illustrations that explain a feature or fill a section of a website.', {
            aka: ['spot illustration', 'website illustration'], uses: ['Feature explanations', 'Empty states'], ind: ['technology', 'finance'], ex: ['illustrations for my website sections'],
            modes: ['custom'], deliverables: ['SVG', 'PNG'], complexity: 3, days: [3, 7], specs: [px('section-illo', 'Illustration 1200 × 900', 1200, 900, { status: 'industry-common', formats: ['SVG', 'PNG'] })], rel: ['vector-illustration', 'product-interface-illustration'],
          }),
          t('website-product-graphic', 'Website product display graphic', 'Clean product images and feature callouts for an online shop or product page.', {
            aka: ['product image for website', 'product display image'], uses: ['Product pages', 'Shop listings'], ind: ['retail'], ex: ['nice product images for my website'],
            specs: [px('product-square', 'Product 2000 × 2000', 2000, 2000, { status: 'industry-common' })], rel: ['ecommerce-photography', 'marketplace-listing-graphic'],
          }),
          t('website-background', 'Website background graphic', 'Textures, patterns or gradients used behind website sections.', {
            aka: ['background image', 'website texture'], uses: ['Section backgrounds'], ex: ['background design for my website'], specs: [px('bg', 'Background 2560 × 1440', 2560, 1440, { status: 'industry-common' })], rel: ['brand-pattern'],
          }),
          t('website-header-footer', 'Website header and footer graphics', 'Logo lock-up, navigation bar artwork and footer graphics for a website.', {
            aka: ['website header', 'website footer', 'nav bar graphic'], uses: ['Site navigation', 'Footer branding'], ex: ['design my website header and footer'],
            specs: [px('header', 'Header 1920 × 120', 1920, 120, { status: 'industry-common' })], rel: ['website-ui-design'],
          }),
        ]),
      ]),

    cat('social-media', 'Social media graphics', 'Posts, stories, covers and carousels for each social platform.',
      { packs: ['brand-basics', 'message', 'style', 'format', 'social', 'timing'], notes: SOCIAL_NOTES, services: ['design-studio', 'marketing-campaigns'] },
      [
        sub('instagram', 'Instagram', [
          t('instagram-post', 'Instagram post', 'A single image post for the Instagram feed.', {
            aka: ['ig post', 'insta post', 'instagram flyer', 'feed post', 'social media post', 'social post'], uses: ['Announcements', 'Offers', 'Brand content'], ind: ['retail', 'hospitality', 'beauty', 'fashion', 'religious', 'events'], platforms: ['Instagram'],
            ex: ['I need an instagram post for my business', 'design a post for IG', 'flyer for instagram', 'social media design for my shop'],
            specs: [px('portrait', 'Portrait 1080 × 1350 (4:5)', 1080, 1350, { designFormat: 'instagram-portrait', studioPreset: 'ig-portrait', note: 'Takes the most feed space.' }), px('square', 'Square 1080 × 1080', 1080, 1080, { designFormat: 'instagram-post', studioPreset: 'ig-square' })],
            vars: ['Announcement', 'Offer', 'Quote', 'Opening announcement', 'Testimonial', 'Event'], legacy: { catalogueSubcategory: ['instagram-post', 'sale-post', 'brand-launch'], createCategory: 'social' }, rel: ['instagram-carousel', 'instagram-story', 'facebook-post'],
          }),
          t('instagram-carousel', 'Instagram carousel', 'A multi-slide swipeable post that tells a story or teaches across up to 20 slides.', {
            aka: ['carousel post', 'swipe post', 'multi slide post', 'ig carousel'], uses: ['Tips and education', 'Product ranges', 'Before and after'], ind: ['beauty', 'finance', 'education', 'real-estate'], platforms: ['Instagram'],
            ex: ['I want a carousel for instagram', 'swipe post with 5 slides', 'multi-page instagram post'],
            specs: [px('carousel-portrait', 'Slide 1080 × 1350 (4:5)', 1080, 1350, { designFormat: 'instagram-portrait' }), px('carousel-square', 'Slide 1080 × 1080', 1080, 1080)],
            fields: ['item_count'], notes: ['The first slide is the hook; the last carries the action.', 'Every slide uses the same ratio: Instagram crops the rest to the first.'], legacy: { catalogueSubcategory: 'carousel' }, rel: ['linkedin-carousel', 'animated-carousel'],
          }),
          t('instagram-story', 'Instagram story', 'A full-screen vertical graphic for Instagram Stories.', {
            aka: ['ig story', 'story design', 'insta story'], uses: ['Daily updates', 'Flash offers', 'Event countdowns'], platforms: ['Instagram'],
            ex: ['design an instagram story', 'story graphic for my promo'],
            specs: [px('story', 'Story 1080 × 1920 (9:16)', 1080, 1920, { designFormat: 'story', studioPreset: 'ig-story', safeMm: undefined, note: STORY_SAFE })], legacy: { catalogueSubcategory: 'story' }, rel: ['whatsapp-status', 'animated-story', 'facebook-story'],
          }),
          t('instagram-reels-cover', 'Instagram Reels cover', 'The cover frame that represents a Reel on the profile grid.', {
            aka: ['reel cover', 'reels thumbnail', 'reel thumbnail'], uses: ['Consistent profile grid'], platforms: ['Instagram'], ex: ['cover image for my reels', 'reels thumbnail design'],
            specs: [px('reel-cover', 'Reel cover 1080 × 1920', 1080, 1920, { designFormat: 'story', note: 'The grid shows a centred 3:4 crop; keep the title in the middle.' })], legacy: { catalogueSubcategory: 'reels-cover' }, rel: ['instagram-reel', 'tiktok-cover'],
          }),
          t('instagram-highlight-covers', 'Instagram highlight covers', 'A matching set of small circular icons for Story Highlights.', {
            aka: ['highlight icons', 'highlight covers', 'ig highlights'], uses: ['Organising a profile’s stories'], platforms: ['Instagram'], ex: ['highlight covers for my instagram', 'icons for ig highlights'],
            specs: [px('highlight', 'Highlight cover 1080 × 1920 (circle crop)', 1080, 1920, { note: 'Shown as a small circle: keep the icon inside the centre 600 px.' })], fields: ['item_count'], rel: ['icon-system'],
          }),
          t('instagram-profile-picture', 'Social profile picture', 'A profile image (logo or portrait) that stays legible as a tiny circle on every platform.', {
            aka: ['profile picture', 'dp', 'avatar', 'profile icon', 'display picture'], uses: ['Every social account'], ex: ['make my logo fit as a profile picture', 'dp for my business page'],
            specs: [px('profile', 'Profile image 1080 × 1080 (circle crop)', 1080, 1080)], notes: ['Test at 40 px: a full wordmark is unreadable there; use the symbol.'], rel: ['responsive-logo-set'],
          }),
        ]),
        sub('facebook', 'Facebook', [
          t('facebook-post', 'Facebook post', 'An image post for a Facebook Page or group.', {
            aka: ['fb post', 'facebook flyer', 'facebook graphic'], platforms: ['Facebook'], uses: ['Page updates', 'Offers', 'Events'], ind: ['religious', 'retail', 'public-sector'],
            ex: ['facebook post for my page', 'design for facebook'],
            specs: [px('fb-landscape', 'Landscape 1200 × 630', 1200, 630, { designFormat: 'facebook-post', studioPreset: 'facebook-post' }), px('fb-portrait', 'Portrait 1080 × 1350', 1080, 1350, { designFormat: 'instagram-portrait' })], rel: ['instagram-post'],
          }),
          t('facebook-cover', 'Facebook cover', 'The banner across the top of a Facebook Page, profile or group.', {
            aka: ['fb cover', 'facebook banner', 'facebook header', 'page cover'], platforms: ['Facebook'], uses: ['Page branding', 'Seasonal campaigns'], ex: ['cover photo for my facebook page', 'facebook banner'],
            specs: [px('fb-cover', 'Page cover 851 × 315', 851, 315, { designFormat: 'facebook-cover', note: 'Desktop and phone crop differently; keep content in the centre 640 × 312.' })], legacy: { catalogueSubcategory: 'page-banner' }, rel: ['linkedin-banner', 'x-header', 'youtube-channel-art'],
          }),
          t('facebook-story', 'Facebook story', 'A vertical story graphic for Facebook.', {
            aka: ['fb story'], platforms: ['Facebook'], ex: ['facebook story design'], specs: [px('fb-story', 'Story 1080 × 1920', 1080, 1920, { designFormat: 'story', note: STORY_SAFE })], rel: ['instagram-story'],
          }),
          t('facebook-event-cover', 'Facebook event cover', 'The header image for a Facebook event.', {
            aka: ['event cover photo', 'fb event banner'], platforms: ['Facebook'], uses: ['Event pages'], ind: ['events', 'religious', 'entertainment'], ex: ['cover image for my facebook event'],
            specs: [px('fb-event', 'Event cover 1920 × 1005', 1920, 1005)], packs: ['brand-basics', 'event', 'style'], rel: ['event-flyer'],
          }),
        ]),
        sub('linkedin', 'LinkedIn', [
          t('linkedin-post', 'LinkedIn post', 'A professional image post for a LinkedIn profile or company page.', {
            aka: ['linkedin graphic', 'linkedin image'], platforms: ['LinkedIn'], uses: ['Company news', 'Hiring', 'Thought leadership'], ind: ['corporate', 'technology', 'finance'], ex: ['linkedin post for our company', 'graphic for linkedin'],
            specs: [px('li-landscape', 'Landscape 1200 × 627', 1200, 627, { designFormat: 'linkedin-post', studioPreset: 'linkedin-post' }), px('li-portrait', 'Portrait 1080 × 1350', 1080, 1350)], rel: ['linkedin-carousel', 'recruitment-graphic'],
          }),
          t('linkedin-carousel', 'LinkedIn carousel (document post)', 'A swipeable PDF document post, usually 5–15 slides.', {
            aka: ['linkedin document', 'linkedin pdf carousel', 'linkedin slides'], platforms: ['LinkedIn'], uses: ['Frameworks', 'Case studies', 'Reports in brief'], ind: ['corporate', 'technology'], ex: ['a linkedin carousel', 'pdf slides to post on linkedin'],
            deliverables: ['PDF'], specs: [px('li-doc', 'Slide 1080 × 1350', 1080, 1350, { formats: ['PDF'] }), px('li-doc-sq', 'Slide 1080 × 1080', 1080, 1080, { formats: ['PDF'] })], fields: ['item_count'], rel: ['instagram-carousel'],
          }),
          t('linkedin-banner', 'LinkedIn banner', 'The background banner for a LinkedIn personal profile or company page.', {
            aka: ['linkedin cover', 'linkedin background', 'linkedin header'], platforms: ['LinkedIn'], ex: ['linkedin banner for my profile', 'company page cover for linkedin'],
            specs: [px('li-personal', 'Personal profile 1584 × 396', 1584, 396, { designFormat: 'linkedin-cover', studioPreset: 'linkedin-banner', note: 'The profile photo covers the lower left.' }), px('li-company', 'Company page 1128 × 191', 1128, 191)], legacy: { catalogueSubcategory: 'page-banner' }, rel: ['facebook-cover'],
          }),
        ]),
        sub('x', 'X (Twitter)', [
          t('x-post', 'X post', 'An image for a post on X.', {
            aka: ['twitter post', 'tweet image', 'twitter graphic'], platforms: ['X'], ex: ['image for a tweet', 'graphic for X'], specs: [px('x-post', 'Post 1600 × 900', 1600, 900, { designFormat: 'x-post', studioPreset: 'x-post' })], rel: ['x-header'],
          }),
          t('x-header', 'X header', 'The header banner on an X profile.', {
            aka: ['twitter header', 'twitter banner', 'x banner'], platforms: ['X'], ex: ['twitter header for my profile'], specs: [px('x-header', 'Header 1500 × 500', 1500, 500, { note: 'The avatar overlaps the lower left.' })], rel: ['facebook-cover'],
          }),
        ]),
        sub('tiktok', 'TikTok', [
          t('tiktok-cover', 'TikTok video cover', 'A title cover frame for TikTok videos so the profile reads as a series.', {
            aka: ['tiktok thumbnail', 'tiktok cover image'], platforms: ['TikTok'], ex: ['cover for my tiktok videos'], specs: [px('tt-cover', 'Cover 1080 × 1920', 1080, 1920, { studioPreset: 'tiktok', note: 'Grid shows a centred 3:4 crop.' })], rel: ['instagram-reels-cover'],
          }),
          t('tiktok-promo-graphic', 'TikTok promotional graphic', 'A static or photo-mode graphic made for the TikTok feed.', {
            aka: ['tiktok photo post', 'tiktok slideshow'], platforms: ['TikTok'], ex: ['graphics for a tiktok slideshow'], specs: [px('tt-photo', 'Photo mode 1080 × 1920', 1080, 1920)], fields: ['item_count'], rel: ['tiktok-video'],
          }),
        ]),
        sub('youtube', 'YouTube', [
          t('youtube-thumbnail', 'YouTube thumbnail', 'The clickable image that represents a video in search, home and suggested feeds.', {
            aka: ['yt thumbnail', 'video thumbnail', 'thumbnail'], platforms: ['YouTube'], uses: ['Video click-through optimisation'], ind: ['media', 'religious', 'education', 'entertainment'],
            ex: ['thumbnail for my youtube video', 'design a youtube thumbnail', 'cover image for my video on youtube'],
            specs: [px('yt-thumb', 'Thumbnail 1280 × 720 (16:9)', 1280, 720, { maxFileMb: 2, designFormat: 'youtube-thumbnail', studioPreset: 'youtube-thumb', note: 'YouTube asks for 16:9 and a small file; 1280 × 720 is the usual size.' })],
            fields: ['headline', 'images'], required: ['headline'], notes: ['Readable at 160 px wide: three to five words, very high contrast.', 'One dominant subject (a face or the product) and one clear emotion.', 'Keep the lower right clear: the duration badge covers it.'],
            legacy: { catalogueSubcategory: 'youtube-thumbnail' }, rel: ['youtube-channel-art', 'youtube-end-screen'],
          }),
          t('youtube-channel-art', 'YouTube channel art', 'The banner across the top of a YouTube channel page, cropped differently on TV, desktop and phone.', {
            aka: ['youtube banner', 'youtube cover', 'channel banner', 'channel header', 'youtube header', 'youtube cover image', 'channel art'], platforms: ['YouTube'], uses: ['Channel branding'], ind: ['media', 'religious', 'entertainment'],
            ex: ['I need a banner for my youtube channel', 'can you design a youtube cover image', 'artwork for my channel header'],
            specs: [px('yt-banner', 'Channel art 2560 × 1440', 2560, 1440, { maxFileMb: 6, designFormat: 'youtube-banner', studioPreset: 'youtube-art', note: 'Only the centre 1546 × 423 shows on every device: name and tagline go there.' })],
            notes: ['Design for the smallest safe area first; the rest is atmosphere.'], rel: ['youtube-thumbnail', 'youtube-profile-graphic', 'facebook-cover'],
          }),
          t('youtube-profile-graphic', 'YouTube profile graphic', 'The channel icon shown beside every video.', {
            aka: ['youtube icon', 'channel icon', 'youtube logo picture'], platforms: ['YouTube'], ex: ['icon for my youtube channel'], specs: [px('yt-icon', 'Channel icon 800 × 800 (circle)', 800, 800)], rel: ['instagram-profile-picture'],
          }),
          t('youtube-end-screen', 'YouTube end screen', 'The last 5–20 seconds of a video, laid out for YouTube’s end-screen elements.', {
            aka: ['end card', 'outro screen', 'end screen template'], platforms: ['YouTube'], ex: ['end screen for my youtube videos'], medium: 'motion', modes: ['template', 'video-editor', 'custom'],
            specs: [px('yt-end', 'End screen 1920 × 1080', 1920, 1080, { note: 'Leave space for the video and subscribe elements YouTube places on top.' })], rel: ['youtube-intro', 'logo-reveal'],
          }),
          t('youtube-intro', 'YouTube video intro graphics', 'A short branded opener and lower-third set for a channel’s videos.', {
            aka: ['video intro', 'channel intro', 'youtube opener'], platforms: ['YouTube'], ex: ['intro for my youtube videos', 'channel opener animation'], medium: 'motion', modes: ['template', 'video-editor', 'custom'], deliverables: ['MP4', 'MOV with alpha'],
            specs: [vidSpec()], complexity: 2, rel: ['logo-reveal', 'lower-thirds'],
          }),
          t('youtube-community-post', 'YouTube community post graphic', 'An image for a YouTube Community post or poll.', {
            aka: ['community tab image'], platforms: ['YouTube'], ex: ['image for youtube community post'], specs: [px('yt-community', 'Square 1080 × 1080', 1080, 1080)],
          }),
          t('youtube-live-graphics', 'YouTube live stream graphics', 'Overlay, starting-soon, break and ending screens for a live stream.', {
            aka: ['stream overlay', 'live stream graphics', 'starting soon screen'], platforms: ['YouTube', 'Facebook'], uses: ['Church services', 'Webinars', 'Gaming'], ind: ['religious', 'media', 'education'],
            ex: ['graphics for our live stream', 'overlay for church livestream'], specs: [px('overlay', 'Overlay 1920 × 1080 (transparent)', 1920, 1080, { formats: ['PNG'] })], vars: ['Starting soon', 'Overlay frame', 'Lower third', 'Be right back', 'Ending'], rel: ['livestream-package', 'lower-thirds'],
          }),
          t('podcast-youtube-graphics', 'YouTube podcast graphics', 'The thumbnail and video frame system for a video podcast.', {
            aka: ['podcast thumbnail', 'video podcast frame'], platforms: ['YouTube'], ind: ['media'], ex: ['graphics for my podcast on youtube'], specs: [px('pod-frame', 'Frame 1920 × 1080', 1920, 1080)], rel: ['podcast-cover-art', 'podcast-video-graphics'],
          }),
        ]),
        sub('pinterest', 'Pinterest', [
          t('pinterest-pin', 'Pinterest pin', 'A tall pin image designed to be saved and clicked.', {
            aka: ['pin', 'pinterest graphic'], platforms: ['Pinterest'], ind: ['fashion', 'beauty', 'hospitality'], ex: ['pinterest pins for my blog'], specs: [px('pin', 'Pin 1000 × 1500 (2:3)', 1000, 1500, { designFormat: 'pinterest', studioPreset: 'pinterest' })],
          }),
        ]),
        sub('snapchat', 'Snapchat', [
          t('snapchat-graphic', 'Snapchat graphic', 'A full-screen vertical graphic for Snapchat stories or ads.', {
            aka: ['snap ad', 'snapchat story'], platforms: ['Snapchat'], ex: ['snapchat design for my brand'], specs: [px('snap', 'Snap 1080 × 1920', 1080, 1920, { note: STORY_SAFE })], rel: ['instagram-story'],
          }),
          t('snapchat-geofilter', 'Snapchat geofilter', 'A transparent frame overlay tied to a place or event.', {
            aka: ['geofilter', 'snap filter', 'event filter'], platforms: ['Snapchat'], ind: ['events'], ex: ['snapchat filter for my wedding'], specs: [px('geofilter', 'Filter 1080 × 2340 (transparent PNG)', 1080, 2340, { formats: ['PNG'] })],
          }),
        ]),
        sub('messaging', 'WhatsApp & Telegram', [
          t('whatsapp-status', 'WhatsApp status graphic', 'A vertical graphic for a WhatsApp status update.', {
            aka: ['whatsapp status', 'status design', 'wa status'], platforms: ['WhatsApp'], uses: ['Daily offers to contacts', 'Price updates'], ind: ['retail', 'hospitality', 'beauty', 'fashion'],
            ex: ['design for my whatsapp status', 'status flyer for whatsapp'], specs: [px('wa-status', 'Status 1080 × 1920', 1080, 1920, { designFormat: 'story', studioPreset: 'whatsapp-status' })], legacy: { catalogueSubcategory: 'story' }, rel: ['instagram-story', 'whatsapp-flyer'],
          }),
          t('whatsapp-flyer', 'WhatsApp promotional flyer', 'A flyer sized to be forwarded in chats and groups, readable without zooming.', {
            aka: ['whatsapp flyer', 'broadcast flyer', 'flyer for whatsapp groups'], platforms: ['WhatsApp'], ind: ['retail', 'religious', 'events', 'education'],
            ex: ['flyer i can share on whatsapp', 'design to send to my whatsapp groups'], specs: [px('wa-flyer', 'Portrait 1080 × 1350', 1080, 1350, { designFormat: 'instagram-portrait' }), px('wa-square', 'Square 1080 × 1080', 1080, 1080)],
            notes: ['WhatsApp recompresses images: avoid fine text and thin lines.'], rel: ['whatsapp-status', 'promotional-flyer'],
          }),
          t('whatsapp-catalogue-image', 'WhatsApp Business catalogue image', 'Product images sized for a WhatsApp Business catalogue.', {
            aka: ['whatsapp catalogue', 'whatsapp product image'], platforms: ['WhatsApp'], ind: ['retail', 'fashion', 'hospitality'], ex: ['images for my whatsapp catalogue'], specs: [px('wa-cat', 'Square 1080 × 1080', 1080, 1080)], rel: ['marketplace-listing-graphic'],
          }),
          t('telegram-graphic', 'Telegram promotional graphic', 'A post image or channel banner for Telegram.', {
            aka: ['telegram post', 'telegram channel image'], platforms: ['Telegram'], ex: ['graphics for my telegram channel'], specs: [px('tg-post', 'Post 1280 × 720', 1280, 720), px('tg-square', 'Square 1080 × 1080', 1080, 1080)],
          }),
        ]),
        sub('social-systems', 'Social content systems', [
          t('speaker-card', 'Speaker announcement card', 'A social card announcing a speaker, guest or performer, made as a matching series.', {
            aka: ['speaker card', 'guest announcement', 'artiste announcement', 'speaker graphic', 'minister announcement'], uses: ['Conferences', 'Church programmes', 'Concerts', 'Webinars'], ind: ['events', 'religious', 'entertainment', 'corporate'],
            ex: ['cards announcing our conference speakers', 'graphics for the ministers at our programme'], packs: ['brand-basics', 'event', 'style', 'social', 'timing'], fields: ['images'],
            specs: [px('speaker-square', 'Square 1080 × 1080', 1080, 1080, { designFormat: 'instagram-post' }), px('speaker-portrait', 'Portrait 1080 × 1350', 1080, 1350)], legacy: { catalogueSubcategory: 'speaker-card' }, rel: ['event-flyer', 'conference-branding'],
          }),
          t('social-media-kit', 'Social media kit', 'A matched set of profile image, covers and post templates across a brand’s platforms.', {
            aka: ['social media branding', 'social kit', 'social media template pack', 'content templates'], uses: ['Launching or rebranding social accounts'], ex: ['brand all my social media pages', 'social media templates for my brand'],
            specRule: 'per-component', modes: ['custom'], pricing: ['fixed-package'], complexity: 3, days: [5, 10], deliverables: ['PNG', 'Editable templates'], rel: ['brand-identity-system', 'social-media-management'],
          }),
          t('content-pack', 'Monthly content pack', 'A batch of on-brand posts and stories planned around a month’s calendar.', {
            aka: ['content calendar designs', 'monthly posts', 'social media content'], uses: ['Ongoing posting'], ex: ['30 posts for the month', 'monthly social media designs'],
            specRule: 'per-component', modes: ['custom'], pricing: ['retainer', 'fixed-package'], fields: ['item_count'], complexity: 2, days: [5, 10], services: ['marketing-campaigns'], rel: ['social-media-management'],
          }),
        ]),
      ]),

    cat('digital-advertising', 'Digital advertising', 'Paid ad creative for display networks, programmatic and native placements.',
      { packs: ['brand-basics', 'message', 'style', 'timing'], required: ['call_to_action'], notes: ['One message, one action; the logo and the CTA visible in every size.', 'Ad networks cap file size (often 150 KB) and reject misleading claims.'], services: ['marketing-campaigns', 'design-studio'], complexity: 2 },
      [
        sub('display', 'Display ads', [
          t('display-ad-set', 'Display ad set', 'The standard set of banner sizes for display networks, made as one resized family.', {
            aka: ['web banners', 'banner ads', 'google ads banners', 'display banners', 'iab banners', 'programmatic banners'], uses: ['Google Display Network', 'Programmatic', 'Retargeting', 'Affiliate', 'Website ad space'], ind: ['finance', 'retail', 'technology', 'education'],
            ex: ['banner ads for google', 'display ads in all sizes', 'web banners for our campaign', 'retargeting banners'],
            specs: [px('mpu', 'Medium rectangle 300 × 250', 300, 250, { status: 'industry-common', maxFileMb: 0.15, designFormat: 'display-mpu', studioPreset: 'web-rectangle', source: 'IAB New Ad Portfolio' }), px('leaderboard', 'Leaderboard 728 × 90', 728, 90, { status: 'industry-common', maxFileMb: 0.15, designFormat: 'display-leaderboard', studioPreset: 'web-leaderboard', source: 'IAB New Ad Portfolio' }), px('half-page', 'Half page 300 × 600', 300, 600, { status: 'industry-common', maxFileMb: 0.15 }), px('skyscraper', 'Wide skyscraper 160 × 600', 160, 600, { status: 'industry-common', maxFileMb: 0.15, studioPreset: 'web-skyscraper' }), px('mobile-banner', 'Mobile banner 320 × 50', 320, 50, { status: 'industry-common', maxFileMb: 0.15 }), px('billboard-web', 'Billboard 970 × 250', 970, 250, { status: 'industry-common', maxFileMb: 0.15 }), px('large-rect', 'Large rectangle 336 × 280', 336, 280, { status: 'industry-common', maxFileMb: 0.15 })],
            vars: ['Static', 'Animated HTML5', 'Retargeting', 'Affiliate'], legacy: { catalogueSubcategory: 'display-ad' }, rel: ['responsive-display-assets', 'display-ad-animation'],
          }),
          t('responsive-display-assets', 'Google responsive display assets', 'The image, logo and headline assets Google combines automatically into ads.', {
            aka: ['responsive display ads', 'performance max images', 'google ads assets'], platforms: ['Google Ads'], ex: ['images for google responsive ads', 'assets for performance max'],
            specs: [px('rda-landscape', 'Landscape 1200 × 628', 1200, 628), px('rda-square', 'Square 1200 × 1200', 1200, 1200), px('rda-logo', 'Logo 1200 × 1200', 1200, 1200), px('rda-logo-wide', 'Wide logo 1200 × 300', 1200, 300)],
            notes: ['Google crops and combines freely: keep text off the images.'], rel: ['display-ad-set'],
          }),
          t('social-ad-creative', 'Social media ad creative', 'Paid ad images for Meta, TikTok, LinkedIn or X ads, built to each placement.', {
            aka: ['facebook ads', 'instagram ads', 'sponsored post', 'meta ads creative', 'boosted post design'], platforms: ['Instagram', 'Facebook', 'TikTok', 'LinkedIn'], ex: ['design for facebook ads', 'sponsored ad for instagram'],
            specs: [px('feed-45', 'Feed 1080 × 1350', 1080, 1350), px('feed-11', 'Feed 1080 × 1080', 1080, 1080), px('stories-ad', 'Stories / Reels 1080 × 1920', 1080, 1920)], rel: ['instagram-post', 'social-media-commercial'],
          }),
          t('native-ad-graphic', 'Native / sponsored content graphic', 'Article-style images for sponsored content on publisher sites and apps.', {
            aka: ['sponsored content', 'native ad', 'advertorial image'], ind: ['media', 'finance'], ex: ['image for a sponsored article'], specs: [px('native', 'Native 1200 × 627', 1200, 627)], rel: ['advertorial'],
          }),
        ]),
        sub('marketplaces', 'Marketplaces', [
          t('marketplace-listing-graphic', 'Marketplace listing graphics', 'Product images and info-graphics for Jumia, Konga, Amazon or Instagram Shops listings.', {
            aka: ['jumia product images', 'amazon listing images', 'product listing design'], ind: ['retail'], ex: ['images for my jumia listing', 'amazon product infographic'],
            specs: [px('listing', 'Square 2000 × 2000 (white background)', 2000, 2000, { note: 'Marketplaces usually require a white background on the main image; check each one.' })], rel: ['ecommerce-photography', 'website-product-graphic'],
          }),
        ]),
      ]),

    cat('email', 'Email & newsletter design', 'Graphics and layouts for email campaigns and newsletters.',
      { packs: ['brand-basics', 'message', 'style', 'timing'], deliverables: ['PNG', 'JPG', 'HTML where coded'], notes: ['Many inboxes block images until clicked: the email must still make sense as text.', '600 px wide is the safe body width.'] },
      [
        sub('email-graphics', 'Email graphics', [
          t('email-header', 'Email header', 'The banner at the top of a marketing email or newsletter.', {
            aka: ['newsletter header', 'email banner'], ex: ['header for our newsletter', 'email banner design'], specs: [px('email-header', 'Header 600 × 200 (export 1200 × 400)', 600, 200, { status: 'industry-common', designFormat: 'email-header', studioPreset: 'email-header' })], rel: ['newsletter-template'],
          }),
          t('promo-email-graphic', 'Promotional email graphics', 'The hero and product blocks of a sales or launch email.', {
            aka: ['email flyer', 'email campaign graphic', 'mailchimp design'], ex: ['graphics for our promo email', 'design for an email blast'], specs: [px('email-hero', 'Hero 600 × 400 (export 2×)', 600, 400, { status: 'industry-common' })], rel: ['email-campaign-layout'],
          }),
          t('email-signature', 'Email signature', 'A branded signature block with name, role, contact details and logo.', {
            aka: ['email sign off', 'gmail signature', 'outlook signature'], packs: ['brand-basics', 'contact'], fields: ['person_name', 'job_title'], required: ['person_name'], ind: ['corporate'],
            ex: ['professional email signature', 'signature for my company emails'], deliverables: ['HTML', 'PNG'], specs: [px('signature', 'Signature 600 × 200', 600, 200, { status: 'industry-common', formats: ['HTML', 'PNG'] })], legacy: { catalogueSubcategory: 'email-signature' }, rel: ['business-card', 'corporate-stationery-system'],
          }),
        ]),
        sub('email-layouts', 'Email layouts', [
          t('newsletter-template', 'Newsletter template', 'A reusable newsletter layout with header, sections and footer.', {
            aka: ['newsletter design', 'email newsletter'], ex: ['a newsletter template for our monthly update'], specs: [px('email-body', 'Email body 600 px wide (export 2×)', 600, 1600, { status: 'industry-common', formats: ['HTML', 'PNG'] })], modes: ['custom'], deliverables: ['HTML', 'Mailchimp/Brevo template'], complexity: 2, days: [2, 5], rel: ['printed-newsletter'],
          }),
          t('email-campaign-layout', 'Email campaign layout', 'A designed (and optionally coded) single campaign email.', {
            aka: ['email design', 'edm', 'email blast design'], ex: ['design our launch email'], specs: [px('email-body', 'Email body 600 px wide (export 2×)', 600, 1600, { status: 'industry-common', formats: ['HTML', 'PNG'] })], modes: ['custom'], deliverables: ['HTML', 'PNG'], complexity: 2, rel: ['promo-email-graphic'],
          }),
          t('transactional-email-graphics', 'Transactional email graphics', 'Branded graphics for receipts, welcome and password emails.', {
            aka: ['welcome email design', 'receipt email design'], ind: ['technology', 'finance', 'retail'], ex: ['brand our app’s welcome email'], specs: [px('email-body', 'Email body 600 px wide', 600, 1200, { status: 'industry-common', formats: ['HTML', 'PNG'] })], modes: ['custom'], complexity: 2, rel: ['app-onboarding-illustrations'],
          }),
        ]),
      ]),

    cat('mobile-app', 'Mobile & app graphics', 'Marketing and in-product graphics for mobile apps.',
      { packs: ['brand-basics', 'digital-product', 'style', 'timing'], services: ['business-digital', 'design-studio'], complexity: 2 },
      [
        sub('store', 'App store', [
          t('app-store-screenshots', 'App store screenshots', 'The captioned screenshot set for the App Store and Google Play.', {
            aka: ['play store screenshots', 'app store images', 'app listing graphics'], platforms: ['App Store', 'Google Play'], ind: ['technology', 'finance'], ex: ['screenshots for my app store listing'],
            specs: [px('ios-67', 'iPhone 6.7" 1290 × 2796', 1290, 2796), px('ios-65', 'iPhone 6.5" 1242 × 2688', 1242, 2688, { studioPreset: 'app-screenshot' }), px('play-feature', 'Google Play feature graphic 1024 × 500', 1024, 500)], fields: ['item_count'], rel: ['app-icon'],
          }),
          t('app-icon', 'App icon', 'The app’s home-screen icon, legible from 1024 px down to 29 px.', {
            aka: ['application icon', 'launcher icon'], ex: ['icon for my app'], modes: ['custom'], deliverables: ['PNG set', 'SVG'], specs: [px('app-icon', 'Master 1024 × 1024', 1024, 1024, { note: 'Each store applies its own mask; no transparency for iOS.' })], rel: ['brand-symbol', 'interface-icons'],
          }),
        ]),
        sub('in-app', 'In-app', [
          t('app-splash-screen', 'App splash screen', 'The launch screen shown while an app opens.', { aka: ['launch screen', 'splash'], ex: ['splash screen for my app'], specs: [px('splash', 'Splash 1242 × 2688', 1242, 2688)], rel: ['app-onboarding-illustrations'] }),
          t('app-onboarding-illustrations', 'App onboarding illustrations', 'Illustrations for the first-run screens that explain an app.', { aka: ['onboarding screens', 'walkthrough illustrations'], ex: ['illustrations for our onboarding screens'], specRule: 'per-brief', modes: ['custom'], complexity: 3, rel: ['application-onboarding-ux', 'website-section-illustration'] }),
          t('in-app-banner', 'In-app promotional banner', 'Banners and cards that promote offers inside an app.', { aka: ['app banner', 'in app promo'], ex: ['promo banner inside our app'], specs: [px('in-app', 'Banner 640 × 200', 640, 200, { studioPreset: 'mobile-banner' })], rel: ['website-promo-banner'] }),
          t('push-notification-graphic', 'Notification graphic', 'Rich-notification images and icons for push campaigns.', { aka: ['push notification image', 'rich push'], ex: ['image for push notification'], specs: [px('rich-push', 'Rich push 1024 × 512 (2:1)', 1024, 512)] }),
        ]),
      ]),
  ]);

function vidSpec() {
  return { ...V169, key: 'intro-169', label: 'Intro 1920 × 1080', durationSec: [3, 5, 10] };
}
