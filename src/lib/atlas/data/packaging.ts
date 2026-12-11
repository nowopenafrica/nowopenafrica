import { cat, custom, fam, pr, sub, t } from '../build';

const DIELINE = custom('dieline', 'Printer’s dieline (flat artwork)', { unit: 'mm', bleedMm: 3, safeMm: 3, colour: 'CMYK', formats: ['PDF/X-1a', 'AI'], note: 'The dieline comes from the converter or printer. Artwork is laid on it, cut and fold lines on separate spot layers.' });
const LABEL = custom('label-size', 'Label size from the container', { unit: 'mm', bleedMm: 2, safeMm: 2, colour: 'CMYK', formats: ['PDF/X-1a', 'AI'], note: 'Measure the label panel on the actual bottle or jar, minus seams.' });

export const PACKAGING = fam('D', 'packaging', 'Packaging & product design', 'Packaging',
  'Labels, boxes, bags and packaging systems for food, drinks, beauty and retail products.',
  { medium: 'packaging', modes: ['custom', 'production'], pricing: ['fixed-package', 'quote'], packs: ['brand-basics', 'packaging', 'style', 'print', 'timing'], deliverables: ['Print-ready flat artwork on dieline (PDF)', '3D mock-up preview', 'Editable source'], services: ['print-packaging'], complexity: 3, days: [5, 15],
    production: { methods: ['Offset', 'Flexo', 'Digital', 'Rotogravure (pouches)'], materials: ['Folding boxboard', 'Kraft', 'Corrugated', 'Self-adhesive paper/BOPP', 'Laminated film'], finishes: ['Matte/gloss varnish', 'Foil', 'Spot UV', 'Embossing', 'Window patch'] },
    notes: ['Regulatory panel first (e.g. NAFDAC number, net content, batch/expiry space, barcode): the regulator’s wording, the client confirms it.', 'Shelf impact from 2 m and recognition at thumbnail for online listings.', 'Proof on the real material: colours shift on kraft and film.'] },
  [
    cat('food-packaging', 'Food packaging', 'Packaging and labels for food, snacks, takeaway and bakery.',
      {},
      [
        sub('food-labels-boxes', 'Labels and boxes', [
          t('food-label', 'Food label', 'Product labels for packaged foods, spices, sauces and condiments.', { aka: ['food product label', 'spice label', 'sauce label', 'jar label', 'nafdac label', 'chin chin label', 'plantain chips label'], ind: ['hospitality', 'manufacturing', 'agriculture', 'retail'], ex: ['label for my pepper sauce', 'food packaging label with nafdac', 'label for my chin chin pack'], specs: [LABEL], vars: ['Wrap-around', 'Front + back', 'Sticker'], legacy: { catalogueSubcategory: 'product-label', createCategory: 'packaging' }, rel: ['product-label', 'snack-packaging', 'nutrition-panel'] }),
          t('snack-packaging', 'Snack and pouch packaging', 'Printed pouches and sachets for snacks, grains, spices and powders.', { aka: ['pouch design', 'sachet design', 'stand up pouch', 'nylon pack design', 'snack pack'], ind: ['manufacturing', 'agriculture', 'retail'], ex: ['stand up pouch for my snacks', 'sachet design for spices'], specs: [DIELINE], rel: ['food-label'] }),
          t('food-box', 'Food and bakery box', 'Folding cartons for cakes, pastries, meals and food gifts.', { aka: ['cake box', 'bakery box', 'pastry box', 'food carton', 'meal box'], ind: ['hospitality'], ex: ['cake boxes with my logo'], specs: [DIELINE], rel: ['takeaway-packaging'] }),
          t('takeaway-packaging', 'Takeaway packaging system', 'Branded takeaway packs: pack, bag, cup, sticker and wrap for a restaurant.', { aka: ['takeout packaging', 'food pack branding', 'takeaway bag', 'pizza box', 'burger box', 'branded cups'], ind: ['hospitality'], ex: ['branded takeaway packs for my restaurant', 'pizza box design'], specs: [DIELINE], vars: ['Pizza box', 'Burger box', 'Food container sleeve', 'Paper bag', 'Cups', 'Wrapping paper', 'Seal sticker'], rel: ['restaurant-menu', 'packaging-sticker'] }),
          t('frozen-food-packaging', 'Frozen and chilled food packaging', 'Packaging that survives cold chain: frozen foods, meat, fish and dairy.', { aka: ['frozen food bag', 'chicken pack design', 'fish packaging'], ind: ['agriculture', 'manufacturing'], ex: ['packaging for frozen chicken'], specs: [DIELINE], notes: ['Inks and films must be rated for freezing and condensation.'], rel: ['food-label'] }),
        ]),
        sub('agro', 'Agricultural products', [
          t('agro-packaging', 'Agricultural product packaging', 'Bags and sacks for rice, garri, flour, feed and produce.', { aka: ['rice bag design', 'garri pack', 'feed bag', 'sack design', 'woven bag design'], ind: ['agriculture', 'manufacturing'], ex: ['design for our 50kg rice bag', 'garri packaging'], specs: [DIELINE], notes: ['Woven polypropylene prints coarsely: bold shapes, few colours.'], rel: ['agrochemical-label'] }),
          t('agrochemical-label', 'Agrochemical label', 'Labels for fertiliser, pesticide and veterinary products with safety pictograms.', { aka: ['fertiliser label', 'pesticide label', 'herbicide label'], ind: ['agriculture'], ex: ['label for our fertiliser'], specs: [LABEL], notes: ['Hazard pictograms and wording are regulated; follow the registration dossier exactly.'], complexity: 4, rel: ['agro-packaging'] }),
        ]),
      ]),

    cat('beverage-packaging', 'Beverage packaging', 'Labels, cans, cartons and bottle packaging for drinks.',
      {},
      [
        sub('drinks', 'Drinks', [
          t('bottle-label', 'Bottle label', 'Labels for water, juice, zobo, wine, spirits and other bottles.', { aka: ['water label', 'juice label', 'zobo label', 'drink label', 'wine label', 'spirit label', 'table water label', 'sachet water design'], ind: ['manufacturing', 'hospitality'], ex: ['label for my table water', 'zobo drink label', 'bottle label for our juice'], specs: [LABEL], vars: ['Table water', 'Juice', 'Zobo / tiger nut', 'Wine', 'Spirits', 'Sachet water'], legacy: { catalogueSubcategory: 'product-label', createCategory: 'packaging' }, rel: ['beverage-can', 'shrink-sleeve'] }),
          t('beverage-can', 'Beverage can design', 'Artwork for printed or sleeved aluminium cans.', { aka: ['can design', 'can label', 'drink can'], ind: ['manufacturing'], ex: ['design for our energy drink can'], specs: [custom('can-template', 'Can maker’s template (e.g. 330 ml)')], complexity: 4, rel: ['bottle-label'] }),
          t('shrink-sleeve', 'Shrink sleeve', 'Full-body printed sleeves that shrink to the bottle.', { aka: ['sleeve label', 'shrink wrap label'], ind: ['manufacturing'], ex: ['shrink sleeve for our bottle'], specs: [custom('sleeve', 'Distortion-corrected template from converter')], notes: ['Artwork is pre-distorted by the converter: logos must be checked after shrink proofing.'], complexity: 4, rel: ['bottle-label'] }),
          t('beverage-carton', 'Beverage carton and multipack', 'Cartons, shrink packs and crates for drinks.', { aka: ['juice carton', 'multipack', 'drink box', 'tetra pak design'], ind: ['manufacturing'], ex: ['carton for our juice packs'], specs: [DIELINE], rel: ['beverage-can'] }),
        ]),
      ]),

    cat('beauty-packaging', 'Beauty & cosmetics packaging', 'Packaging for skincare, hair, fragrance and soap.',
      { fields: ['visual_direction'] },
      [
        sub('beauty', 'Beauty products', [
          t('cosmetic-label', 'Cosmetic and hair product label', 'Labels for creams, oils, shampoos, hair products and body butters.', { aka: ['skincare label', 'shea butter label', 'hair cream label', 'body butter label', 'cosmetic label'], ind: ['beauty'], ex: ['labels for my skincare line', 'label for my hair growth oil'], specs: [LABEL], legacy: { catalogueSubcategory: 'product-label' }, rel: ['cosmetic-box', 'soap-packaging'] }),
          t('cosmetic-box', 'Cosmetic box', 'Folding boxes for skincare, serums and beauty sets.', { aka: ['skincare box', 'serum box', 'beauty box', 'cream packaging'], ind: ['beauty'], ex: ['box for my face serum'], specs: [DIELINE], vars: ['Single product', 'Set / gift box'], rel: ['cosmetic-label', 'luxury-packaging'] }),
          t('perfume-packaging', 'Perfume packaging', 'Bottle labels and boxes for fragrance and oils.', { aka: ['perfume box', 'fragrance packaging', 'oil perfume label'], ind: ['beauty'], ex: ['packaging for my perfume brand'], specs: [DIELINE], complexity: 4, rel: ['luxury-packaging'] }),
          t('soap-packaging', 'Soap packaging', 'Wraps, sleeves and boxes for bar soap and black soap.', { aka: ['soap wrapper', 'soap box', 'black soap label'], ind: ['beauty'], ex: ['wrapper for my black soap'], specs: [DIELINE], rel: ['cosmetic-label'] }),
        ]),
      ]),

    cat('retail-packaging', 'Retail & consumer packaging', 'Product boxes, shopping bags, gift and luxury packaging and mailers.',
      {},
      [
        sub('boxes-bags', 'Boxes and bags', [
          t('product-box', 'Product box', 'Folding cartons for consumer goods and electronics.', { aka: ['product packaging', 'packaging box', 'electronics box', 'retail box'], ind: ['retail', 'technology', 'manufacturing'], ex: ['box design for my product'], specs: [DIELINE], rel: ['product-mockup', 'packaging-series'] }),
          t('shopping-bag', 'Shopping bag', 'Branded paper and non-woven shopping bags.', { aka: ['paper bag', 'branded bag', 'carrier bag', 'non woven bag', 'boutique bag'], ind: ['retail', 'fashion', 'beauty'], ex: ['branded paper bags for my boutique'], specs: [DIELINE], rel: ['tote-bag'] }),
          t('mailer-box', 'Mailer and subscription box', 'Shipping boxes designed for unboxing.', { aka: ['shipping box', 'subscription box', 'pr box', 'unboxing box'], ind: ['retail', 'beauty', 'fashion'], ex: ['mailer box for online orders'], specs: [DIELINE], rel: ['product-insert'] }),
          t('gift-box', 'Gift box and hamper packaging', 'Gift boxes, hamper labels and festive packaging.', { aka: ['hamper', 'christmas hamper packaging', 'gift packaging'], ind: ['retail', 'corporate'], ex: ['branded hamper boxes for christmas'], specs: [DIELINE], rel: ['branded-gifts', 'luxury-packaging'] }),
          t('luxury-packaging', 'Luxury packaging', 'Rigid boxes and premium finishes for high-end products.', { aka: ['rigid box', 'premium packaging', 'magnetic box'], ind: ['beauty', 'fashion', 'manufacturing'], ex: ['luxury box for our premium range'], specs: [DIELINE], complexity: 4, rel: ['gift-box'] }),
          t('packaging-sticker', 'Packaging sticker and seal', 'Logo seals, thank-you stickers and closure labels.', { aka: ['seal sticker', 'packaging label sticker', 'box sticker'], ind: ['retail', 'hospitality', 'beauty'], ex: ['stickers to seal my packages'], specs: [pr('round-50', 'Round 50 mm', 50, 50, 'mm', { bleedMm: 2 })], modes: ['template', 'design-editor', 'custom', 'production'], rel: ['die-cut-sticker'] }),
        ]),
        sub('labels-general', 'Labels', [
          t('product-label', 'Product label', 'A general product label when the product is not food, drink or cosmetic: cleaning products, candles, crafts.', { aka: ['label', 'product sticker', 'candle label', 'detergent label', 'liquid soap label'], ind: ['manufacturing', 'retail'], ex: ['label for my liquid soap', 'candle labels'], specs: [LABEL], legacy: { catalogueSubcategory: 'product-label', createCategory: 'packaging' }, rel: ['food-label', 'cosmetic-label', 'bottle-label'] }),
          t('nutrition-panel', 'Nutrition and information panel', 'Nutrition table, ingredients and directions laid out to the regulator’s format.', { aka: ['nutrition facts', 'ingredients panel', 'back label'], ind: ['manufacturing', 'hospitality'], ex: ['nutrition table for my product'], specs: [LABEL], complexity: 2, rel: ['food-label'] }),
        ]),
      ]),

    cat('packaging-systems', 'Packaging systems', 'Dielines, series design and visualisation for whole ranges.',
      {},
      [
        sub('systems', 'Systems', [
          t('packaging-dieline', 'Packaging dieline', 'A structural dieline for a new box or pack, made to fit the product.', { aka: ['dieline', 'die line', 'box template', 'packaging template'], ex: ['make a dieline for my box'], specs: [DIELINE], notes: ['Structure follows the converter’s machines: confirm before final artwork.'], complexity: 3, rel: ['product-box'] }),
          t('packaging-series', 'Packaging range design', 'A family of packs across flavours, sizes or variants with one system.', { aka: ['range design', 'product line packaging', 'flavour variants'], ex: ['packaging for our whole range of 6 flavours'], specRule: 'per-component', complexity: 5, days: [15, 45], rel: ['brand-identity-system', 'product-box'] }),
          t('packaging-visualisation', 'Packaging mock-up and visualisation', 'Realistic 3D previews of packaging before printing.', { specRule: 'per-brief', aka: ['packaging mockup', 'box mockup', 'label mockup'], medium: '3d', ex: ['show my label on a bottle mockup'], rel: ['product-mockup', '3d-product-render'], complexity: 2 }),
        ]),
      ]),
  ]);
