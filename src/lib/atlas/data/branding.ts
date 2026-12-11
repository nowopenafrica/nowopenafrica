import { A4, cat, custom, fam, px, sub, t } from '../build';

const IDENTITY_FIELDS = ['target_audience', 'industry', 'visual_direction', 'references'];

export const BRANDING = fam('C', 'branding', 'Branding & corporate identity', 'Branding',
  'Logos, identity systems, guidelines and the rollout of a brand across everything it touches.',
  { medium: 'strategy', modes: ['custom'], pricing: ['fixed-package', 'quote'], packs: ['brand-basics', 'style', 'timing'], fields: IDENTITY_FIELDS, deliverables: ['Vector master files (AI/SVG/PDF)', 'PNG set', 'Usage guide'], services: ['branding-identity'], complexity: 3, days: [5, 15],
    notes: ['A brand is a system, not a picture: every mark is tested small, large, one-colour and reversed.', 'Delivered as vector masters with full transfer of rights to the client.'] },
  [
    cat('logo-design', 'Logo design', 'The marks that identify a business: logo, symbol, wordmark and their variations.',
      { medium: 'strategy', notes: ['Works at 16 px and on a 40 ft billboard; works in one colour.'] },
      [
        sub('logos', 'Logos', [
          t('primary-logo', 'Primary logo', 'The main logo of a business: the mark used most and protected most.', {
            aka: ['logo', 'logo design', 'brand logo', 'company logo', 'business logo', 'new logo'], uses: ['Every brand touchpoint'], ind: ['corporate', 'retail', 'hospitality', 'beauty', 'fashion', 'technology', 'religious'],
            ex: ['I need a logo for my business', 'design a logo for my company', 'logo for my new restaurant'],
            vars: [{ slug: 'wordmark', name: 'Wordmark (logotype)' }, { slug: 'lettermark', name: 'Lettermark (monogram initials)' }, { slug: 'combination', name: 'Combination mark (symbol + name)' }, { slug: 'emblem', name: 'Emblem / badge' }, { slug: 'pictorial', name: 'Pictorial or abstract symbol' }],
            specs: [custom('vector-master', 'Vector master (no fixed size)', { formats: ['AI', 'SVG', 'PDF', 'EPS', 'PNG'], colour: 'RGB+CMYK', status: 'industry-common', confirmWithSupplier: false })],
            legacy: { createCategory: 'branding' }, rel: ['responsive-logo-set', 'brand-identity-system', 'logo-reveal', 'logo-refresh'],
          }),
          t('secondary-logo', 'Secondary logo', 'An alternative arrangement (stacked, horizontal) for spaces the primary does not fit.', { specRule: 'per-brief', aka: ['alternate logo', 'stacked logo', 'horizontal logo'], ex: ['a stacked version of my logo'], rel: ['primary-logo', 'responsive-logo-set'], days: [2, 5], complexity: 2 }),
          t('brand-symbol', 'Brand symbol / icon', 'A standalone symbol that can represent the brand without the name.', { aka: ['logo icon', 'brand mark', 'symbol', 'favicon'], ex: ['an icon version of my logo for app and favicon'], specs: [px('favicon', 'Favicon set 512 × 512', 512, 512, { status: 'industry-common', formats: ['PNG', 'ICO', 'SVG'] })], rel: ['app-icon', 'instagram-profile-picture'] }),
          t('monogram', 'Monogram', 'Interlocked initials for personal, fashion, wedding or luxury brands.', { specRule: 'per-brief', aka: ['initials logo', 'wedding monogram', 'crest'], ind: ['fashion', 'events', 'beauty'], ex: ['monogram for our wedding', 'monogram logo for my fashion label'], rel: ['primary-logo', 'wedding-invitation'] }),
          t('responsive-logo-set', 'Responsive logo set', 'The full set of logo versions for every size and background: full, compact, symbol, one-colour, reversed.', { specRule: 'per-component', aka: ['logo pack', 'logo variations', 'logo kit', 'logo suite'], ex: ['all the versions of my logo for different uses'], deliverables: ['Vector + PNG set in every version'], rel: ['primary-logo', 'brand-guidelines'], complexity: 2, days: [2, 5] }),
          t('event-logo', 'Event or campaign logo', 'A logo or wordmark for a conference, festival, church programme or campaign.', { specRule: 'per-brief', aka: ['conference logo', 'event identity', 'programme logo', 'anniversary logo', 'campaign logo'], ind: ['events', 'religious', 'public-sector', 'corporate'], ex: ['logo for our church convention', 'logo for the 10th anniversary', 'logo for our conference'], days: [3, 7], rel: ['conference-branding', 'church-anniversary-branding'] }),
        ]),
      ]),

    cat('identity-systems', 'Brand identity systems', 'The colours, type, patterns, icons and guidelines that make a brand consistent.',
      {},
      [
        sub('system-elements', 'System elements', [
          t('brand-identity-system', 'Brand identity system', 'A complete visual identity: logo suite, colour, typography, graphic elements and key applications.', { specRule: 'per-component', aka: ['brand identity', 'brand kit', 'visual identity', 'corporate identity', 'branding package', 'full branding'], ex: ['complete branding for my new company', 'brand identity for my fashion label', 'full brand kit'], complexity: 4, days: [15, 40], deliverables: ['Logo suite', 'Colour and type system', 'Brand guidelines PDF', 'Key applications'], legacy: { createCategory: 'branding' }, rel: ['primary-logo', 'brand-guidelines', 'corporate-stationery-system', 'social-media-kit'] }),
          t('brand-colour-system', 'Brand colour system', 'Primary and secondary palettes with CMYK, RGB, HEX and Pantone values and contrast rules.', { specRule: 'per-brief', aka: ['colour palette', 'brand colours', 'color palette'], ex: ['choose colours for my brand'], days: [2, 4], complexity: 2, rel: ['typography-system'] }),
          t('typography-system', 'Typography system', 'Licensed brand typefaces and a type scale for print, web and documents.', { specRule: 'per-brief', aka: ['brand fonts', 'font selection', 'type system'], ex: ['which fonts should my brand use'], notes: ['Fonts must be licensed for every use (desktop, web, app); free fonts need their licence checked too.'], days: [2, 4], complexity: 2, rel: ['brand-colour-system'] }),
          t('brand-pattern', 'Brand pattern', 'Repeatable patterns from the brand’s shapes or culture, for packaging, interiors and backgrounds.', { specRule: 'per-brief', aka: ['brand pattern', 'textile-inspired pattern', 'adire pattern', 'ankara-inspired pattern', 'background pattern'], ex: ['a pattern from our logo for packaging'], deliverables: ['Seamless vector tile'], rel: ['textile-pattern', 'pattern-design'] }),
          t('brand-iconography', 'Brand icon set', 'A consistent set of icons drawn in the brand’s style.', { specRule: 'per-component', aka: ['icon set', 'custom icons', 'brand icons'], ex: ['icons for our website and brochures'], rel: ['icon-system', 'interface-icons'] }),
          t('brand-illustration-system', 'Brand illustration system', 'An illustration style guide and starter set the brand can grow.', { specRule: 'per-component', aka: ['illustration style', 'brand illustrations'], ex: ['an illustration style for our brand'], complexity: 4, rel: ['vector-illustration'] }),
          t('brand-guidelines', 'Brand guidelines', 'The rules for using the brand: marks, clear space, colour, type, imagery, voice and dos and don’ts.', { aka: ['brand manual', 'brand book', 'style guide', 'brand standards manual', 'brand guide'], ex: ['brand guidelines document', 'brand manual for our team'], medium: 'document', specs: [A4, px('guide-16-9', 'Screen 1920 × 1080', 1920, 1080, { formats: ['PDF'] })], deliverables: ['PDF', 'Editable source'], days: [5, 15], legacy: { catalogueSubcategory: 'brand-guidelines' }, rel: ['brand-identity-system'] }),
        ]),
      ]),

    cat('corporate-identity', 'Corporate identity rollout', 'Applying a brand to an organisation’s documents, uniforms, signage and offices.',
      { complexity: 3 },
      [
        sub('rollout', 'Rollout systems', [
          t('corporate-stationery-system', 'Corporate stationery system', 'Business cards, letterhead, compliment slip, envelopes and email signature designed as one set.', { specRule: 'per-component', aka: ['stationery set', 'stationery pack', 'corporate stationery', 'stationery design'], ex: ['all our company stationery', 'business card letterhead and envelope'], deliverables: ['Print-ready PDFs', 'Editable Word letterhead', 'HTML email signature'], days: [3, 7], rel: ['business-card', 'letterhead', 'envelope', 'email-signature'] }),
          t('corporate-document-templates', 'Corporate document templates', 'Branded Word, Excel and PowerPoint templates for everyday documents.', { aka: ['word templates', 'memo template', 'report template', 'office templates'], ex: ['branded word and powerpoint templates'], specRule: 'per-component', medium: 'document', deliverables: ['DOCX', 'XLSX', 'PPTX'], rel: ['presentation-template', 'letterhead'] }),
          t('uniform-identity', 'Uniform and workwear identity', 'Brand application for staff uniforms, aprons, caps and workwear.', { specRule: 'per-component', aka: ['staff uniform branding', 'uniform design', 'workwear branding'], ind: ['hospitality', 'retail', 'healthcare', 'automotive'], ex: ['brand our staff uniforms'], medium: 'textile', rel: ['uniform-design', 'corporate-apparel'] }),
          t('signage-identity', 'Signage identity system', 'Rules and designs for applying the brand to every sign a company owns.', { specRule: 'per-component', aka: ['signage standards', 'signage system'], ex: ['signage guidelines for all our branches'], medium: 'spatial', rel: ['shopfront-sign', 'wayfinding-signage'] }),
          t('brand-application-kit', 'Brand application kit', 'Mock-ups and specifications showing the brand on vehicles, offices, shops, merchandise and packaging.', { specRule: 'per-component', aka: ['brand applications', 'brand rollout', 'brand mockups'], ex: ['show how my brand looks on vans, shop and uniforms'], rel: ['vehicle-wrap', 'office-branding', 'product-mockup', 'merchandise-pack'] }),
        ]),
      ]),

    cat('rebranding', 'Rebranding', 'Refreshing, modernising or transforming an existing brand.',
      { complexity: 4, days: [10, 40], fields: ['brand_guidelines'] },
      [
        sub('rebrand-types', 'Rebrand scope', [
          t('logo-refresh', 'Logo refresh', 'Modernising an existing logo while keeping its recognition.', { specRule: 'per-brief', aka: ['logo redesign', 'logo update', 'modernise my logo', 'improve my logo', 'redraw logo', 'vectorise logo'], ex: ['my logo looks old, refresh it', 'redraw my logo in vector'], vars: ['Redraw / vectorise only', 'Refresh', 'Redesign'], complexity: 2, days: [3, 10], rel: ['primary-logo'] }),
          t('brand-refresh', 'Brand refresh', 'Updating colours, type and applications around a kept or lightly refreshed logo.', { specRule: 'per-component', aka: ['brand modernisation', 'brand update'], ex: ['modernise our whole brand look'], rel: ['logo-refresh', 'brand-identity-system'] }),
          t('rebrand', 'Full rebrand', 'A new name, identity and positioning visuals replacing the old brand.', { specRule: 'per-component', aka: ['rebranding', 'brand transformation', 'brand repositioning', 'new identity'], ex: ['we are rebranding the company'], complexity: 5, days: [30, 90], services: ['branding-identity', 'marketing-campaigns'], rel: ['brand-identity-system', 'brand-awareness-campaign'] }),
        ]),
      ]),
  ]);
