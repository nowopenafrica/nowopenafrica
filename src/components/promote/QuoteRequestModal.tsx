import { useState } from 'react';
import { Link } from 'react-router-dom';
import { CheckCircle, Loader2, X } from 'lucide-react';
import { useOptionalAuth } from '../../contexts/AuthContext';
import { localDateISO } from '../../lib/dates';
import { daysBetween, requestQuote } from '../../lib/promote/quotes';
import { recordMilestone } from '../../lib/journeys/store';
import { track } from '../../lib/telemetry';

/**
 * Request a quote for one placement (Promote 2.0, Phase 4).
 *
 * Quote first (founder decision 2026-12-12): this sends the media owner a
 * request for exact dates. They confirm and state their price, NowOpen adds
 * its terms, and only then can the advertiser accept and pay. Nothing is
 * charged here.
 *
 * Sign-in is required so the owner's answer and the quote reach a real
 * account; signed out, the form explains that and links to sign in, coming
 * back to this placement.
 */
interface Props {
  advertId: string;
  advertTitle: string;
  initialStart?: string;
  initialDays?: number;
  onClose: () => void;
}

function addDays(iso: string, n: number): string {
  const d = new Date(`${iso}T12:00:00`);
  d.setDate(d.getDate() + n);
  return localDateISO(d);
}

const field = 'w-full px-3 py-2 text-sm border border-gray-300 dark:border-gray-600 dark:bg-gray-900 dark:text-white rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent';

export default function QuoteRequestModal({ advertId, advertTitle, initialStart, initialDays = 30, onClose }: Props) {
  const auth = useOptionalAuth();
  const user = auth?.user ?? null;
  const today = localDateISO();
  const firstStart = initialStart && initialStart >= today ? initialStart : addDays(today, 7);
  const [start, setStart] = useState(firstStart);
  const [end, setEnd] = useState(addDays(firstStart, Math.max(1, initialDays) - 1));
  const [company, setCompany] = useState('');
  const [phone, setPhone] = useState('');
  const [brief, setBrief] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState<string | null>(null);

  const days = start && end && end >= start ? daysBetween(start, end) : 0;
  const here = typeof window !== 'undefined' ? window.location.pathname : `/adverts/${advertId}`;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (sending) return;
    setError(null);
    if (!start || !end || end < start) { setError('Choose a start date and an end date on or after it.'); return; }
    setSending(true);
    const r = await requestQuote({ advertId, start, end, brief, company, phone });
    setSending(false);
    if (!r.ok) { setError(r.error); return; }
    recordMilestone('requested_placement');
    track('placement_quote_requested', { days });
    setSent(r.data.reference);
  };

  return (
    <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50 p-4" role="dialog" aria-modal="true" aria-labelledby="quote-request-title">
      <div className="bg-white dark:bg-gray-800 rounded-2xl max-w-md w-full shadow-2xl max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between p-5 border-b border-gray-200 dark:border-gray-700">
          <h2 id="quote-request-title" className="text-lg font-bold text-gray-900 dark:text-white">Request a quote</h2>
          <button type="button" onClick={onClose} aria-label="Close" className="p-2 -m-2 text-gray-500 hover:text-gray-800 dark:hover:text-gray-200">
            <X size={20} />
          </button>
        </div>

        {sent ? (
          <div className="p-5 space-y-4 text-sm text-gray-700 dark:text-gray-300">
            <p className="flex items-center gap-2 font-medium text-gray-900 dark:text-white">
              <CheckCircle size={18} className="text-green-600" /> Request {sent} sent
            </p>
            <p>The media owner has been asked to confirm these dates and their price. You will get a notification when your quote is ready. Nothing has been charged.</p>
            <div className="flex gap-2">
              <Link to={`/promote/quotes/${sent}`} className="flex-1 text-center px-4 py-2.5 bg-blue-600 text-white font-medium rounded-lg hover:bg-blue-700">See my quotes</Link>
              <button type="button" onClick={onClose} className="flex-1 px-4 py-2.5 border border-gray-300 dark:border-gray-600 rounded-lg">Close</button>
            </div>
          </div>
        ) : !user ? (
          <div className="p-5 space-y-4 text-sm text-gray-700 dark:text-gray-300">
            <p>Sign in to request a quote for <span className="font-medium text-gray-900 dark:text-white">{advertTitle}</span>, so the media owner's answer and your quote reach your account.</p>
            <Link to={`/login?next=${encodeURIComponent(here)}`} className="block text-center px-4 py-2.5 bg-blue-600 text-white font-medium rounded-lg hover:bg-blue-700">Sign in</Link>
          </div>
        ) : (
          <form onSubmit={(e) => void submit(e)} className="p-5 space-y-4">
            <p className="text-sm text-gray-600 dark:text-gray-400">
              For <span className="font-medium text-gray-900 dark:text-white">{advertTitle}</span>. The media owner confirms the dates and their price; NowOpen then sends you a quote to accept. Nothing is paid until you accept it.
            </p>
            <div className="grid grid-cols-2 gap-3">
              <label className="block text-xs font-medium text-gray-700 dark:text-gray-300">
                Start date
                <input type="date" required min={today} value={start} onChange={(e) => setStart(e.target.value)} className={`${field} mt-1`} />
              </label>
              <label className="block text-xs font-medium text-gray-700 dark:text-gray-300">
                End date
                <input type="date" required min={start || today} value={end} onChange={(e) => setEnd(e.target.value)} className={`${field} mt-1`} />
              </label>
            </div>
            {days > 0 && <p className="text-xs text-gray-500 dark:text-gray-400">{days} day{days === 1 ? '' : 's'}</p>}
            <label className="block text-xs font-medium text-gray-700 dark:text-gray-300">
              Company or brand (shown to the media owner)
              <input value={company} onChange={(e) => setCompany(e.target.value)} maxLength={160} className={`${field} mt-1`} />
            </label>
            <label className="block text-xs font-medium text-gray-700 dark:text-gray-300">
              Phone (for NowOpen only, not shared with the media owner)
              <input type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} maxLength={40} className={`${field} mt-1`} />
            </label>
            <label className="block text-xs font-medium text-gray-700 dark:text-gray-300">
              About the campaign (optional)
              <textarea value={brief} onChange={(e) => setBrief(e.target.value)} maxLength={2000} rows={3} className={`${field} mt-1`}
                placeholder="What you are advertising, whether you need printing or installation" />
            </label>
            {error && <p role="alert" className="rounded-lg bg-rose-50 dark:bg-rose-900/30 text-rose-800 dark:text-rose-200 text-sm p-3">{error}</p>}
            <button type="submit" disabled={sending} className="w-full flex items-center justify-center gap-2 px-4 py-2.5 bg-blue-600 text-white font-medium rounded-lg hover:bg-blue-700 disabled:opacity-60">
              {sending && <Loader2 size={16} className="animate-spin" />} Send request
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
