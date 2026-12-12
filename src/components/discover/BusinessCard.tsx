import { Link } from 'react-router-dom';
import { Star, MapPin, Navigation, Phone, Globe } from 'lucide-react';

import OpenStateBadge from '../OpenStateBadge';
import VerifiedBadge from '../VerifiedBadge';
import KeepButton from '../KeepButton';
import {
  businessHref, directionsHref, secondaryCategories,
  type DiscoverBusiness,
} from '../../lib/discover';
import SmartImg from '../SmartImg';
import { focalToCss } from '../../lib/coverPosition';
import { coverAltText } from '../../lib/stockImage';
import { businessWebsiteLink } from '../../lib/webLink';
import { SITE_URL } from '../../lib/seo';
import { cleanBio, displayHost } from '../../lib/displayText';
import { showsVerifiedBadge } from '../../lib/trustClaims';
import { cardClasses } from '../ui';

/** "Star Chris Pictures" -> "SC". For the no-image tile only. */
function initials(name: string): string {
  const words = name.replace(/[^\p{L}\p{N}\s]/gu, ' ').split(/\s+/).filter(Boolean);
  return (words.slice(0, 2).map((w) => w[0]).join('') || '·').toUpperCase();
}

/**
 * A business as a person sees it.
 *
 * Carries the same details as the directory card — category, the other
 * categories it trades under, the verified mark, the description, location,
 * phone, website, rating — and adds the two things a discovery card needs that
 * a directory row did not: whether it is open, and a way to start a
 * relationship without visiting the profile first.
 *
 * Keep and Directions are deliberately small, and share the rating's row so
 * they cost the card one line rather than a block of its height. They are the
 * actions, but they are not what the card is FOR: someone is reading to decide
 * whether this place is worth their evening, and buttons that dominate the card
 * crowd out the details that answer that question. 36px with a mouse; on a
 * touch screen (pointer: coarse) they grow to the 44px minimum, because
 * 36px was a third of all small targets on the phone homepage (premium
 * audit B5, 2026-12-07).
 *
 * There is no distance in kilometres. `businesses` has no coordinates, so an
 * invented "1.2km" would be worse than an honest place name.
 */
export default function BusinessCard({
  business,
  now,
  compact = false,
  upperName = false,
}: {
  business: DiscoverBusiness;
  now?: Date;
  /**
   * The homepage size, matching the Ad Placements and Creative Services
   * cards beside it (InfiniteSlider's grid): a short image strip, small type,
   * tighter padding. Same facts, same actions; only the scale changes.
   */
  compact?: boolean;
  /** Show the name in capitals. The homepage does (founder, 2026-12-12); other pages keep it as written. */
  upperName?: boolean;
}) {
  const href = businessHref(business);
  const rating = business.rating ?? 0;
  const reviews = business.review_count ?? 0;
  const image = business.image_url || business.logo_url;
  const imageFallback = business.image_url && business.logo_url ? business.logo_url : null;
  /*
   * A logo is not a cover photo. Cropped to fill a wide frame it lost its
   * edges ("YA" for YemzoArts, half a wordmark) on most homepage cards. With
   * no cover, the logo is shown whole on a quiet panel instead.
   */
  const logoOnly = !business.image_url && Boolean(business.logo_url);
  const directions = directionsHref(business);
  const alsoIn = secondaryCategories(business);
  /*
   * Premium refinement, 2026-12-07:
   * - the website line shows the domain only ("hrewards.com", not the whole
   *   path), and is dropped when the only "website" is our own profile URL,
   *   which on a NowOpen card is the card itself;
   * - the description is tidied for display (emoji, shouting, phone numbers
   *   the card already shows) without touching what is stored;
   * - the verified mark needs a claimed listing (lib/trustClaims).
   */
  const link = businessWebsiteLink(business, SITE_URL);
  const site = link && !link.isDefault ? displayHost(link.label) : null;
  const bio = cleanBio(business.description);
  const verified = showsVerifiedBadge(business as Parameters<typeof showsVerifiedBadge>[0]);

  return (
    <div className={cardClasses({ interactive: true, padding: 'none', className: 'group overflow-hidden flex flex-col' })}>
      {/*
        * Hidden from assistive tech, and out of the tab order with it.
        *
        * Two things were wrong. A card for a business with no image rendered
        * this as a link wrapping a bare gradient <div> — a link with no
        * accessible name at all, which a screen reader announces as "link"
        * and nothing else (31 of them on the mobile homepage). And where
        * there IS an image it duplicates the very next link, so a
        * screen-reader user heard every business twice.
        *
        * The text link below carries the name and the same destination, so
        * this one is decorative. `aria-hidden` alone would leave a focusable
        * element hidden from the accessibility tree, which is its own
        * violation — hence tabIndex -1 as well.
        */}
      <Link
        to={href}
        className={`block ${compact ? 'h-24' : 'aspect-[16/10]'} overflow-hidden shrink-0 bg-gray-50 dark:bg-gray-800/60`}
        aria-hidden="true"
        tabIndex={-1}
      >
        {image ? (
          <SmartImg
            src={image}
            fallback={imageFallback}
            /*
             * Not `business.name`: 1,176 listings carry a licensed stock
             * placeholder, and naming the business asserts the photograph
             * shows it. See lib/stockImage.ts.
             */
            alt={coverAltText(business.name, image)}
            className={logoOnly
              ? `w-full h-full object-contain ${compact ? 'p-3' : 'p-5'} motion-safe:transition motion-safe:duration-500 motion-safe:ease-out motion-safe:group-hover:scale-[1.04]`
              : 'w-full h-full object-cover motion-safe:transition motion-safe:duration-500 motion-safe:ease-out motion-safe:group-hover:scale-[1.04]'}
            /*
             * The card crops the same picture to a different shape again, so
             * it has to honour the owner's focal point too — otherwise a
             * cover positioned correctly on the profile is wrong here.
             */
            style={logoOnly ? undefined : { objectPosition: focalToCss(
              (business as { cover_focal_x?: number | null }).cover_focal_x,
              (business as { cover_focal_y?: number | null }).cover_focal_y,
            ) }}
          />
        ) : (
          /* No photo or logo: the business's initials on a quiet brand tint,
             rather than a flat blue block that reads as a broken image. */
          <div className="w-full h-full flex items-center justify-center bg-gradient-to-br from-brand-50 to-gray-100 dark:from-gray-700 dark:to-gray-800">
            <span className="font-display text-3xl font-bold tracking-wide text-brand-600/70 dark:text-brand-300/70">
              {initials(business.name)}
            </span>
          </div>
        )}
      </Link>

      <div className={`${compact ? 'p-2.5' : 'p-3'} flex flex-col flex-1 min-w-0`}>
        <Link to={href} className="block min-w-0">
          <p className={compact
            ? 'text-[10px] text-blue-600 dark:text-blue-400 font-medium uppercase tracking-wide truncate'
            : 'text-[11px] text-blue-600 dark:text-blue-400 font-medium truncate'}>
            {business.category || 'Business'}
          </p>
          {alsoIn.length > 0 && !compact && (
            <p className="text-[10px] text-gray-500 dark:text-gray-400 line-clamp-1">
              + {alsoIn.join(' · ')}
            </p>
          )}
          {/* As the business writes its name, except where a page asks for
              capitals (upperName): the homepage does, by the founder's call
              on 2026-12-12. CSS only, so the stored name and what a screen
              reader hears are unchanged. */}
          <h3 className={`${compact
            ? 'font-semibold text-gray-900 dark:text-white text-xs leading-tight line-clamp-1 mt-0.5'
            : 'font-bold text-gray-950 dark:text-white text-[14px] leading-snug tracking-[-0.005em] line-clamp-1 mt-0.5'}${upperName ? ' uppercase tracking-[0.01em]' : ''}`}>
            {business.name}
            {verified && (
              <VerifiedBadge compact size={13} className="inline-block align-text-bottom ml-1" />
            )}
          </h3>
          {bio && (
            <p className={`${compact ? 'text-[10px] leading-snug' : 'text-[11px]'} text-gray-600 dark:text-gray-400 line-clamp-2 mt-1`} title={business.description ?? undefined}>
              {bio}
            </p>
          )}
        </Link>

        <div className={compact ? 'mt-1.5' : 'mt-2'}>
          <OpenStateBadge business={business} now={now} compact />
        </div>

        <div className={`${compact ? 'mt-1.5 space-y-0.5 text-[10px]' : 'mt-2 space-y-1 text-[11px]'} text-gray-600 dark:text-gray-400 min-w-0`}>
          {business.location && (
            <div className="flex items-center gap-1.5 min-w-0">
              <MapPin size={12} className="shrink-0 text-gray-500 dark:text-gray-400" />
              <span className="line-clamp-1">{business.location}</span>
            </div>
          )}
          {business.phone && (
            <div className="flex items-center gap-1.5 min-w-0">
              <Phone size={12} className="shrink-0 text-gray-500 dark:text-gray-400" />
              <span className="truncate">{business.phone}</span>
            </div>
          )}
          {site && !compact && (
            <div className="flex items-center gap-1.5 min-w-0">
              <Globe size={12} className="shrink-0 text-gray-500 dark:text-gray-400" />
              <span className="truncate">{site}</span>
            </div>
          )}
        </div>

        {/* Rating and the two actions share one row, so the buttons cost the
            card a single line rather than a block of its height. */}
        <div className={`${compact ? 'mt-auto pt-2' : 'mt-3 pt-2'} border-t border-gray-100 dark:border-gray-700/60 flex flex-wrap items-center gap-x-2 gap-y-1.5`}>
          {/* A business with no reviews has no rating — it does not have a
              rating of nought. Printing "0.0" next to a filled star tells a
              visitor this place was rated and rated badly, which is a worse
              lie than saying nothing, and it is the owner's listing that
              carries the damage. */}
          <span className="flex items-center gap-1 shrink-0">
            {rating > 0 ? (
              <>
                <Star size={13} className="fill-yellow-400 text-yellow-400" />
                <span className="text-[11px] font-medium text-gray-900 dark:text-white">
                  {rating.toFixed(1)}
                </span>
                {reviews > 0 && (
                  <span className="text-[10px] text-gray-400">({reviews})</span>
                )}
              </>
            ) : null /* No rating, no line: "No reviews yet" on nearly every
                        card was noise, and the profile page says it. */}
          </span>

          <div className="flex items-center gap-1.5 ml-auto shrink-0">
            <KeepButton
              businessId={business.id}
              businessName={business.name}
              compact
              size="sm"
            />
            {directions && (
              <a
                href={directions}
                target="_blank"
                rel="noopener noreferrer"
                aria-label={`Directions to ${business.name}`}
                title="Directions"
                className="inline-flex items-center justify-center min-h-[36px] min-w-[36px] [@media(pointer:coarse)]:min-h-[44px] [@media(pointer:coarse)]:min-w-[44px] rounded-lg border border-gray-300 dark:border-gray-600 text-gray-600 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-700"
              >
                <Navigation size={13} />
              </a>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
