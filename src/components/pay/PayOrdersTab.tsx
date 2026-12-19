import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Loader2, Plus, RefreshCw, Search, Wallet } from 'lucide-react';
import {
  countNeedsAction, findOrderByReference, listOrders, orderAccess,
  type OrderAccess, type OrderFilter, type TeamOrder,
} from '../../lib/pay/payManage';
import { payCurrencies } from '../../lib/pay/payOrders';
import { formatMinor } from '../../../supabase/functions/_shared/pay/money';
import { normalisePayReference, PAY_REFERENCE_PATTERN } from '../../../supabase/functions/_shared/pay/reference';
import OrderPanel from './OrderPanel';
import PaymentRequestModal from './PaymentRequestModal';
import StatusPill from './StatusPill';

const FILTERS: { id: OrderFilter; label: string }[] = [
  { id: 'needs_action', label: 'Needs checking' },
  { id: 'open', label: 'Waiting for payment' },
  { id: 'paid', label: 'Paid' },
  { id: 'closed', label: 'Closed' },
  { id: 'all', label: 'All' },
];

interface Props {
  businesses: { id: string; name: string }[];
  initialBusinessId?: string | null;
  initialReference?: string | null;
}

/**
 * NowOpen Pay for the business: every order customers started, with the
 * receipts they sent, and the buttons to confirm, reject, cancel and fulfil.
 * Opened from the dashboard's Orders tab, and straight onto one order from
 * the new-order and receipt notifications (?tab=orders&business=…&order=…).
 */
export default function PayOrdersTab({ businesses, initialBusinessId, initialReference }: Props) {
  const [businessId, setBusinessId] = useState<string>(
    (initialBusinessId && businesses.some((b) => b.id === initialBusinessId) ? initialBusinessId : businesses[0]?.id) ?? '',
  );
  const business = businesses.find((b) => b.id === businessId);
  const [filter, setFilter] = useState<OrderFilter>(initialReference ? 'all' : 'needs_action');
  const [search, setSearch] = useState('');
  const [orders, setOrders] = useState<TeamOrder[] | null>(null);
  const [error, setError] = useState('');
  const [needs, setNeeds] = useState(0);
  const [access, setAccess] = useState<OrderAccess | null>(null);
  const [accessError, setAccessError] = useState('');
  const [currencies, setCurrencies] = useState<string[]>([]);
  const [selected, setSelected] = useState<TeamOrder | null>(null);
  const [requesting, setRequesting] = useState(false);
  const [pendingRef, setPendingRef] = useState(initialReference ?? null);

  useEffect(() => {
    if (!businessId) return;
    let live = true;
    setAccess(null); setAccessError(''); setSelected(null);
    orderAccess(businessId).then(
      (a) => { if (live) setAccess(a); },
      (e) => { if (live) setAccessError(e instanceof Error ? e.message : 'Could not check your access.'); },
    );
    payCurrencies(businessId).then((c) => { if (live) setCurrencies(c); });
    return () => { live = false; };
  }, [businessId]);

  const load = useCallback(async () => {
    if (!businessId) return;
    setError('');
    try {
      const [rows, n] = await Promise.all([listOrders(businessId, filter, search), countNeedsAction(businessId)]);
      setOrders(rows);
      setNeeds(n);
      setSelected((s) => (s ? rows.find((r) => r.id === s.id) ?? s : s));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load orders.');
    }
  }, [businessId, filter, search]);

  useEffect(() => { setOrders(null); load(); }, [load]);

  // A notification link names one order: open it once, whatever the filter.
  useEffect(() => {
    if (!pendingRef || !businessId) return;
    const ref = normalisePayReference(pendingRef);
    setPendingRef(null);
    if (!PAY_REFERENCE_PATTERN.test(ref)) return;
    findOrderByReference(businessId, ref).then((o) => { if (o) setSelected(o); });
  }, [pendingRef, businessId]);

  const refreshSelected = async () => {
    await load();
    if (selected) {
      const fresh = await findOrderByReference(businessId, selected.reference);
      if (fresh) setSelected(fresh);
    }
  };

  if (businesses.length === 0) {
    return <p className="text-sm text-gray-500 dark:text-gray-400">Orders appear here once you own or manage a business on NowOpen.</p>;
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Wallet size={18} className="text-blue-600 dark:text-blue-400" aria-hidden="true" />
          <h2 className="text-lg font-bold text-gray-900 dark:text-white">Orders &amp; payments</h2>
        </div>
        <div className="flex items-center gap-2">
          {businesses.length > 1 && (
            <>
              <label htmlFor="po-biz" className="sr-only">Business</label>
              <select id="po-biz" value={businessId} onChange={(e) => setBusinessId(e.target.value)}
                className="min-h-[44px] rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-900 px-3 text-sm text-gray-900 dark:text-white">
                {businesses.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
              </select>
            </>
          )}
          {access?.can_request && currencies.length > 0 && (
            <button onClick={() => setRequesting(true)} className="inline-flex items-center gap-1.5 min-h-[44px] px-4 rounded-lg bg-blue-600 text-white text-sm font-semibold hover:bg-blue-700">
              <Plus size={16} aria-hidden="true" /> Payment request
            </button>
          )}
        </div>
      </div>

      {accessError && <p role="alert" className="rounded-lg bg-red-50 dark:bg-red-950/40 p-3 text-sm text-red-800 dark:text-red-200">{accessError}</p>}

      {access && currencies.length === 0 && (access.owner || access.roles.length > 0) && (
        <p className="rounded-xl border border-amber-200 dark:border-amber-900 bg-amber-50 dark:bg-amber-950/40 p-3 text-sm text-amber-900 dark:text-amber-100">
          {business?.name} has no payment method switched on, so customers can't pay it on NowOpen yet.{' '}
          {access.owner && <Link to={`/dashboard?tab=businesses&open=payments&business=${businessId}`} className="font-semibold underline">Add payment details</Link>}
        </p>
      )}

      <div className="flex flex-wrap items-center gap-2">
        {FILTERS.map((f) => (
          <button key={f.id} onClick={() => setFilter(f.id)} aria-pressed={filter === f.id}
            className={`min-h-[40px] px-3 rounded-full text-sm font-medium border ${filter === f.id
              ? 'bg-gray-900 text-white border-gray-900 dark:bg-white dark:text-gray-900 dark:border-white'
              : 'border-gray-300 dark:border-gray-600 text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-800'}`}>
            {f.label}{f.id === 'needs_action' && needs > 0 ? ` (${needs})` : ''}
          </button>
        ))}
        <form onSubmit={(e) => { e.preventDefault(); load(); }} className="ml-auto flex items-center gap-1">
          <label htmlFor="po-search" className="sr-only">Search by order number</label>
          <input id="po-search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="NOP-…"
            className="w-32 min-h-[40px] rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-900 px-3 font-mono text-sm text-gray-900 dark:text-white" />
          <button type="submit" aria-label="Search" className="inline-flex min-h-[40px] min-w-[40px] items-center justify-center rounded-lg text-gray-600 hover:bg-gray-100 dark:hover:bg-gray-800"><Search size={16} /></button>
          <button type="button" onClick={load} aria-label="Refresh" className="inline-flex min-h-[40px] min-w-[40px] items-center justify-center rounded-lg text-gray-600 hover:bg-gray-100 dark:hover:bg-gray-800"><RefreshCw size={16} /></button>
        </form>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)] gap-4 items-start">
        <div className={selected ? 'hidden lg:block' : ''}>
          {error && <p role="alert" className="text-sm text-red-600">{error} <button onClick={load} className="underline">Retry</button></p>}
          {!orders && !error && <Loader2 className="animate-spin text-gray-400" aria-label="Loading orders" />}
          {orders && orders.length === 0 && (
            <p className="rounded-xl border border-dashed border-gray-300 dark:border-gray-600 p-6 text-center text-sm text-gray-500 dark:text-gray-400">
              {filter === 'needs_action' ? 'Nothing to check. Receipts customers send will appear here.' : 'No orders here yet.'}
            </p>
          )}
          {orders && orders.length > 0 && (
            <ul className="divide-y divide-gray-100 dark:divide-gray-700 rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800">
              {orders.map((o) => (
                <li key={o.id}>
                  <button onClick={() => setSelected(o)} aria-current={selected?.id === o.id ? 'true' : undefined}
                    className={`flex w-full items-center gap-3 p-3 text-left hover:bg-gray-50 dark:hover:bg-gray-700/50 ${selected?.id === o.id ? 'bg-blue-50 dark:bg-blue-950/30' : ''}`}>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold text-gray-900 dark:text-white">{o.customer_name}</p>
                      <p className="font-mono text-xs text-gray-500 dark:text-gray-400">{o.reference} · {new Date(o.created_at).toLocaleDateString(undefined, { dateStyle: 'medium' })}</p>
                    </div>
                    <div className="text-right">
                      <p className="text-sm font-bold text-gray-900 dark:text-white">{formatMinor(o.amount_minor, o.currency)}</p>
                      <StatusPill status={o.status} />
                    </div>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
        {selected && access && (
          <OrderPanel order={selected} access={access} onClose={() => setSelected(null)} onChanged={refreshSelected} />
        )}
      </div>

      {requesting && business && (
        <PaymentRequestModal
          businessId={businessId}
          businessName={business.name}
          currencies={currencies}
          onClose={() => setRequesting(false)}
          onCreated={() => { setFilter('open'); load(); }}
        />
      )}
    </div>
  );
}
