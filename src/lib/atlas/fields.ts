/**
 * The request-field library and field packs: the data behind the dynamic
 * request form (brief §9).
 *
 * A field is defined once and reused by key. A pack is a named group a
 * category or type pulls in. A type's form is: its packs' fields, then its own
 * extra fields, with `required` promoted. `showIf` makes a field conditional
 * on another field's answer, so a business card only asks for quantity when
 * printing is requested.
 */

export type FieldKind =
  | 'text' | 'textarea' | 'email' | 'phone' | 'url' | 'number'
  | 'select' | 'multiselect' | 'boolean' | 'date' | 'dimensions'
  | 'file' | 'files' | 'colour-list';

export interface RequestField {
  key: string;
  label: string;
  kind: FieldKind;
  help?: string;
  options?: string[];
  /** Shown only when another field has one of these values. */
  showIf?: { field: string; equals: (string | boolean)[] };
  min?: number;
  max?: number;
  maxLength?: number;
  /** Validation pattern name, checked by validateAnswers. */
  pattern?: 'phone' | 'email' | 'url';
}

const f = (key: string, label: string, kind: FieldKind, more: Partial<RequestField> = {}): RequestField =>
  ({ key, label, kind, ...more });

export const FIELDS: RequestField[] = [
  // Identity
  f('business_name', 'Business or organisation name', 'text', { maxLength: 120 }),
  f('person_name', 'Person’s name', 'text', { maxLength: 120 }),
  f('job_title', 'Job title', 'text', { maxLength: 120 }),
  f('phone', 'Phone number', 'phone', { pattern: 'phone', help: 'Include the country code, e.g. +234.' }),
  f('email', 'Email', 'email', { pattern: 'email' }),
  f('website', 'Website', 'url', { pattern: 'url' }),
  f('address', 'Address', 'textarea', { maxLength: 400 }),
  f('social_handles', 'Social media handles', 'text', { maxLength: 200 }),
  f('logo', 'Logo file', 'file', { help: 'Vector (SVG, AI, EPS, PDF) prints best. A PNG is fine for screens.' }),
  f('brand_colours', 'Brand colours', 'colour-list'),
  f('brand_fonts', 'Brand fonts', 'text'),
  f('brand_guidelines', 'Brand guidelines', 'file'),

  // Message
  f('objective', 'What should this achieve?', 'select', {
    options: ['Awareness', 'Sales or offer', 'Launch', 'Event attendance', 'Recruitment', 'Information', 'Fundraising', 'Other'],
  }),
  f('headline', 'Main headline', 'text', { maxLength: 120 }),
  f('supporting_copy', 'Supporting text', 'textarea', { maxLength: 1200 }),
  f('call_to_action', 'Call to action', 'text', { maxLength: 80, help: 'e.g. “Call 0803…”, “Order on WhatsApp”.' }),
  f('offer_details', 'Offer or price details', 'textarea', { maxLength: 600 }),
  f('target_audience', 'Who is it for?', 'text', { maxLength: 200 }),
  f('industry', 'Industry', 'select'), // options filled from INDUSTRIES at runtime
  f('visual_direction', 'Visual direction', 'select', {
    options: ['Luxury', 'Minimal', 'Corporate', 'Editorial', 'Bold', 'Contemporary', 'Playful', 'Traditional / cultural'],
  }),
  f('references', 'Reference images or links', 'files'),
  f('images', 'Photos to use', 'files'),
  f('language', 'Language', 'select', { options: ['English', 'French', 'Portuguese', 'Arabic', 'Swahili', 'Hausa', 'Yoruba', 'Igbo', 'Pidgin', 'Other'] }),
  f('deadline', 'When do you need it?', 'date'),

  // Format
  f('orientation', 'Orientation', 'select', { options: ['Portrait', 'Landscape', 'Square'] }),
  f('sides', 'Sides', 'select', { options: ['Single-sided', 'Double-sided'] }),
  f('size_preset', 'Size', 'select', { help: 'Options come from this product’s specification presets.' }),
  f('custom_size', 'Custom size', 'dimensions', { showIf: { field: 'size_preset', equals: ['Custom size'] } }),
  f('page_count', 'Number of pages', 'number', { min: 1, max: 500 }),
  f('platforms', 'Where will it be posted?', 'multiselect', {
    options: ['Instagram', 'Facebook', 'TikTok', 'YouTube', 'LinkedIn', 'X', 'WhatsApp', 'Pinterest', 'Snapchat', 'Telegram', 'Website', 'Email'],
  }),
  f('item_count', 'How many designs?', 'number', { min: 1, max: 200 }),

  // Print production
  f('print_needed', 'Do you also want it printed?', 'boolean'),
  f('quantity', 'Quantity', 'number', { min: 1, max: 1000000, showIf: { field: 'print_needed', equals: [true] } }),
  f('paper_stock', 'Paper or material', 'select', { showIf: { field: 'print_needed', equals: [true] } }),
  f('finishing', 'Finishing', 'multiselect', {
    options: ['Matte lamination', 'Gloss lamination', 'Spot UV', 'Foil', 'Embossing', 'Rounded corners', 'Die-cut'],
    showIf: { field: 'print_needed', equals: [true] },
  }),
  f('delivery_location', 'Delivery city', 'text', { showIf: { field: 'print_needed', equals: [true] } }),
  f('printer_specs', 'Printer’s or supplier’s specification', 'file', { help: 'If a printer or media owner gave you a spec sheet, upload it: their size wins.' }),

  // Outdoor
  f('site_type', 'Type of site', 'select', {
    options: ['Roadside billboard', 'Unipole', 'Gantry / bridge', 'Rooftop', 'Wall / wallscape', 'Lamppost', 'Bus shelter', 'Digital / LED screen', 'Other'],
  }),
  f('site_location', 'Site location', 'text', { help: 'City and road, if known. Helps judge viewing distance and speed.' }),
  f('site_dimensions', 'Site dimensions', 'dimensions'),
  f('viewing_distance', 'Typical viewing distance', 'select', { options: ['Under 5 m', '5–20 m', '20–60 m', 'Over 60 m / highway'] }),
  f('illuminated', 'Is the site lit at night?', 'boolean'),
  f('installation_needed', 'Do you need production and installation?', 'boolean'),
  f('placement_booked', 'Have you booked the site?', 'select', { options: ['Yes', 'Not yet', 'I want help finding one'] }),

  // Packaging
  f('product_name', 'Product name', 'text'),
  f('product_category', 'Product category', 'text'),
  f('packaging_type', 'Packaging type', 'select', { options: ['Label', 'Folding box', 'Pouch', 'Bottle / jar', 'Can', 'Carton', 'Bag', 'Wrapper', 'Other'] }),
  f('pack_dimensions', 'Pack dimensions', 'dimensions'),
  f('dieline_available', 'Do you have a dieline from your printer?', 'boolean'),
  f('dieline_file', 'Dieline file', 'file', { showIf: { field: 'dieline_available', equals: [true] } }),
  f('material', 'Material', 'text'),
  f('product_info', 'Product information', 'textarea', { help: 'Ingredients, net weight, directions, batch/expiry placement.' }),
  f('regulatory', 'Regulatory labelling', 'multiselect', {
    options: ['NAFDAC number', 'SON / MANCAP', 'Nutrition panel', 'Allergens', 'Barcode (GS1)', 'Recycling marks', 'Made-in mark', 'Other market rules'],
    help: 'Regulators decide the wording. We lay it out; you confirm it is correct.',
  }),

  // Motion & video
  f('duration', 'Length', 'select', { options: ['6 s', '10 s', '15 s', '30 s', '45 s', '60 s', '90 s', '2–3 min', 'Longer'] }),
  f('aspect', 'Aspect ratio', 'multiselect', { options: ['16:9', '9:16', '1:1', '4:5'] }),
  f('script', 'Script or key messages', 'textarea', { maxLength: 4000 }),
  f('voiceover', 'Voice-over', 'select', { options: ['None', 'I will supply it', 'Please arrange one'] }),
  f('music', 'Music', 'select', { options: ['None', 'Licensed track', 'I will supply it', 'Original'] }),
  f('footage', 'Footage you already have', 'files'),
  f('shoot_needed', 'Do you need filming?', 'boolean'),
  f('shoot_location', 'Shoot location', 'text', { showIf: { field: 'shoot_needed', equals: [true] } }),
  f('subtitles', 'Subtitles', 'boolean'),
  f('broadcast_specs', 'Broadcaster’s delivery spec', 'file'),

  // Event
  f('event_name', 'Event name', 'text'),
  f('event_date', 'Event date', 'date'),
  f('event_time', 'Event time', 'text'),
  f('venue', 'Venue', 'text'),
  f('speakers', 'Speakers or guests', 'textarea'),
  f('rsvp', 'RSVP or ticket details', 'text'),

  // Photo
  f('shot_list', 'Shot list', 'textarea'),
  f('number_of_images', 'Number of final images', 'number', { min: 1, max: 1000 }),
  f('usage_rights', 'Where will the images be used?', 'multiselect', { options: ['Website', 'Social', 'Print', 'Outdoor', 'Packaging', 'Press'] }),

  // Digital product
  f('screens', 'Screens or pages', 'textarea'),
  f('product_url', 'Current product or site URL', 'url', { pattern: 'url' }),
  f('platform_targets', 'Platforms', 'multiselect', { options: ['Web', 'iOS', 'Android', 'Desktop'] }),

  // Book & editorial
  f('title', 'Title', 'text'),
  f('author', 'Author', 'text'),
  f('manuscript', 'Manuscript or content', 'file'),
  f('trim_size', 'Trim size', 'text'),
  f('spine_width', 'Spine width (from your printer)', 'text', { help: 'Depends on page count and paper; your printer gives it.' }),
  f('isbn', 'ISBN / barcode', 'text'),

  // Apparel
  f('garment', 'Garment', 'select', { options: ['T-shirt', 'Polo', 'Hoodie', 'Cap', 'Jersey', 'Uniform', 'Tote bag', 'Other'] }),
  f('print_method', 'Decoration method', 'select', { options: ['Screen print', 'DTF / transfer', 'Embroidery', 'Sublimation', 'Not sure'] }),
  f('garment_colours', 'Garment colours', 'colour-list'),
  f('placements', 'Print placements', 'multiselect', { options: ['Front', 'Back', 'Left chest', 'Sleeve', 'Neck label'] }),

  // Audio
  f('audio_use', 'Where will it play?', 'multiselect', { options: ['Radio', 'Podcast', 'Social video', 'TV', 'In-store', 'Phone system', 'App'] }),
  f('voice_style', 'Voice style', 'text'),

  // Campaign
  f('budget_range', 'Budget range', 'select', { options: ['Under ₦250k', '₦250k–₦1m', '₦1m–₦5m', '₦5m–₦20m', 'Over ₦20m', 'Not sure'] }),
  f('channels', 'Channels', 'multiselect', { options: ['Social', 'Outdoor', 'Print', 'Radio', 'TV', 'Digital ads', 'Email', 'Events', 'Street activation'] }),
  f('campaign_dates', 'Campaign dates', 'text'),
  f('markets', 'Cities or countries', 'text'),
];

export interface FieldPack {
  key: string;
  label: string;
  fields: string[];
  /** Required unless a type overrides. */
  required: string[];
}

const pack = (key: string, label: string, fields: string[], required: string[] = []): FieldPack => ({ key, label, fields, required });

export const PACKS: FieldPack[] = [
  pack('brand-basics', 'Your brand', ['business_name', 'logo', 'brand_colours', 'brand_fonts'], ['business_name']),
  pack('contact', 'Contact details', ['phone', 'email', 'website', 'address', 'social_handles']),
  pack('message', 'The message', ['objective', 'headline', 'supporting_copy', 'call_to_action', 'target_audience'], ['headline']),
  pack('style', 'Look and feel', ['visual_direction', 'references', 'images', 'language']),
  pack('format', 'Size and format', ['size_preset', 'custom_size', 'orientation']),
  pack('print', 'Printing', ['print_needed', 'quantity', 'paper_stock', 'finishing', 'delivery_location', 'printer_specs']),
  pack('outdoor', 'The site', ['site_type', 'site_location', 'site_dimensions', 'viewing_distance', 'illuminated', 'placement_booked', 'installation_needed', 'printer_specs'], ['site_dimensions']),
  pack('social', 'Posting', ['platforms', 'item_count']),
  pack('event', 'The event', ['event_name', 'event_date', 'event_time', 'venue', 'speakers', 'rsvp'], ['event_name', 'event_date']),
  pack('packaging', 'The product', ['product_name', 'product_category', 'packaging_type', 'pack_dimensions', 'dieline_available', 'dieline_file', 'material', 'product_info', 'regulatory'], ['product_name', 'packaging_type']),
  pack('video', 'The video', ['duration', 'aspect', 'script', 'voiceover', 'music', 'footage', 'shoot_needed', 'shoot_location', 'subtitles'], ['duration']),
  pack('photo', 'The shoot', ['shot_list', 'number_of_images', 'usage_rights', 'shoot_location'], ['shot_list']),
  pack('digital-product', 'The product', ['screens', 'product_url', 'platform_targets']),
  pack('document', 'The document', ['title', 'page_count', 'manuscript'], ['page_count']),
  pack('book', 'The book', ['title', 'author', 'manuscript', 'trim_size', 'page_count', 'spine_width', 'isbn'], ['title']),
  pack('apparel', 'The garment', ['garment', 'print_method', 'garment_colours', 'placements', 'quantity'], ['garment']),
  pack('audio', 'The sound', ['audio_use', 'duration', 'script', 'voice_style', 'music']),
  pack('campaign', 'The campaign', ['objective', 'target_audience', 'channels', 'campaign_dates', 'markets', 'budget_range'], ['objective', 'channels']),
  pack('timing', 'Timing', ['deadline']),
];

export const FIELD_BY_KEY = new Map(FIELDS.map((x) => [x.key, x]));
export const PACK_BY_KEY = new Map(PACKS.map((x) => [x.key, x]));
