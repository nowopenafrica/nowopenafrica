/**
 * Business suggestions as you type, from one box: name, @handle or username,
 * phone or WhatsApp number (by digits, however typed), verified RC number,
 * location, or several words at once ("restaurant lagos"). Live listings only.
 * Backed by public.search_business_suggestions.
 */
import { supabase } from '../supabase';

export interface Suggestion {
  id: string;
  name: string;
  username: string | null;
  location: string | null;
  claim_status: string | null;
  instagram: string | null;
  matched: 'rc' | 'phone' | 'handle' | 'name' | 'words' | 'location';
  matched_text: string | null;
}

/** What a suggestion matched on, in words (empty for a plain name match). */
export function matchLabel(s: Pick<Suggestion, 'matched' | 'matched_text'>): string {
  switch (s.matched) {
    case 'rc': return `RC ${s.matched_text ?? ''}`.trim();
    case 'phone': return `Phone ${s.matched_text ?? ''}`.trim();
    case 'handle': return 'Instagram / username';
    case 'location': return s.matched_text ? `Location: ${s.matched_text}` : 'Location';
    case 'words': return s.matched_text ?? '';
    default: return '';
  }
}

/** A phone number or registration number, not a name: no point guessing Instagram handles from it. */
export const looksLikeNumber = (q: string): boolean => /^[+0-9\s().-]{6,}$/.test(q.trim()) || /^(rc|bn|it)\s*-?\s*\d{4,9}$/i.test(q.trim());

export async function suggestBusinesses(q: string, limit = 8): Promise<{ rows: Suggestion[]; error: string | null }> {
  const text = q.trim();
  if (text.length < 2) return { rows: [], error: null };
  const { data, error } = await supabase.rpc('search_business_suggestions', { p_q: text, p_limit: limit });
  if (error) return { rows: [], error: error.message };
  return { rows: (data ?? []) as Suggestion[], error: null };
}
