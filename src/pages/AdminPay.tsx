/**
 * /admin/pay — NowOpen Pay for NowOpen staff (phase F). Admins only.
 *
 *   Overview         who takes payments, orders by status, money confirmed by currency
 *   Needs attention  stale receipts, repeat rejections, bank details changed while
 *                    orders were open, messages that failed or bounced
 *   Businesses       Pay settings per business, account numbers masked
 *   Orders           every order, read-only (only the business can act on one)
 *   Messages         the message log; failed messages can be sent again
 *   Wording          edit each email's subject and opening line
 *
 * Every read is a pay_admin_* database function that checks is_admin() and
 * never returns a full account number. Writes are audited.
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, RefreshCw } from 'lucide-react';
import { applySeo } from '../lib/seo';
import ConfirmDialog from '../components/ConfirmDialog';
import StatusPill from '../components/pay/StatusPill';
import { formatMinor } from '../../supabase/functions/_shared/pay/money';
import { BUSINESS_LABELS } from '../../supabase/functions/_shared/pay/manage';
import { ORDER_STATUSES } from '../../supabase/functions/_shared/pay/orderStatus';
import {
  CUSTOMER_MESSAGE_LABELS, DEFAULT_EMAIL_COPY, EDITABLE_EMAILS, fillCopy, unknownPlaceholders, type MessageFacts, type PayMessageKind,
} from '../../supabase/functions/_shared/pay/messages';
import {
  listTemplates, payAttention, payBusinesses, payMessages, payOrders, paySummary, requeueMessage, resetTemplate, saveTemplate,
  type AdminBusiness, type AdminMessage, type AdminOrder, type AttentionItem, type MessageTemplate, type PaySummary,
} from '../lib/pay/payAdmin';

type Tab = 'overview' | 'attention' | 'businesses' | 'orders' | 'messages' | 'wording';
const TABS: Array<[Tab, string]> = [
  ['overview', 'Overview'], ['attention', 'Needs attention'], ['businesses', 'Businesses'],
  ['orders', 'Orders'], ['messages', 'Messages'], ['wording', 'Email wording'],
];

const btn = 'min-h-[40px] rounded-md bg-gray-900 px-3 text-sm font-medium text-white disabled:opacity-50 dark:bg-white dark:text-gray-900';
const btnGhost = 'min-h-[40px] rounded-md border border-gray-300 px-3 text-sm font-medium dark:border-gray-600 dark:text-gray-200';
const input = 'min-h-[40px] rounded-md border border-gray-300 bg-white px-2 text-sm dark:border-gray-600 dark:bg-gray-800 dark:text-gray-100';
const when = (iso: string | null) => (iso ? new Date(iso).toLocaleString() : '—');

interface Pending { title: string; message: string; tone?: 'primary' | 'danger'; label: string; run: () => Promise<unknown> }

function Card({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="rounded-xl border border-gray-200 bg-white p-4 dark:border-gray-700 dark:bg-gray-900">
      <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-gray-500">{title}</h2>
      {children}
    </section>
  );
}

/** Load once (and again on `nonce`); failures show, never an empty list that looks like "none". */
function useLoad<T>(load: () => Promise<T>, nonce: number) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    setError(null);
    load().then((d) => { if (live) setData(d); }).catch((e) => { if (live) setError(e instanceof Error ? e.message : String(e)); });
    return () => { live = false; };
  }, [load, nonce]);
  return { data, error };
}

function Problem({ error }: { error: string | null }) {
  return error ? <p role="alert" className="rounded-md bg-red-50 p-3 text-sm text-red-800">{error}</p> : null;
}

export default function AdminPay() {
  const [tab, setTab] = useState<Tab>('overview');
  const [nonce, setNonce] = useState(0);
  const [pending, setPending] = useState<Pending | null>(null);
  const [busy, setBusy] = useState(false);
  const [flash, setFlash] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => applySeo({ title: 'NowOpen Pay — Admin', description: 'NowOpen Pay operations.', path: '/admin/pay', robots: 'noindex, nofollow' }), []);

  const run = async () => {
    if (!pending) return;
    setBusy(true);
    try {
      await pending.run();
      setFlash({ ok: true, text: `${pending.title}: done.` });
      setNonce((x) => x + 1);
    } catch (e) {
      setFlash({ ok: false, text: e instanceof Error ? e.message : String(e) });
    } finally {
      setBusy(false);
      setPending(null);
    }
  };

  return (
    <main className="mx-auto max-w-6xl px-4 py-8">
      <Link to="/admin" className="inline-flex items-center gap-1 text-sm text-gray-500 hover:text-gray-800 dark:hover:text-gray-200">
        <ArrowLeft size={14} /> Admin
      </Link>
      <div className="mt-2 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-gray-900 dark:text-gray-100">NowOpen Pay</h1>
          <p className="mt-1 max-w-2xl text-sm text-gray-500">
            Customers pay businesses directly; NowOpen never holds the money. Only a business can confirm, reject or cancel its orders.
            Account numbers are always masked here.
          </p>
        </div>
        <button type="button" className={btnGhost} onClick={() => setNonce((x) => x + 1)}>
          <span className="inline-flex items-center gap-1"><RefreshCw size={14} /> Refresh</span>
        </button>
      </div>

      <nav className="mt-5 flex flex-wrap gap-2" aria-label="Pay sections">
        {TABS.map(([k, label]) => (
          <button key={k} type="button" onClick={() => setTab(k)} aria-pressed={tab === k}
            className={`min-h-[40px] rounded-full px-3 text-sm ${tab === k ? 'bg-gray-900 text-white dark:bg-white dark:text-gray-900' : 'bg-gray-100 text-gray-700 dark:bg-gray-800 dark:text-gray-300'}`}>
            {label}
          </button>
        ))}
      </nav>

      {flash && (
        <p role="status" className={`mt-4 rounded-md p-3 text-sm ${flash.ok ? 'bg-emerald-50 text-emerald-800' : 'bg-red-50 text-red-800'}`}>{flash.text}</p>
      )}

      <div className="mt-5 space-y-5">
        {tab === 'overview' && <OverviewTab nonce={nonce} />}
        {tab === 'attention' && <AttentionTab nonce={nonce} confirm={setPending} />}
        {tab === 'businesses' && <BusinessesTab nonce={nonce} />}
        {tab === 'orders' && <OrdersTab nonce={nonce} />}
        {tab === 'messages' && <MessagesTab nonce={nonce} confirm={setPending} />}
        {tab === 'wording' && <WordingTab nonce={nonce} confirm={setPending} onSaved={(t) => { setFlash({ ok: true, text: t }); setNonce((x) => x + 1); }} />}
      </div>

      <ConfirmDialog
        open={pending !== null}
        title={pending?.title ?? ''}
        message={pending?.message ?? ''}
        confirmLabel={pending?.label ?? 'Confirm'}
        tone={pending?.tone ?? 'primary'}
        busy={busy}
        onConfirm={run}
        onCancel={() => setPending(null)}
      />
    </main>
  );
}

// ── Overview ────────────────────────────────────────────────────────────

function OverviewTab({ nonce }: { nonce: number }) {
  const { data, error } = useLoad<PaySummary>(paySummary, nonce);
  if (error) return <Problem error={error} />;
  if (!data) return <p className="text-sm text-gray-500">Loading…</p>;
  const total = Object.values(data.orders_by_status).reduce((a, b) => a + (b ?? 0), 0);
  return (
    <>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {[
          ['Businesses taking payments', data.businesses_on],
          ['Orders, all time', total],
          ['Orders, last 30 days', data.orders_30d],
          ['Messages not delivered', (data.messages.failed ?? 0) + (data.messages.bounced ?? 0) + (data.messages.complained ?? 0)],
        ].map(([k, v]) => (
          <div key={k as string} className="rounded-xl border border-gray-200 bg-white p-4 dark:border-gray-700 dark:bg-gray-900">
            <p className="text-xs text-gray-500">{k}</p>
            <p className="mt-1 text-2xl font-bold text-gray-900 dark:text-gray-100">{v as number}</p>
          </div>
        ))}
      </div>
      <Card title="Orders by status">
        {total === 0 ? <p className="text-sm text-gray-500">No orders yet.</p> : (
          <ul className="grid grid-cols-1 gap-1 text-sm sm:grid-cols-2">
            {ORDER_STATUSES.filter((s) => data.orders_by_status[s]).map((s) => (
              <li key={s} className="flex justify-between border-b border-gray-50 py-1 dark:border-gray-800">
                <span className="text-gray-600 dark:text-gray-300">{BUSINESS_LABELS[s].title}</span>
                <span className="font-semibold text-gray-900 dark:text-gray-100">{data.orders_by_status[s]}</span>
              </li>
            ))}
          </ul>
        )}
      </Card>
      <Card title="Confirmed by the business, by currency">
        <p className="mb-2 text-xs text-gray-500">Orders the business confirmed it received. NowOpen did not handle this money.</p>
        {data.paid_by_currency.length === 0 ? <p className="text-sm text-gray-500">None yet.</p> : (
          <table className="w-full text-sm">
            <thead><tr className="text-left text-xs text-gray-500"><th className="py-1">Currency</th><th>Orders</th><th>Amount</th><th>Last 30 days</th></tr></thead>
            <tbody>
              {data.paid_by_currency.map((c) => (
                <tr key={c.currency} className="border-t border-gray-100 dark:border-gray-800">
                  <td className="py-1">{c.currency}</td><td>{c.orders}</td><td>{formatMinor(c.amount_minor, c.currency)}</td>
                  <td>{c.orders_30d} · {formatMinor(c.amount_minor_30d, c.currency)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>
      <Card title="Payment methods by country">
        {data.methods_by_country.length === 0 ? <p className="text-sm text-gray-500">No business has switched a method on.</p> : (
          <table className="w-full text-sm">
            <thead><tr className="text-left text-xs text-gray-500"><th className="py-1">Country</th><th>Currency</th><th>Type</th><th>Businesses</th></tr></thead>
            <tbody>
              {data.methods_by_country.map((m) => (
                <tr key={`${m.country}-${m.currency}-${m.kind}`} className="border-t border-gray-100 dark:border-gray-800">
                  <td className="py-1">{m.country}</td><td>{m.currency}</td><td>{KIND_LABELS[m.kind] ?? m.kind}</td><td>{m.businesses}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>
    </>
  );
}

const KIND_LABELS: Record<string, string> = {
  bank_transfer: 'Bank transfer', mobile_money: 'Mobile money', pay_on_delivery: 'Pay on delivery', external_link: 'Payment link',
};

// ── Needs attention ─────────────────────────────────────────────────────

const ATTENTION_TEXT: Record<AttentionItem['kind'], (i: AttentionItem) => string> = {
  stale_receipt: () => 'A customer sent a receipt over 48 hours ago and the business has not checked it.',
  repeat_rejection: (i) => `The business has said "payment not found" ${String(i.detail.rejections ?? 2)} times on this order.`,
  details_changed_open_orders: (i) =>
    `Payment details changed in the last 7 days while ${String(i.detail.open_orders ?? 'some')} order(s) were open. Check the change was the owner's.`,
  message_failed: (i) => `A ${i.detail.audience === 'business' ? 'team' : 'customer'} message could not be sent: ${String(i.detail.error ?? 'unknown error')}`,
  message_bounced: (i) => `A ${i.detail.audience === 'business' ? 'team' : 'customer'} email bounced: ${String(i.detail.error ?? 'no reason given')}`,
};

function AttentionTab({ nonce, confirm }: { nonce: number; confirm: (p: Pending) => void }) {
  const { data, error } = useLoad<AttentionItem[]>(payAttention, nonce);
  if (error) return <Problem error={error} />;
  if (!data) return <p className="text-sm text-gray-500">Loading…</p>;
  if (data.length === 0) return <Card title="Needs attention"><p className="text-sm text-gray-500">Nothing needs attention.</p></Card>;
  return (
    <Card title={`Needs attention (${data.length})`}>
      <ul className="divide-y divide-gray-100 dark:divide-gray-800">
        {data.map((i, idx) => (
          <li key={`${i.kind}-${i.order_id ?? i.business_id}-${idx}`} className="flex flex-wrap items-start justify-between gap-3 py-3 text-sm">
            <div className="min-w-0">
              <p className="font-medium text-gray-900 dark:text-gray-100">
                {i.business_name}{i.reference ? <span className="ml-2 font-mono text-xs text-gray-500">{i.reference}</span> : null}
              </p>
              <p className="text-gray-600 dark:text-gray-300">{ATTENTION_TEXT[i.kind](i)}</p>
              <p className="text-xs text-gray-400">Since {when(i.since)}</p>
            </div>
            {i.kind === 'message_failed' && typeof i.detail.notification_id === 'string' && (
              <button type="button" className={btnGhost} onClick={() => confirm({
                title: 'Send again', label: 'Send again',
                message: 'Put this message back in the queue? It goes out within two minutes.',
                run: () => requeueMessage(i.detail.notification_id as string),
              })}>Send again</button>
            )}
          </li>
        ))}
      </ul>
    </Card>
  );
}

// ── Businesses ──────────────────────────────────────────────────────────

function BusinessesTab({ nonce }: { nonce: number }) {
  const { data, error } = useLoad<AdminBusiness[]>(payBusinesses, nonce);
  if (error) return <Problem error={error} />;
  if (!data) return <p className="text-sm text-gray-500">Loading…</p>;
  if (data.length === 0) return <Card title="Businesses"><p className="text-sm text-gray-500">No business has set up Pay.</p></Card>;
  return (
    <Card title={`Businesses with Pay (${data.length})`}>
      <ul className="divide-y divide-gray-100 dark:divide-gray-800">
        {data.map((b) => (
          <li key={b.id} className="py-3 text-sm">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <p className="font-medium text-gray-900 dark:text-gray-100">
                {b.username ? <Link to={`/${b.username}`} className="hover:underline">{b.name}</Link> : b.name}
              </p>
              <p className="text-xs text-gray-500">
                {b.orders} orders · {b.open_orders} open · {b.paid_orders} confirmed · last {when(b.last_order_at)}
              </p>
            </div>
            <ul className="mt-1 space-y-0.5">
              {(b.methods ?? []).map((m) => (
                <li key={m.id} className="text-xs text-gray-600 dark:text-gray-300">
                  {KIND_LABELS[m.kind] ?? m.kind} · {m.provider ?? m.label ?? '—'} {m.account ?? ''} · {m.currency} · {m.country}
                  {' · '}{m.enabled ? 'on' : <span className="text-gray-400">off</span>}
                  {' · details changed '}{when(m.details_changed_at)}
                </li>
              ))}
            </ul>
          </li>
        ))}
      </ul>
    </Card>
  );
}

// ── Orders ──────────────────────────────────────────────────────────────

function OrdersTab({ nonce }: { nonce: number }) {
  const [status, setStatus] = useState('');
  const [currency, setCurrency] = useState('');
  const [search, setSearch] = useState('');
  const [applied, setApplied] = useState({ status: '', currency: '', search: '', offset: 0 });
  const load = useCallback(() => payOrders(applied), [applied]);
  const { data, error } = useLoad<{ total: number; rows: AdminOrder[] }>(load, nonce);
  return (
    <Card title="Orders">
      <form className="mb-3 flex flex-wrap gap-2" onSubmit={(e) => { e.preventDefault(); setApplied({ status, currency, search, offset: 0 }); }}>
        <label className="sr-only" htmlFor="pay-admin-status">Status</label>
        <select id="pay-admin-status" className={input} value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="">Any status</option>
          {ORDER_STATUSES.map((s) => <option key={s} value={s}>{BUSINESS_LABELS[s].title}</option>)}
        </select>
        <label className="sr-only" htmlFor="pay-admin-currency">Currency</label>
        <input id="pay-admin-currency" className={`${input} w-24`} placeholder="Currency" maxLength={3}
          value={currency} onChange={(e) => setCurrency(e.target.value.toUpperCase())} />
        <label className="sr-only" htmlFor="pay-admin-search">Order number or business</label>
        <input id="pay-admin-search" className={`${input} flex-1`} placeholder="Order number or business" value={search} onChange={(e) => setSearch(e.target.value)} />
        <button type="submit" className={btn}>Show</button>
      </form>
      <Problem error={error} />
      {!data && !error && <p className="text-sm text-gray-500">Loading…</p>}
      {data && (data.rows.length === 0 ? <p className="text-sm text-gray-500">No orders match.</p> : (
        <>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead><tr className="text-left text-xs text-gray-500"><th className="py-1">Order</th><th>Business</th><th>Customer</th><th>Amount</th><th>Status</th><th>Receipts</th><th>Started</th></tr></thead>
              <tbody>
                {data.rows.map((o) => (
                  <tr key={o.id} className="border-t border-gray-100 align-top dark:border-gray-800">
                    <td className="py-1.5 font-mono text-xs">{o.reference}</td>
                    <td>{o.business_name}</td>
                    <td>{o.customer_name ?? '—'}<span className="block text-xs text-gray-400">{o.customer_email ?? ''}</span></td>
                    <td>{formatMinor(o.amount_minor, o.currency)}</td>
                    <td><StatusPill status={o.status} /></td>
                    <td>{o.receipts}</td>
                    <td className="text-xs text-gray-500">{when(o.created_at)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="mt-3 flex items-center justify-between text-xs text-gray-500">
            <span>{applied.offset + 1}–{applied.offset + data.rows.length} of {data.total}</span>
            <span className="flex gap-2">
              <button type="button" className={btnGhost} disabled={applied.offset === 0}
                onClick={() => setApplied((a) => ({ ...a, offset: Math.max(0, a.offset - 50) }))}>Newer</button>
              <button type="button" className={btnGhost} disabled={applied.offset + data.rows.length >= data.total}
                onClick={() => setApplied((a) => ({ ...a, offset: a.offset + 50 }))}>Older</button>
            </span>
          </div>
        </>
      ))}
    </Card>
  );
}

// ── Messages ────────────────────────────────────────────────────────────

function messageState(m: AdminMessage): string {
  if (m.delivery) return { delivered: 'Delivered', bounced: 'Bounced', complained: 'Marked as spam' }[m.delivery];
  return { queued: m.attempts > 0 ? 'Retrying' : 'Waiting', sending: 'Sending', sent: 'Sent', failed: 'Could not send', skipped: 'Not sent' }[m.status];
}

function MessagesTab({ nonce, confirm }: { nonce: number; confirm: (p: Pending) => void }) {
  const [filter, setFilter] = useState<'problems' | 'waiting' | 'all'>('problems');
  const load = useCallback(() => payMessages(filter), [filter]);
  const { data, error } = useLoad<AdminMessage[]>(load, nonce);
  return (
    <Card title="Messages">
      <div className="mb-3 flex flex-wrap gap-2" role="group" aria-label="Which messages">
        {([['problems', 'Not delivered'], ['waiting', 'Waiting to send'], ['all', 'Latest 100']] as const).map(([k, label]) => (
          <button key={k} type="button" aria-pressed={filter === k} onClick={() => setFilter(k)}
            className={`min-h-[36px] rounded-full px-3 text-xs ${filter === k ? 'bg-gray-900 text-white dark:bg-white dark:text-gray-900' : 'bg-gray-100 text-gray-700 dark:bg-gray-800 dark:text-gray-300'}`}>
            {label}
          </button>
        ))}
      </div>
      <p className="mb-2 text-xs text-gray-500">"Sent" means the provider accepted it. For email, "Delivered" and "Bounced" need the Resend webhook connected; WhatsApp reports them already ("Bounced" there means WhatsApp did not deliver).</p>
      <Problem error={error} />
      {!data && !error && <p className="text-sm text-gray-500">Loading…</p>}
      {data && (data.length === 0 ? <p className="text-sm text-gray-500">{filter === 'problems' ? 'Every message went out.' : 'None.'}</p> : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead><tr className="text-left text-xs text-gray-500"><th className="py-1">When</th><th>Order</th><th>Message</th><th>To</th><th>State</th><th /></tr></thead>
            <tbody>
              {data.map((m) => (
                <tr key={m.id} className="border-t border-gray-100 align-top dark:border-gray-800">
                  <td className="py-1.5 text-xs text-gray-500">{when(m.sent_at ?? m.created_at)}</td>
                  <td><span className="font-mono text-xs">{m.reference}</span><span className="block text-xs text-gray-400">{m.business_name}</span></td>
                  <td>{CUSTOMER_MESSAGE_LABELS[m.kind] ?? m.kind}<span className="block text-xs text-gray-400">{m.audience === 'business' ? 'Team' : 'Customer'} · {{ email: 'Email', in_app: 'In-app', whatsapp: 'WhatsApp' }[m.channel]}</span></td>
                  <td className="text-xs">{m.recipient ?? '—'}</td>
                  <td>{messageState(m)}{m.error ? <span className="block max-w-xs truncate text-xs text-red-600" title={m.error}>{m.error}</span> : null}</td>
                  <td>
                    {m.status === 'failed' && (
                      <button type="button" className={btnGhost} onClick={() => confirm({
                        title: 'Send again', label: 'Send again',
                        message: 'Put this message back in the queue? It goes out within two minutes.',
                        run: () => requeueMessage(m.id),
                      })}>Send again</button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ))}
    </Card>
  );
}

// ── Email wording ───────────────────────────────────────────────────────

const SAMPLE: MessageFacts = {
  reference: 'NOP-7K2QX-M4PZR', amount: '₦45,000.00', businessName: 'Ada Stores', customerName: 'Tunde Bello',
  description: 'Logo design deposit', note: null, orderUrl: '', teamUrl: '', teamPath: '', orderPath: '',
};

function emailName(key: string): string {
  const [audience, kind] = key.split(':');
  return `${audience === 'business' ? 'To the business' : 'To the customer'} · ${CUSTOMER_MESSAGE_LABELS[kind as PayMessageKind] ?? kind}`;
}

function WordingTab({ nonce, confirm, onSaved }: { nonce: number; confirm: (p: Pending) => void; onSaved: (text: string) => void }) {
  const { data, error } = useLoad<MessageTemplate[]>(listTemplates, nonce);
  const byKey = useMemo(() => new Map((data ?? []).map((t) => [`${t.audience}:${t.kind}`, t])), [data]);
  if (error) return <Problem error={error} />;
  if (!data) return <p className="text-sm text-gray-500">Loading…</p>;
  return (
    <>
      <Card title="Email wording">
        <p className="text-sm text-gray-600 dark:text-gray-300">
          Edit the subject and opening line of each email. You can use {'{business}'}, {'{reference}'}, {'{amount}'} and {'{customer}'}.
          The order details, links and safety warnings (such as "a receipt is not proof the money arrived") are always added and can't be removed.
          Each change is recorded in the audit log and applies to the next email sent.
        </p>
      </Card>
      {EDITABLE_EMAILS.map((key) => (
        <TemplateEditor key={`${key}-${nonce}`} emailKey={key} saved={byKey.get(key) ?? null} confirm={confirm} onSaved={onSaved} />
      ))}
    </>
  );
}

function TemplateEditor({ emailKey, saved, confirm, onSaved }: {
  emailKey: string; saved: MessageTemplate | null; confirm: (p: Pending) => void; onSaved: (text: string) => void;
}) {
  const [audience, kind] = emailKey.split(':');
  const def = DEFAULT_EMAIL_COPY[emailKey];
  const [subject, setSubject] = useState(saved?.subject ?? '');
  const [intro, setIntro] = useState(saved?.intro ?? '');
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const unknown = [...unknownPlaceholders(subject), ...unknownPlaceholders(intro)];
  const dirty = subject !== (saved?.subject ?? '') || intro !== (saved?.intro ?? '');
  const id = emailKey.replace(':', '-');

  const save = async () => {
    setProblem(null);
    if (unknown.length) { setProblem(`Unknown placeholder: ${unknown.join(', ')}`); return; }
    if ((subject && subject.trim().length < 3) || (intro && intro.trim().length < 3)) { setProblem('Too short. Leave a box empty to use the default.'); return; }
    setSaving(true);
    try {
      await saveTemplate({ audience, kind, subject, intro, enabled: true });
      onSaved(`Saved: ${emailName(emailKey)}`);
    } catch (e) {
      setProblem(e instanceof Error ? e.message : String(e));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card title={emailName(emailKey)}>
      <div className="grid gap-3">
        <div>
          <label htmlFor={`${id}-subject`} className="text-xs font-medium text-gray-600 dark:text-gray-300">Subject</label>
          <input id={`${id}-subject`} className={`${input} mt-1 w-full`} maxLength={200} value={subject}
            placeholder={def.subject} onChange={(e) => setSubject(e.target.value)} />
        </div>
        <div>
          <label htmlFor={`${id}-intro`} className="text-xs font-medium text-gray-600 dark:text-gray-300">Opening line</label>
          <textarea id={`${id}-intro`} className={`${input} mt-1 w-full py-2`} rows={2} maxLength={600} value={intro}
            placeholder={def.intro} onChange={(e) => setIntro(e.target.value)} />
        </div>
        <p className="rounded-md bg-gray-50 p-2 text-xs text-gray-600 dark:bg-gray-800 dark:text-gray-300">
          <span className="font-semibold">Example:</span> {fillCopy(subject.trim() || def.subject, SAMPLE)}
          <span className="block">{fillCopy(intro.trim() || def.intro, SAMPLE)}</span>
        </p>
        {(problem || unknown.length > 0) && (
          <p role="alert" className="text-xs text-red-700">{problem ?? `Unknown placeholder: ${unknown.join(', ')}`}</p>
        )}
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" className={btn} disabled={!dirty || saving || unknown.length > 0} onClick={save}>
            {saving ? 'Saving…' : 'Save'}
          </button>
          {saved && (
            <button type="button" className={btnGhost} onClick={() => confirm({
              title: 'Use the default wording', label: 'Use default', tone: 'danger',
              message: `Go back to NowOpen's default subject and opening line for "${emailName(emailKey)}"?`,
              run: () => resetTemplate(audience, kind),
            })}>Use default</button>
          )}
          <span className="text-xs text-gray-400">{saved ? `Edited ${when(saved.updated_at)}` : 'Using the default'}</span>
        </div>
      </div>
    </Card>
  );
}
