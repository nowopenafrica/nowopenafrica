import { Link } from 'react-router-dom';
import { Globe, MapPin, Phone, Star } from 'lucide-react';

import OpenStateBadge from '../OpenStateBadge';
import SmartImg from '../SmartImg';
import VerifiedBadge from '../VerifiedBadge';
import type { Business } from '../../types';
import { cardImage } from '../../lib/cardImage';
import { iconFor } from '../../lib/categoryIcons';
import { focalToCss } from '../../lib/coverPosition';
import { groupsOf } from '../../lib/directoryGroups';
import { cleanBio, displayHost } from '../../lib/displayText';
import { publicOpenState } from '../../lib/openingHours';
import { SITE_URL } from '../../lib/seo';
import { STOCK_COVER_EXPLANATION, coverAltText, isStockPlaceholder } from '../../lib/stockImage';
import { showsVerifiedBadge } from '../../lib/trustClaims';
import { businessWebsiteLink } from '../../lib/webLink';

type CardBusiness = Business & { cover_focal_x?: number | null; cover_focal_y?: number | null };

/**
 * One business in the directory, sized for six across.
 *
 * Built like the placement card on Promote: same radius, same border, photo on
 * top, facts under it. The card states what is known and stays quiet about
 * what is not. 14,859 of 14,871 listings had no confirmed hours and all but
 * two had no reviews, so saying so on every card was the loudest thing on the
 * page. The profile still says it, where somebody is deciding.
 */
export default function DirectoryCard({ business, now, onOpen }: { business: CardBusiness; now: Date; onOpen: () => void }) {
  const state = publicOpenState(business as Parameters<typeof publicOpenState>[0], now);
  const link = businessWebsiteLink(business, SITE_URL);
  const site = link && !link.isDefault ? displayHost(link.label) : null;
  const bio = cleanBio(business.description);
  const Icon = iconFor([...groupsOf(business)][0] ?? '');
  const others = (business.secondary_categories ?? []).filter(Boolean);
  const rating = business.rating ?? 0;

  return (
    <Link
      to={business.username ? `/${business.username}` : `/businesses/${business.id}`}
      onClick={onOpen}
      data-testid="directory-card"
      className="group flex h-full min-w-0 flex-col overflow-hidden rounded-2xl border border-gray-200 bg-white transition hover:border-blue-300 hover:shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 dark:border-gray-700 dark:bg-gray-800 dark:hover:border-blue-600"
    >
      <div className="relative aspect-[4/3] overflow-hidden bg-gray-100 dark:bg-gray-900">
        {business.image_url ? (
          <SmartImg
            src={cardImage(business.image_url)}
            alt={coverAltText(business.name, business.image_url)}
            style={{ objectPosition: focalToCss(business.cover_focal_x, business.cover_focal_y) }}
            className="h-full w-full object-cover transition duration-300 group-hover:scale-[1.03]"
          />
        ) : (
          <div className="grid h-full w-full place-items-center text-gray-300 dark:text-gray-600"><Icon size={30} aria-hidden /></div>
        )}
        {state.kind !== 'unknown' && (
          <span className="absolute left-2 top-2 rounded-full bg-white dark:bg-gray-900">
            <OpenStateBadge business={business} now={now} compact hideDetail />
          </span>
        )}
        {isStockPlaceholder(business.image_url) && (
          <span title={STOCK_COVER_EXPLANATION} className="absolute bottom-1.5 right-1.5 rounded-full bg-black/65 px-2 py-0.5 text-[10px] font-medium text-white">
            Stock photo
          </span>
        )}
      </div>

      <div className="flex flex-1 flex-col p-3">
        <p className="truncate text-xs font-medium text-blue-700 dark:text-blue-300" title={[business.category, ...others].filter(Boolean).join(' · ')}>
          {business.category}{others.length > 0 ? ` +${others.length}` : ''}
        </p>
        <h3 className="mt-1 line-clamp-2 text-sm font-bold leading-snug text-gray-900 [overflow-wrap:anywhere] dark:text-white">
          {business.name}
          {showsVerifiedBadge(business as Parameters<typeof showsVerifiedBadge>[0]) && <VerifiedBadge compact size={14} className="ml-1 inline-block align-text-bottom" />}
        </h3>
        {bio && <p className="mt-1 line-clamp-2 text-xs leading-snug text-gray-600 dark:text-gray-400">{bio}</p>}

        <div className="mt-auto space-y-1 pt-2.5 text-xs text-gray-600 dark:text-gray-400">
          {rating > 0 && (
            <p className="flex items-center gap-1.5 font-semibold text-gray-900 dark:text-white">
              <Star size={13} className="shrink-0 fill-yellow-400 text-yellow-400" aria-hidden /> {rating.toFixed(1)}
            </p>
          )}
          {business.location && <p className="flex items-center gap-1.5"><MapPin size={13} className="shrink-0" aria-hidden /><span className="truncate">{business.location}</span></p>}
          {business.phone && <p className="flex items-center gap-1.5"><Phone size={13} className="shrink-0" aria-hidden /><span className="truncate">{business.phone}</span></p>}
          {site && <p className="flex items-center gap-1.5"><Globe size={13} className="shrink-0" aria-hidden /><span className="truncate">{site}</span></p>}
        </div>
      </div>
    </Link>
  );
}
