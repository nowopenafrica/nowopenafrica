import { BUSINESS_CATEGORY_GROUPS, businessCategories, type Categorised } from '../data/categories';

/**
 * Categories that listings carry but the add-business form does not offer.
 *
 * MEASURED 2026-12-26: 7,123 of 14,871 listings are "Schools & Training",
 * which belongs to no group, so the Education tile said 1 and nearly half the
 * directory could not be reached by browsing. These names came in with
 * imported listings. They are placed here, for browsing only: the form's own
 * list is unchanged. "Other" is left out because it says nothing.
 */
const IMPORTED: Record<string, string[]> = {
  'Education & Community': ['Schools & Training', 'Education', 'Library & Archive', 'Religious/Community'],
  'Arts & Entertainment': ['Arts & Culture', 'Events & Entertainment', 'Travel Agency'],
  'Health & Wellness': ['Health & Medical', 'Fitness & Wellness', 'Beauty & Wellness'],
  'Professional Services': ['Banking & Finance', 'Finance/Insurance', 'Legal', 'Legal & Professional Services', 'Professional Service'],
  'Technology & Media': ['Tech & Digital', 'Photography & Creative'],
  'Retail & Commerce': ['Shopping Mall', 'Retail & Shopping'],
  'Food & Hospitality': ['Hospitality & Travel', 'Food & Restaurants'],
  'Trades & Industry': ['Industrial & Technical Services', 'Agriculture/Food Supply', 'Food & Agriculture'],
  'Logistics & Mobility': ['Logistics', 'Logistics & Transportation'],
  'Home & Personal Services': ['Home & Interior'],
  'Fashion & Beauty': ['Beauty & Hair'],
};

/** The groups as the directory browses them: the form's, plus the imported names. */
export const DIRECTORY_GROUPS: { group: string; items: string[] }[] =
  BUSINESS_CATEGORY_GROUPS.map((g) => ({ group: g.group, items: [...g.items, ...(IMPORTED[g.group] ?? [])] }));

const GROUP_OF = new Map(DIRECTORY_GROUPS.flatMap((g) => g.items.map((c) => [c, g.group] as const)));

/** Every group a listing belongs to, from its primary and secondary categories. */
export function groupsOf(b: Categorised): Set<string> {
  const out = new Set<string>();
  for (const c of businessCategories(b)) {
    const g = GROUP_OF.get(c);
    if (g) out.add(g);
  }
  return out;
}
