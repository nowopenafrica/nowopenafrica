import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Instagram, Sparkles } from 'lucide-react';
import { track } from '../../lib/telemetry';
import {
  NOWOPEN_INSTAGRAM_HANDLE,
  NOWOPEN_INSTAGRAM_URL,
  fetchShareKit,
  hasShareableMedia,
  kitPath,
} from '../../lib/shareKit';

interface Props {
  businessId: string;
  businessName: string;
  /** Sample (dev-only) businesses never claim a Spotlight. */
  isSample?: boolean;
}

/**
 * "Follow @nowopenafrica" on every business page, plus a "Featured" line and
 * a link to the owner's share kit when the business has an approved Spotlight
 * with a finished video or still. The Featured claim is made only from that
 * data, never assumed.
 */
export default function FollowNowOpen({ businessId, businessName, isSample = false }: Props) {
  const [featured, setFeatured] = useState(false);

  useEffect(() => {
    if (isSample) return;
    let alive = true;
    void fetchShareKit(businessId).then((r) => {
      if (alive && r.state === 'ok') setFeatured(hasShareableMedia(r.kit));
    });
    return () => {
      alive = false;
    };
  }, [businessId, isSample]);

  return (
    <section
      aria-label="Follow NowOpen Africa"
      className="rounded-[14px] border border-blue-100 dark:border-blue-900/50 bg-blue-50 dark:bg-blue-950/30 p-4 sm:p-5"
    >
      {featured && (
        <p className="mb-2 inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-blue-700 dark:text-blue-300">
          <Sparkles size={14} aria-hidden="true" />
          Featured on NowOpen Africa
        </p>
      )}
      <div className="flex flex-col sm:flex-row sm:items-center gap-3 sm:gap-4">
        <p className="flex-1 text-sm text-gray-800 dark:text-gray-200">
          {featured
            ? `${businessName} is in our Spotlight. Follow @${NOWOPEN_INSTAGRAM_HANDLE} for new finds from across Africa every day.`
            : `Follow @${NOWOPEN_INSTAGRAM_HANDLE} to see the businesses we find across Africa every day, and when we feature ${businessName}.`}
        </p>
        <a
          href={NOWOPEN_INSTAGRAM_URL}
          target="_blank"
          rel="noopener noreferrer"
          onClick={() => track('follow_cta_clicked', { placement: 'business_page', featured }, isSample ? null : businessId)}
          className="inline-flex items-center justify-center gap-2 px-4 min-h-[44px] rounded-[10px] bg-blue-600 text-white text-sm font-medium hover:bg-blue-700 transition shrink-0"
        >
          <Instagram size={16} aria-hidden="true" />
          Follow on Instagram
        </a>
      </div>
      {featured && (
        <p className="mt-3 text-xs text-gray-600 dark:text-gray-400">
          Is this your business?{' '}
          <Link to={kitPath(businessId)} className="font-medium text-blue-700 dark:text-blue-300 underline underline-offset-2">
            Get your Spotlight video to share
          </Link>
        </p>
      )}
    </section>
  );
}
