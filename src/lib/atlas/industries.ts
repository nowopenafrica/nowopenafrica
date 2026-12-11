/**
 * Industry context (brief §7). An industry is a CONTEXT on a creative type,
 * never a new type: a restaurant flyer is a Flyer with industry = hospitality.
 * `words` feed the classifier so "my salon" or "our church" sets the context.
 */
export interface Industry {
  key: string;
  name: string;
  words: string[];
}

export const INDUSTRIES: Industry[] = [
  { key: 'corporate', name: 'Corporate & professional services', words: ['corporate', 'company', 'firm', 'consulting', 'law firm', 'lawyer', 'accounting', 'office'] },
  { key: 'real-estate', name: 'Real estate & property', words: ['real estate', 'property', 'estate', 'realtor', 'apartment', 'land', 'house for sale', 'developer', 'homes'] },
  { key: 'hospitality', name: 'Food, hospitality & tourism', words: ['restaurant', 'cafe', 'bar', 'lounge', 'hotel', 'kitchen', 'food', 'catering', 'eatery', 'bukka', 'suya', 'bakery', 'chef', 'shortlet', 'resort'] },
  { key: 'fashion', name: 'Fashion & apparel', words: ['fashion', 'clothing', 'boutique', 'tailor', 'designer label', 'apparel', 'aso ebi', 'fabric'] },
  { key: 'beauty', name: 'Beauty & wellness', words: ['salon', 'spa', 'beauty', 'skincare', 'cosmetics', 'barber', 'makeup', 'nails', 'wellness', 'hair'] },
  { key: 'education', name: 'Education', words: ['school', 'university', 'college', 'academy', 'admission', 'students', 'training centre', 'tutorial', 'lesson'] },
  { key: 'healthcare', name: 'Healthcare & pharmacy', words: ['clinic', 'hospital', 'pharmacy', 'health', 'medical', 'dental', 'doctor', 'laboratory'] },
  { key: 'entertainment', name: 'Entertainment, music & film', words: ['concert', 'music', 'artist', 'album', 'film', 'movie', 'comedy', 'show', 'festival', 'nollywood', 'dj'] },
  { key: 'religious', name: 'Religious organisations', words: ['church', 'mosque', 'ministry', 'sermon', 'crusade', 'worship', 'fellowship', 'ramadan', 'convention', 'pastor', 'gospel'] },
  { key: 'finance', name: 'Banking, finance & fintech', words: ['bank', 'fintech', 'loan', 'insurance', 'investment', 'microfinance', 'savings', 'payments', 'cooperative'] },
  { key: 'retail', name: 'Retail & e-commerce', words: ['shop', 'store', 'supermarket', 'online store', 'e-commerce', 'ecommerce', 'mall', 'market stall', 'retail', 'sales'] },
  { key: 'agriculture', name: 'Agriculture & agribusiness', words: ['farm', 'agric', 'agriculture', 'poultry', 'fertiliser', 'fertilizer', 'agrochemical', 'produce', 'crops', 'livestock'] },
  { key: 'technology', name: 'Technology & telecoms', words: ['tech', 'startup', 'software', 'app', 'saas', 'telecom', 'gadgets', 'it company'] },
  { key: 'manufacturing', name: 'Manufacturing & FMCG', words: ['factory', 'manufacturer', 'fmcg', 'beverage company', 'brand owner', 'distributor'] },
  { key: 'automotive', name: 'Automotive & logistics', words: ['car', 'auto', 'logistics', 'dispatch', 'transport', 'haulage', 'mechanic', 'car wash'] },
  { key: 'events', name: 'Events & weddings', words: ['wedding', 'birthday', 'party', 'event planner', 'owambe', 'anniversary', 'conference', 'summit', 'gala'] },
  { key: 'public-sector', name: 'Government, politics & NGOs', words: ['government', 'ministry of', 'ngo', 'charity', 'foundation', 'campaign office', 'political', 'election', 'candidate', 'non-profit'] },
  { key: 'sports', name: 'Sports & fitness', words: ['gym', 'fitness', 'football', 'club', 'sports', 'marathon', 'team'] },
  { key: 'media', name: 'Media & publishing', words: ['magazine', 'blog', 'podcast', 'tv station', 'radio station', 'publisher', 'newspaper', 'youtuber', 'creator', 'influencer'] },
];

export const INDUSTRY_KEYS = new Set(INDUSTRIES.map((i) => i.key));
