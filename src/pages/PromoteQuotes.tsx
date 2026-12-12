import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import toast from 'react-hot-toast';
import { ChevronLeft, Loader2 } from 'lucide-react';
import PaymentModal from '../components/PaymentModal';
import LoadFailure from '../components/LoadFailure';
import {
  STATUS_LABEL, acceptQuote, cancelQuote, daysBetween, formatMoney, formatRange, loadMyQuotes, type MyQuote,
} from '../lib/promote/quotes';

/**
 * The advertiser's quotes (/promote/quotes, /promote/quotes/:reference).
 *
 * Quote first: a quote is accepted, then paid, at exactly the amount NowOpen
 * issued. The provider's own rate shows only when their agreement allows it
 * (promote_my_quotes hides it otherwise). Signed-in only (ProtectedRoute).
 */
export default function PromoteQuotes() {
  const { reference } = useParams<{ reference?: string }>();
  const [quotes, setQuotes] = useState<MyQuote[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [paying, setPaying] = useState<MyQuote | null>(null);

  const load = useCallback(async () => {
    setError(null);
    const r = await loadMyQuotes();
    if (!r.ok) { setError(r.error); return; }
    setQuotes(r.data ?? []);
  }, []);
  useEffect(() => { void load(); }, [load]);

  const accept = async (q: MyQuote) => {
    setBusy(q.id);
    const r = await acceptQuote(q.id);
    setBusy(null);
    if (!r.ok) { toast.error(r.error); return; }
    if (r.data.status === 'expired') toast.error('This quote expired before it was accepted. Request a new one.');
    else toast.success('Quote accepted. You can pay it now.');
    await load();
  };

  const cancel = async (q: MyQuote) => {
    if (!window.confirm(`Cancel ${q.reference}? The media owner will be told.`)) return;
    setBusy(q.id);
    const r = await cancelQuote(q.id);
    setBusy(null);
    if (!r.ok) { toast.error(r.error); return; }
    toast.success('Quote cancelled.');
    await load();
  };

  const shown = reference && quotes ? quotes.filter((q) => q.reference === reference) : quotes;

  return (
    <div className="min-h-screen bg-gray-50 dark:bg-gray-900 py-8 px-4">
      <div className="max-w-3xl mx-auto space-y-4">
        <div className="flex items-center justify-between gap-3">
          <h1 className="text-2xl font-bold text-gray-900 dark:text-white">My quotes</h1>
          {reference && <Link to="/promote/quotes" className="text-sm text-blue-600 dark:text-blue-400 inline-flex items-center gap-1"><ChevronLeft size={16} /> All quotes</Link>}
        </div>
        <p className="text-sm text-gray-600 dark:text-gray-400">
          Each request goes to the placement's media owner, who confirms the dates and their price. NowOpen then sends you a quote. Nothing is charged until you accept and pay it.
        </p>

        {error ? (
          <>
            <LoadFailure what="your quotes" onRetry={() => void load()} />
            <p className="text-xs text-gray-500 dark:text-gray-400">{error}</p>
          </>
        ) : !shown ? (
          <Loader2 className="animate-spin text-gray-400" aria-label="Loading" />
        ) : shown.length === 0 ? (
          <div className="rounded-xl border border-dashed border-gray-300 dark:border-gray-700 p-6 text-sm text-gray-600 dark:text-gray-400">
            {reference ? `No quote ${reference} on this account.` : 'No quote requests yet.'}{' '}
            <Link to="/adverts" className="text-blue-600 dark:text-blue-400">Find a placement</Link>
          </div>
        ) : (
          shown.map((q) => <QuoteCard key={q.id} q={q} busy={busy === q.id} onAccept={() => void accept(q)} onCancel={() => void cancel(q)} onPay={() => setPaying(q)} />)
        )}
      </div>

      {paying && paying.customer_total != null && (
        <PaymentModal
          item={{ kind: 'placement_booking', itemId: paying.id, title: `${paying.advert_title} (${paying.reference})`, amountUsd: 0, amountNote: formatRange(paying.start_date, paying.end_date) }}
          onClose={() => { setPaying(null); void load(); }}
        />
      )}
    </div>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between gap-3 text-sm">
      <span className="text-gray-600 dark:text-gray-400">{label}</span>
      <span className="text-gray-900 dark:text-white text-right">{value}</span>
    </div>
  );
}

function QuoteCard({ q, busy, onAccept, onCancel, onPay }: { q: MyQuote; busy: boolean; onAccept: () => void; onCancel: () => void; onPay: () => void }) {
  const priced = q.customer_total != null;
  const open = ['requested', 'confirmed', 'quoted', 'accepted'].includes(q.status);
  const extras = (q.production_amount ?? 0) + (q.installation_amount ?? 0);
  return (
    <article className="bg-white dark:bg-gray-800 rounded-xl border border-gray-200 dark:border-gray-700 p-5 space-y-3" data-testid="quote-card">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <Link to={`/adverts/${q.advert_id}`} className="font-semibold text-gray-900 dark:text-white hover:underline">{q.advert_title}</Link>
          <p className="text-xs text-gray-500 dark:text-gray-400">{q.reference} · {formatRange(q.start_date, q.end_date)} · {daysBetween(q.start_date, q.end_date)} days{q.advert_location ? ` · ${q.advert_location}` : ''}</p>
        </div>
        <span className="shrink-0 text-xs font-medium px-2 py-1 rounded-full bg-gray-100 dark:bg-gray-700 text-gray-800 dark:text-gray-200">{STATUS_LABEL[q.status]}</span>
      </div>

      {priced && (
        <div className="rounded-lg bg-gray-50 dark:bg-gray-900 p-3 space-y-1">
          {q.provider_amount != null && <Row label="Media owner's price" value={formatMoney(q.currency, q.provider_amount)} />}
          {q.commission_model === 'reseller' && q.commission_amount != null && (
            <Row label={`NowOpen service fee${q.commission_pct != null ? ` (${q.commission_pct}%)` : ''}`} value={formatMoney(q.currency, q.commission_amount)} />
          )}
          {extras > 0 && <Row label="Printing and installation" value={formatMoney(q.currency, extras)} />}
          <div className="flex justify-between gap-3 pt-1 border-t border-gray-200 dark:border-gray-700 font-semibold text-gray-900 dark:text-white">
            <span>Total</span><span>{formatMoney(q.currency, q.customer_total)}</span>
          </div>
          <p className="text-xs text-gray-500 dark:text-gray-400">
            {q.tax_included === true ? 'The media owner says their price includes tax.' : q.tax_included === false ? 'The media owner says their price excludes tax.' : ''}
            {q.valid_until && ['quoted', 'accepted'].includes(q.status) ? ` Valid until ${new Date(`${q.valid_until}T12:00:00`).toLocaleDateString()}.` : ''}
          </p>
        </div>
      )}

      {q.owner_note && <p className="text-sm text-gray-700 dark:text-gray-300"><span className="font-medium">Media owner:</span> {q.owner_note}</p>}
      {q.decline_reason && <p className="text-sm text-gray-700 dark:text-gray-300"><span className="font-medium">Why not:</span> {q.decline_reason}</p>}
      {q.closed_reason && <p className="text-sm text-gray-600 dark:text-gray-400">{q.closed_reason}</p>}
      {q.test_payment && q.status === 'accepted' && (
        <p className="text-xs text-amber-700 dark:text-amber-400">A test-mode payment was made for this quote. Test money does not book a placement.</p>
      )}

      {q.proof_urls && q.proof_urls.length > 0 && (
        <div>
          <p className="text-sm font-medium text-gray-900 dark:text-white mb-2">Proof from the media owner</p>
          <div className="grid grid-cols-3 gap-2">
            {q.proof_urls.map((u) => (
              <a key={u} href={u} target="_blank" rel="noopener noreferrer"><img src={u} alt="Campaign on site" className="w-full h-24 object-cover rounded-lg" loading="lazy" /></a>
            ))}
          </div>
          {q.proof_note && <p className="text-xs text-gray-600 dark:text-gray-400 mt-1">{q.proof_note}</p>}
        </div>
      )}

      {open && (
        <div className="flex flex-wrap gap-2">
          {q.status === 'quoted' && (
            <button type="button" disabled={busy} onClick={onAccept} className="min-h-[44px] px-4 py-2 bg-blue-600 text-white text-sm font-medium rounded-lg hover:bg-blue-700 disabled:opacity-60">
              Accept quote
            </button>
          )}
          {q.status === 'accepted' && (
            <button type="button" disabled={busy} onClick={onPay} className="min-h-[44px] px-4 py-2 bg-blue-600 text-white text-sm font-medium rounded-lg hover:bg-blue-700 disabled:opacity-60">
              Pay {formatMoney(q.currency, q.customer_total)}
            </button>
          )}
          <button type="button" disabled={busy} onClick={onCancel} className="min-h-[44px] px-4 py-2 border border-gray-300 dark:border-gray-600 text-sm rounded-lg text-gray-700 dark:text-gray-300 disabled:opacity-60">
            Cancel request
          </button>
        </div>
      )}
    </article>
  );
}
