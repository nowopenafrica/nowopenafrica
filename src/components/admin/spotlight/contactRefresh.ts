/**
 * Contact details for a spotlight, fetched for you.
 *
 * Re-reads the business (listing, Instagram bio and posts, website and its
 * Contact page) and fills ONLY the empty facts; anything already there,
 * typed or confirmed, is left exactly as it is. Runs once by itself when a
 * spotlight opens with no contact details, and on demand from Facts.
 */
import { fillMissingFacts } from '../../../lib/spotlight/facts';
import { freshFacts } from '../../../lib/spotlight/research';
import type { SpotlightProject } from '../../../lib/spotlight/types';
import type { WorkspaceContext } from './SpotlightWorkspace';

const LABEL: Record<string, string> = {
  phone: 'phone', whatsapp: 'WhatsApp', email: 'email', address: 'address', hours: 'opening hours',
  website: 'website', instagram: 'Instagram', services: 'services', products: 'products', bio: 'description',
  category: 'category', city: 'city', name: 'name',
};

export async function refreshContacts(p: SpotlightProject, update: WorkspaceContext['update']): Promise<{ filled: string[]; problems: string[] }> {
  const r = await freshFacts(p);
  const at = new Date().toISOString();
  // A save sends an approved spotlight back to draft: only drafts record an attempt that found nothing.
  const draft = p.status === 'draft' || p.status === 'needs_review' || p.status === 'researching';
  const filled = r.facts ? fillMissingFacts(p.facts, r.facts).filled : [];
  if (!filled.length) {
    // Instagram refusing (its hourly allowance is shared) is not "nothing found": leave it to try again next time.
    const retryLater = r.problems.some((m) => /busy|rate|could not be read just now/i.test(m));
    if (draft && !retryLater) update((cur) => ({ design: { ...cur.design, contactsFetchedAt: at } }), { silent: true });
    return { filled: [], problems: r.problems };
  }
  const fresh = r.facts!;
  // Reported from the snapshot; the updater itself stays pure and merges into whatever is current.
  update((cur) => ({ facts: fillMissingFacts(cur.facts, fresh).facts, design: { ...cur.design, contactsFetchedAt: at } }));
  return { filled: filled.map((k) => LABEL[k] ?? k), problems: r.problems };
}
