/* What the Create page's default view features when the engine is on (components/create/EngineFeatured.tsx). */

/** The strip: the range of things that can be made, one design each. */
export const STRIP_ITEMS = [
  'flyer', 'business-card', 'instagram-post', 'event-poster', 'menu', 'story',
  'poster', 'sale-post', 'invitation', 'price-list', 'shopfront-sign', 'billboard',
] as const;

/**
 * The featured rows, six designs each, named for who they are for.
 *
 * `asks` are requests from the Creative Atlas types in `atlas` (lib/atlas/data),
 * in the words people use; the row shows them under its title. Plain data so
 * the Atlas is not bundled into the Create page; engineFeatured.test.ts holds
 * every ask to its Atlas type and every type to the row's item.
 */
export const FEATURED_ROWS: { item: string; title: string; atlas: string[]; asks: string[] }[] = [
  { item: 'flyer', title: 'Shops, salons and openings', atlas: ['promotional-flyer'], asks: ['Restaurant opening flyer', 'Flyer to advertise my salon', 'Design a flyer for our promo'] },
  { item: 'menu', title: 'Restaurants and lounges', atlas: ['restaurant-menu'], asks: ['Menu for my restaurant', 'Drinks menu for our lounge'] },
  { item: 'event-poster', title: 'Concerts and conferences', atlas: ['event-poster'], asks: ['Poster for our concert', 'Conference poster'] },
  { item: 'invitation', title: 'Weddings and celebrations', atlas: ['wedding-invitation'], asks: ['Wedding invitation card', 'IV for our traditional wedding'] },
  { item: 'story', title: 'WhatsApp status and stories', atlas: ['whatsapp-status', 'instagram-story'], asks: ['Design for my WhatsApp status', 'Status flyer for WhatsApp', 'Story graphic for my promo'] },
  { item: 'business-card', title: 'Business cards', atlas: ['business-card'], asks: ['I need a card to share my business details', 'Business cards for our staff'] },
];
