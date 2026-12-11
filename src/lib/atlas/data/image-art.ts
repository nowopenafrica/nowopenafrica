import { A4, cat, custom, fam, px, sub, t } from '../build';

const PHOTO_OUT = custom('photo-delivery', 'Delivered at camera resolution (sRGB JPG + web sizes)', { unit: 'px', colour: 'RGB', formats: ['JPG', 'TIFF on request'], status: 'industry-common', confirmWithSupplier: false });

export const PHOTO = fam('H', 'photo', 'Photography & image production', 'Photography',
  'Commissioned photography and image post-production: product, food, people, places, events and retouching.',
  { medium: 'photo', modes: ['production', 'custom'], pricing: ['fixed-package', 'quote'], packs: ['brand-basics', 'photo', 'style', 'timing'], deliverables: ['Edited high-resolution JPGs', 'Web-size set'], services: ['creative-services'], complexity: 3, days: [2, 10],
    notes: ['Usage rights are agreed before the shoot (where, how long, which media).', 'Model and property releases for anyone or anywhere recognisable.'] },
  [
    cat('commercial-photography', 'Commercial photography', 'Photography that sells: product, food, e-commerce and campaigns.',
      {},
      [
        sub('product-food', 'Product and food', [
          t('product-photography', 'Product photography', 'Studio or styled photographs of products.', { aka: ['product shoot', 'product pictures', 'packshot', 'product photos'], ind: ['retail', 'manufacturing', 'beauty', 'fashion'], ex: ['professional pictures of my products', 'product shoot for my skincare'], specs: [PHOTO_OUT], vars: ['White background packshot', 'Lifestyle styled', 'Flat lay', '360° spin'], rel: ['ecommerce-photography', '3d-product-render'] }),
          t('ecommerce-photography', 'E-commerce photography', 'Consistent catalogue photographs to marketplace and website rules.', { aka: ['catalogue photos', 'jumia photos', 'online store photos', 'white background photos'], ind: ['retail', 'fashion'], ex: ['photos for my online store'], specs: [PHOTO_OUT, px('marketplace', 'Square 2000 × 2000 white', 2000, 2000, { status: 'industry-common' })], rel: ['marketplace-listing-graphic', 'product-photography'] }),
          t('food-photography', 'Food photography', 'Styled photographs of dishes and drinks for menus, delivery apps and social.', { aka: ['food shoot', 'menu photos', 'food pictures', 'chowdeck photos', 'glovo photos'], ind: ['hospitality'], ex: ['pictures of our food for the menu', 'food photos for delivery apps'], specs: [PHOTO_OUT], rel: ['restaurant-menu'] }),
          t('campaign-photography', 'Advertising campaign photography', 'The key images for an advertising campaign, art-directed to the concept.', { aka: ['advert shoot', 'campaign shoot', 'billboard photo shoot'], ind: ['finance', 'manufacturing', 'fashion', 'technology'], ex: ['photo shoot for our billboard campaign'], specs: [PHOTO_OUT], complexity: 5, days: [10, 30], rel: ['campaign-key-visual'] }),
        ]),
      ]),
    cat('people-photography', 'People & corporate photography', 'Portraits, headshots, fashion and corporate images.',
      {},
      [
        sub('people', 'People', [
          t('corporate-photography', 'Corporate photography and headshots', 'Headshots, team photos and workplace images.', { aka: ['headshots', 'staff photos', 'team photo', 'professional photos', 'corporate headshots', 'linkedin photo'], ind: ['corporate', 'finance', 'healthcare', 'technology'], ex: ['headshots for our staff', 'professional pictures for our website'], specs: [PHOTO_OUT], rel: ['company-profile'] }),
          t('portrait-photography', 'Portrait photography', 'Personal, family and editorial portraits.', { aka: ['portrait shoot', 'birthday shoot', 'family photos', 'pre-wedding shoot', 'maternity shoot'], ind: ['events'], ex: ['birthday photo shoot', 'pre wedding pictures'], specs: [PHOTO_OUT], rel: ['canvas-print'] }),
          t('fashion-photography', 'Fashion photography', 'Lookbook, campaign and editorial fashion shoots.', { aka: ['fashion shoot', 'lookbook shoot', 'model shoot', 'collection shoot'], ind: ['fashion', 'beauty'], ex: ['shoot for my new collection'], specs: [PHOTO_OUT], complexity: 4, rel: ['fashion-lookbook', 'fashion-campaign'] }),
          t('lifestyle-photography', 'Lifestyle photography', 'Natural images of people using products or services.', { aka: ['lifestyle shoot', 'brand photos', 'brand photography'], ex: ['lifestyle pictures for our brand'], specs: [PHOTO_OUT], rel: ['campaign-photography'] }),
          t('editorial-photography', 'Editorial photography', 'Photography for magazines, articles and reports.', { aka: ['magazine shoot', 'editorial shoot', 'photojournalism'], ind: ['media', 'corporate'], ex: ['photos for our annual report stories'], specs: [PHOTO_OUT], rel: ['annual-report'] }),
        ]),
      ]),
    cat('places-events', 'Places & event photography', 'Architecture, real estate, interiors and events.',
      {},
      [
        sub('places', 'Places and events', [
          t('real-estate-photography', 'Real estate and architecture photography', 'Interior, exterior and aerial photography of properties.', { aka: ['property photos', 'house photos', 'interior photography', 'architecture photography', 'drone photos', 'aerial photography'], ind: ['real-estate', 'hospitality'], ex: ['photos of the apartments we are selling', 'drone shots of our estate'], specs: [PHOTO_OUT], notes: ['Drone flights may need permits from the aviation authority (e.g. NCAA in Nigeria).'], rel: ['architectural-visualisation', 'property-for-sale-sign'] }),
          t('event-photography', 'Event photography', 'Coverage of conferences, weddings, launches and services.', { aka: ['event coverage', 'event photographer', 'wedding photography', 'conference photos'], ind: ['events', 'corporate', 'religious'], ex: ['photographer for our event', 'wedding pictures'], specs: [PHOTO_OUT], packs: ['event', 'photo', 'timing'], rel: ['event-highlight-film'] }),
        ]),
      ]),
    cat('image-post', 'Image post-production', 'Retouching, compositing and manipulation of existing images.',
      { modes: ['custom'], packs: ['photo', 'timing'], fields: ['images'], required: ['images'], complexity: 2, days: [1, 5], pricing: ['fixed-package', 'quote'] },
      [
        sub('retouch', 'Retouching and compositing', [
          t('photo-retouching', 'Photo retouching', 'Skin, product, colour and blemish retouching.', { aka: ['photo editing', 'retouch', 'edit my pictures', 'photoshop my photo', 'background removal', 'remove background'], ex: ['edit my pictures', 'remove the background from my product photos'], specs: [PHOTO_OUT], vars: ['Basic clean-up', 'Background removal', 'High-end beauty', 'Product'], rel: ['photo-restoration'] }),
          t('photo-restoration', 'Photo restoration', 'Repairing and colourising old or damaged photographs.', { aka: ['restore old photo', 'colourise photo', 'repair old picture'], ex: ['fix my grandfather’s old photo'], specs: [PHOTO_OUT], rel: ['funeral-programme', 'photo-retouching'] }),
          t('image-compositing', 'Image compositing and manipulation', 'Combining images into one scene or creating surreal and advertising composites.', { aka: ['photo manipulation', 'composite', 'photoshop manipulation', 'photo collage'], ex: ['put me and my product into one advert image'], specs: [PHOTO_OUT], complexity: 3, rel: ['photorealistic-compositing', 'advertising-artwork'] }),
        ]),
      ]),
  ]);

export const ILLUSTRATION = fam('I', 'illustration', 'Illustration, artwork & digital art', 'Illustration',
  'Custom illustrations, characters, infographics, maps, patterns and digital art.',
  { medium: 'screen', specRule: 'per-brief', modes: ['custom'], pricing: ['fixed-package', 'quote'], packs: ['brand-basics', 'message', 'style', 'timing'], deliverables: ['Vector (SVG/AI) or high-res raster (PNG/TIFF)', 'Usage licence'], services: ['creative-services', 'design-studio'], complexity: 3, days: [3, 15],
    notes: ['Agree the licence: who owns the illustration and where it may be used.'] },
  [
    cat('illustration', 'Illustration', 'Drawn work for brands, books, editorial and products.',
      {},
      [
        sub('illustration-styles', 'Illustration', [
          t('vector-illustration', 'Vector illustration', 'Clean, scalable illustrations for brands, web and print.', { aka: ['flat illustration', 'vector art', 'illustration'], ex: ['vector illustrations for our brand'], specs: [custom('vector', 'Vector, no fixed size', { formats: ['SVG', 'AI', 'PDF'], status: 'industry-common', confirmWithSupplier: false })], rel: ['brand-illustration-system', 'website-section-illustration'] }),
          t('character-illustration', 'Character design', 'Mascots and characters with expression and pose sheets.', { aka: ['mascot', 'cartoon character', 'brand mascot', 'character design'], ind: ['retail', 'education', 'manufacturing'], ex: ['mascot for our brand', 'cartoon character for kids product'], complexity: 4, rel: ['3d-character'] }),
          t('editorial-illustration', 'Editorial illustration', 'Illustrations for articles, magazines and reports.', { aka: ['article illustration', 'magazine illustration'], ind: ['media'], ex: ['illustration for our magazine article'], rel: ['magazine-layout'] }),
          t('childrens-illustration', 'Children’s illustration', 'Illustrations for children’s books, education and products.', { aka: ['kids illustration', 'storybook illustration'], ind: ['education', 'media'], ex: ['illustrations for a children’s storybook'], complexity: 4, rel: ['childrens-book'] }),
          t('technical-illustration', 'Technical illustration', 'Exploded views, cutaways, instructions and diagrams.', { aka: ['technical drawing', 'exploded view', 'instruction diagram', 'assembly diagram'], ind: ['manufacturing', 'technology', 'healthcare'], ex: ['assembly diagram for our product manual'], rel: ['training-manual'] }),
          t('portrait-artwork', 'Portrait artwork', 'Illustrated, painted or caricature portraits.', { aka: ['caricature', 'digital portrait', 'cartoon portrait', 'painting from photo'], ex: ['cartoon portrait of my mum for her birthday'], rel: ['digital-painting'] }),
          t('advertising-artwork', 'Advertising artwork', 'Illustrated key art for adverts and campaigns.', { aka: ['ad illustration', 'campaign illustration', 'key art illustration'], ex: ['illustrated advert for our campaign'], complexity: 4, rel: ['campaign-key-visual'] }),
          t('mural-design', 'Mural design', 'Designs for painted murals on walls, schools, churches and offices.', { aka: ['mural', 'wall art design', 'wall painting design', 'graffiti design'], medium: 'spatial', ind: ['education', 'hospitality', 'corporate', 'religious'], ex: ['mural for our school wall'], rel: ['interior-wall-graphics', 'wallscape'] }),
        ]),
      ]),
    cat('information-graphics', 'Information graphics', 'Infographics, data visualisation, maps and diagrams.',
      { packs: ['brand-basics', 'message', 'document', 'style', 'timing'] },
      [
        sub('info', 'Information design', [
          t('infographic', 'Infographic', 'Information and figures turned into a clear visual.', { aka: ['infographics', 'info graphic', 'visual summary'], ind: ['healthcare', 'public-sector', 'finance', 'education'], ex: ['infographic of our survey results', 'make this information visual'], specs: [px('info-tall', 'Tall 1080 × 2400', 1080, 2400, { status: 'industry-common' }), A4], modes: ['template', 'design-editor', 'custom'], rel: ['data-visualisation', 'infographic-report', 'data-animation'] }),
          t('data-visualisation', 'Data visualisation', 'Charts and dashboards designed for accuracy and clarity.', { aka: ['charts', 'data viz', 'graphs design', 'dashboard visuals'], ind: ['finance', 'public-sector', 'technology'], ex: ['nice charts for our report'], rel: ['infographic', 'dashboard-design'] }),
          t('illustrated-map', 'Illustrated map and diagram', 'Maps of estates, campuses, events and routes, and illustrated diagrams.', { aka: ['estate map', 'site map', 'event map', 'location map', 'campus map', 'diagram'], ind: ['real-estate', 'events', 'education', 'hospitality'], ex: ['map of our estate plots', 'map for our festival grounds'], rel: ['wayfinding-signage', 'estate-launch-campaign'] }),
          t('icon-system', 'Custom icon system', 'A coherent set of custom icons.', { aka: ['icon set', 'icons', 'pictograms'], ex: ['custom icons for our app and website'], specs: [custom('icon-grid', '24 px grid, SVG', { formats: ['SVG'], status: 'industry-common', confirmWithSupplier: false })], rel: ['brand-iconography', 'interface-icons'] }),
        ]),
      ]),
    cat('digital-art', 'Digital art', 'Painting, concept art and pattern work.',
      {},
      [
        sub('art', 'Art', [
          t('digital-painting', 'Digital painting', 'Painted artwork made digitally.', { aka: ['digital art', 'painting', 'artwork'], ex: ['digital painting for our album'], rel: ['album-cover', 'portrait-artwork'] }),
          t('concept-art', 'Concept art', 'Visual development for films, games, events and products.', { aka: ['visual development', 'mood art', 'environment concept'], ind: ['entertainment', 'events'], ex: ['concept art for our film', 'concept art for event stage'], complexity: 4, rel: ['3d-environment', 'storyboard'] }),
          t('storyboard', 'Storyboard', 'Shot-by-shot drawings planning a commercial, film or animation.', { aka: ['storyboarding', 'animatic', 'shot plan'], ind: ['entertainment', 'media'], ex: ['storyboard for our tv commercial'], rel: ['tv-commercial', 'motion-explainer'] }),
          t('pattern-design', 'Pattern and surface design', 'Repeat patterns for fabric, wallpaper, packaging and products.', { aka: ['surface pattern', 'seamless pattern', 'repeat pattern'], ex: ['a pattern for our fabric'], rel: ['textile-pattern', 'brand-pattern'] }),
          t('photo-based-artwork', 'Photo-based artwork', 'Artwork made from photographs: pop art, vector portraits, collages.', { aka: ['pop art', 'vector portrait from photo', 'wpap'], ex: ['turn my photo into pop art'], rel: ['portrait-artwork'] }),
        ]),
      ]),
  ]);
