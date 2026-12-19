import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import { Loader2, Lock, X } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { PayOrderError, startCustomerPayment } from '../../lib/pay/payOrders';
import { parseMajor, formatMinor } from '../../../supabase/functions/_shared/pay/money';

interface Props {
  businessId: string;
  businessName: string;
  currencies: string[];
  onClose: () => void;
}

const field = 'w-full rounded-xl border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-900 px-3 py-2.5 text-sm text-gray-900 dark:text-white min-h-[44px]';
const labelCls = 'block text-xs font-semibold text-gray-700 dark:text-gray-300 mb-1';

/**
 * "Make a payment": the customer pays an amount they agreed with the business.
 * Creates the order, then sends them to its page, where the payment details
 * are. Nothing here shows an account number.
 */
export default function MakePaymentModal({ businessId, businessName, currencies, onClose }: Props) {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [currency, setCurrency] = useState(currencies[0] ?? 'NGN');
  const [amount, setAmount] = useState('');
  const [description, setDescription] = useState('');
  const [name, setName] = useState(String((user?.user_metadata as Record<string, unknown> | undefined)?.full_name ?? ''));
  const [email, setEmail] = useState(user?.email ?? '');
  const [phone, setPhone] = useState('');
  const [note, setNote] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape' && !busy) onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose, busy]);

  const minor = parseMajor(amount, currency);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const local: Record<string, string> = {};
    if (minor === null) local.amount = 'Enter the amount you agreed, as a number.';
    if (description.trim().length < 3) local.description = 'Say what the payment is for.';
    if (name.trim().length < 2) local.name = 'Enter your name.';
    if (!email.trim() && !phone.trim()) local.email = 'Give an email or a phone number so the business can reach you.';
    if (Object.keys(local).length) { setErrors(local); return; }
    setErrors({});
    setBusy(true);
    try {
      const { reference } = await startCustomerPayment({
        businessId, amount, currency, description, note, customer: { name, email, phone },
      });
      onClose();
      navigate(`/pay/${reference}`);
    } catch (err) {
      if (err instanceof PayOrderError && err.fields) setErrors(err.fields);
      toast.error(err instanceof Error ? err.message : 'Could not start the payment.');
    } finally {
      setBusy(false);
    }
  };

  const err = (k: string) => errors[k] ? <p id={`mp-err-${k}`} className="mt-1 text-xs text-red-600 dark:text-red-400">{errors[k]}</p> : null;
  const aria = (k: string) => (errors[k] ? { 'aria-invalid': true as const, 'aria-describedby': `mp-err-${k}` } : {});

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 sm:p-4" role="dialog" aria-modal="true" aria-labelledby="mp-title">
      <div className="w-full sm:max-w-md max-h-[92vh] overflow-y-auto rounded-t-2xl sm:rounded-2xl bg-white dark:bg-gray-800 shadow-2xl">
        <div className="sticky top-0 z-10 flex items-center justify-between border-b border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 p-5">
          <h2 id="mp-title" className="text-lg font-bold text-gray-900 dark:text-white truncate">Pay {businessName}</h2>
          <button onClick={onClose} aria-label="Close" className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg text-gray-500 hover:bg-gray-100 dark:hover:bg-gray-700"><X size={20} /></button>
        </div>
        <form onSubmit={submit} noValidate className="space-y-4 p-5">
          <p className="text-sm text-gray-600 dark:text-gray-300">
            For an amount you have agreed with {businessName}. You'll get an order number and their payment details on the next page.
          </p>
          <div className="grid grid-cols-[1fr_auto] gap-2">
            <div>
              <label htmlFor="mp-amount" className={labelCls}>Amount</label>
              <input id="mp-amount" inputMode="decimal" autoComplete="off" className={`${field} text-lg font-semibold`} value={amount}
                onChange={(e) => setAmount(e.target.value)} placeholder="0.00" {...aria('amount')} />
            </div>
            <div>
              <label htmlFor="mp-currency" className={labelCls}>Currency</label>
              <select id="mp-currency" className={field} value={currency} onChange={(e) => setCurrency(e.target.value)} disabled={currencies.length < 2}>
                {currencies.map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
            </div>
          </div>
          {err('amount') ?? (minor !== null && <p className="-mt-2 text-xs text-gray-500 dark:text-gray-400">You will pay {formatMinor(minor, currency)}</p>)}
          <div>
            <label htmlFor="mp-desc" className={labelCls}>What it's for</label>
            <input id="mp-desc" className={field} value={description} maxLength={300} onChange={(e) => setDescription(e.target.value)}
              placeholder="e.g. Logo design deposit, invoice 0042" {...aria('description')} />
            {err('description')}
          </div>
          <div>
            <label htmlFor="mp-name" className={labelCls}>Your name</label>
            <input id="mp-name" className={field} autoComplete="name" value={name} maxLength={120} onChange={(e) => setName(e.target.value)} {...aria('name')} />
            {err('name')}
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="mp-email" className={labelCls}>Email</label>
              <input id="mp-email" type="email" className={field} autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} {...aria('email')} />
            </div>
            <div>
              <label htmlFor="mp-phone" className={labelCls}>Phone</label>
              <input id="mp-phone" type="tel" className={field} autoComplete="tel" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="+234…" {...aria('phone')} />
            </div>
          </div>
          {err('email')}{err('phone')}
          <div>
            <label htmlFor="mp-note" className={labelCls}>Note for {businessName} <span className="font-normal text-gray-400">(optional)</span></label>
            <textarea id="mp-note" rows={2} className={field} value={note} maxLength={1000} onChange={(e) => setNote(e.target.value)} />
          </div>
          <button type="submit" disabled={busy} className="inline-flex w-full items-center justify-center gap-2 min-h-[48px] rounded-xl bg-blue-600 text-white font-semibold hover:bg-blue-700 disabled:opacity-50">
            {busy && <Loader2 size={16} className="animate-spin" aria-hidden="true" />} Continue to payment details
          </button>
          <p className="flex items-start gap-1.5 text-xs text-gray-500 dark:text-gray-400">
            <Lock size={13} className="mt-px shrink-0" aria-hidden="true" />
            You pay {businessName} directly. NowOpen never holds your money. We email your order link if you give an email.
          </p>
        </form>
      </div>
    </div>
  );
}
