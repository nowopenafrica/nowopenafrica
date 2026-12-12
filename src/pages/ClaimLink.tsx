import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Loader2 } from 'lucide-react';

import { supabase } from '../lib/supabase';
import { applySeo } from '../lib/seo';
import { claimLinkTarget } from '../lib/claimLink';

/**
 * /claim?ref=<token>: the "Claim your business" button in an invitation.
 *
 * The owner should never have to search for their own business again. The
 * token is resolved to that business's profile, which opens with the claim
 * form ready. Claiming itself is unchanged: the owner signs in on the profile
 * and files a request that an admin reviews.
 *
 * If the token is missing, unknown, or the listing is no longer public, the
 * page says so plainly and offers search instead of a dead end.
 */
export default function ClaimLink() {
  const [params] = useSearchParams();
  const ref = params.get('ref') ?? '';
  const navigate = useNavigate();
  const [state, setState] = useState<'working' | 'unknown' | 'failed'>('working');

  useEffect(() => {
    return applySeo({
      title: 'Claim your business — NowOpen Africa',
      description: 'Claim your business profile on NowOpen Africa.',
      path: '/claim',
      robots: 'noindex, nofollow',
    });
  }, []);

  useEffect(() => {
    if (!ref) { setState('unknown'); return; }
    let live = true;
    supabase.rpc('claimreach_resolve_claim_link', { p_ref: ref }).then(({ data, error }) => {
      if (!live) return;
      if (error) { setState('failed'); return; }
      const target = claimLinkTarget(data);
      if (target) navigate(target, { replace: true });
      else setState('unknown');
    });
    return () => { live = false; };
  }, [ref, navigate]);

  return (
    <div className="min-h-screen bg-gray-50 dark:bg-gray-900 flex items-center justify-center px-4 py-16">
      <div className="max-w-md w-full rounded-2xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 p-8 text-center">
        {state === 'working' && (
          <>
            <Loader2 className="mx-auto animate-spin text-gray-400" size={28} />
            <p className="mt-4 text-gray-600 dark:text-gray-400">Opening your business profile…</p>
          </>
        )}

        {state === 'unknown' && (
          <>
            <h1 className="text-xl font-bold text-gray-900 dark:text-white">
              We could not find that business from this link
            </h1>
            <p className="mt-2 text-sm text-gray-600 dark:text-gray-400">
              The link may be incomplete, or the listing may have changed. Search for your
              business and use “Is this your business?” on its page. Claiming is free.
            </p>
            <div className="mt-6 flex flex-wrap justify-center gap-3">
              <Link
                to="/businesses"
                className="inline-flex min-h-[44px] items-center rounded-xl bg-blue-600 px-5 text-sm font-semibold text-white"
              >
                Find your business
              </Link>
              <Link
                to="/send-business"
                className="inline-flex min-h-[44px] items-center rounded-xl border border-gray-300 dark:border-gray-600 px-5 text-sm font-semibold text-gray-700 dark:text-gray-200"
              >
                List your business
              </Link>
            </div>
          </>
        )}

        {state === 'failed' && (
          <>
            <h1 className="text-xl font-bold text-gray-900 dark:text-white">
              That did not load
            </h1>
            <p className="mt-2 text-sm text-gray-600 dark:text-gray-400">
              We could not open your business profile just now. Please try again in a moment.
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="mt-6 inline-flex min-h-[44px] items-center rounded-xl bg-blue-600 px-5 text-sm font-semibold text-white"
            >
              Try again
            </button>
          </>
        )}
      </div>
    </div>
  );
}
