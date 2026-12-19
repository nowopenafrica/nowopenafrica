/**
 * The wallet's "Top up" section: pick a pack, then pay either
 *   • with Paystack (card, bank, USSD; checked with Paystack automatically), or
 *   • by bank transfer to NowOpen's own account (OPay / Moniepoint for naira,
 *     Grey for dollars), then say you've sent it; NowOpen checks the account
 *     and the credits land.
 *
 * Prices, packs, markets and accounts all come from the database
 * (noc_topup_options / noc_start_transfer). Nothing here decides a price, and
 * nothing the buyer says or uploads adds credits by itself.
 */
import { useCallback, useEffect, useState } from 'react';
import { Building2, Check, Copy, CreditCard, Loader2, Lock, Upload } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { formatMinor } from '../../lib/create/money';
import { formatLocalDate, localDateISO } from '../../lib/dates';
import { formatNoc } from '../../lib/credits/noc';
import { paymentsLive } from '../../lib/payments';
import { announceBalanceChanged, runTopUp } from '../../lib/credits/topUp';
import {
  cancelTransfer, fetchMyTransfers, fetchTopUpOptions, fetchTransfer, receiptProblem, startTransfer, submitTransfer,
  TRANSFER_RECEIPT_TYPES, TRANSFER_STATUS_LABEL, uploadTransferReceipt,
  type ReceivingAccount, type TopUpMarket, type TopUpOptions, type TransferSummary, type TransferView,
} from '../../lib/credits/bankTransfer';

const btn = 'inline-flex items-center justify-center gap-2 rounded-lg px-4 py-2.5 text-sm font-semibold disabled:opacity-60';

function CopyButton({ text, label }: { text: string; label: string }) {
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      onClick={() => { void navigator.clipboard?.writeText(text).then(() => { setDone(true); setTimeout(() => setDone(false), 1500); }); }}
      className="inline-flex items-center gap-1 rounded-md border border-gray-200 px-2 py-1 text-xs text-gray-600 hover:bg-gray-50 dark:border-gray-700 dark:text-gray-300 dark:hover:bg-gray-800"
      style={{ minHeight: 32 }}
      aria-label={`Copy ${label}`}
    >
      {done ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />} {done ? 'Copied' : 'Copy'}
    </button>
  );
}

function AccountCard({ a }: { a: ReceivingAccount }) {
  const rows: Array<[string, string | null, boolean]> = [
    ['Bank', a.bankName ? `${a.provider} (${a.bankName})` : a.provider, false],
    ['Account name', a.accountName, true],
    ['Account number', a.accountNumber, true],
    ['Routing number', a.routingNumber, true],
    ['SWIFT', a.swiftCode, true],
    ['Account type', a.accountType, false],
    ['Bank address', a.bankAddress, false],
  ];
  return (
    <div className="rounded-lg border border-gray-200 p-3 dark:border-gray-700">
      <dl className="space-y-1.5 text-sm">
        {rows.filter(([, v]) => v).map(([k, v, copy]) => (
          <div key={k} className="flex items-center justify-between gap-3">
            <dt className="text-gray-500">{k}</dt>
            <dd className="flex items-center gap-2 text-right font-medium text-gray-900 dark:text-gray-100">
              <span className="break-all">{v}</span>{copy && <CopyButton text={v!} label={k.toLowerCase()} />}
            </dd>
          </div>
        ))}
      </dl>
      {a.instructions && <p className="mt-2 text-xs text-gray-500">{a.instructions}</p>}
    </div>
  );
}

function TransferDetails({ view, onChange, onClose }: { view: TransferView; onChange: (v: TransferView) => void; onClose: () => void }) {
  const { user } = useAuth();
  const [payer, setPayer] = useState(view.payerName ?? '');
  const [paidOn, setPaidOn] = useState(view.paidOn ?? localDateISO());
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const amount = formatMinor(view.amountMinor, view.currency);
  const canSubmit = view.status === 'awaiting_transfer' || view.status === 'rejected';

  const send = async () => {
    if (!user) return;
    setBusy(true);
    setError(null);
    try {
      const path = file ? await uploadTransferReceipt(user.id, view.reference, file) : null;
      onChange(await submitTransfer(view.reference, payer, paidOn, path));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not send the details.');
    } finally {
      setBusy(false);
    }
  };

  const cancel = async () => {
    setBusy(true);
    setError(null);
    try { onChange(await cancelTransfer(view.reference)); } catch (e) { setError(e instanceof Error ? e.message : 'Could not cancel.'); } finally { setBusy(false); }
  };

  return (
    <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50/60 p-4 dark:border-amber-900 dark:bg-amber-950/30">
      <div className="flex items-start justify-between gap-3">
        <div>
          <div className="text-xs uppercase tracking-wide text-gray-500">{TRANSFER_STATUS_LABEL[view.status]}</div>
          <div className="text-lg font-bold text-gray-900 dark:text-gray-100">Send exactly {amount}</div>
          <div className="text-sm text-gray-600 dark:text-gray-300">{view.packName ?? 'Credit pack'} · {formatNoc(view.credits)}</div>
        </div>
        <button type="button" onClick={onClose} className="text-sm text-gray-500 underline">Close</button>
      </div>

      {view.status === 'confirmed' && (
        <p className="mt-3 rounded-lg bg-emerald-50 p-3 text-sm text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-200">
          We received your transfer. {formatNoc(view.credits)} are in your wallet.
        </p>
      )}
      {view.status === 'cancelled' && <p className="mt-3 text-sm text-gray-600">This top-up was cancelled. Nothing was charged.</p>}
      {view.status === 'submitted' && (
        <p className="mt-3 rounded-lg bg-white p-3 text-sm text-gray-700 dark:bg-gray-900 dark:text-gray-200">
          Thanks. We're checking our account for {amount} with reference {view.reference}. Your credits arrive as soon as it's
          matched, usually within a few working hours, and we'll notify you.
        </p>
      )}
      {view.status === 'rejected' && view.rejectReason && (
        <p className="mt-3 rounded-lg bg-red-50 p-3 text-sm text-red-800 dark:bg-red-950/40 dark:text-red-200">
          We couldn't match it yet: {view.rejectReason}. Check the details and send them again.
        </p>
      )}

      {(canSubmit || view.status === 'submitted') && view.accounts.length > 0 && (
        <>
          <div className="mt-4 flex items-center justify-between gap-3 rounded-lg bg-white p-3 dark:bg-gray-900">
            <div>
              <div className="text-xs text-gray-500">Reference: put this in the transfer description</div>
              <div className="font-mono text-base font-bold tracking-wide text-gray-900 dark:text-gray-100">{view.reference}</div>
            </div>
            <CopyButton text={view.reference} label="reference" />
          </div>
          <p className="mt-3 text-sm text-gray-700 dark:text-gray-200">Pay into {view.accounts.length > 1 ? 'any one of these accounts' : 'this account'}:</p>
          <div className="mt-2 grid gap-2 sm:grid-cols-2">
            {view.accounts.map((a) => <AccountCard key={a.id} a={a} />)}
          </div>
        </>
      )}

      {canSubmit && (
        <div className="mt-4 space-y-3 border-t border-amber-200 pt-4 dark:border-amber-900">
          <p className="text-sm font-medium text-gray-900 dark:text-gray-100">After you've sent it</p>
          <label className="block text-sm">
            <span className="text-gray-600 dark:text-gray-300">Name on the account you paid from</span>
            <input value={payer} onChange={(e) => setPayer(e.target.value)} maxLength={120} autoComplete="name"
              className="mt-1 w-full rounded-lg border border-gray-300 px-3 py-2 dark:border-gray-700 dark:bg-gray-900" style={{ minHeight: 44 }} />
          </label>
          <label className="block text-sm">
            <span className="text-gray-600 dark:text-gray-300">Date you sent it</span>
            <input type="date" value={paidOn} max={localDateISO()} onChange={(e) => setPaidOn(e.target.value)}
              className="mt-1 w-full rounded-lg border border-gray-300 px-3 py-2 dark:border-gray-700 dark:bg-gray-900" style={{ minHeight: 44 }} />
          </label>
          <label className="block text-sm">
            <span className="text-gray-600 dark:text-gray-300">Receipt or screenshot (optional, helps us match it faster)</span>
            <span className="mt-1 flex items-center gap-2">
              <Upload className="h-4 w-4 text-gray-400" />
              <input type="file" accept={TRANSFER_RECEIPT_TYPES.join(',')}
                onChange={(e) => {
                  const f = e.target.files?.[0] ?? null;
                  const p = f ? receiptProblem(f) : null;
                  setError(p);
                  setFile(p ? null : f);
                }} />
            </span>
          </label>
          {error && <p className="text-sm text-red-700" role="alert">{error}</p>}
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={send} disabled={busy || payer.trim().length < 2 || !paidOn}
              className={`${btn} bg-gray-900 text-white dark:bg-white dark:text-gray-900`} style={{ minHeight: 44 }}>
              {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />} I've sent {amount}
            </button>
            <button type="button" onClick={cancel} disabled={busy} className={`${btn} border border-gray-300 text-gray-700 dark:border-gray-700 dark:text-gray-200`} style={{ minHeight: 44 }}>
              Cancel this top-up
            </button>
          </div>
          <p className="text-xs text-gray-500">
            A receipt is not proof of payment on its own: credits are added once the money shows in NowOpen's account.
          </p>
        </div>
      )}
    </div>
  );
}

export default function TopUpPanel({ onToppedUp }: { onToppedUp?: () => void }) {
  const [options, setOptions] = useState<TopUpOptions | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [marketCode, setMarketCode] = useState<string | null>(null);
  const [packSlug, setPackSlug] = useState<string | null>(null);
  const [busy, setBusy] = useState<'paystack' | 'transfer' | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [open, setOpen] = useState<TransferView | null>(null);
  const [mine, setMine] = useState<TransferSummary[]>([]);

  const load = useCallback(async () => {
    try {
      const [o, m] = await Promise.all([fetchTopUpOptions(), fetchMyTransfers().catch(() => [] as TransferSummary[])]);
      setOptions(o);
      setMine(m);
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load top-ups.');
    }
  }, []);
  useEffect(() => { void load(); }, [load]);

  if (error) return <p className="text-sm text-red-700">{error}</p>;
  if (!options) return <p className="flex items-center gap-2 text-sm text-gray-500"><Loader2 className="h-4 w-4 animate-spin" /> Loading top-ups…</p>;

  const markets = options.markets.filter((m) => m.packs.length > 0 && (m.paystack && paymentsLive || m.transferBanks.length > 0));
  const market: TopUpMarket | undefined = markets.find((m) => m.code === marketCode) ?? markets[0];
  const pack = market?.packs.find((p) => p.slug === packSlug) ?? market?.packs.find((p) => p.featured) ?? market?.packs[0];
  const openOnes = mine.filter((t) => t.status === 'awaiting_transfer' || t.status === 'submitted' || t.status === 'rejected');

  const payPaystack = async () => {
    if (!pack) return;
    setBusy('paystack');
    setNotice(null);
    try {
      const r = await runTopUp(pack.slug);
      setNotice(r.message);
      if (r.status === 'credited') onToppedUp?.();
    } catch (e) {
      setNotice(e instanceof Error ? e.message : 'Could not start the payment.');
    } finally {
      setBusy(null);
    }
  };

  const payTransfer = async () => {
    if (!pack || !market) return;
    setBusy('transfer');
    setNotice(null);
    try {
      setOpen(await startTransfer(pack.slug, market.code));
      void load();
    } catch (e) {
      setNotice(e instanceof Error ? e.message : 'Could not start the transfer.');
    } finally {
      setBusy(null);
    }
  };

  const changed = (v: TransferView) => {
    setOpen(v);
    if (v.status === 'confirmed') { announceBalanceChanged(); onToppedUp?.(); }
    void load();
  };

  return (
    <div>
      {markets.length === 0 || !market ? (
        <p className="flex items-center gap-1.5 text-sm text-gray-500"><Lock className="h-4 w-4" /> Top-ups are not open yet.</p>
      ) : (
        <>
          {markets.length > 1 && (
            <div className="mb-3 flex flex-wrap gap-2" role="group" aria-label="Currency">
              {markets.map((m) => (
                <button key={m.code} type="button" onClick={() => { setMarketCode(m.code); setPackSlug(null); }} aria-pressed={m.code === market.code}
                  className={`rounded-full px-3 py-1.5 text-sm ${m.code === market.code ? 'bg-gray-900 text-white dark:bg-white dark:text-gray-900' : 'bg-gray-100 text-gray-700 dark:bg-gray-800 dark:text-gray-300'}`}>
                  Pay in {m.currency}
                </button>
              ))}
            </div>
          )}
          <div className="grid gap-2 sm:grid-cols-2">
            {market.packs.map((p) => (
              <label key={p.slug} className={`flex cursor-pointer items-center justify-between gap-3 rounded-xl border px-3 py-3 text-sm ${pack?.slug === p.slug ? 'border-gray-900 dark:border-white' : 'border-gray-200 dark:border-gray-700'}`}>
                <span className="flex items-center gap-2">
                  <input type="radio" name="topup-pack" checked={pack?.slug === p.slug} onChange={() => setPackSlug(p.slug)} />
                  <span>
                    <span className="font-medium text-gray-900 dark:text-gray-100">{p.name}</span>
                    <span className="block text-xs text-gray-500">{formatNoc(p.credits + p.bonus)}{p.bonus > 0 ? ` (incl. ${formatNoc(p.bonus)} bonus)` : ''}</span>
                  </span>
                </span>
                <span className="font-semibold text-gray-900 dark:text-gray-100">{formatMinor(p.priceMinor, p.currency)}</span>
              </label>
            ))}
          </div>

          <div className="mt-4 flex flex-col gap-2 sm:flex-row">
            {market.paystack && paymentsLive && (
              <button type="button" onClick={payPaystack} disabled={!pack || busy !== null}
                className={`${btn} flex-1 bg-gray-900 text-white dark:bg-white dark:text-gray-900`} style={{ minHeight: 48 }}>
                {busy === 'paystack' ? <Loader2 className="h-4 w-4 animate-spin" /> : <CreditCard className="h-4 w-4" />}
                Card, bank app or USSD
              </button>
            )}
            {market.transferBanks.length > 0 && (
              <button type="button" onClick={payTransfer} disabled={!pack || busy !== null}
                className={`${btn} flex-1 border border-gray-300 bg-white text-gray-900 dark:border-gray-600 dark:bg-gray-900 dark:text-gray-100`} style={{ minHeight: 48 }}>
                {busy === 'transfer' ? <Loader2 className="h-4 w-4 animate-spin" /> : <Building2 className="h-4 w-4" />}
                Bank transfer ({market.transferBanks.join(', ')})
              </button>
            )}
          </div>
          <p className="mt-2 text-xs text-gray-500">
            {market.paystack && paymentsLive ? 'Card, bank app and USSD go through Paystack and land at once. ' : ''}
            {market.transferBanks.length > 0 ? 'Bank transfers land once we see the money, usually within a few working hours.' : ''}
            {market.mode === 'sandbox' ? ' Test mode: only admins can see this.' : ''}
          </p>
        </>
      )}

      {notice && <p className="mt-3 text-sm text-gray-700 dark:text-gray-200" role="status">{notice}</p>}
      {open && <TransferDetails view={open} onChange={changed} onClose={() => setOpen(null)} />}

      {openOnes.length > 0 && !open && (
        <div className="mt-4">
          <h3 className="text-sm font-semibold text-gray-900 dark:text-gray-100">Your bank transfers</h3>
          <ul className="mt-2 divide-y divide-gray-100 rounded-xl border border-gray-200 text-sm dark:divide-gray-800 dark:border-gray-700">
            {openOnes.map((t) => (
              <li key={t.reference} className="flex items-center justify-between gap-3 px-3 py-2">
                <div>
                  <div className="font-mono text-gray-900 dark:text-gray-100">{t.reference}</div>
                  <div className="text-xs text-gray-500">{formatMinor(t.amountMinor, t.currency)} · {TRANSFER_STATUS_LABEL[t.status]} · {formatLocalDate(t.createdAt)}</div>
                </div>
                <button type="button" className="text-sm font-medium underline" onClick={() => { void fetchTransfer(t.reference).then(setOpen).catch((e) => setNotice(e.message)); }}>
                  Open
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
