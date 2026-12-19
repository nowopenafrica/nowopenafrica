import { useCallback, useEffect, useRef, useState } from 'react';
import toast from 'react-hot-toast';
import { ExternalLink, FileText, Image as ImageIcon, Loader2, Mail, Phone, ShieldCheck, X } from 'lucide-react';
import {
  actOnOrder, orderDetail, receiptLinks, type CustomerMessage, type OrderAccess, type OrderEvent, type TeamOrder, type TeamReceipt,
} from '../../lib/pay/payManage';
import { PayOrderError } from '../../lib/pay/payOrders';
import { formatMinor } from '../../../supabase/functions/_shared/pay/money';
import { ACTIONS, actionsFor, BUSINESS_LABELS, type BusinessAction } from '../../../supabase/functions/_shared/pay/manage';
import { CUSTOMER_MESSAGE_LABELS } from '../../../supabase/functions/_shared/pay/messages';
import StatusPill from './StatusPill';

const SOURCE_LABELS = { request: 'Payment request you sent', buy_now: 'Pay now from your profile', customer: 'Amount entered by the customer' } as const;
const ACTOR_LABELS: Record<string, string> = { customer: 'Customer', business: 'Your team', admin: 'NowOpen', system: 'NowOpen' };

const when = (iso: string) => new Date(iso).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });

interface Props {
  order: TeamOrder;
  access: OrderAccess;
  onClose: () => void;
  onChanged: () => void;
}

function ActionDialog({ order, action, onDone, onCancel }: {
  order: TeamOrder; action: BusinessAction; onDone: () => void; onCancel: () => void;
}) {
  const rule = ACTIONS[action];
  const [note, setNote] = useState('');
  const [checked, setChecked] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const amount = formatMinor(order.amount_minor, order.currency);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (rule.needsNote && note.trim().length < 3) { setError('Tell the customer why. They will read this.'); return; }
    if (rule.needsCheck && !checked) { setError('Check your bank or wallet first.'); return; }
    setBusy(true);
    setError('');
    try {
      await actOnOrder({ orderId: order.id, action, expectedStatus: order.status, note: note.trim() || undefined, checked });
      toast.success(`${order.reference}: ${BUSINESS_LABELS[rule.to].title}`);
      onDone();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Could not update the order.';
      setError(msg);
      if (err instanceof PayOrderError && err.status === 409) onDone();
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className="mt-3 rounded-xl border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-900/60 p-4 space-y-3" aria-label={rule.label}>
      <p className="text-sm font-semibold text-gray-900 dark:text-white">{rule.label}</p>
      {action === 'verify' && (
        <label className="flex items-start gap-2 text-sm text-gray-800 dark:text-gray-200">
          <input type="checkbox" checked={checked} onChange={(e) => setChecked(e.target.checked)} className="mt-1 h-4 w-4" />
          <span>I checked our bank or wallet and <strong>{amount}</strong> for <strong>{order.reference}</strong> has arrived. A receipt or screenshot alone is not enough.</span>
        </label>
      )}
      {(rule.needsNote || action === 'verify' || action === 'complete') && (
        <div>
          <label htmlFor={`note-${action}`} className="block text-xs font-semibold text-gray-700 dark:text-gray-300 mb-1">
            {rule.needsNote ? 'Note for the customer' : 'Note for the customer (optional)'}
          </label>
          <textarea
            id={`note-${action}`} rows={2} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)}
            placeholder={action === 'reject' ? "e.g. We can't see a transfer from this name yet. Please check the account number." : action === 'cancel' ? 'e.g. Out of stock' : ''}
            className="w-full rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-900 px-3 py-2 text-sm text-gray-900 dark:text-white"
          />
        </div>
      )}
      {error && <p role="alert" className="text-xs text-red-600 dark:text-red-400">{error}</p>}
      <div className="flex gap-2">
        <button type="submit" disabled={busy} className={`inline-flex items-center gap-1.5 min-h-[44px] px-4 rounded-lg text-sm font-semibold text-white disabled:opacity-50 ${action === 'verify' || action === 'complete' || action === 'start' ? 'bg-emerald-600 hover:bg-emerald-700' : 'bg-red-600 hover:bg-red-700'}`}>
          {busy && <Loader2 size={14} className="animate-spin" aria-hidden="true" />} {rule.label}
        </button>
        <button type="button" onClick={onCancel} className="min-h-[44px] px-4 rounded-lg text-sm font-semibold text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-800">Back</button>
      </div>
    </form>
  );
}

/** What happened to one message, in the business's words. "Sent" means the provider took it, not that it arrived. */
function messageState(m: CustomerMessage): string {
  if (m.delivery === 'delivered') return 'Delivered';
  if (m.delivery === 'bounced') return 'Bounced — the address may be wrong';
  if (m.delivery === 'complained') return 'Marked as spam';
  if (m.status === 'sent') return m.channel === 'email' ? 'Sent' : 'Shown in their notifications';
  if (m.status === 'failed') return 'Could not send';
  if (m.status === 'skipped') return 'Not sent';
  return m.attempts > 0 ? 'Retrying' : 'Sending';
}

function messageTone(m: CustomerMessage): string {
  if (m.delivery === 'bounced' || m.delivery === 'complained' || m.status === 'failed') return 'text-red-600 dark:text-red-400';
  if (m.delivery === 'delivered' || m.status === 'sent') return 'text-emerald-700 dark:text-emerald-400';
  return 'text-amber-700 dark:text-amber-400';
}

export default function OrderPanel({ order, access, onClose, onChanged }: Props) {
  const [detail, setDetail] = useState<{ receipts: TeamReceipt[]; events: OrderEvent[]; messages: CustomerMessage[] } | null>(null);
  const [loadError, setLoadError] = useState('');
  const [acting, setActing] = useState<BusinessAction | null>(null);
  const [opening, setOpening] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoadError('');
    try { setDetail(await orderDetail(order.id)); } catch (e) { setLoadError(e instanceof Error ? e.message : 'Could not load.'); }
  }, [order.id]);
  // A new order clears the panel; a status change on the same order (after an
  // action) refetches receipts and history in place, so History stays current.
  const shownId = useRef<string | null>(null);
  useEffect(() => {
    if (shownId.current !== order.id) { shownId.current = order.id; setActing(null); setDetail(null); }
    load();
  }, [load, order.id, order.status]);

  const actions = actionsFor(order.status, { owner: access.owner, roles: access.roles });

  const openReceipt = async (id: string) => {
    // Opened before the await, so pop-up blockers treat it as the click's window.
    const win = window.open('', '_blank');
    setOpening(id);
    try {
      const { links } = await receiptLinks(order.id);
      const url = links.find((l) => l.id === id)?.url;
      if (!url) throw new Error('That receipt could not be opened.');
      if (win) { win.opener = null; win.location.href = url; } else window.location.href = url;
    } catch (e) {
      win?.close();
      toast.error(e instanceof Error ? e.message : 'That receipt could not be opened.');
    } finally {
      setOpening(null);
    }
  };

  return (
    <section aria-labelledby="order-panel-title" className="rounded-2xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 p-5">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 id="order-panel-title" className="font-mono text-sm font-semibold text-gray-500 dark:text-gray-400">{order.reference}</h3>
          <p className="text-2xl font-bold text-gray-900 dark:text-white">{formatMinor(order.amount_minor, order.currency)}</p>
          <div className="mt-1"><StatusPill status={order.status} /></div>
        </div>
        <button onClick={onClose} aria-label="Close order" className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg text-gray-500 hover:bg-gray-100 dark:hover:bg-gray-700"><X size={18} /></button>
      </div>

      {order.status === 'confirmation_submitted' && (
        <p className="mt-3 flex gap-2 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900 p-3 text-sm text-amber-900 dark:text-amber-100">
          <ShieldCheck size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
          The customer says they paid. Screenshots can be edited: look for {formatMinor(order.amount_minor, order.currency)} with {order.reference} in your bank or wallet before you confirm.
        </p>
      )}

      <dl className="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
        <div>
          <dt className="text-xs font-semibold text-gray-500 dark:text-gray-400">Customer</dt>
          <dd className="text-gray-900 dark:text-white">{order.customer_name}</dd>
          {order.customer_email && <dd><a href={`mailto:${order.customer_email}`} className="inline-flex items-center gap-1 text-blue-700 dark:text-blue-300 hover:underline"><Mail size={12} aria-hidden="true" />{order.customer_email}</a></dd>}
          {order.customer_phone && <dd><a href={`tel:${order.customer_phone}`} className="inline-flex items-center gap-1 text-blue-700 dark:text-blue-300 hover:underline"><Phone size={12} aria-hidden="true" />{order.customer_phone}</a></dd>}
        </div>
        <div>
          <dt className="text-xs font-semibold text-gray-500 dark:text-gray-400">Started</dt>
          <dd className="text-gray-900 dark:text-white">{when(order.created_at)}</dd>
          <dd className="text-xs text-gray-500 dark:text-gray-400">{SOURCE_LABELS[order.source]}</dd>
        </div>
        {order.description && (
          <div className="sm:col-span-2">
            <dt className="text-xs font-semibold text-gray-500 dark:text-gray-400">For</dt>
            <dd className="text-gray-900 dark:text-white">{order.description}</dd>
          </div>
        )}
        {order.items?.length > 0 && (
          <div className="sm:col-span-2">
            <dt className="text-xs font-semibold text-gray-500 dark:text-gray-400">Items</dt>
            {order.items.map((i) => (
              <dd key={`${i.type}-${i.id}`} className="flex justify-between text-gray-900 dark:text-white">
                <span>{i.name} × {i.quantity}</span><span>{formatMinor(i.line_minor, order.currency)}</span>
              </dd>
            ))}
          </div>
        )}
        {order.customer_note && (
          <div className="sm:col-span-2">
            <dt className="text-xs font-semibold text-gray-500 dark:text-gray-400">Customer's note</dt>
            <dd className="whitespace-pre-line text-gray-900 dark:text-white">{order.customer_note}</dd>
          </div>
        )}
      </dl>

      <div className="mt-5">
        <h4 className="text-sm font-bold text-gray-900 dark:text-white">Receipts</h4>
        {!detail && !loadError && <Loader2 size={16} className="mt-2 animate-spin text-gray-400" aria-label="Loading receipts" />}
        {loadError && <p role="alert" className="mt-2 text-sm text-red-600">{loadError} <button onClick={load} className="underline">Retry</button></p>}
        {detail && detail.receipts.length === 0 && <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">None sent yet.</p>}
        {detail && detail.receipts.length > 0 && (
          <ul className="mt-1 divide-y divide-gray-100 dark:divide-gray-700">
            {detail.receipts.map((r) => (
              <li key={r.id} className="flex items-center gap-3 py-2 text-sm">
                {r.mime_type === 'application/pdf' ? <FileText size={18} className="shrink-0 text-gray-400" aria-hidden="true" /> : <ImageIcon size={18} className="shrink-0 text-gray-400" aria-hidden="true" />}
                <div className="min-w-0 flex-1">
                  <p className="text-gray-900 dark:text-white">Paid from <strong>{r.payer_name}</strong>{r.amount_minor ? ` · says ${formatMinor(r.amount_minor, order.currency)}` : ''}</p>
                  <p className="text-xs text-gray-500 dark:text-gray-400">Sent {when(r.created_at)}{r.paid_on ? ` · paid ${r.paid_on}` : ''}</p>
                  {r.note && <p className="text-xs text-gray-600 dark:text-gray-300">{r.note}</p>}
                </div>
                <button
                  type="button" onClick={() => openReceipt(r.id)} disabled={opening === r.id}
                  className="inline-flex items-center gap-1 min-h-[44px] px-3 rounded-lg border border-gray-300 dark:border-gray-600 text-xs font-semibold text-gray-800 dark:text-gray-100 hover:bg-gray-50 dark:hover:bg-gray-700 disabled:opacity-50"
                >
                  {opening === r.id ? <Loader2 size={13} className="animate-spin" aria-hidden="true" /> : <ExternalLink size={13} aria-hidden="true" />} View
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      {actions.length > 0 && (
        <div className="mt-5">
          {!acting && (
            <div className="flex flex-wrap gap-2">
              {actions.map((a) => (
                <button
                  key={a} type="button" onClick={() => setActing(a)}
                  className={`min-h-[44px] px-4 rounded-lg text-sm font-semibold ${a === 'verify' || a === 'complete' || a === 'start'
                    ? 'bg-emerald-600 text-white hover:bg-emerald-700'
                    : 'border border-gray-300 dark:border-gray-600 text-gray-800 dark:text-gray-100 hover:bg-gray-50 dark:hover:bg-gray-700'}`}
                >
                  {ACTIONS[a].label}
                </button>
              ))}
            </div>
          )}
          {acting && <ActionDialog order={order} action={acting} onCancel={() => setActing(null)} onDone={() => { setActing(null); onChanged(); }} />}
        </div>
      )}
      {actions.length === 0 && access.admin && !access.owner && access.roles.length === 0 && (
        <p className="mt-4 text-xs text-gray-500 dark:text-gray-400">You are viewing as NowOpen staff. Only the business can confirm or cancel.</p>
      )}

      {detail && detail.events.length > 0 && (
        <div className="mt-5">
          <h4 className="text-sm font-bold text-gray-900 dark:text-white">History</h4>
          <ol className="mt-1 space-y-1.5">
            {detail.events.map((e) => (
              <li key={e.id} className="text-xs text-gray-600 dark:text-gray-300">
                <span className="text-gray-400">{when(e.created_at)}</span> · {BUSINESS_LABELS[e.to_status]?.title ?? e.to_status}
                {e.actor_role ? ` · ${ACTOR_LABELS[e.actor_role] ?? e.actor_role}` : ''}
                {e.note ? <span className="block pl-3 text-gray-500 dark:text-gray-400">“{e.note}”</span> : null}
              </li>
            ))}
          </ol>
        </div>
      )}

      {detail && detail.messages.length > 0 && (
        <div className="mt-5">
          <h4 className="text-sm font-bold text-gray-900 dark:text-white">Messages to the customer</h4>
          <ul className="mt-1 space-y-1.5">
            {detail.messages.map((m) => (
              <li key={m.id} className="text-xs text-gray-600 dark:text-gray-300">
                <span className="text-gray-400">{when(m.sent_at ?? m.created_at)}</span> · {CUSTOMER_MESSAGE_LABELS[m.kind] ?? m.kind}
                {' · '}{m.channel === 'email' ? 'Email' : 'NowOpen notification'}
                {' · '}<span className={messageTone(m)}>{messageState(m)}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
