// Natural-language requests with the classification they should receive.
// Seeded into motion_classification_examples and run as tests by
// scripts/motion/test-classifier.mjs. `expect` is a deliverable ID or, where
// several deliverables are equally right, the category/subcategory ID prefix.

export interface ClassificationExample {
  request: string;
  expect: string;
  status?: 'classified' | 'needs_clarification' | 'static_request';
  note?: string;
}

export const CLASSIFICATION_EXAMPLES: ClassificationExample[] = [
  // From the brief
  { request: 'I need an animated advert for a billboard in Lagos.', expect: 'outdoor.billboard-advertising' },
  { request: 'I need a 15-second animated Instagram Story for my new product.', expect: 'social.instagram.stories', note: 'Product Promotion Story or New Product Story are both right.' },
  { request: 'I need a professional animated logo for my company.', expect: 'corporate.corporate-identity' },
  { request: 'I need a 30-second television commercial for a new restaurant.', expect: 'broadcast.television-commercials.30-second-tv-commercial' },
  { request: 'I need moving graphics for the screens at our conference.', expect: 'events.conference-and-exhibition.conference-motion-graphics-package' },
  { request: 'I need an animated lower third for a presenter.', expect: 'broadcast.television-programme-graphics.lower-third' },
  { request: 'I need a digital advert for a lamppost screen.', expect: 'outdoor.lamppost-and-street-pole-advertising.digital-lamppost-screen-advertisement' },
  { request: 'I need a billboard design', expect: 'outdoor.billboard-advertising', status: 'needs_clarification', note: 'Could be printed artwork or a digital LED advert.' },
  { request: 'I need an animated advert for a digital billboard.', expect: 'outdoor.billboard-advertising' },
  { request: 'I need a professional TV commercial.', expect: 'broadcast.television-commercials' },
  { request: 'I need animated graphics for a conference LED screen.', expect: 'events' },
  { request: 'I need a cinematic logo reveal.', expect: 'film.cinematic-visual-effects-and-motion-elements.cinematic-logo-reveal' },
  { request: "I need an animated story for my restaurant's opening this weekend.", expect: 'social.instagram.stories.restaurant-and-shop-opening-story' },
  { request: 'I want a professional logo reveal for my company.', expect: 'corporate.corporate-identity' },

  // Social
  { request: 'Make me a TikTok intro for my cooking channel', expect: 'social.tiktok.tiktok-intro' },
  { request: 'YouTube channel intro, about 5 seconds', expect: 'social.youtube.animated-youtube-intro' },
  { request: 'A WhatsApp status video announcing our 50% discount', expect: 'social.whatsapp-and-messaging-platforms' },
  { request: 'Reels outro with our logo and handle', expect: 'social.instagram.reels.reels-outro' },
  { request: 'Animated carousel for LinkedIn about our company milestone', expect: 'social.linkedin' },
  { request: 'Animated flyer for our church crusade to share on WhatsApp', expect: 'social' },
  { request: 'Countdown story for the album release on Instagram', expect: 'social.instagram.stories.countdown-story' },

  // Digital
  { request: 'Animated 300x250 banner for Google display', expect: 'digital.website-advertising-banners.animated-medium-rectangle' },
  { request: 'An animated leaderboard banner for a news website', expect: 'digital.website-advertising-banners.animated-website-leaderboard' },
  { request: 'Animated hero section video for our homepage', expect: 'digital.website-and-landing-page-motion' },
  { request: 'Animated email header for our newsletter', expect: 'digital.email-and-direct-digital-communication' },
  { request: 'Digital menu board animation for my restaurant', expect: 'digital.digital-screens-and-presentation-advertising.digital-menu-board-animation' },

  // Outdoor
  { request: 'Screen ad for a bus shelter in Nairobi', expect: 'outdoor.street-furniture-digital-advertising.digital-bus-shelter-advertisement' },
  { request: 'Video advert for matatu screens', expect: 'outdoor.transit-advertising.minibus-taxi-matatu-screen-advertisement' },
  { request: '3D anamorphic billboard for our drink launch', expect: 'outdoor.large-scale-architectural-displays.3d-anamorphic-billboard-content' },
  { request: 'Ad for the LED screen at the mall entrance', expect: 'outdoor.mall-and-retail-outdoor-displays' },
  { request: 'Animated content for airport screens at arrivals', expect: 'outdoor.airport-and-public-infrastructure-displays' },
  { request: 'I need a printed billboard poster', expect: '', status: 'static_request' },

  // Broadcast and audio
  { request: 'News ticker and breaking news graphics for our TV station', expect: 'broadcast' },
  { request: 'Station ident for our new TV channel', expect: 'broadcast.television-programme-graphics.tv-station-ident' },
  { request: 'Podcast intro with an audio visualiser', expect: 'broadcast.radio-and-audio-first-promotions' },
  { request: '15 second TV advert for our bank', expect: 'broadcast.television-commercials.15-second-tv-commercial' },

  // Film
  { request: 'Opening title sequence for my short film', expect: 'film.film-titles' },
  { request: 'End credits for our documentary', expect: 'film' },
  { request: 'Movie trailer for our Nollywood release', expect: 'film.film-promotional-materials.movie-trailer' },

  // Corporate, product, events, faith
  { request: 'Animated pitch deck for investors', expect: 'corporate' },
  { request: 'Company profile video for our logistics firm', expect: 'corporate.corporate-communication.company-profile-video' },
  { request: 'Product launch video for our new phone', expect: 'product.product-advertising.product-launch-video' },
  { request: 'Flash sale animation for our online store', expect: 'product.e-commerce.flash-sale-animation' },
  { request: 'Countdown for the start of Sunday service', expect: 'faith.church-and-ministry.sunday-service-countdown' },
  { request: 'Worship background loops for our church screens', expect: 'faith' },
  { request: 'Sermon series opener for our new series on faith', expect: 'faith.church-and-ministry.sermon-series-opener' },
  { request: 'Animated wedding invitation for our traditional wedding', expect: 'events.entertainment-and-celebrations' },
  { request: 'Stage opener for an award ceremony', expect: 'events.stage-and-led-screen-content.award-ceremony-opener' },
  { request: 'LED wall visuals for a concert', expect: 'events.stage-and-led-screen-content.concert-led-visuals' },

  // Education, data, property, tech, public
  { request: '60-second explainer video for our insurance product', expect: 'education.explainer-videos.60-second-explainer' },
  { request: 'Animated bar chart of our annual results', expect: 'data.animated-data-and-statistics.animated-bar-chart' },
  { request: 'Property listing video for a 3-bedroom flat in Accra', expect: 'property.property-marketing.property-listing-video' },
  { request: 'App promo video showing our mobile money app', expect: 'tech.app-and-software-motion' },
  { request: 'Public health awareness animation about malaria', expect: 'public.public-information-and-campaigns.public-health-awareness-animation' },
  { request: 'Photo slideshow for my mum’s 60th birthday', expect: 'photo.slideshows-and-montages.birthday-photo-slideshow' },
  // Clips vs photos: the video layouts must not swallow photo requests, and the reverse.
  { request: 'Video collage of my 4 clips from the weekend', expect: 'photo.multi-clip-video-layouts.video-collage' },
  { request: 'Split screen video comparing two outfits', expect: 'photo.multi-clip-video-layouts.split-screen-video' },
  { request: 'Split screen photos of our two branches', expect: 'photo.frames-layouts-and-reveals.split-screen-photo-sequence' },
  { request: 'Before and after video of my salon makeover', expect: 'photo.multi-clip-video-layouts.before-and-after-video' },
  { request: 'Before and after photos of the kitchen renovation', expect: 'photo.frames-layouts-and-reveals.before-and-after-animation' },
  { request: 'Montage of my holiday clips', expect: 'photo.multi-clip-video-layouts.multi-clip-video-montage' },
  { request: 'Picture in picture video with my face in the corner', expect: 'photo.frames-layouts-and-reveals.picture-in-picture' },
  { request: 'Full motion package for our product launch campaign', expect: 'packages.motion-packages.product-launch-campaign-package' },
];
