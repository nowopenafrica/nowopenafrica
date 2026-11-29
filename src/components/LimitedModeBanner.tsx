import { useEffect, useState } from 'react';
import { AlertTriangle } from 'lucide-react';
import { getServiceStatus, observingFetch, subscribeServiceStatus, type ServiceStatus } from '../lib/serviceStatus';

export function useServiceStatus(): ServiceStatus {
  const [status, setStatus] = useState<ServiceStatus>(getServiceStatus);
  useEffect(() => {
    setStatus(getServiceStatus());
    return subscribeServiceStatus(setStatus);
  }, []);
  return status;
}

export const LIMITED_MODE_MESSAGE =
  'NowOpen Africa is running in limited mode while we restore full service. You can keep browsing saved business listings. Sign-in, edits, uploads and payments are paused for now.';

/**
 * Shown site-wide only while the backend is known to be failing (see
 * serviceStatus.ts). It states what still works and what does not, and
 * nothing it cannot know, such as when service will be back.
 */
export default function LimitedModeBanner() {
  const status = useServiceStatus();
  if (status.mode !== 'limited') return null;
  return (
    <div
      role="status"
      className="bg-amber-50 dark:bg-amber-900/40 border-b border-amber-200 dark:border-amber-800 text-amber-900 dark:text-amber-100"
    >
      <div className="max-w-7xl mx-auto px-4 py-2 flex items-start gap-2 text-sm">
        <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0" aria-hidden="true" />
        <p>{LIMITED_MODE_MESSAGE}</p>
      </div>
    </div>
  );
}

let probed = false;

/**
 * One Auth health request per page load, made only from the sign-in and
 * sign-up pages. Those pages otherwise send nothing to Supabase until the
 * form is submitted, so without it a visitor would type a password into a
 * form that cannot work and only then be told.
 */
function probeAuthOnce(): void {
  if (probed) return;
  probed = true;
  const url = import.meta.env.VITE_SUPABASE_URL;
  const key = import.meta.env.VITE_SUPABASE_ANON_KEY;
  if (!url || !key) return;
  void observingFetch()(`${url}/auth/v1/health`, { headers: { apikey: key } }).catch(() => undefined);
}

/** For pages that write (sign-in, sign-up): says why the form will not work. */
export function LimitedModeNotice({ action }: { action: string }) {
  const status = useServiceStatus();
  useEffect(() => {
    if (getServiceStatus().mode === 'normal') probeAuthOnce();
  }, []);
  if (status.mode !== 'limited') return null;
  return (
    <div
      role="alert"
      className="mb-4 rounded-lg border border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-900/40 px-4 py-3 text-sm text-amber-900 dark:text-amber-100"
    >
      {action} is unavailable right now while we restore full service. Please try again later.
    </div>
  );
}
