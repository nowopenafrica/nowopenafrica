import { useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import { Check, Copy, Loader2, X } from 'lucide-react';
import { createPaymentRequest } from '../../lib/pay/payManage';
import { PayOrderError } from '../../lib/pay/payOrders';
import { formatMinor, parseMajor } from '../../../supabase/functions/_shared/pay/money';

const field = 'w-full rounded-xl border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-900 px-3 py-2.5 text-sm text-gray-900 dark:text-white min-h-[44px]';
const labelCls = 'block text-xs font-semibold text-gray-700 dark:text-gray-300 mb-1';

interface Props {
  businessId: string;
  businessName: string;
  currencies: string[];
  onClose: () => void;
  onCreated: (reference: string) => void;
}

/**
 * A payment request: the business sets the amount and sends the customer a
 * link to the order page, where its payment details are. The amount is fixed
 * once issued; a wrong one is cancelled and reissued.
 */
export default function PaymentRequestModal({ businessId, businessName, currencies, onClose, onCreated }: Props) {
  const [currency, setCurrency] = useState(currencies[0] ?? 'NGN');
  const [amount, setAmount] = useState('');
  const [description, setDescription] = useState('');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [sendEmail, setSendEmail] = useState(true);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [made, setMade] = useState<{ reference: string; link: string; emailed: boolean } | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape' && !busy) onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose, busy]);

  const minor = parseMajor(amount, currency);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const local: Record<string, string> = {};
    if (minor === null) local.amount = 'Enter the amount, as a number.';
    if (description.trim().length < 3) local.description = 'Say what the payment is for.';
    if (name.trim().length < 2) local.name = "Enter the customer's name.";
    if (!email.trim() && !phone.trim()) local.email = 'Give an email or phone number for the customer.';
    if (Object.keys(local).length) { setErrors(local); return; }
    setErrors({});
    setBusy(true);
    try {
      const res = await createPaymentRequest({
        businessId, amount, currency, description, customer: { name, email, phone }, sendEmail: sendEmail && Boolean(email.trim()),
      });
      setMade(res);
      onCreated(res.reference);
    } catch (err) {
      if (err instanceof PayOrderError && err.fields) setErrors(err.fields);
      toast.error(err instanceof Error ? err.message : 'Could not create the request.');
    } finally {
      setBusy(false);
    }
  };

  const err = (k: string) => errors[k] ? <p id={`pr-err-${k}`} className="mt-1 text-xs text-red-600 dark:text-red-400">{errors[k]}</p> : null;
  const aria = (k: string) => (errors[k] ? { 'aria-invalid': true as const, 'aria-describedby': `pr-err-${k}` } : {});

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 sm:p-4" role="dialog" aria-modal="true" aria-labelledby="pr-title">
      <div className="w-full sm:max-w-md max-h-[92vh] overflow-y-auto rounded-t-2xl sm:rounded-2xl bg-white dark:bg-gray-800 shadow-2xl">
        <div className="sticky top-0 z-10 flex items-center justify-between border-b border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 p-5">
          <h2 id="pr-title" className="text-lg font-bold text-gray-900 dark:text-white">New payment request</h2>
          <button onClick={onClose} aria-label="Close" className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg text-gray-500 hover:bg-gray-100 dark:hover:bg-gray-700"><X size={20} /></button>
        </div>

        {made ? (
          <div className="space-y-4 p-5">
            <p className="text-sm text-gray-700 dark:text-gray-300">
              Request <strong className="font-mono">{made.reference}</strong> is ready.
              {made.emailed ? ` We emailed it to ${email}.` : ' Send the customer this link:'}
            </p>
            <div className="flex items-center gap-2 rounded-xl bg-gray-50 dark:bg-gray-900/60 p-3">
              <p className="min-w-0 flex-1 truncate font-mono text-xs text-gray-800 dark:text-gray-200">{made.link}</p>
              <button
                type="button"
                onClick={() => navigator.clipboard?.writeText(made.link).then(() => { setCopied(true); toast.success('Link copied'); })}
                className="inline-flex items-center gap-1.5 min-h-[44px] px-3 rounded-lg border border-gray-300 dark:border-gray-600 text-xs font-semibold text-gray-800 dark:text-gray-100"
              >
                {copied ? <Check size={14} aria-hidden="true" /> : <Copy size={14} aria-hidden="true" />} {copied ? 'Copied' : 'Copy link'}
              </button>
            </div>
            <button onClick={onClose} className="w-full min-h-[48px] rounded-xl bg-blue-600 text-white font-semibold hover:bg-blue-700">Done</button>
          </div>
        ) : (
          <form onSubmit={submit} noValidate className="space-y-4 p-5">
            <p className="text-sm text-gray-600 dark:text-gray-300">
              The customer gets a link to an order page showing {businessName}'s payment details. The amount can't be changed after you send it.
            </p>
            <div className="grid grid-cols-[1fr_auto] gap-2">
              <div>
                <label htmlFor="pr-amount" className={labelCls}>Amount</label>
                <input id="pr-amount" inputMode="decimal" autoComplete="off" className={`${field} text-lg font-semibold`} value={amount} onChange={(e) => setAmount(e.target.value)} {...aria('amount')} />
              </div>
              <div>
                <label htmlFor="pr-currency" className={labelCls}>Currency</label>
                <select id="pr-currency" className={field} value={currency} onChange={(e) => setCurrency(e.target.value)} disabled={currencies.length < 2}>
                  {currencies.map((c) => <option key={c} value={c}>{c}</option>)}
                </select>
              </div>
            </div>
            {err('amount') ?? (minor !== null && <p className="-mt-2 text-xs text-gray-500 dark:text-gray-400">{formatMinor(minor, currency)}</p>)}
            <div>
              <label htmlFor="pr-desc" className={labelCls}>What it's for</label>
              <input id="pr-desc" className={field} maxLength={300} value={description} onChange={(e) => setDescription(e.target.value)} placeholder="e.g. Wedding cake deposit" {...aria('description')} />
              {err('description')}
            </div>
            <div>
              <label htmlFor="pr-name" className={labelCls}>Customer's name</label>
              <input id="pr-name" className={field} maxLength={120} value={name} onChange={(e) => setName(e.target.value)} {...aria('name')} />
              {err('name')}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label htmlFor="pr-email" className={labelCls}>Customer's email</label>
                <input id="pr-email" type="email" className={field} value={email} onChange={(e) => setEmail(e.target.value)} {...aria('email')} />
              </div>
              <div>
                <label htmlFor="pr-phone" className={labelCls}>Customer's phone</label>
                <input id="pr-phone" type="tel" className={field} value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="+234…" {...aria('phone')} />
              </div>
            </div>
            {err('email')}{err('phone')}
            <label className="flex items-center gap-2 text-sm text-gray-700 dark:text-gray-300">
              <input type="checkbox" checked={sendEmail} onChange={(e) => setSendEmail(e.target.checked)} className="h-4 w-4" disabled={!email.trim()} />
              Email the link to the customer
            </label>
            {err('currency')}
            <button type="submit" disabled={busy} className="inline-flex w-full items-center justify-center gap-2 min-h-[48px] rounded-xl bg-blue-600 text-white font-semibold hover:bg-blue-700 disabled:opacity-50">
              {busy && <Loader2 size={16} className="animate-spin" aria-hidden="true" />} Create request
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
