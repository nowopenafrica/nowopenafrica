import { supabase } from './supabase';
import { normalize } from './search';
import { SERVER_ROW_CAP } from './fetchAllBusinesses';
import { BUSINESS_CATEGORIES } from '../data/categories';
import type { Business } from '../types';

/**
 * The first answer on /businesses, before the whole directory has arrived.
 *
 * MEASURED 2026-12-26: the page downloaded all 14,871 listings, one page after
 * another, before drawing a single card. A search took 12 to 18 seconds. The
 * same question asked of the database takes well under a second.
 *
 * So the page asks twice. This asks for the matching rows only, and they are
 * drawn at once. The full walk still runs behind it, because the counts, the
 * category rail and "nothing matches" are claims about the whole directory.
 * Until that walk ends, an empty answer from here is never shown as "none".
 */

/** What a card, its badges, the filters and the ranking read. Nothing else. */
export const DIRECTORY_CARD_COLUMNS = [
  'id', 'username', 'name', 'description', 'category', 'secondary_categories', 'location',
  'phone', 'website', 'image_url', 'cover_focal_x', 'cover_focal_y', 'rating', 'user_id', 'claim_status',
  // showsVerifiedBadge
  'verified', 'verification_tier', 'trust_score', 'email_verified', 'phone_verified', 'id_verified',
  'registration_verified', 'address_verified', 'documents_reviewed', 'onsite_verified',
  // publicOpenState
  'opening_hours', 'hours', 'timezone', 'open_status', 'open_status_set_at', 'opens_on_holidays',
  'availability_mode', 'is_24_hours', 'is_24_hours_confirmed', 'availability_confirmation',
] as const;

export const DIRECTORY_CARD_SELECT = DIRECTORY_CARD_COLUMNS.join(',');

export interface DirectoryAsk {
  search: string;
  location: string;
  category: string;
}

export interface FirstAnswer {
  rows: Business[];
  /** The server cut the answer at its row cap, so the count is a minimum. */
  capped: boolean;
}

export const isAsking = (a: DirectoryAsk): boolean =>
  Boolean(a.search.trim() || a.location.trim() || a.category);

export const askKey = (a: DirectoryAsk): string =>
  JSON.stringify([normalize(a.search), normalize(a.location.split(',')[0]), a.category]);

/**
 * A typed phrase as an ILIKE pattern.
 *
 * Anything that is not a plain letter, digit or space becomes "_", which
 * matches any one character. That keeps quotes, commas and wildcards out of
 * the filter string, and lets "café" find "Cafe". It can only match too much,
 * never too little, and the page applies its own exact filter to the rows.
 */
export function likePattern(text: string): string {
  return `%${text.trim().toLowerCase().normalize('NFC').replace(/[^a-z0-9 ]/gu, '_')}%`;
}

/** Everything the directory can show that matches, straight from the database. */
export async function firstAnswer(ask: DirectoryAsk): Promise<FirstAnswer | null> {
  const listed = () => supabase
    .from('businesses')
    .select(DIRECTORY_CARD_SELECT)
    .eq('is_listable', true)
    .eq('profile_state', 'published');

  if (!isAsking(ask)) {
    // Claimed profiles, plus a different slice of the rest on every visit.
    const from = `${Math.floor(Math.random() * 15).toString(16)}0000000-0000-0000-0000-000000000000`;
    const [claimed, others] = await Promise.all([
      listed().not('image_url', 'is', null).eq('claim_status', 'claimed').limit(60),
      listed().not('image_url', 'is', null).gte('id', from).order('id', { ascending: true }).limit(60),
    ]);
    if (claimed.error || others.error) return null;
    const byId = new Map<string, Business>();
    for (const b of [...(claimed.data ?? []), ...(others.data ?? [])] as unknown as Business[]) byId.set(b.id, b);
    return { rows: [...byId.values()], capped: true };
  }

  let query = listed();
  const place = ask.location.split(',')[0].trim();
  if (place) query = query.ilike('location', likePattern(place));
  if (ask.category) {
    query = query.or(`category.eq.${quoted(ask.category)},secondary_categories.cs.{${quoted(ask.category)}}`);
  }
  if (ask.search.trim()) {
    const like = `"${likePattern(ask.search)}"`;
    const q = normalize(ask.search);
    const parts = [`name.ilike.${like}`, `description.ilike.${like}`, `category.ilike.${like}`];
    const named = BUSINESS_CATEGORIES.filter((c) => normalize(c).includes(q));
    if (named.length > 0) parts.push(`secondary_categories.ov.{${named.map(quoted).join(',')}}`);
    query = query.or(parts.join(','));
  }
  const { data, error } = await query
    // 'claimed' sorts before 'unclaimed', so a cut answer still holds the owners' profiles.
    .order('claim_status', { ascending: true }).order('id', { ascending: true })
    .limit(SERVER_ROW_CAP);
  if (error) return null;
  const rows = (data ?? []) as unknown as Business[];
  return { rows, capped: rows.length >= SERVER_ROW_CAP };
}

const quoted = (value: string): string => `"${value.replace(/["\\]/g, '\\$&')}"`;
