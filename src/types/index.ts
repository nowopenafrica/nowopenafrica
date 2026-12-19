export interface Advertisement {
  id: string;
  title: string;
  description: string;
  type?: string;
  category?: string;
  location?: string;
  price_per_day?: number;
  /** Undiscounted rate-card price. Absent when the placement is not discounted. */
  list_price_per_day?: number | null;
  pricing?: number;
  budget?: number;
  duration?: number;
  dimensions?: string;
  traffic_density?: string;
  available_until?: string;
  awards?: string | null;
  status?: string;
  /** Placement trust lifecycle. 'rejected', 'archived' and 'pending_review' are never listed publicly (isListedPlacement). */
  lifecycle?: string | null;
  owner_id?: string | null;
  image_url?: string;
  media_urls?: string[];
  /** The street or landmark a media owner gave (partner portal); location stays "City, Country". */
  site_address?: string | null;
  /** The site's own coordinates, when the listing has them. */
  latitude?: number | null;
  longitude?: number | null;
  user_id?: string;
  business_id?: string;
  created_at?: string;
  updated_at?: string;
}

// Alias kept for older imports (e.g. Dashboard)
export type Advert = Advertisement;

export interface Business {
  id: string;
  username?: string;
  verified?: boolean;
  name: string;
  description: string;
  category: string;
  location: string;
  phone?: string;
  website?: string;
  email?: string;
  image_url?: string;
  logo_url?: string;
  /*
   * WHERE THE LOGO CAME FROM, and why the app needs to know.
   *
   * These columns have existed on `businesses` for a while and no TypeScript
   * ever carried them, so nothing in the product could tell an owner's own
   * logo from one an importer found. MEASURED 2026-10-21: of 528 logos,
   * 319 are source 'business' and 209 are 'unknown' with no licence at all.
   *
   * That distinction only matters at the moment somebody puts a logo into
   * artwork they will print and sell — see lib/studio/brandKit.ts, which
   * uses a logo when the business supplied it and withholds it otherwise.
   */
  logo_source?: string | null;
  logo_licence?: string | null;
  logo_attribution?: string | null;
  // Video banner for the profile header (20261103010000_business_cover_video).
  // A direct file URL or a pasted platform link; `image_url` remains the still
  // cover everywhere, with this one playing on the profile when set.
  cover_video_url?: string;
  rating?: number;
  status?: string;
  hours?: string;
  // Free-text opening hours published by the owner ("Mon–Sat: 9AM–7PM").
  // Parsed by lib/openingHours; public open/closed is evaluated in `timezone`.
  opening_hours?: string | null;
  // IANA timezone the business operates in (e.g. "Africa/Lagos"). When absent,
  // public status falls back to lib/openingHours' DEFAULT_BUSINESS_TIMEZONE.
  timezone?: string | null;
  // Owner's DB-persisted open/closed override (see syncOpenStatus). When set it
  // wins over the schedule; null/undefined means "derive from the hours".
  open_status?: 'open' | 'closed' | null;
  // Business Intelligence (20260911000000): how the shown hours were produced.
  // 'default_24_7' means NowOpen's safe default — unclaimed and no hours. The
  // public state renders it as open with the detail "default" — never
  // the confident "Open 24 hours" reserved for an owner-confirmed 24/7.
  // 'confirmed' means an owner/verified source confirmed availability.
  availability_mode?: 'derived' | 'confirmed' | 'default_24_7' | 'not_set' | null;
  is_24_hours?: boolean | null;
  is_24_hours_confirmed?: boolean | null;
  availability_confirmation?: 'confirmed' | 'timed' | 'unknown' | null;
  hours_source?: string | null;
  hours_source_url?: string | null;
  hours_last_verified?: string | null;
  // Enrichment engine lifecycle: draft → ... → published. Default 'published'
  // preserves legacy behaviour; new import flows can gate publication on it.
  profile_state?: 'draft' | 'ready_for_review' | 'published' | 'paused' | 'archived' | null;
  // Soft tombstone, separate from ownership (claim_status).
  removal_status?: 'none' | 'removal_requested' | 'removal_approved' | 'removed' | null;
  // Owner-selected booking module keys (from categoryFeatures). null/undefined
  // = show all of the category's modules (legacy default).
  enabled_modules?: string[] | null;
  // Up to 3 extra categories the business also serves (from categories.ts), so
  // multi-service businesses appear in more directory filters and searches.
  // null/undefined = no secondary categories (legacy default).
  secondary_categories?: string[] | null;
  // Trust & verification (admin-set; see lib/trust.ts)
  verification_tier?: string | null;
  trust_score?: number | null;
  email_verified?: boolean;
  phone_verified?: boolean;
  id_verified?: boolean;
  registration_verified?: boolean;
  address_verified?: boolean;
  documents_reviewed?: boolean;
  onsite_verified?: boolean;
  user_id?: string;
  created_at?: string;
  updated_at?: string;
}

export interface MediaService {
  id: string;
  title: string;
  description: string;
  service_type: string;
  pricing?: number;
  pricing_model?: string;
  delivery_time?: string;
  clients_served?: number;
  rating?: number;
  review_count?: number;
  equipment?: string;
  portfolio_images?: string[];
  portfolio_url?: string;
  additional_info?: string;
  image_url?: string;
  thumbnail_url?: string;
  category?: string;
  reach?: number;
  revisions?: number | string;
  status?: string;
  user_id?: string;
  created_at?: string;
  updated_at?: string;
}

export interface User {
  id: string;
  email?: string;
  role?: string;
  name?: string;
  bio?: string;
  location?: string;
  website?: string;
  phone?: string;
  profile_image_url?: string;
  cover_image_url?: string;
  skills?: string;
  experience?: string;
  education?: string;
  awards?: string;
  services?: string;
  created_at?: string;
  updated_at?: string;
}
