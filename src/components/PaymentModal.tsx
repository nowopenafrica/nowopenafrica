import { useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import { X, Lock, CheckCircle, Loader2, Mail, ShieldCheck, ChevronDown, AlertTriangle } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { useAuth } from '../contexts/AuthContext';
import { useCurrency } from '../contexts/CurrencyContext';
import {
  quoteCheckout, startCheckout, resumePaystackCheckout, verifyPayment, detectCountry, METHOD_LABELS,
  type CheckoutQuote, type OfferedGateway,
} from '../lib/payments';

export interface CheckoutItem {
  kind: 'subscription' | 'placement_booking' | 'service_booking' | 'creative_subscription' | 'ai_addon' | 'module' | 'ad_boost' | 'ad_campaign';
  itemId?: string;
  title: string;
  /** Display price in USD. The amount actually charged is priced by the server. */
  amountUsd: number;
  /** e.g. '/month, billed annually' or 'per day' */
  amountNote?: string;
  /** Placement bookings: number of days. */
  days?: number;
}

interface PaymentModalProps {
  item: CheckoutItem;
  onClose: () => void;
}

function formatIn(currency: string, amount: number): string {
  try {
    return new Intl.NumberFormat(undefined, { style: 'currency', currency, currencyDisplay: 'narrowSymbol', maximumFractionDigits: amount % 1 === 0 ? 0 : 2 }).format(amount);
  } catch {
    return `${currency} ${amount.toLocaleString()}`;
  }
}

function methodsLine(g: OfferedGateway): string {
  return g.methods.map((m) => METHOD_LABELS[m] ?? m).join(' · ');
}

export default function PaymentModal({ item, onClose }: PaymentModalProps) {
  const { user } = useAuth();
  const { currency, format, formatUsd } = useCurrency();
  const [email, setEmail] = useState(user?.email ?? '');
  const [name, setName] = useState('');
  const [quote, setQuote] = useState<CheckoutQuote | null>(null);
  const [quoteError, setQuoteError] = useState<string | null>(null);
  const [gateway, setGateway] = useState<string | null>(null);
  const [showOthers, setShowOthers] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [done, setDone] = useState(false);
  const [pendingConfirmation, setPendingConfirmation] = useState(false);
  const [testCharge, setTestCharge] = useState(false);

  const product = {
    kind: item.kind,
    itemId: item.itemId ?? null,
    cycle: /annual/i.test(item.title) ? 'annual' as const : 'monthly' as const,
    days: item.days ?? null,
  };
  const country = detectCountry();

  useEffect(() => {
    let cancelled = false;
    setQuote(null);
    setQuoteError(null);
    // A Promote quote is priced for its requester only, so the quote call
    // carries the session; other products are priced the same for everyone.
    const token = item.kind === 'placement_booking'
      ? supabase.auth.getSession().then(({ data }) => data.session?.access_token ?? null).catch(() => null)
      : Promise.resolve(null);
    token.then((t) => quoteCheckout(product, currency, country, t))
      .then((q) => {
        if (cancelled) return;
        setQuote(q);
        setGateway(q.providers[0]?.code ?? null);
      })
      .catch((err) => { if (!cancelled) setQuoteError(err instanceof Error ? err.message : 'Could not load the price.'); });
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [item.kind, item.itemId, item.title, item.days, currency]);

  const payable = Boolean(quote && quote.providers.length > 0);
  // A Promote quote is paid exactly or not at all: no "reserve" lead fallback.
  const isQuote = item.kind === 'placement_booking';
  const chosen = quote?.providers.find((p) => p.code === gateway) ?? quote?.providers[0] ?? null;
  const others = quote?.providers.filter((p) => p.code !== chosen?.code) ?? [];

  const recordLead = async () => {
    const { error } = await supabase.from('payment_intents').insert([{
      kind: item.kind,
      item_id: item.itemId ?? null,
      item_title: item.title,
      amount_usd: item.amountUsd,
      currency: 'USD',
      amount_local: item.amountUsd,
      method: null,
      email: email.trim().toLowerCase(),
      name: name.trim() || null,
      status: 'lead',
      provider: null,
      reference: null,
      user_id: user?.id ?? null,
    }]);
    if (error) throw error;
  };

  const confirm = async (reference: string) => {
    setSubmitting(false);
    setVerifying(true);
    try {
      const result = await verifyPayment(reference);
      setDone(true);
      setTestCharge(Boolean(result.testMode));
      if (result.verified) {
        toast.success(result.testMode ? 'Test payment confirmed.' : 'Payment received — thank you!');
      } else {
        // The gateway already reported success on its side; the webhook
        // reconciles the order server-side even if this call couldn't.
        setPendingConfirmation(true);
        toast.success('Payment received — confirming automatically.');
      }
    } catch (err) {
      console.error('Payment verification request failed:', err);
      setDone(true);
      setPendingConfirmation(true);
      toast.success('Payment received — confirming automatically.');
    } finally {
      setVerifying(false);
    }
  };

  const handlePay = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim()) return;
    setSubmitting(true);
    try {
      if (!payable || !chosen || !quote) {
        // No gateway can take this currency yet: keep the interest as a lead.
        await recordLead();
        setDone(true);
        setSubmitting(false);
        return;
      }
      // Signed in: the order is attached to the account. A failed session
      // read checks out as a guest rather than blocking payment.
      const { data: session, error: sessionError } = await supabase.auth.getSession();
      if (sessionError) console.warn('Checkout continuing without a session:', sessionError.message);
      const started = await startCheckout(
        product,
        {
          currency: quote.currency, country, provider: chosen.code,
          email: email.trim().toLowerCase(), name: name.trim() || null,
          callbackUrl: `${window.location.origin}${window.location.pathname}`,
        },
        session.session?.access_token ?? null,
      );
      if (started.provider === 'paystack' && started.accessCode) {
        await resumePaystackCheckout({
          accessCode: started.accessCode,
          onSuccess: () => { void confirm(started.reference); },
          onCancel: () => setSubmitting(false),
          onError: (err) => {
            console.error('Paystack popup error:', err);
            toast.error('The payment window could not open. Please try again.');
            setSubmitting(false);
          },
        });
        return; // the gateway's popup has taken over
      }
      if (started.checkoutUrl) {
        window.location.assign(started.checkoutUrl); // hosted gateway page
        return;
      }
      throw new Error('The payment could not be opened.');
    } catch (err: any) {
      console.error('Checkout failed:', err);
      toast.error(err?.message || 'Checkout failed. Please try again.');
      setSubmitting(false);
    }
  };

  const chargeLabel = quote && payable ? formatIn(quote.currency, quote.amountMajor) : format(item.amountUsd);

  return (
    <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50 p-4" role="dialog" aria-modal="true" aria-labelledby="checkout-title">
      <div className="bg-white dark:bg-gray-800 rounded-2xl max-w-md w-full shadow-2xl max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between p-5 border-b border-gray-200 dark:border-gray-700">
          <h2 id="checkout-title" className="text-lg font-bold text-gray-900 dark:text-white">
            {done ? 'All set!' : verifying ? 'Confirming…' : 'Checkout'}
          </h2>
          <button onClick={onClose} aria-label="Close checkout" className="text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-200 p-2 -m-2">
            <X size={20} />
          </button>
        </div>

        {verifying ? (
          <div className="p-8 text-center space-y-4" aria-live="polite">
            <div className="w-14 h-14 mx-auto bg-blue-100 dark:bg-blue-900/30 rounded-full flex items-center justify-center">
              <Loader2 size={28} className="text-blue-600 dark:text-blue-400 animate-spin" />
            </div>
            <h3 className="text-xl font-bold text-gray-900 dark:text-white">Confirming your payment</h3>
            <p className="text-sm text-gray-600 dark:text-gray-400">One moment while we check with {chosen?.name ?? 'the payment provider'}…</p>
          </div>
        ) : done ? (
          <div className="p-8 text-center space-y-4" aria-live="polite">
            <div className="w-14 h-14 mx-auto bg-green-100 dark:bg-green-900/30 rounded-full flex items-center justify-center">
              <CheckCircle size={28} className="text-green-600 dark:text-green-400" />
            </div>
            {payable ? (
              <>
                <h3 className="text-xl font-bold text-gray-900 dark:text-white">
                  {testCharge ? 'Test payment confirmed' : pendingConfirmation ? 'Payment received' : 'Payment confirmed'}
                </h3>
                <p className="text-sm text-gray-600 dark:text-gray-400">
                  {testCharge
                    ? <>This was paid with test money, so <span className="font-medium text-gray-900 dark:text-white">{item.title}</span> has not been activated.</>
                    : pendingConfirmation
                    ? <>We're finishing confirmation automatically — a receipt for{' '}
                        <span className="font-medium text-gray-900 dark:text-white">{item.title}</span> will be
                        on its way to {email} shortly.</>
                    : <>A receipt for <span className="font-medium text-gray-900 dark:text-white">{item.title}</span> is
                        on its way to {email}.</>}
                </p>
              </>
            ) : (
              <>
                <h3 className="text-xl font-bold text-gray-900 dark:text-white">You're first in line</h3>
                <p className="text-sm text-gray-600 dark:text-gray-400">
                  Online payment isn't open for your currency yet. We've reserved{' '}
                  <span className="font-medium text-gray-900 dark:text-white">{item.title}</span> at{' '}
                  <span className="font-medium text-gray-900 dark:text-white">{format(item.amountUsd)}</span> and
                  will email <span className="font-medium text-gray-900 dark:text-white">{email}</span> a secure
                  payment link as soon as it is.
                </p>
              </>
            )}
            <button onClick={onClose} className="px-6 py-2.5 bg-blue-600 text-white font-medium rounded-lg hover:bg-blue-700 transition text-sm min-h-[44px]">
              Done
            </button>
          </div>
        ) : (
          <form onSubmit={handlePay} className="p-5 space-y-5">
            {/* Order summary: the amount shown is the amount charged */}
            <div className="bg-gray-50 dark:bg-gray-900 rounded-xl p-4">
              <p className="text-sm font-medium text-gray-900 dark:text-white mb-1">{quote?.title ?? item.title}</p>
              <div className="flex items-baseline gap-2">
                {quote || quoteError ? (
                  <span className="text-2xl font-bold text-gray-900 dark:text-white">{chargeLabel}</span>
                ) : (
                  <span className="h-8 w-28 rounded bg-gray-200 dark:bg-gray-700 animate-pulse" aria-label="Loading price" />
                )}
                <span className="text-xs text-gray-500 dark:text-gray-400">{quote?.note ?? item.amountNote}</span>
              </div>
              {quote && payable && quote.currency !== 'USD' && quote.fxRate != null && (
                <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">
                  {formatUsd(quote.usd)} USD at {quote.fxRate?.toLocaleString(undefined, { maximumFractionDigits: 2 })} {quote.currency}/USD
                  {quote.fxSource ? ` (${quote.fxSource})` : ''}. This is the exact amount you'll be charged.
                </p>
              )}
              {quote && payable && item.kind === 'placement_booking' && (
                <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">
                  The amount in your accepted quote, charged in {quote.currency}. This is the exact amount you'll be charged.
                </p>
              )}
              {quote && payable && item.kind !== 'placement_booking' && quote.currency !== currency && (
                <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">
                  Online payment isn't available in {currency} yet, so this is charged in {quote.currency}.
                </p>
              )}
            </div>

            {quoteError && (
              <p className="flex items-start gap-2 text-xs text-amber-700 dark:text-amber-400" role="alert">
                <AlertTriangle size={14} className="mt-0.5 shrink-0" />
                {quoteError}{isQuote ? '' : " You can still reserve this and we'll email a payment link."}
              </p>
            )}

            {/* Gateway: best for the buyer's country first, the rest on request */}
            {payable && chosen && (
              <div>
                <p className="text-xs font-medium text-gray-700 dark:text-gray-300 mb-2">Pay with</p>
                <div className="p-3 rounded-xl border border-blue-600 bg-blue-50 dark:bg-blue-900/30 ring-1 ring-blue-600">
                  <p className="text-sm font-semibold text-gray-900 dark:text-white">{chosen.name}</p>
                  <p className="text-xs text-gray-600 dark:text-gray-400">{methodsLine(chosen)}</p>
                </div>
                {others.length > 0 && (
                  <>
                    <button
                      type="button"
                      onClick={() => setShowOthers((v) => !v)}
                      aria-expanded={showOthers}
                      className="mt-2 inline-flex items-center gap-1 text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline min-h-[44px]"
                    >
                      Pay another way <ChevronDown size={14} className={showOthers ? 'rotate-180 transition' : 'transition'} />
                    </button>
                    {showOthers && (
                      <div className="grid gap-2">
                        {others.map((g) => (
                          <button
                            key={g.code}
                            type="button"
                            onClick={() => { setGateway(g.code); setShowOthers(false); }}
                            className="text-left p-3 rounded-xl border border-gray-200 dark:border-gray-700 hover:border-blue-300 dark:hover:border-blue-700 transition"
                          >
                            <p className="text-sm font-semibold text-gray-900 dark:text-white">{g.name}</p>
                            <p className="text-xs text-gray-500 dark:text-gray-400">{methodsLine(g)}</p>
                          </button>
                        ))}
                      </div>
                    )}
                  </>
                )}
                {chosen.testMode && (
                  <p className="mt-2 text-xs text-amber-700 dark:text-amber-400">
                    Test mode: no real money moves, and nothing is activated.
                  </p>
                )}
              </div>
            )}

            <div className="space-y-3">
              <div>
                <label htmlFor="checkout-email" className="block text-xs font-medium text-gray-700 dark:text-gray-300 mb-1">Email for receipt</label>
                <div className="relative">
                  <Mail className="absolute left-3 top-2.5 text-gray-400" size={16} aria-hidden />
                  <input
                    id="checkout-email"
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@business.com"
                    className="w-full pl-9 pr-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent text-sm"
                  />
                </div>
              </div>
              <div>
                <label htmlFor="checkout-name" className="block text-xs font-medium text-gray-700 dark:text-gray-300 mb-1">Full name (optional)</label>
                <input
                  id="checkout-name"
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Amina Okafor"
                  className="w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent text-sm"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={submitting || (!quote && !quoteError) || (isQuote && !payable)}
              className="w-full flex items-center justify-center gap-2 px-6 py-3 bg-blue-600 text-white font-semibold rounded-lg hover:bg-blue-700 transition disabled:opacity-50 text-sm min-h-[44px]"
            >
              {submitting ? <Loader2 size={16} className="animate-spin" /> : <Lock size={16} />}
              {submitting ? 'Processing…' : payable ? `Pay ${chargeLabel}` : `Reserve at ${format(item.amountUsd)}`}
            </button>

            <p className="flex items-center justify-center gap-1.5 text-[11px] text-gray-500 dark:text-gray-400 text-center">
              <ShieldCheck size={13} className="text-green-600 dark:text-green-400 shrink-0" />
              {payable && chosen
                ? `Secured by ${chosen.name}. Card details never touch NowOpen's servers.`
                : 'No charge today. You approve before paying.'}
            </p>
          </form>
        )}
      </div>
    </div>
  );
}
