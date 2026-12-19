import { useRef, useState } from 'react';
import toast from 'react-hot-toast';
import { FileText, Image as ImageIcon, Loader2, Upload } from 'lucide-react';
import { localDateISO } from '../../lib/dates';
import { PayOrderError, sendReceipt, type SentReceipt } from '../../lib/pay/payOrders';
import { formatMinor, minorDigits } from '../../../supabase/functions/_shared/pay/money';
import { MAX_RECEIPT_BYTES, RECEIPT_TYPES } from '../../../supabase/functions/_shared/pay/receipts';

const field = 'w-full rounded-xl border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-900 px-3 py-2.5 text-sm text-gray-900 dark:text-white min-h-[44px]';
const labelCls = 'block text-xs font-semibold text-gray-700 dark:text-gray-300 mb-1';

export function SentReceipts({ receipts, currency }: { receipts: SentReceipt[]; currency: string }) {
  if (receipts.length === 0) return null;
  return (
    <section className="rounded-2xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 p-5">
      <h2 className="text-sm font-bold text-gray-900 dark:text-white">Receipts you sent</h2>
      <ul className="mt-2 divide-y divide-gray-100 dark:divide-gray-700">
        {receipts.map((r) => (
          <li key={r.id} className="flex items-start gap-3 py-2.5 text-sm">
            {r.kind === 'pdf'
              ? <FileText size={18} className="mt-0.5 shrink-0 text-gray-400" aria-hidden="true" />
              : <ImageIcon size={18} className="mt-0.5 shrink-0 text-gray-400" aria-hidden="true" />}
            <div className="min-w-0">
              <p className="text-gray-900 dark:text-white">
                From {r.payer_name}{r.amount_minor ? ` · ${formatMinor(r.amount_minor, currency)}` : ''}
              </p>
              <p className="text-xs text-gray-500 dark:text-gray-400">
                Sent {new Date(r.created_at).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })}
                {r.paid_on ? ` · paid ${new Date(`${r.paid_on}T12:00:00`).toLocaleDateString(undefined, { dateStyle: 'medium' })}` : ''}
              </p>
            </div>
          </li>
        ))}
      </ul>
      <p className="mt-2 text-xs text-gray-500 dark:text-gray-400">Only the business can see these files.</p>
    </section>
  );
}

interface Props {
  reference: string;
  businessName: string;
  amountMinor: number;
  currency: string;
  /** True when a receipt was already sent: the form starts folded away. */
  already: boolean;
  onSent: () => void;
}

export default function SendReceipt({ reference, businessName, amountMinor, currency, already, onSent }: Props) {
  const [open, setOpen] = useState(!already);
  const [file, setFile] = useState<File | null>(null);
  const [payerName, setPayerName] = useState('');
  const [amount, setAmount] = useState(String(amountMinor / 10 ** minorDigits(currency)));
  const [paidOn, setPaidOn] = useState(localDateISO());
  const [note, setNote] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const input = useRef<HTMLInputElement>(null);

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="inline-flex w-full items-center justify-center gap-2 min-h-[44px] rounded-xl border border-gray-300 dark:border-gray-600 text-sm font-semibold text-gray-800 dark:text-gray-100 hover:bg-gray-50 dark:hover:bg-gray-800"
      >
        <Upload size={15} aria-hidden="true" /> Send another receipt
      </button>
    );
  }

  const pick = (f: File | null) => {
    setErrors((e) => ({ ...e, file: '' }));
    if (!f) { setFile(null); return; }
    if (!RECEIPT_TYPES[f.type]) { setErrors((e) => ({ ...e, file: 'Send a photo (JPG, PNG, WebP) or a PDF.' })); setFile(null); return; }
    if (f.size > MAX_RECEIPT_BYTES) { setErrors((e) => ({ ...e, file: 'Receipts can be up to 10 MB.' })); setFile(null); return; }
    setFile(f);
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const local: Record<string, string> = {};
    if (!file) local.file = 'Choose the screenshot or PDF of your transfer.';
    if (payerName.trim().length < 2) local.payerName = 'Enter the name on the account you paid from.';
    if (Object.keys(local).length) { setErrors(local); return; }
    setErrors({});
    setBusy(true);
    try {
      await sendReceipt(reference, file as File, { payerName, amount, paidOn, note });
      toast.success(`Receipt sent. ${businessName} will check their account.`);
      setFile(null);
      if (input.current) input.current.value = '';
      setOpen(false);
      onSent();
    } catch (err) {
      if (err instanceof PayOrderError && err.fields) setErrors(err.fields);
      toast.error(err instanceof Error ? err.message : 'Could not send the receipt.');
    } finally {
      setBusy(false);
    }
  };

  const err = (k: string) => errors[k] ? <p id={`rc-err-${k}`} className="mt-1 text-xs text-red-600 dark:text-red-400">{errors[k]}</p> : null;
  const aria = (k: string) => (errors[k] ? { 'aria-invalid': true as const, 'aria-describedby': `rc-err-${k}` } : {});

  return (
    <form onSubmit={submit} noValidate className="rounded-2xl border border-blue-200 dark:border-blue-900 bg-white dark:bg-gray-800 p-5 space-y-4">
      <div>
        <h2 className="text-base font-bold text-gray-900 dark:text-white">{already ? 'Send another receipt' : 'Paid? Send your receipt'}</h2>
        <p className="mt-0.5 text-sm text-gray-600 dark:text-gray-300">A screenshot or PDF of the transfer helps {businessName} find your payment.</p>
      </div>
      <div>
        <label htmlFor="rc-file" className={labelCls}>Receipt</label>
        <input
          id="rc-file" ref={input} type="file" accept="image/jpeg,image/png,image/webp,application/pdf"
          onChange={(e) => pick(e.target.files?.[0] ?? null)}
          className="block w-full text-sm text-gray-700 dark:text-gray-300 file:mr-3 file:min-h-[44px] file:rounded-lg file:border-0 file:bg-blue-50 dark:file:bg-blue-950 file:px-4 file:text-sm file:font-semibold file:text-blue-700 dark:file:text-blue-200"
          {...aria('file')}
        />
        {err('file') ?? (file && <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">{file.name}</p>)}
      </div>
      <div>
        <label htmlFor="rc-payer" className={labelCls}>Name on the account you paid from</label>
        <input id="rc-payer" className={field} autoComplete="name" value={payerName} maxLength={120} onChange={(e) => setPayerName(e.target.value)} {...aria('payerName')} />
        {err('payerName')}
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div>
          <label htmlFor="rc-amount" className={labelCls}>Amount you sent ({currency})</label>
          <input id="rc-amount" inputMode="decimal" className={field} value={amount} onChange={(e) => setAmount(e.target.value)} {...aria('amount')} />
          {err('amount')}
        </div>
        <div>
          <label htmlFor="rc-date" className={labelCls}>Date you paid</label>
          <input id="rc-date" type="date" className={field} value={paidOn} max={localDateISO()} onChange={(e) => setPaidOn(e.target.value)} {...aria('paidOn')} />
          {err('paidOn')}
        </div>
      </div>
      <div>
        <label htmlFor="rc-note" className={labelCls}>Note <span className="font-normal text-gray-400">(optional)</span></label>
        <textarea id="rc-note" rows={2} className={field} value={note} maxLength={500} onChange={(e) => setNote(e.target.value)} placeholder="e.g. Paid in two transfers" />
      </div>
      <button type="submit" disabled={busy} className="inline-flex w-full items-center justify-center gap-2 min-h-[48px] rounded-xl bg-blue-600 text-white font-semibold hover:bg-blue-700 disabled:opacity-50">
        {busy ? <Loader2 size={16} className="animate-spin" aria-hidden="true" /> : <Upload size={16} aria-hidden="true" />}
        {busy ? 'Sending…' : 'Send receipt'}
      </button>
      <p className="text-xs text-gray-500 dark:text-gray-400">Only {businessName} sees your receipt. It tells them you've paid; they confirm once the money shows in their account.</p>
    </form>
  );
}
