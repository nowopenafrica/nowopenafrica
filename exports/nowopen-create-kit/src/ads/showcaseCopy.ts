import type { IndustryId, ShowcaseArchetype } from './industries.ts';

// Default words for the product showcase layouts, per industry. Every brand,
// product, price and figure is invented and only a default to type over.
// Ratings are left empty on purpose: a rating is shown only when the
// customer types a real one from real reviews.
//
// List formats (one per line):
//   specs     up to 3 short selling points
//   details   up to 3 "Title — detail" (the magnifier visits each in turn)
//   swatches  up to 4 "Name — note" (colours, sizes, plans or versions)
//   options   up to 4 short choices (sizes, colours, storage)
//   rows      up to 4 "What — first — second" comparison rows

type Copy = Record<ShowcaseArchetype, Record<string, string>>;

export const SHOWCASE_COPY: Record<IndustryId, Copy> = {
  drinks: {
    spotlight: { kicker: 'New', headline: 'Zesta Citrus Zero', specs: 'Zero sugar\nReal citrus juice\n33cl can', price: '₦450', cta: 'Find it near you', contact: 'zesta.example', legal: '' },
    closeup: { headline: 'Every detail, ice cold', details: 'Easy-open tab — No broken nails\nReal citrus — Lemon and lime juice\nRecyclable — Fully recyclable aluminium', price: '₦450', cta: 'Try it today', contact: 'zesta.example', legal: '' },
    colours: { headline: 'Four flavours, one fizz', swatches: 'Citrus — The original\nBerry — Sweet and sharp\nGinger — With a kick\nZero — No sugar', price: '₦450 each', cta: 'Pick your flavour', contact: 'zesta.example' },
    shopcard: { badge: 'NEW', headline: 'Zesta Citrus Zero, 12 × 33cl', rating: '', reviews: '', price: '₦5,400', was: '', options: '12 cans\n24 cans', delivery: 'Free delivery in Lagos over ₦10,000', cta: 'Add to cart', contact: 'zesta.example', legal: '' },
    compare: { title: 'Citrus or Berry?', nameA: 'Citrus', nameB: 'Berry', rows: 'Taste — Lemon and lime — Sweet and sharp\nSugar — 0g — 0g\nCalories — 2 — 3', priceA: '₦450', priceB: '₦450', cta: 'Try both', contact: 'zesta.example', legal: 'Per 100ml.' },
  },
  phones: {
    spotlight: { kicker: 'Introducing', headline: 'Novu One Pro', specs: '50MP night camera\n5,000mAh battery\n6.7" display', price: 'From ₦1,150,000', cta: 'Pre-order', contact: 'novu.example', legal: 'Battery life varies with use.' },
    closeup: { headline: 'Look closer', details: 'Triple camera — 50MP, sharp in low light\n6.7" screen — 120Hz, bright outdoors\nUSB-C — 50% charge in 25 minutes', price: 'From ₦1,150,000', cta: 'Explore the camera', contact: 'novu.example', legal: 'Charging times vary.' },
    colours: { headline: 'Pick your finish', swatches: 'Graphite — 256GB / 512GB\nGlacier — 256GB / 512GB\nSage — 256GB only\nSunset — Limited edition', price: 'From ₦1,150,000', cta: 'Choose yours', contact: 'novu.example' },
    shopcard: { badge: 'PRE-ORDER', headline: 'Novu One Pro 256GB', rating: '', reviews: '', price: '₦1,150,000', was: '', options: '256GB\n512GB', delivery: 'Free delivery nationwide', cta: 'Add to cart', contact: 'novu.example', legal: '' },
    compare: { title: 'One or One Pro?', nameA: 'Novu One', nameB: 'Novu One Pro', rows: 'Screen — 6.1" — 6.7"\nCamera — 48MP — 50MP night\nBattery — 4,200mAh — 5,000mAh\nStorage — 128GB — 256GB', priceA: '₦780,000', priceB: '₦1,150,000', cta: 'Compare in store', contact: 'novu.example', legal: '' },
  },
  sportswear: {
    spotlight: { kicker: 'New', headline: 'Rivo Pace 2', specs: 'Foam midsole\nBreathable mesh\n240g', price: '₦95,000', cta: 'Shop now', contact: 'rivo.example', legal: '' },
    closeup: { headline: 'Built for the long run', details: 'Padded collar — Locks your heel in\nFoam midsole — Soft, springy landings\nGrip outsole — For road and track', price: '₦95,000', cta: 'Find your size', contact: 'rivo.example', legal: '' },
    colours: { headline: 'Four colourways', swatches: 'Volt — Night-run bright\nCore Black — Goes with everything\nOcean — Cool blue\nSunrise — Warm orange', price: '₦95,000', cta: 'Shop now', contact: 'rivo.example' },
    shopcard: { badge: '-15%', headline: 'Rivo Pace 2 Running Shoe', rating: '', reviews: '', price: '₦80,750', was: '₦95,000', options: 'UK 7\nUK 8\nUK 9\nUK 10', delivery: 'Free returns within 14 days', cta: 'Add to cart', contact: 'rivo.example', legal: 'Offer ends 30 April.' },
    compare: { title: 'Pace 2 or Trail 1?', nameA: 'Pace 2', nameB: 'Trail 1', rows: 'Best for — Road — Trail\nWeight — 240g — 290g\nGrip — Smooth — Deep lugs\nDrop — 8mm — 6mm', priceA: '₦95,000', priceB: '₦110,000', cta: 'Find your shoe', contact: 'rivo.example', legal: '' },
  },
  supermarket: {
    spotlight: { kicker: 'New', headline: 'The OjaFresh Fresh Box', specs: 'Fruit and veg for 4\nPicked this week\nDelivered Saturdays', price: '₦18,500 a week', cta: 'Order your box', contact: 'ojafresh.example', legal: 'Delivery areas apply.' },
    closeup: { headline: 'Packed fresh, every week', details: 'Fresh produce — From local farms\nBaked today — Bread from our oven\nReusable bag — Bring it back for ₦200 off', price: '₦18,500', cta: 'Order your box', contact: 'ojafresh.example', legal: '' },
    colours: { headline: 'OjaFresh own brand', swatches: 'Rice — Long grain 5kg\nOil — Pure vegetable 3L\nPasta — Durum wheat\nTea — 80 bags', price: 'From ₦1,200', cta: 'Try our own brand', contact: 'ojafresh.example' },
    shopcard: { badge: 'BEST VALUE', headline: 'OjaFresh Fresh Box', rating: '', reviews: '', price: '₦18,500', was: '', options: 'Small\nFamily\nLarge', delivery: 'Saturday delivery in Lagos', cta: 'Add to basket', contact: 'ojafresh.example', legal: '' },
    compare: { title: 'Which box fits?', nameA: 'Small box', nameB: 'Family box', rows: 'Feeds — 2 people — 4–5 people\nItems — 12 — 22\nBread — 1 loaf — 2 loaves', priceA: '₦11,000', priceB: '₦18,500', cta: 'Order a box', contact: 'ojafresh.example', legal: '' },
  },
  bank: {
    spotlight: { kicker: 'New', headline: 'The Tidewell Gold Card', specs: 'Travel rewards\nContactless\nInstant alerts', price: 'Free to open', cta: 'Apply in the app', contact: 'tidewell.example', legal: 'Subject to eligibility. Terms apply.' },
    closeup: { headline: 'A card that keeps up', details: 'Chip and PIN — Secure in every store\nTap to pay — Contactless in seconds\nYour name — Printed on every card', price: 'Free to open', cta: 'Get the card', contact: 'tidewell.example', legal: 'Terms apply.' },
    colours: { headline: 'A card for every plan', swatches: 'Classic — Everyday spending\nGold — Travel and rewards\nBusiness — For your company\nYouth — Ages 13–17', price: 'Free to open', cta: 'Compare cards', contact: 'tidewell.example' },
    shopcard: { badge: 'NEW', headline: 'Tidewell Savings Goal', rating: '', reviews: '', price: '12% p.a.*', was: '', options: '3 months\n6 months\n12 months', delivery: 'Open in 5 minutes in the app', cta: 'Start saving', contact: 'tidewell.example', legal: '*Example rate. Show your published rate. Terms apply.' },
    compare: { title: 'Which card?', nameA: 'Classic', nameB: 'Gold', rows: 'Monthly fee — ₦0 — ₦1,500\nTransfers — Free — Free\nRewards — None — Travel points\nLounge access — No — 4 a year', priceA: 'Free', priceB: '₦1,500 a month', cta: 'Compare cards', contact: 'tidewell.example', legal: 'Example fees. Show your published tariff.' },
  },
  telecom: {
    spotlight: { kicker: 'Now live', headline: 'Linkra 5G SIM', specs: 'Free SIM\n5G where available\nKeep your number', price: 'Plans from ₦1,000', cta: 'Get your SIM', contact: 'linkra.example', legal: 'Coverage varies. Check yours at linkra.example.' },
    closeup: { headline: 'Small SIM, big network', details: 'Chip — 5G ready where coverage allows\nYour brand — On every SIM\nTriple-cut — Fits every phone', price: 'Free SIM', cta: 'Order a free SIM', contact: 'linkra.example', legal: 'Coverage varies.' },
    colours: { headline: 'Plans for everyone', swatches: 'Starter — 1.5GB, 7 days\nSocial — 10GB, 30 days\nStream — 25GB, 30 days\nPower — 75GB, 30 days', price: 'From ₦1,000', cta: 'Choose a plan', contact: 'linkra.example' },
    shopcard: { badge: 'BEST SELLER', headline: 'Linkra Stream 25GB', rating: '', reviews: '', price: '₦7,500', was: '', options: '30 days\nAuto-renew', delivery: 'Or dial *000# to buy', cta: 'Buy now', contact: 'linkra.example', legal: 'Data valid 30 days. Fair use applies.' },
    compare: { title: 'Stream or Power?', nameA: 'Stream', nameB: 'Power', rows: 'Data — 25GB — 75GB\nValid — 30 days — 30 days\nNight data — No — Unlimited\nCalls to Linkra — Free — Free', priceA: '₦7,500', priceB: '₦18,000', cta: 'Choose a plan', contact: 'linkra.example', legal: 'Fair use applies. Terms apply.' },
  },
  food: {
    spotlight: { kicker: 'New', headline: 'The Suya Stack', specs: 'Double beef\nSuya spice\nFire sauce', price: '₦5,200', cta: 'Order now', contact: 'stackhouse.example', legal: 'Contains gluten, dairy and sesame.' },
    closeup: { headline: 'Stacked with flavour', details: 'Brioche bun — Toasted to order\nSuya spice — Our house blend\nDouble beef — Two flame-grilled patties', price: '₦5,200', cta: 'Order now', contact: 'stackhouse.example', legal: 'Allergens: ask our team.' },
    colours: { headline: 'Meet the stack family', swatches: 'Classic — Beef and cheese\nSuya Stack — Spicy double\nCrispy chicken — Spicy mayo\nVeggie — Bean patty', price: 'From ₦3,900', cta: 'See the menu', contact: 'stackhouse.example' },
    shopcard: { badge: 'COMBO', headline: 'Suya Stack Combo', rating: '', reviews: '', price: '₦6,500', was: '₦7,600', options: 'Regular\nLarge', delivery: 'Delivered hot in about 30 minutes', cta: 'Add to order', contact: 'stackhouse.example', legal: 'Delivery areas apply.' },
    compare: { title: 'Single or double?', nameA: 'Classic', nameB: 'Suya Stack', rows: 'Patties — 1 — 2\nSpice — Mild — Hot\nSauce — Burger sauce — Fire sauce', priceA: '₦3,900', priceB: '₦5,200', cta: 'Order now', contact: 'stackhouse.example', legal: 'Allergens: ask our team.' },
  },
  beauty: {
    spotlight: { kicker: 'New', headline: 'Velvet Matte Lip Colour', specs: '12 shades\nLong-wear\nWith shea butter', price: '₦12,000', cta: 'Shop the shades', contact: 'ivoire.example', legal: '' },
    closeup: { headline: 'Made to last', details: 'Slim bullet — Precise, easy edges\nShea butter — Comfortable, not dry\nMetal case — Refillable', price: '₦12,000', cta: 'Find your shade', contact: 'ivoire.example', legal: '' },
    colours: { headline: 'Find your shade', swatches: 'Cocoa — Warm brown\nRuby — True red\nPlum — Deep berry\nNude — Soft caramel', price: '₦12,000', cta: 'Shop all shades', contact: 'ivoire.example' },
    shopcard: { badge: 'NEW', headline: 'Velvet Matte Lip Colour', rating: '', reviews: '', price: '₦12,000', was: '', options: 'Cocoa\nRuby\nPlum\nNude', delivery: 'Free delivery over ₦30,000', cta: 'Add to bag', contact: 'ivoire.example', legal: '' },
    compare: { title: 'Matte or satin?', nameA: 'Velvet Matte', nameB: 'Silk Satin', rows: 'Finish — Matte — Soft shine\nWear — Up to 8 hours — Up to 5 hours\nFeel — Light — Creamy', priceA: '₦12,000', priceB: '₦11,000', cta: 'Shop both', contact: 'ivoire.example', legal: 'Wear time varies.' },
  },
  cars: {
    spotlight: { kicker: 'All new', headline: 'Aurex S7', specs: '7 seats\nHybrid option\n360° camera', price: 'From ₦68,500,000', cta: 'Book a test drive', contact: 'aurex.example', legal: 'Illustration only. Specifications vary by trim.' },
    closeup: { headline: 'Designed for families', details: 'LED lights — Bright and efficient\nThird row — Room for seven\nAlloy wheels — 19" on every trim', price: 'From ₦68,500,000', cta: 'Book a test drive', contact: 'aurex.example', legal: 'Illustration only. Features vary by trim.' },
    colours: { headline: 'Choose your colour', swatches: 'Pearl White — Standard\nObsidian — Metallic\nRed Clay — Metallic\nSteel Blue — Metallic', price: 'From ₦68,500,000', cta: 'Build yours', contact: 'aurex.example' },
    shopcard: { badge: 'IN STOCK', headline: 'Aurex S7 Hybrid', rating: '', reviews: '', price: '₦79,000,000', was: '', options: 'Pearl White\nObsidian', delivery: 'Test drives this weekend', cta: 'Reserve now', contact: 'aurex.example', legal: 'Price excludes registration. Illustration only.' },
    compare: { title: 'Petrol or hybrid?', nameA: 'S7 2.0', nameB: 'S7 Hybrid', rows: 'Seats — 7 — 7\nFuel use — Standard — Lower\nWarranty — 5 years — 5 years + battery', priceA: '₦68,500,000', priceB: '₦79,000,000', cta: 'Book a test drive', contact: 'aurex.example', legal: 'Illustration only. Specifications vary by trim.' },
  },
  fashion: {
    spotlight: { kicker: 'New', headline: 'The Indigo Tote', specs: 'Hand-dyed\nLeather handles\nMade in Abeokuta', price: '₦35,000', cta: 'Shop the tote', contact: 'maisonadire.example', legal: '' },
    closeup: { headline: 'Made by hand', details: 'Leather handles — Built to last\nHand-dyed — Every piece is unique\nBrass clasp — Solid and secure', price: '₦35,000', cta: 'Shop the tote', contact: 'maisonadire.example', legal: '' },
    colours: { headline: 'The tote, four ways', swatches: 'Indigo — Classic dye\nRust — Earth tones\nIvory — Light and fresh\nNoir — After dark', price: '₦35,000', cta: 'Shop the totes', contact: 'maisonadire.example' },
    shopcard: { badge: 'HANDMADE', headline: 'The Indigo Tote', rating: '', reviews: '', price: '₦35,000', was: '', options: 'Indigo\nRust\nIvory\nNoir', delivery: 'Free delivery in Lagos', cta: 'Add to bag', contact: 'maisonadire.example', legal: '' },
    compare: { title: 'Tote or mini?', nameA: 'Indigo Tote', nameB: 'Mini Tote', rows: 'Size — 40 × 32cm — 24 × 20cm\nFits — A laptop — Phone and keys\nCarry — Handles — Handles or strap', priceA: '₦35,000', priceB: '₦24,000', cta: 'Shop totes', contact: 'maisonadire.example', legal: '' },
  },
  pharmacy: {
    spotlight: { kicker: 'Own brand', headline: 'Wellora Vitamin C', specs: '1000mg\nOne a day\n60 tablets', price: '₦4,500', cta: 'Ask our pharmacist', contact: 'wellora.example', legal: 'Food supplement. Do not exceed the stated dose.' },
    closeup: { headline: 'What’s in the bottle', details: 'Child-resistant cap — Push down and turn\nClear label — Dose and ingredients\n60 tablets — Two months’ supply', price: '₦4,500', cta: 'Ask in store', contact: 'wellora.example', legal: 'Food supplement. Do not exceed the stated dose.' },
    colours: { headline: 'The Wellora vitamin range', swatches: 'Vitamin C — 1000mg, 60 tablets\nMultivitamin — 90 tablets\nOmega-3 — 60 capsules\nZinc — 15mg, 60 tablets', price: 'From ₦3,900', cta: 'Ask in store', contact: 'wellora.example' },
    shopcard: { badge: '-20%', headline: 'Wellora Vitamin C 1000mg, 60', rating: '', reviews: '', price: '₦3,600', was: '₦4,500', options: '60 tablets\n120 tablets', delivery: 'Delivered in 2 hours in Lagos', cta: 'Add to basket', contact: 'wellora.example', legal: 'Food supplement. Offer ends 7 June.' },
    compare: { title: 'Which one for you?', nameA: 'Vitamin C', nameB: 'Multivitamin', rows: 'Contains — Vitamin C — 23 nutrients\nDose — One a day — One a day\nPack — 60 tablets — 90 tablets', priceA: '₦4,500', priceB: '₦7,800', cta: 'Ask our pharmacist', contact: 'wellora.example', legal: 'Food supplements. Ask our pharmacist which suits you.' },
  },
  electronics: {
    spotlight: { kicker: 'New in store', headline: 'Lumexa 65" 4K TV', specs: '4K HDR\nSmart TV\n2-year warranty', price: '₦685,000', cta: 'See it in store', contact: 'lumexa.example', legal: 'Screen image simulated.' },
    closeup: { headline: 'See every detail', details: '4K panel — Sharp, bright picture\nSlim bezel — More picture, less frame\nSteady feet — Sits flat on any unit', price: '₦685,000', cta: 'See it in store', contact: 'lumexa.example', legal: 'Screen image simulated.' },
    colours: { headline: 'Pick your size', swatches: '43" — Bedroom\n55" — Living room\n65" — Family room\n75" — Home cinema', price: 'From ₦245,000', cta: 'Compare TVs', contact: 'lumexa.example' },
    shopcard: { badge: '-14%', headline: 'Lumexa 65" 4K Smart TV', rating: '', reviews: '', price: '₦685,000', was: '₦799,000', options: '55"\n65"\n75"', delivery: 'Free delivery and wall-mounting', cta: 'Add to cart', contact: 'lumexa.example', legal: 'Was price charged 1–27 November. Screen image simulated.' },
    compare: { title: '55" or 65"?', nameA: '55"', nameB: '65"', rows: 'Best for — Living room — Family room\nPicture — 4K — 4K HDR\nSound — 20W — 40W\nWarranty — 2 years — 2 years', priceA: '₦465,000', priceB: '₦685,000', cta: 'Compare in store', contact: 'lumexa.example', legal: 'Screen images simulated.' },
  },
  airline: {
    spotlight: { kicker: 'New route', headline: 'Lagos to Nairobi', specs: 'Direct\n4 flights a week\n2 bags included', price: 'From ₦410,000', cta: 'Book now', contact: 'kestra.example', legal: 'One way, economy, including taxes and charges. Limited seats.' },
    closeup: { headline: 'Fly comfortable', details: 'Wide cabin — Extra legroom in every row\nQuiet engines — Rest on the way\nTail colours — Spot us at the gate', price: 'From ₦89,000', cta: 'Book now', contact: 'kestra.example', legal: 'One way, economy, including taxes and charges.' },
    colours: { headline: 'Where to next?', swatches: 'Accra — From ₦145,000\nNairobi — From ₦410,000\nDakar — From ₦298,000\nJohannesburg — From ₦520,000', price: 'One way, including taxes', cta: 'Book a route', contact: 'kestra.example' },
    shopcard: { badge: 'FARE SALE', headline: 'Lagos to Accra, one way', rating: '', reviews: '', price: '₦145,000', was: '₦189,000', options: 'Economy\nPremium', delivery: 'Book by 15 February', cta: 'Book this fare', contact: 'kestra.example', legal: 'Including taxes and charges. Limited seats.' },
    compare: { title: 'Economy or Business?', nameA: 'Economy', nameB: 'Business', rows: 'Seat — Standard — Lie-flat\nBags — 2 × 23kg — 3 × 32kg\nLounge — No — Yes\nMeals — Hot meal — Chef’s menu', priceA: '₦410,000', priceB: '₦1,250,000', cta: 'Book now', contact: 'kestra.example', legal: 'Lagos to Nairobi, one way, including taxes and charges.' },
  },
  hospital: {
    spotlight: { kicker: 'New', headline: 'Executive Health Check', specs: '40+ tests\nResults in 48 hours\nDoctor review included', price: '₦185,000', cta: 'Book a check', contact: 'avenmed.example', legal: 'Results are a guide; your doctor will advise.' },
    closeup: { headline: 'Inside Avenmed', details: 'Heart centre — Specialist heart care\nWards — Private and shared rooms\nEmergency — Open 24 hours', price: 'Consultations from ₦25,000', cta: 'Book a visit', contact: 'avenmed.example', legal: '' },
    colours: { headline: 'Choose your package', swatches: 'Basic — 15 tests\nStandard — 25 tests and ECG\nExecutive — 40+ tests\nSenior — 60 and over', price: 'From ₦45,000', cta: 'Book a check', contact: 'avenmed.example' },
    shopcard: { badge: 'POPULAR', headline: 'Executive Health Check', rating: '', reviews: '', price: '₦185,000', was: '', options: 'Weekday\nSaturday', delivery: 'Results in 48 hours', cta: 'Book now', contact: 'avenmed.example', legal: 'Results are a guide; your doctor will advise.' },
    compare: { title: 'Which check is right?', nameA: 'Basic', nameB: 'Executive', rows: 'Tests — 15 — 40+\nHeart ECG — No — Yes\nScan — No — Abdominal scan\nDoctor review — Yes — Yes', priceA: '₦45,000', priceB: '₦185,000', cta: 'Book a check', contact: 'avenmed.example', legal: 'Your doctor will advise which check suits you.' },
  },
  insurance: {
    spotlight: { kicker: 'New', headline: 'Covara Health Plan', specs: 'Hospital stays\nSpecialist visits\nFamily cover', price: 'From ₦9,500 a month', cta: 'Get a quote', contact: 'covara.example', legal: 'Cover subject to policy terms and exclusions.' },
    closeup: { headline: 'What you’re covered for', details: 'Hospital stays — In partner hospitals\nSpecialists — With a referral\nClaims — Paid to the hospital directly', price: 'From ₦9,500 a month', cta: 'Get a quote', contact: 'covara.example', legal: 'Cover subject to policy terms and exclusions.' },
    colours: { headline: 'Choose your cover', swatches: 'Car — From ₦4,500 a month\nHealth — From ₦9,500 a month\nHome — From ₦3,000 a month\nLife — From ₦2,500 a month', price: 'Quotes in 2 minutes', cta: 'Get a quote', contact: 'covara.example' },
    shopcard: { badge: 'MOST CHOSEN', headline: 'Covara Family Health Plan', rating: '', reviews: '', price: '₦24,000 / month', was: '', options: 'Bronze\nSilver\nGold', delivery: 'Cover starts in 30 days', cta: 'Get covered', contact: 'covara.example', legal: 'Example price for 2 adults and 2 children. Policy terms apply.' },
    compare: { title: 'Third party or comprehensive?', nameA: 'Third party', nameB: 'Comprehensive', rows: 'Damage to others — Yes — Yes\nYour own car — No — Yes\nTheft and fire — No — Yes\nRoadside help — No — Yes', priceA: '₦1,500 / month', priceB: '₦4,500 / month', cta: 'Get a quote', contact: 'covara.example', legal: 'Example prices. Policy terms and exclusions apply.' },
  },
  realestate: {
    spotlight: { kicker: 'Now selling', headline: 'The Havenridge, Lekki', specs: '1–4 bed apartments\nRooftop pool\n24/7 power', price: 'From ₦85,000,000', cta: 'Book a site visit', contact: 'havenridge.example', legal: 'Artist’s impression. Subject to contract.' },
    closeup: { headline: 'Look closer', details: 'Roof garden — Pool, gym and lounge\nBalconies — Lagoon views from every floor\nGated entrance — CCTV and 24/7 security', price: 'From ₦85,000,000', cta: 'Book a site visit', contact: 'havenridge.example', legal: 'Artist’s impression.' },
    colours: { headline: 'Choose your floor plan', swatches: 'Studio — 42 m²\n1-bed — 68 m²\n2-bed — 110 m²\n3-bed — 165 m²', price: 'From ₦85,000,000', cta: 'See floor plans', contact: 'havenridge.example' },
    shopcard: { badge: 'NEW LAUNCH', headline: '2-bed apartment, The Havenridge', rating: '', reviews: '', price: '₦165,000,000', was: '', options: '30% deposit\n36 months', delivery: 'Completion December 2027', cta: 'Reserve now', contact: 'havenridge.example', legal: 'Artist’s impression. Subject to contract.' },
    compare: { title: '2-bed or 3-bed?', nameA: '2-bed', nameB: '3-bed', rows: 'Size — 110 m² — 165 m²\nBathrooms — 2 — 3\nBalconies — 1 — 2\nParking — 1 space — 2 spaces', priceA: '₦165,000,000', priceB: '₦210,000,000', cta: 'Book a viewing', contact: 'havenridge.example', legal: 'Subject to contract. Sizes approximate.' },
  },
  jewellery: {
    spotlight: { kicker: 'New', headline: 'The Aurelle Solitaire', specs: '18-carat gold\nCertified stone\nFree engraving', price: 'From ₦850,000', cta: 'Book a viewing', contact: 'aurelle.example', legal: 'Hallmark and certificate details on request.' },
    closeup: { headline: 'Crafted by hand', details: 'The stone — Certified, hand-set\nThe setting — Four claws, raised high\nThe band — 18-carat gold, hallmarked', price: 'From ₦850,000', cta: 'Book a viewing', contact: 'aurelle.example', legal: 'Certificates on request.' },
    colours: { headline: 'Choose your metal', swatches: 'Yellow gold — 18 carat\nRose gold — 18 carat\nWhite gold — 18 carat\nPlatinum — 950', price: 'From ₦850,000', cta: 'Book a viewing', contact: 'aurelle.example' },
    shopcard: { badge: 'BESTSELLER', headline: 'Solitaire ring, 18ct gold, 0.3ct', rating: '', reviews: '', price: '₦850,000', was: '', options: 'Size J\nSize L\nSize N\nSize P', delivery: 'Free insured delivery in Lagos', cta: 'Add to bag', contact: 'aurelle.example', legal: 'Free resizing within 30 days.' },
    compare: { title: 'Solitaire or halo?', nameA: 'Solitaire', nameB: 'Halo', rows: 'Centre stone — 0.3ct — 0.5ct\nSide stones — None — 16 small stones\nMetal — 18ct gold — 18ct gold\nLook — Classic — Extra sparkle', priceA: '₦850,000', priceB: '₦1,250,000', cta: 'Book a viewing', contact: 'aurelle.example', legal: 'Stone weights approximate; certificates on request.' },
  },
  furniture: {
    spotlight: { kicker: 'New in', headline: 'The Ọ̀la Sofa', specs: 'Solid wood frame\nWashable covers\n3 seats', price: 'From ₦720,000', cta: 'Visit a showroom', contact: 'nestwell.example', legal: '' },
    closeup: { headline: 'Built to be lived on', details: 'Back cushions — Feather and foam\nRolled arms — Wide enough for a cup\nSolid legs — Iroko, hand-finished', price: 'From ₦720,000', cta: 'Visit a showroom', contact: 'nestwell.example', legal: '' },
    colours: { headline: 'Four fabrics, one sofa', swatches: 'Sage — Soft weave\nTerracotta — Velvet\nNavy — Linen blend\nOatmeal — Boucle', price: 'From ₦720,000', cta: 'Order free samples', contact: 'nestwell.example' },
    shopcard: { badge: 'NEW', headline: 'Ọ̀la 3-seat sofa', rating: '', reviews: '', price: '₦720,000', was: '', options: 'Sage\nTerracotta\nNavy\nOatmeal', delivery: 'Delivered and assembled in 7 days', cta: 'Add to basket', contact: 'nestwell.example', legal: 'Delivery fees depend on your area.' },
    compare: { title: '2-seat or 3-seat?', nameA: '2-seat', nameB: '3-seat', rows: 'Width — 170cm — 220cm\nSeats — 2 — 3\nSeat depth — 62cm — 62cm\nBest for — Flats — Family rooms', priceA: '₦560,000', priceB: '₦720,000', cta: 'Visit a showroom', contact: 'nestwell.example', legal: 'Measurements approximate.' },
  },
  appliances: {
    spotlight: { kicker: 'New', headline: 'Kelvo QuietWash 9kg', specs: 'Inverter motor\n15-minute quick wash\n2-year warranty', price: '₦545,000', cta: 'Find a store', contact: 'kelvo.example', legal: 'Figures from the manufacturer’s tests.' },
    closeup: { headline: 'Look inside', details: 'Big door — 9kg drum, easy to load\nSmart display — Shows time left\nOne dial — 14 programmes', price: '₦545,000', cta: 'Find a store', contact: 'kelvo.example', legal: '' },
    colours: { headline: 'Pick your finish', swatches: 'White — Classic\nSilver — Brushed look\nGraphite — Dark and sleek\nSteel blue — Limited run', price: '₦545,000', cta: 'Find a store', contact: 'kelvo.example' },
    shopcard: { badge: '-10%', headline: 'Kelvo QuietWash 9kg washer', rating: '', reviews: '', price: '₦490,500', was: '₦545,000', options: 'White\nSilver\nGraphite', delivery: 'Free delivery and installation in Lagos', cta: 'Add to cart', contact: 'kelvo.example', legal: 'Was price charged 1–28 February. Offer ends 31 March.' },
    compare: { title: '7kg or 9kg?', nameA: '7kg', nameB: '9kg', rows: 'Best for — 1–2 people — Families\nMotor — Standard — Inverter\nQuick wash — 30 min — 15 min\nWarranty — 1 year — 2 years', priceA: '₦385,000', priceB: '₦545,000', cta: 'Find a store', contact: 'kelvo.example', legal: 'Figures from the manufacturer.' },
  },
};
