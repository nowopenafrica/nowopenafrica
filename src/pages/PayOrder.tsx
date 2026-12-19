import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import toast from 'react-hot-toast';
import {
  AlertTriangle, ArrowRight, Check, Copy, ExternalLink, Landmark, Link2, Loader2, Lock, Search, ShieldCheck,
  Smartphone, Truck,
} from 'lucide-react';
import { applySeo } from '../lib/seo';
import { PayOrderError, viewOrder, type OrderView, type PayInstruction } from '../lib/pay/payOrders';
import SendReceipt, { SentReceipts } from '../components/pay/SendReceipt';
import { formatMinor } from '../../supabase/functions/_shared/pay/money';
import { CUSTOMER_LABELS, isOpen } from '../../supabase/functions/_shared/pay/orderStatus';
import { PAY_REFERENCE_PATTERN, normalisePayReference } from '../../supabase/functions/_shared/pay/reference';

/**
 * A NowOpen Pay order, as its customer sees it.
 *
 * The URL carries the reference, which is a bearer token: this page is
 * noindex, its canonical is /pay (never the reference), and every link out
 * drops the referrer. Payment details appear only while the order is still
 * to be paid; they come from the pay-order function, never from the profile.
 */

function CopyButton({ value, label }: { value: string; label: string }) {
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      onClick={() => {
        navigator.clipboard?.writeText(value).then(
          () => { setDone(true); toast.success(`${label} copied`); window.setTimeout(() => setDone(false), 1800); },
          () => toast.error('Could not copy. Select and copy it instead.'),
        );
      }}
      className="inline-flex items-center gap-1.5 min-h-[44px] px-3 rounded-lg border border-gray-300 dark:border-gray-600 text-xs font-semibold text-gray-800 dark:text-gray-100 hover:bg-gray-50 dark:hover:bg-gray-700"
      aria-label={`Copy ${label.toLowerCase()}`}
    >
      {done ? <Check size={14} aria-hidden="true" /> : <Copy size={14} aria-hidden="true" />} {done ? 'Copied' : 'Copy'}
    </button>
  );
}

function Row({ k, v, copy }: { k: string; v: string; copy?: string }) {
  return (
    <div className="flex items-center justify-between gap-3 py-2.5">
      <div className="min-w-0">
        <p className="text-[11px] font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400">{k}</p>
        <p className="text-base font-semibold text-gray-900 dark:text-white break-all">{v}</p>
      </div>
      {copy && <CopyButton value={copy} label={k} />}
    </div>
  );
}

const ICONS = { bank_transfer: Landmark, mobile_money: Smartphone, pay_on_delivery: Truck, external_link: Link2 } as const;
const TITLES = { bank_transfer: 'Bank transfer', mobile_money: 'Mobile money', pay_on_delivery: 'Pay on delivery', external_link: 'Pay online' } as const;

function Method({ m, reference, businessName }: { m: PayInstruction; reference: string; businessName: string }) {
  const Icon = ICONS[m.kind] ?? Landmark;
  return (
    <section className="rounded-2xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 p-5">
      <div className="flex items-center gap-2.5">
        <span className="h-9 w-9 rounded-lg bg-blue-50 dark:bg-blue-950/50 text-blue-600 dark:text-blue-300 flex items-center justify-center">
          <Icon size={18} aria-hidden="true" />
        </span>
        <h2 className="text-base font-bold text-gray-900 dark:text-white">{m.label || TITLES[m.kind]}</h2>
      </div>

      {m.recently_changed && (m.kind === 'bank_transfer' || m.kind === 'mobile_money') && (
        <div role="note" className="mt-3 flex gap-2 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900 p-3 text-sm text-amber-900 dark:text-amber-100">
          <AlertTriangle size={16} className="shrink-0 mt-0.5" aria-hidden="true" />
          <span>{businessName} changed these details in the last 48 hours. If you have paid them before, check with them on a number you already know before you send money.</span>
        </div>
      )}

      {m.kind === 'bank_transfer' && (
        <div className="mt-2 divide-y divide-gray-100 dark:divide-gray-700">
          {m.bank_name && <Row k="Bank" v={m.bank_name} />}
          {m.account_number && <Row k="Account number" v={m.account_number} copy={m.account_number} />}
          {m.account_name && <Row k="Account name" v={m.account_name} />}
          <Row k="Transfer description" v={reference} copy={reference} />
        </div>
      )}

      {m.kind === 'mobile_money' && (
        <div className="mt-2 divide-y divide-gray-100 dark:divide-gray-700">
          {m.provider && <Row k="Wallet" v={m.provider} />}
          {m.account_number && <Row k="Wallet number" v={m.account_number} copy={m.account_number} />}
          {m.account_name && <Row k="Name" v={m.account_name} />}
          <Row k="Reference" v={reference} copy={reference} />
        </div>
      )}

      {m.kind === 'external_link' && m.url && (
        <div className="mt-3">
          <a
            href={m.url}
            target="_blank"
            rel="noopener noreferrer"
            referrerPolicy="no-referrer"
            className="inline-flex items-center justify-center gap-2 w-full min-h-[48px] rounded-xl bg-blue-600 text-white text-sm font-semibold hover:bg-blue-700"
          >
            Open {(() => { try { return new URL(m.url).hostname; } catch { return 'payment page'; } })()} <ExternalLink size={15} aria-hidden="true" />
          </a>
          <p className="mt-2 text-xs text-gray-500 dark:text-gray-400">This opens the business's own payment page, outside NowOpen. Enter {reference} if it asks for a reference.</p>
        </div>
      )}

      {m.kind === 'pay_on_delivery' && (
        <p className="mt-3 text-sm text-gray-700 dark:text-gray-300">Pay {businessName} when your order arrives. Quote {reference}.</p>
      )}

      {m.instructions && (
        <p className="mt-3 whitespace-pre-line rounded-xl bg-gray-50 dark:bg-gray-900/60 p-3 text-sm text-gray-700 dark:text-gray-300">{m.instructions}</p>
      )}

      {(m.kind === 'bank_transfer' || m.kind === 'mobile_money') && m.account_name && (
        <p className="mt-3 flex gap-1.5 text-xs text-gray-600 dark:text-gray-400">
          <ShieldCheck size={14} className="shrink-0 mt-px text-emerald-600" aria-hidden="true" />
          Before you send, check your banking app shows <strong className="font-semibold text-gray-800 dark:text-gray-200">{m.account_name}</strong> as the account name.
        </p>
      )}
    </section>
  );
}

function Lookup() {
  const navigate = useNavigate();
  const [value, setValue] = useState('');
  const [error, setError] = useState('');
  return (
    <form
      className="mx-auto max-w-md rounded-2xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 p-6"
      onSubmit={(e) => {
        e.preventDefault();
        const ref = normalisePayReference(value);
        if (!PAY_REFERENCE_PATTERN.test(ref)) { setError('Order numbers look like NOP-7K2QX-M9D4T.'); return; }
        navigate(`/pay/${ref}`);
      }}
    >
      <h1 className="text-xl font-bold text-gray-900 dark:text-white">Find your order</h1>
      <p className="mt-1 text-sm text-gray-600 dark:text-gray-300">Enter the order number from your email or receipt.</p>
      <label htmlFor="pay-ref" className="sr-only">Order number</label>
      <input
        id="pay-ref" value={value} onChange={(e) => { setValue(e.target.value); setError(''); }}
        placeholder="NOP-XXXXX-XXXXX" autoComplete="off"
        className="mt-4 w-full min-h-[48px] rounded-xl border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-900 px-4 font-mono text-gray-900 dark:text-white"
        aria-invalid={Boolean(error)} aria-describedby={error ? 'pay-ref-err' : undefined}
      />
      {error && <p id="pay-ref-err" className="mt-1 text-xs text-red-600">{error}</p>}
      <button type="submit" className="mt-3 inline-flex w-full items-center justify-center gap-2 min-h-[48px] rounded-xl bg-blue-600 text-white font-semibold hover:bg-blue-700">
        <Search size={16} aria-hidden="true" /> Find order
      </button>
    </form>
  );
}

export default function PayOrder() {
  const { reference: raw } = useParams<{ reference?: string }>();
  const navigate = useNavigate();
  const reference = raw ? normalisePayReference(raw) : '';
  const [view, setView] = useState<OrderView | null>(null);
  const [error, setError] = useState<{ message: string; notFound: boolean } | null>(null);

  useEffect(() => applySeo({
    title: 'Your order · NowOpen Pay',
    description: 'Payment details and status for a NowOpen Pay order.',
    path: '/pay',
    robots: 'noindex, nofollow',
  }), []);

  useEffect(() => {
    if (raw && reference !== raw && PAY_REFERENCE_PATTERN.test(reference)) navigate(`/pay/${reference}`, { replace: true });
  }, [raw, reference, navigate]);

  const load = useCallback(async () => {
    if (!PAY_REFERENCE_PATTERN.test(reference)) return;
    setError(null);
    try {
      setView(await viewOrder(reference));
    } catch (e) {
      const notFound = e instanceof PayOrderError && e.status === 404;
      setError({ message: e instanceof Error ? e.message : 'Could not load this order.', notFound });
    }
  }, [reference]);

  useEffect(() => { load(); }, [load]);

  if (!raw) {
    return <div className="min-h-screen bg-gray-50 dark:bg-gray-900 px-4 py-12"><Lookup /></div>;
  }

  if (!PAY_REFERENCE_PATTERN.test(reference) || error?.notFound) {
    return (
      <div className="min-h-screen bg-gray-50 dark:bg-gray-900 px-4 py-12 space-y-4">
        <p role="alert" className="mx-auto max-w-md text-center text-sm text-gray-700 dark:text-gray-300">We couldn't find an order with that number. Check it against your email.</p>
        <Lookup />
      </div>
    );
  }

  if (error) {
    return (
      <div className="min-h-screen bg-gray-50 dark:bg-gray-900 px-4 py-16 text-center">
        <p role="alert" className="text-sm text-gray-700 dark:text-gray-300">{error.message}</p>
        <button onClick={load} className="mt-3 min-h-[44px] px-5 rounded-xl bg-blue-600 text-white text-sm font-semibold">Try again</button>
      </div>
    );
  }

  if (!view) {
    return <div className="min-h-screen flex items-center justify-center"><Loader2 className="animate-spin text-gray-400" aria-label="Loading your order" /></div>;
  }

  const { order, business, methods } = view;
  const receipts = view.receipts ?? [];
  const label = CUSTOMER_LABELS[order.status];
  const open = isOpen(order.status);
  const businessName = business?.name ?? 'the business';
  const amount = formatMinor(order.amount_minor, order.currency);

  return (
    <div className="min-h-screen bg-gray-50 dark:bg-gray-900 px-4 py-8 sm:py-12">
      <div className="mx-auto max-w-lg space-y-4">
        <header className="flex items-center gap-3">
          {business?.logo_url
            ? <img src={business.logo_url} alt="" className="h-11 w-11 rounded-xl object-cover bg-white" referrerPolicy="no-referrer" />
            : <span className="h-11 w-11 rounded-xl bg-blue-600 text-white flex items-center justify-center font-bold">{businessName[0]}</span>}
          <div className="min-w-0">
            <p className="text-xs font-semibold text-gray-500 dark:text-gray-400">Paying</p>
            {business?.username
              ? <Link to={`/${business.username}`} className="block truncate text-lg font-bold text-gray-900 dark:text-white hover:underline">{businessName}</Link>
              : <p className="truncate text-lg font-bold text-gray-900 dark:text-white">{businessName}</p>}
          </div>
        </header>

        <section className="rounded-2xl bg-gradient-to-br from-slate-900 to-slate-800 p-6 text-white shadow-lg">
          <p className="text-xs font-semibold uppercase tracking-widest text-slate-300">Amount to pay</p>
          <p className="mt-1 text-4xl font-bold tracking-tight">{amount}</p>
          <div className="mt-4 flex items-center justify-between gap-3 rounded-xl bg-white/10 px-3 py-2">
            <div>
              <p className="text-[11px] uppercase tracking-wide text-slate-300">Order number</p>
              <p className="font-mono text-sm font-semibold">{order.reference}</p>
            </div>
            <button
              type="button"
              onClick={() => navigator.clipboard?.writeText(order.reference).then(() => toast.success('Order number copied'))}
              className="inline-flex items-center gap-1.5 min-h-[44px] px-3 rounded-lg bg-white/15 text-xs font-semibold hover:bg-white/25"
              aria-label="Copy order number"
            >
              <Copy size={14} aria-hidden="true" /> Copy
            </button>
          </div>
          {order.description && <p className="mt-3 text-sm text-slate-200">For: {order.description}</p>}
        </section>

        <section
          role="status"
          className={`rounded-2xl border p-4 ${order.status === 'cancelled' || order.status === 'payment_rejected'
            ? 'border-amber-200 bg-amber-50 dark:border-amber-900 dark:bg-amber-950/40'
            : order.status === 'payment_verified' || order.status === 'completed'
              ? 'border-emerald-200 bg-emerald-50 dark:border-emerald-900 dark:bg-emerald-950/40'
              : 'border-gray-200 bg-white dark:border-gray-700 dark:bg-gray-800'}`}
        >
          <p className="text-sm font-bold text-gray-900 dark:text-white">{label.title}</p>
          <p className="mt-0.5 text-sm text-gray-700 dark:text-gray-300">{label.detail}</p>
          {order.status_note && <p className="mt-2 text-sm text-gray-800 dark:text-gray-200"><strong>Note from {businessName}:</strong> {order.status_note}</p>}
        </section>

        {order.items?.length > 0 && (
          <section className="rounded-2xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 p-5">
            <h2 className="text-sm font-bold text-gray-900 dark:text-white">Items</h2>
            <ul className="mt-2 divide-y divide-gray-100 dark:divide-gray-700">
              {order.items.map((i) => (
                <li key={`${i.type}-${i.id}`} className="flex justify-between gap-3 py-2 text-sm">
                  <span className="text-gray-800 dark:text-gray-200">{i.name} × {i.quantity}</span>
                  <span className="font-semibold text-gray-900 dark:text-white">{formatMinor(i.line_minor, order.currency)}</span>
                </li>
              ))}
            </ul>
          </section>
        )}

        {open && methods.length > 0 && (
          <>
            <h2 className="pt-2 text-base font-bold text-gray-900 dark:text-white">How to pay {businessName}</h2>
            {methods.map((m) => <Method key={m.id} m={m} reference={order.reference} businessName={businessName} />)}
            <section className="rounded-2xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 p-5 text-sm text-gray-700 dark:text-gray-300">
              <h2 className="font-bold text-gray-900 dark:text-white">After you pay</h2>
              <ol className="mt-2 list-decimal space-y-1 pl-5">
                <li>Use <strong className="font-mono">{order.reference}</strong> as the transfer description, so {businessName} can find it.</li>
                <li>Send the receipt or a screenshot of the transfer below.</li>
                <li>{businessName} checks its account and confirms here. Keep this page's link to come back.</li>
              </ol>
            </section>
          </>
        )}

        <SentReceipts receipts={receipts} currency={order.currency} />

        {view.can_send_receipt && (open ? methods.length > 0 : true) && (
          <SendReceipt
            reference={order.reference}
            businessName={businessName}
            amountMinor={order.amount_minor}
            currency={order.currency}
            already={receipts.length > 0}
            onSent={load}
          />
        )}

        {open && methods.length === 0 && (
          <p role="alert" className="rounded-2xl border border-amber-200 bg-amber-50 dark:border-amber-900 dark:bg-amber-950/40 p-4 text-sm text-amber-900 dark:text-amber-100">
            {businessName} has no payment details on NowOpen at the moment. Do not pay anyone for this order until they add them; contact them directly.
          </p>
        )}

        <p className="flex items-start gap-1.5 px-1 text-xs text-gray-500 dark:text-gray-400">
          <Lock size={13} className="shrink-0 mt-px" aria-hidden="true" />
          Your money goes straight to {businessName}. NowOpen does not hold it, and NowOpen will never ask you to pay into any other account.
        </p>
        <Link to="/pay" className="inline-flex items-center gap-1 px-1 text-xs font-semibold text-blue-700 dark:text-blue-300 hover:underline">
          Find another order <ArrowRight size={12} aria-hidden="true" />
        </Link>
      </div>
    </div>
  );
}
