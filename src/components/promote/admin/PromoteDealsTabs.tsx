import { useCallback, useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import { supabase } from '../../../lib/supabase';
import { localDateISO } from '../../../lib/dates';
import type { OwnerOption } from '../../../lib/promote/integrations';
import { STATUS_LABEL, formatMoney, formatRange, issueQuote, recordPayout, type QuoteStatus } from '../../../lib/promote/quotes';

/**
 * Integration Centre, Phase 4 tabs (admin only; RLS lets admins read these
 * tables and manage agreements, and every write below is either that RLS
 * path or an admin-checked database function).
 *
 *  - Agreements: one commission agreement per media owner at a time
 *    (reseller or referral, default 7.5%, whether the provider's own rate
 *    may be shown). No agreement, no quote: promote_issue_quote refuses.
 *  - Quotes & settlements: every quote, issue the ones waiting for terms,
 *    and record payouts against settlements.
 */
const card = 'rounded-xl border border-gray-200 bg-white p-4 dark:border-gray-700 dark:bg-gray-900';
const btn = 'inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-gray-300 bg-white px-3 text-sm font-semibold text-gray-800 hover:bg-gray-50 disabled:opacity-50 dark:border-gray-600 dark:bg-gray-800 dark:text-gray-100 dark:hover:bg-gray-700';
const input = 'w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm dark:border-gray-600 dark:bg-gray-800 dark:text-white';

interface Agreement {
  id: string; owner_id: string; model: 'reseller' | 'referral'; commission_pct: number; disclose_provider_rate: boolean;
  effective_from: string; effective_to: string | null; note: string | null; created_at: string;
}

export function AgreementsTab({ owners }: { owners: OwnerOption[] }) {
  const [rows, setRows] = useState<Agreement[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [ownerId, setOwnerId] = useState('');
  const [model, setModel] = useState<'reseller' | 'referral'>('reseller');
  const [pct, setPct] = useState('7.5');
  const [disclose, setDisclose] = useState(false);
  const [from, setFrom] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const { data, error } = await supabase.from('promote_provider_agreements')
      .select('id,owner_id,model,commission_pct,disclose_provider_rate,effective_from,effective_to,note,created_at')
      .order('effective_from', { ascending: false }).limit(500);
    if (error) { setErr(error.message); return; }
    setRows((data ?? []) as Agreement[]);
  }, []);
  useEffect(() => { void load(); }, [load]);

  const name = (id: string) => owners.find((o) => o.id === id)?.name ?? id.slice(0, 8);

  const add = async (e: React.FormEvent) => {
    e.preventDefault();
    const n = Number(pct);
    if (!ownerId) { toast.error('Choose a media owner.'); return; }
    if (!Number.isFinite(n) || n < 0 || n > 30) { toast.error('Commission must be between 0 and 30%.'); return; }
    setBusy(true);
    // End the owner's current open agreement the day before the new one starts.
    const start = from || localDateISO();
    const open = (rows ?? []).filter((r) => r.owner_id === ownerId && r.effective_to == null && r.effective_from < start);
    for (const r of open) {
      const prev = new Date(`${start}T12:00:00`); prev.setDate(prev.getDate() - 1);
      const { error } = await supabase.from('promote_provider_agreements').update({ effective_to: localDateISO(prev) }).eq('id', r.id);
      if (error) { setBusy(false); toast.error(error.message); return; }
    }
    const { error } = await supabase.from('promote_provider_agreements').insert({
      owner_id: ownerId, model, commission_pct: n, disclose_provider_rate: disclose,
      effective_from: start, note: note.trim() || null,
    });
    setBusy(false);
    if (error) { toast.error(error.message); return; }
    toast.success('Agreement saved.');
    setNote('');
    void load();
  };

  return (
    <div className="space-y-4">
      <form onSubmit={(e) => void add(e)} className={`${card} grid gap-3 sm:grid-cols-2`}>
        <p className="sm:col-span-2 text-sm text-gray-600 dark:text-gray-400">
          A media owner's quotes are priced under the agreement in force on the day. Reseller: NowOpen adds its fee to the owner's price. Referral: the advertiser pays the owner's price and the fee is deducted from the payout. Saving a new agreement ends the owner's current one the day before.
        </p>
        <label className="text-xs font-semibold text-gray-700 dark:text-gray-300">Media owner
          <select value={ownerId} onChange={(e) => setOwnerId(e.target.value)} className={`${input} mt-1`}>
            <option value="">Choose</option>
            {owners.map((o) => <option key={o.id} value={o.id}>{o.name} ({o.verification})</option>)}
          </select>
        </label>
        <label className="text-xs font-semibold text-gray-700 dark:text-gray-300">Model
          <select value={model} onChange={(e) => setModel(e.target.value as 'reseller' | 'referral')} className={`${input} mt-1`}>
            <option value="reseller">Reseller (fee added for the advertiser)</option>
            <option value="referral">Referral (fee deducted from the owner)</option>
          </select>
        </label>
        <label className="text-xs font-semibold text-gray-700 dark:text-gray-300">Commission %
          <input inputMode="decimal" value={pct} onChange={(e) => setPct(e.target.value)} className={`${input} mt-1`} />
        </label>
        <label className="text-xs font-semibold text-gray-700 dark:text-gray-300">Starts
          <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className={`${input} mt-1`} />
        </label>
        <label className="inline-flex items-center gap-2 text-sm text-gray-800 dark:text-gray-200 min-h-[40px]">
          <input type="checkbox" checked={disclose} onChange={(e) => setDisclose(e.target.checked)} /> Advertisers may see the owner's own rate
        </label>
        <label className="text-xs font-semibold text-gray-700 dark:text-gray-300">Note (where the signed copy is)
          <input value={note} onChange={(e) => setNote(e.target.value)} className={`${input} mt-1`} />
        </label>
        <div className="sm:col-span-2"><button type="submit" className={btn} disabled={busy}>Save agreement</button></div>
      </form>

      {err ? <p className="text-sm text-red-700 dark:text-red-300">{err}</p>
        : !rows ? <p className="text-sm text-gray-500">Loading…</p>
        : rows.length === 0 ? <p className="text-sm text-gray-600 dark:text-gray-400">No agreements yet. Until a media owner has one, their confirmed requests wait here for terms.</p>
        : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead><tr className="text-left text-xs uppercase text-gray-500"><th className="py-2 pr-3">Owner</th><th className="pr-3">Model</th><th className="pr-3">%</th><th className="pr-3">Rate shown</th><th className="pr-3">In force</th><th>Note</th></tr></thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.id} className="border-t border-gray-100 dark:border-gray-800 text-gray-800 dark:text-gray-200">
                    <td className="py-2 pr-3">{name(r.owner_id)}</td><td className="pr-3">{r.model}</td><td className="pr-3">{r.commission_pct}</td>
                    <td className="pr-3">{r.disclose_provider_rate ? 'yes' : 'no'}</td>
                    <td className="pr-3">{r.effective_from}{r.effective_to ? ` to ${r.effective_to}` : ' onwards'}</td><td>{r.note ?? ''}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
    </div>
  );
}

interface QuoteRow {
  id: string; reference: string; status: QuoteStatus; owner_id: string; start_date: string; end_date: string; currency: string;
  provider_amount: number | null; commission_amount: number | null; customer_total: number | null; requester_company: string | null;
  requester_email: string | null; created_at: string; payment_reference: string | null; test_payment_reference: string | null;
  advertisements: { title: string } | null;
}
interface SettlementRow {
  id: string; quote_id: string; owner_id: string; currency: string; collected_amount: number; commission_amount: number;
  owed_to_provider: number; status: string; payout_reference: string | null; paid_out_at: string | null;
}

export function QuotesTab({ owners }: { owners: OwnerOption[] }) {
  const [quotes, setQuotes] = useState<QuoteRow[] | null>(null);
  const [settlements, setSettlements] = useState<SettlementRow[]>([]);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    setErr(null);
    const [q, s] = await Promise.all([
      supabase.from('promote_quotes')
        .select('id,reference,status,owner_id,start_date,end_date,currency,provider_amount,commission_amount,customer_total,requester_company,requester_email,created_at,payment_reference,test_payment_reference,advertisements(title)')
        .order('created_at', { ascending: false }).limit(300),
      supabase.from('promote_settlements')
        .select('id,quote_id,owner_id,currency,collected_amount,commission_amount,owed_to_provider,status,payout_reference,paid_out_at')
        .order('created_at', { ascending: false }).limit(300),
    ]);
    if (q.error || s.error) { setErr((q.error ?? s.error)!.message); return; }
    setQuotes((q.data ?? []) as unknown as QuoteRow[]);
    setSettlements((s.data ?? []) as SettlementRow[]);
  }, []);
  useEffect(() => { void load(); }, [load]);

  const name = (id: string) => owners.find((o) => o.id === id)?.name ?? id.slice(0, 8);

  const issue = async (q: QuoteRow) => {
    setBusy(q.id);
    const r = await issueQuote(q.id);
    setBusy(null);
    if (!r.ok) { toast.error(r.error); return; }
    if (!r.data.issued) toast.error(r.data.reason === 'no_agreement' ? 'This owner has no agreement in force. Add one in Agreements first.' : `Not issued: ${r.data.reason}`);
    else toast.success('Quote issued to the advertiser.');
    void load();
  };

  const payout = async (s: SettlementRow) => {
    const ref = window.prompt(`Transfer reference for ${formatMoney(s.currency, s.owed_to_provider)} to ${name(s.owner_id)}:`);
    if (!ref?.trim()) return;
    setBusy(s.id);
    const r = await recordPayout(s.id, ref);
    setBusy(null);
    if (!r.ok) { toast.error(r.error); return; }
    toast.success('Payout recorded.');
    void load();
  };

  if (err) return <p className="text-sm text-red-700 dark:text-red-300">{err}</p>;
  if (!quotes) return <p className="text-sm text-gray-500">Loading…</p>;

  return (
    <div className="space-y-6">
      <section className="space-y-2">
        <h2 className="text-base font-semibold text-gray-900 dark:text-white">Quotes</h2>
        {quotes.length === 0 ? <p className="text-sm text-gray-600 dark:text-gray-400">No quote requests yet.</p> : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead><tr className="text-left text-xs uppercase text-gray-500"><th className="py-2 pr-3">Quote</th><th className="pr-3">Placement</th><th className="pr-3">Owner</th><th className="pr-3">Dates</th><th className="pr-3">Owner price</th><th className="pr-3">Fee</th><th className="pr-3">Total</th><th className="pr-3">Status</th><th /></tr></thead>
              <tbody>
                {quotes.map((q) => (
                  <tr key={q.id} className="border-t border-gray-100 dark:border-gray-800 text-gray-800 dark:text-gray-200 align-top">
                    <td className="py-2 pr-3 font-mono text-xs">{q.reference}<div className="font-sans text-gray-500">{q.requester_company ?? q.requester_email ?? ''}</div></td>
                    <td className="pr-3">{q.advertisements?.title ?? ''}</td>
                    <td className="pr-3">{name(q.owner_id)}</td>
                    <td className="pr-3 whitespace-nowrap">{formatRange(q.start_date, q.end_date)}</td>
                    <td className="pr-3">{formatMoney(q.currency, q.provider_amount)}</td>
                    <td className="pr-3">{formatMoney(q.currency, q.commission_amount)}</td>
                    <td className="pr-3">{formatMoney(q.currency, q.customer_total)}</td>
                    <td className="pr-3">{STATUS_LABEL[q.status]}{q.test_payment_reference && q.status === 'accepted' ? ' (test payment only)' : ''}</td>
                    <td>{q.status === 'confirmed' && <button className={btn} disabled={busy === q.id} onClick={() => void issue(q)}>Issue quote</button>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="space-y-2">
        <h2 className="text-base font-semibold text-gray-900 dark:text-white">Settlements</h2>
        <p className="text-sm text-gray-600 dark:text-gray-400">One row per paid booking: what NowOpen collected, its commission, and what it owes the media owner. Payouts are made outside NowOpen and recorded here with the transfer reference.</p>
        {settlements.length === 0 ? <p className="text-sm text-gray-600 dark:text-gray-400">No paid bookings yet.</p> : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead><tr className="text-left text-xs uppercase text-gray-500"><th className="py-2 pr-3">Quote</th><th className="pr-3">Owner</th><th className="pr-3">Collected</th><th className="pr-3">Commission</th><th className="pr-3">Owed</th><th className="pr-3">Status</th><th /></tr></thead>
              <tbody>
                {settlements.map((s) => (
                  <tr key={s.id} className="border-t border-gray-100 dark:border-gray-800 text-gray-800 dark:text-gray-200">
                    <td className="py-2 pr-3 font-mono text-xs">{quotes.find((q) => q.id === s.quote_id)?.reference ?? s.quote_id.slice(0, 8)}</td>
                    <td className="pr-3">{name(s.owner_id)}</td>
                    <td className="pr-3">{formatMoney(s.currency, s.collected_amount)}</td>
                    <td className="pr-3">{formatMoney(s.currency, s.commission_amount)}</td>
                    <td className="pr-3">{formatMoney(s.currency, s.owed_to_provider)}</td>
                    <td className="pr-3">{s.status === 'paid_out' ? `paid out (${s.payout_reference})` : s.status}</td>
                    <td>{(s.status === 'pending' || s.status === 'held') && <button className={btn} disabled={busy === s.id} onClick={() => void payout(s)}>Record payout</button>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
