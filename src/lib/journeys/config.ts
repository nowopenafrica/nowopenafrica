// NowOpen Welcome & Guided Experience: the one place every journey is declared.
//
// The welcome band, the "What would you like to do?" selector, the guided tour,
// the Help page and the dashboard checklist all read from here, so adding a
// role or a workflow is one edit, not five screens drifting apart.
//
// Every `to` is a route that exists in App.tsx today, and journeyRoutes.test.ts
// fails if one stops existing. A step is only ever ticked by a Milestone (an
// action that succeeded) or a fact read from the database, never by visiting.

export type PillarId = 'business' | 'advertise' | 'create';

export interface Pillar {
  id: PillarId;
  number: string;
  title: string;
  blurb: string;
  cta: string;
  to: string;
}

export const PILLARS: readonly Pillar[] = [
  {
    id: 'business',
    number: '01',
    title: 'Discover businesses',
    blurb: 'Find businesses, products and services across Africa.',
    cta: 'Explore businesses',
    to: '/discover',
  },
  {
    id: 'advertise',
    number: '02',
    title: 'Advertise everywhere',
    blurb: 'Billboards, screens, radio, digital and more, with locations and indicative prices.',
    cta: 'Explore advertising',
    to: '/adverts',
  },
  {
    id: 'create',
    number: '03',
    title: 'Create something',
    blurb: 'Design, branding, print, video and other creative work, made for you.',
    cta: 'Explore creative services',
    to: '/media',
  },
];

/**
 * Things that can be proven to have happened.
 *
 * The first group is recorded at the moment the action SUCCEEDS (after the
 * insert or the function call returns ok), never on a page view. The second
 * group is read from rows the signed-in person can see under RLS.
 */
export type Milestone =
  | 'contacted_business'
  | 'requested_placement'
  | 'requested_creative';

export type Fact =
  | 'signed_in'
  | 'has_name'
  | 'kept_business'
  | 'owns_business'
  | 'claim_submitted'
  | 'business_complete'
  | 'business_has_photos'
  | 'business_has_catalogue'
  | 'business_has_contact'
  | 'business_has_payments'
  | 'has_media_service'
  | 'media_has_portfolio';

export type Proof = { milestone: Milestone } | { fact: Fact };

export interface JourneyStep {
  label: string;
  to: string;
  /** What ticks this step. A step without proof is guidance only, never ticked. */
  proof?: Proof;
}

export type IntentId =
  | 'discover'
  | 'find_service'
  | 'advertise_brand'
  | 'find_placement'
  | 'request_creative'
  | 'showcase_business'
  | 'sell_products'
  | 'join_creative'
  | 'exploring';

export type JourneyRole = 'customer' | 'owner' | 'advertiser' | 'creative_client' | 'creative_pro';

export interface Journey {
  id: IntentId;
  /** As the person would say it in the selector. */
  label: string;
  role: JourneyRole;
  pillar: PillarId | null;
  /** One line under the label. */
  hint: string;
  steps: readonly JourneyStep[];
}

const CUSTOMER_STEPS: readonly JourneyStep[] = [
  { label: 'Search for what you need', to: '/discover' },
  { label: 'Open a business profile', to: '/businesses' },
  { label: 'Keep the ones you like', to: '/businesses', proof: { fact: 'kept_business' } },
  { label: 'Send an enquiry or call', to: '/businesses', proof: { milestone: 'contacted_business' } },
];

const OWNER_STEPS: readonly JourneyStep[] = [
  { label: 'Sign in or create an account', to: '/register?role=business', proof: { fact: 'signed_in' } },
  { label: 'Find your listing and claim it, or add a new one', to: '/add-business', proof: { fact: 'owns_business' } },
  { label: 'Add photos', to: '/dashboard?tab=businesses', proof: { fact: 'business_has_photos' } },
  { label: 'Add products or services', to: '/dashboard?tab=businesses', proof: { fact: 'business_has_catalogue' } },
  { label: 'Add contact details', to: '/dashboard?tab=businesses', proof: { fact: 'business_has_contact' } },
  { label: 'Say how customers can pay', to: '/dashboard?tab=businesses', proof: { fact: 'business_has_payments' } },
  { label: 'Look at advertising options', to: '/adverts' },
];

const ADVERTISER_STEPS: readonly JourneyStep[] = [
  { label: 'Browse placements by location and type', to: '/adverts' },
  { label: 'Open a placement for size, location and price', to: '/adverts' },
  { label: 'Request a quote for your dates', to: '/adverts', proof: { milestone: 'requested_placement' } },
  { label: 'Track your quote', to: '/promote/quotes' },
];

const CREATIVE_CLIENT_STEPS: readonly JourneyStep[] = [
  { label: 'Pick what you need made', to: '/media' },
  { label: 'Describe it and choose options', to: '/media/services' },
  { label: 'Send the request', to: '/media', proof: { milestone: 'requested_creative' } },
  { label: 'Track your order', to: '/order' },
];

const CREATIVE_PRO_STEPS: readonly JourneyStep[] = [
  { label: 'Create a creative-service account', to: '/register?role=media_service', proof: { fact: 'signed_in' } },
  { label: 'List your first service', to: '/dashboard?tab=media', proof: { fact: 'has_media_service' } },
  { label: 'Link your portfolio', to: '/dashboard?tab=media', proof: { fact: 'media_has_portfolio' } },
  { label: 'Keep your profile name up to date', to: '/profile', proof: { fact: 'has_name' } },
];

export const JOURNEYS: readonly Journey[] = [
  { id: 'discover', label: 'Discover a business', role: 'customer', pillar: 'business', hint: 'Restaurants, clinics, salons, shops and more', steps: CUSTOMER_STEPS },
  { id: 'find_service', label: 'Find a product or service', role: 'customer', pillar: 'business', hint: 'Search by what you need and where', steps: CUSTOMER_STEPS },
  { id: 'advertise_brand', label: 'Advertise my business or brand', role: 'advertiser', pillar: 'advertise', hint: 'Get seen on billboards, screens and online', steps: ADVERTISER_STEPS },
  { id: 'find_placement', label: 'Find an advertising placement', role: 'advertiser', pillar: 'advertise', hint: 'Compare locations, sizes and prices', steps: ADVERTISER_STEPS },
  { id: 'request_creative', label: 'Get something designed or made', role: 'creative_client', pillar: 'create', hint: 'Logos, flyers, print, video and more', steps: CREATIVE_CLIENT_STEPS },
  { id: 'showcase_business', label: 'Put my business on NowOpen', role: 'owner', pillar: 'business', hint: 'Claim your listing or add a new one', steps: OWNER_STEPS },
  { id: 'sell_products', label: 'Sell or promote my products', role: 'owner', pillar: 'business', hint: 'Show your catalogue and take enquiries', steps: OWNER_STEPS },
  { id: 'join_creative', label: 'Join as a creative professional', role: 'creative_pro', pillar: 'create', hint: 'List your services and portfolio', steps: CREATIVE_PRO_STEPS },
  { id: 'exploring', label: 'Just exploring', role: 'customer', pillar: null, hint: 'Show me around', steps: CUSTOMER_STEPS },
];

export function journeyById(id: string | null | undefined): Journey | null {
  return JOURNEYS.find((j) => j.id === id) ?? null;
}

/** The guided tour: at most five stops, each pointing at a real header element. */
export interface TourStop {
  /** Matches a `data-tour` attribute in the interface. */
  target: string;
  title: string;
  body: string;
  /** Where "Go there" leads when the target is hidden (phone menus). */
  to: string;
}

export const TOUR: readonly TourStop[] = [
  { target: 'discover', title: 'Discover', body: 'Find businesses, products and services across Africa.', to: '/discover' },
  { target: 'promote', title: 'Advertise', body: 'Find real advertising placements and see where your brand can be seen.', to: '/adverts' },
  { target: 'create', title: 'Create', body: 'Get logos, print, video and other creative work made for you.', to: '/media' },
  { target: 'account', title: 'Your account', body: 'Keep businesses, track enquiries and quotes, and manage your own business from one place.', to: '/dashboard' },
];
