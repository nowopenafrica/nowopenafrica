/**
 * Creative deliverable ↔ creative service (founder recommendation 2).
 *
 * A type is what is designed. A service is the work around it that someone
 * may also buy: printing, installation, a shoot, a retainer. Kept as pairs so
 * the request flow can offer "artwork only" and "artwork + production" as two
 * honest choices, and so pricing never blurs them.
 *
 * `serviceCategory` is a public.service_categories slug. Whether an orderable
 * service exists today is decided by the live catalogue (is_orderable), not here.
 */
export interface ServicePair {
  type: string;          // Atlas type slug
  deliverable: string;   // what the customer gets as a design file
  service: string;       // the production / ongoing service
  serviceCategory: string;
  kind: 'print' | 'install' | 'shoot' | 'production' | 'retainer' | 'development';
}

const p = (type: string, deliverable: string, service: string, serviceCategory: string, kind: ServicePair['kind']): ServicePair =>
  ({ type, deliverable, service, serviceCategory, kind });

export const SERVICE_PAIRS: ServicePair[] = [
  p('business-card', 'Business card artwork', 'Business card printing', 'print-production', 'print'),
  p('letterhead', 'Letterhead artwork and Word template', 'Letterhead printing', 'print-production', 'print'),
  p('promotional-flyer', 'Flyer artwork', 'Flyer printing and distribution', 'print-production', 'print'),
  p('roll-up-banner', 'Roll-up artwork', 'Roll-up printing with stand', 'print-production', 'print'),
  p('flex-banner', 'Banner artwork', 'Flex printing, eyelets and hanging', 'print-production', 'install'),
  p('static-billboard', 'Billboard artwork', 'Billboard production and installation', 'print-production', 'install'),
  p('lamppost-banner', 'Lamppost banner artwork', 'Printing and pole installation (with the concessionaire)', 'print-production', 'install'),
  p('shopfront-sign', 'Shopfront sign design', 'Sign fabrication and installation', 'print-production', 'install'),
  p('vehicle-wrap', 'Vehicle livery artwork', 'Wrap printing and application', 'print-production', 'install'),
  p('primary-logo', 'Logo design', 'Complete brand identity development', 'branding-identity', 'development'),
  p('product-label', 'Label artwork on dieline', 'Label printing', 'print-packaging', 'print'),
  p('product-box', 'Packaging artwork on dieline', 'Packaging production', 'print-packaging', 'print'),
  p('branded-tshirt', 'T-shirt artwork', 'Garment printing or embroidery', 'print-production', 'print'),
  p('social-media-commercial', 'Video template / edit', 'Commercial video production (shoot)', 'video-motion', 'shoot'),
  p('tv-commercial', 'Script and storyboard', 'TV commercial production', 'video-motion', 'production'),
  p('instagram-post', 'Social media graphics', 'Monthly social media creative management', 'marketing-campaigns', 'retainer'),
  p('product-photography', 'Retouched product images', 'Product photo shoot', 'creative-services', 'shoot'),
  p('website-ui-design', 'Website design files', 'Website build and hosting', 'business-digital', 'development'),
  p('event-backdrop', 'Backdrop artwork', 'Backdrop printing, frame and set-up', 'print-production', 'install'),
  p('exhibition-stand', 'Stand design and visuals', 'Stand build and installation', 'print-production', 'install'),
];
