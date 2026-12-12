import { useCallback, useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import { Loader2 } from 'lucide-react';
import type { MyMediaOwner } from '../../lib/promote/partner';
import { checkPhotoFile, uploadPlacementPhoto } from '../../lib/promote/partner';
import {
  OWNER_STATUS_LABEL, completeQuote, daysBetween, formatMoney, formatRange, loadOwnerQuotes, recordProof, respondToQuote,
  type OwnerQuote,
} from '../../lib/promote/quotes';
import { localDateISO } from '../../lib/dates';

/**
 * The media owner's quote requests (Promote 2.0, Phase 4).
 *
 * Requests: confirm the dates with your price for exactly those dates
 * (media only, then printing and installation), or decline with a reason.
 * NowOpen then prices the quote under the owner's agreement. Paid bookings:
 * upload photos of the campaign on site (they must be the owner's own
 * photos; the database refuses stock images), then complete it after the
 * end date.
 *
 * The owner sees the advertiser's company and brief, not their contact
 * details: NowOpen relays messages and collects payment.
 */
const field = 'w-full px-3 py-2 text-sm border border-gray-300 dark:border-gray-600 dark:bg-gray-900 dark:text-white rounded-lg';

export default function OwnerQuoteInbox({ owner }: { owner: MyMediaOwner }) {
  const [quotes, setQuotes] = useState<OwnerQuote[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    const r = await loadOwnerQuotes(owner.id);
    if (!r.ok) { setError(r.error); return; }
    setQuotes(r.data ?? []);
  }, [owner.id]);
  useEffect(() => { void load(); }, [load]);

  const focus = typeof window !== 'undefined' ? new URLSearchParams(window.location.search).get('quote') : null;
  const waiting = quotes?.filter((q) => q.status === 'requested').length ?? 0;

  return (
    <section className="space-y-3" aria-labelledby="owner-quotes-title" data-testid="owner-quote-inbox">
      <div className="flex items-center justify-between">
        <h3 id="owner-quotes-title" className="text-base font-semibold text-gray-900 dark:text-white">
          Quote requests{waiting > 0 ? ` (${waiting} waiting)` : ''}
        </h3>
      </div>
      {error ? (
        <p role="alert" className="rounded-lg bg-rose-50 dark:bg-rose-900/30 text-rose-800 dark:text-rose-200 text-sm p-3">{error}</p>
      ) : !quotes ? (
        <Loader2 className="animate-spin text-gray-400" aria-label="Loading" />
      ) : quotes.length === 0 ? (
        <p className="text-sm text-gray-600 dark:text-gray-400">No quote requests yet. When an advertiser asks for dates on one of your placements, it appears here.</p>
      ) : (
        quotes.map((q) => <OwnerQuoteCard key={q.id} q={q} highlight={focus === q.reference} onChanged={() => void load()} />)
      )}
    </section>
  );
}

function num(s: string): number | null {
  const t = s.replace(/,/g, '').trim();
  if (!t) return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : NaN;
}

function OwnerQuoteCard({ q, highlight, onChanged }: { q: OwnerQuote; highlight: boolean; onChanged: () => void }) {
  const [mode, setMode] = useState<'none' | 'confirm' | 'decline' | 'proof'>(highlight && q.status === 'requested' ? 'confirm' : 'none');
  const [price, setPrice] = useState('');
  const [production, setProduction] = useState('');
  const [installation, setInstallation] = useState('');
  const [tax, setTax] = useState<'' | 'yes' | 'no'>('');
  const [note, setNote] = useState('');
  const [files, setFiles] = useState<File[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const confirm = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const p = num(price), pr = num(production), ins = num(installation);
    if (p == null || Number.isNaN(p) || p <= 0) { setError('Enter your price for these dates.'); return; }
    if (Number.isNaN(pr) || Number.isNaN(ins)) { setError('Costs must be numbers.'); return; }
    if (!tax) { setError('Say whether your price includes tax.'); return; }
    setBusy(true);
    const r = await respondToQuote(q.id, { confirm: true, providerAmount: p, production: pr, installation: ins, taxIncluded: tax === 'yes', note });
    setBusy(false);
    if (!r.ok) { setError(r.error); return; }
    toast.success(r.data.issued ? 'Confirmed. The quote has gone to the advertiser.' : 'Confirmed. NowOpen will price the quote and send it.');
    onChanged();
  };

  const decline = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!note.trim()) { setError('Say why, so the advertiser can choose other dates.'); return; }
    setBusy(true);
    const r = await respondToQuote(q.id, { confirm: false, note });
    setBusy(false);
    if (!r.ok) { setError(r.error); return; }
    toast.success('Declined. The advertiser has been told.');
    onChanged();
  };

  const proof = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (files.length === 0 || files.length > 10) { setError('Add between one and ten photos.'); return; }
    for (const f of files) { const bad = checkPhotoFile(f); if (bad) { setError(bad); return; } }
    setBusy(true);
    const urls: string[] = [];
    for (const f of files) {
      const up = await uploadPlacementPhoto(q.advert_id, f);
      if (!up.ok) { setBusy(false); setError(`A photo could not be uploaded: ${up.error}`); return; }
      urls.push(up.url);
    }
    const r = await recordProof(q.id, urls, note);
    setBusy(false);
    if (!r.ok) { setError(r.error); return; }
    toast.success('Proof shared with the advertiser.');
    onChanged();
  };

  const complete = async () => {
    setBusy(true);
    const r = await completeQuote(q.id);
    setBusy(false);
    if (!r.ok) { toast.error(r.error); return; }
    toast.success('Booking completed.');
    onChanged();
  };

  const ended = q.end_date < localDateISO();

  return (
    <article className={`rounded-xl border p-4 space-y-2 bg-white dark:bg-gray-800 ${highlight ? 'border-blue-500' : 'border-gray-200 dark:border-gray-700'}`}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="font-medium text-gray-900 dark:text-white">{q.advert_title}</p>
          <p className="text-xs text-gray-500 dark:text-gray-400">{q.reference} · {formatRange(q.start_date, q.end_date)} · {daysBetween(q.start_date, q.end_date)} days · {q.requester_company}</p>
        </div>
        <span className="shrink-0 text-xs font-medium px-2 py-1 rounded-full bg-gray-100 dark:bg-gray-700 text-gray-800 dark:text-gray-200">{OWNER_STATUS_LABEL[q.status]}</span>
      </div>
      {q.brief && <p className="text-sm text-gray-700 dark:text-gray-300 whitespace-pre-line">{q.brief}</p>}

      {q.provider_amount != null && (
        <div className="text-sm text-gray-700 dark:text-gray-300 space-y-0.5">
          <p>Your price: {formatMoney(q.currency, q.provider_amount)}{q.tax_included != null ? (q.tax_included ? ' (tax included)' : ' (excluding tax)') : ''}</p>
          {(q.production_amount ?? 0) + (q.installation_amount ?? 0) > 0 && (
            <p>Printing and installation: {formatMoney(q.currency, (q.production_amount ?? 0) + (q.installation_amount ?? 0))}</p>
          )}
          {q.commission_model && q.commission_amount != null && (
            <p className="text-xs text-gray-500 dark:text-gray-400">
              {q.commission_model === 'reseller'
                ? `NowOpen adds a ${q.commission_pct}% service fee (${formatMoney(q.currency, q.commission_amount)}) paid by the advertiser.`
                : `Referral fee ${q.commission_pct}% (${formatMoney(q.currency, q.commission_amount)}), deducted from your payout.`}
            </p>
          )}
          {q.owed_to_provider != null && (
            <p className="text-xs text-gray-500 dark:text-gray-400">
              NowOpen owes you {formatMoney(q.currency, q.owed_to_provider)} · {q.settlement_status === 'paid_out' ? 'paid out' : q.settlement_status === 'held' ? 'on hold' : 'payout pending'}
            </p>
          )}
        </div>
      )}
      {q.decline_reason && <p className="text-sm text-gray-600 dark:text-gray-400">You declined: {q.decline_reason}</p>}

      {q.status === 'requested' && mode === 'none' && (
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => setMode('confirm')} className="min-h-[44px] px-4 py-2 bg-blue-600 text-white text-sm font-medium rounded-lg">Confirm dates and price</button>
          <button type="button" onClick={() => setMode('decline')} className="min-h-[44px] px-4 py-2 border border-gray-300 dark:border-gray-600 text-sm rounded-lg text-gray-700 dark:text-gray-300">Decline</button>
        </div>
      )}

      {q.status === 'requested' && mode === 'confirm' && (
        <form onSubmit={(e) => void confirm(e)} className="space-y-3 pt-2">
          <label className="block text-xs font-medium text-gray-700 dark:text-gray-300">
            Your price for these {daysBetween(q.start_date, q.end_date)} days, media only ({q.currency})
            <input inputMode="decimal" required value={price} onChange={(e) => setPrice(e.target.value)} className={`${field} mt-1`} />
          </label>
          <div className="grid grid-cols-2 gap-3">
            <label className="block text-xs font-medium text-gray-700 dark:text-gray-300">
              Printing ({q.currency}, optional)
              <input inputMode="decimal" value={production} onChange={(e) => setProduction(e.target.value)} className={`${field} mt-1`} />
            </label>
            <label className="block text-xs font-medium text-gray-700 dark:text-gray-300">
              Installation ({q.currency}, optional)
              <input inputMode="decimal" value={installation} onChange={(e) => setInstallation(e.target.value)} className={`${field} mt-1`} />
            </label>
          </div>
          <fieldset className="text-xs font-medium text-gray-700 dark:text-gray-300">
            <legend className="mb-1">Does your price include tax?</legend>
            <label className="inline-flex items-center gap-2 mr-4 min-h-[44px]"><input type="radio" name={`tax-${q.id}`} checked={tax === 'yes'} onChange={() => setTax('yes')} /> Yes</label>
            <label className="inline-flex items-center gap-2 min-h-[44px]"><input type="radio" name={`tax-${q.id}`} checked={tax === 'no'} onChange={() => setTax('no')} /> No</label>
          </fieldset>
          <label className="block text-xs font-medium text-gray-700 dark:text-gray-300">
            Note to the advertiser (optional)
            <textarea value={note} onChange={(e) => setNote(e.target.value)} maxLength={1000} rows={2} className={`${field} mt-1`} />
          </label>
          {error && <p role="alert" className="text-sm text-rose-700 dark:text-rose-300">{error}</p>}
          <div className="flex gap-2">
            <button type="submit" disabled={busy} className="min-h-[44px] px-4 py-2 bg-blue-600 text-white text-sm font-medium rounded-lg disabled:opacity-60 inline-flex items-center gap-2">
              {busy && <Loader2 size={15} className="animate-spin" />} Confirm
            </button>
            <button type="button" onClick={() => { setMode('none'); setError(null); }} className="min-h-[44px] px-4 py-2 text-sm text-gray-600 dark:text-gray-400">Back</button>
          </div>
        </form>
      )}

      {q.status === 'requested' && mode === 'decline' && (
        <form onSubmit={(e) => void decline(e)} className="space-y-3 pt-2">
          <label className="block text-xs font-medium text-gray-700 dark:text-gray-300">
            Why can't you take these dates?
            <textarea required value={note} onChange={(e) => setNote(e.target.value)} maxLength={1000} rows={2} className={`${field} mt-1`}
              placeholder="Booked until 15 March; free from the 16th" />
          </label>
          {error && <p role="alert" className="text-sm text-rose-700 dark:text-rose-300">{error}</p>}
          <div className="flex gap-2">
            <button type="submit" disabled={busy} className="min-h-[44px] px-4 py-2 bg-gray-800 dark:bg-gray-200 dark:text-gray-900 text-white text-sm font-medium rounded-lg disabled:opacity-60">Decline</button>
            <button type="button" onClick={() => { setMode('none'); setError(null); }} className="min-h-[44px] px-4 py-2 text-sm text-gray-600 dark:text-gray-400">Back</button>
          </div>
        </form>
      )}

      {(q.status === 'paid' || q.status === 'live') && (
        mode === 'proof' ? (
          <form onSubmit={(e) => void proof(e)} className="space-y-3 pt-2">
            <label className="block text-xs font-medium text-gray-700 dark:text-gray-300">
              Your own photos of the campaign on site (up to 10)
              <input type="file" accept="image/jpeg,image/png,image/webp" multiple onChange={(e) => setFiles(Array.from(e.target.files ?? []))} className="block mt-1 text-sm" />
            </label>
            <label className="block text-xs font-medium text-gray-700 dark:text-gray-300">
              Note (optional)
              <input value={note} onChange={(e) => setNote(e.target.value)} maxLength={1000} className={`${field} mt-1`} />
            </label>
            {error && <p role="alert" className="text-sm text-rose-700 dark:text-rose-300">{error}</p>}
            <div className="flex gap-2">
              <button type="submit" disabled={busy} className="min-h-[44px] px-4 py-2 bg-blue-600 text-white text-sm font-medium rounded-lg disabled:opacity-60 inline-flex items-center gap-2">
                {busy && <Loader2 size={15} className="animate-spin" />} Share proof
              </button>
              <button type="button" onClick={() => { setMode('none'); setError(null); }} className="min-h-[44px] px-4 py-2 text-sm text-gray-600 dark:text-gray-400">Back</button>
            </div>
          </form>
        ) : (
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => setMode('proof')} className="min-h-[44px] px-4 py-2 bg-blue-600 text-white text-sm font-medium rounded-lg">
              {q.status === 'live' ? 'Replace proof photos' : 'Add proof it is up'}
            </button>
            {ended && (
              <button type="button" disabled={busy} onClick={() => void complete()} className="min-h-[44px] px-4 py-2 border border-gray-300 dark:border-gray-600 text-sm rounded-lg text-gray-700 dark:text-gray-300 disabled:opacity-60">
                Mark completed
              </button>
            )}
          </div>
        )
      )}
    </article>
  );
}
