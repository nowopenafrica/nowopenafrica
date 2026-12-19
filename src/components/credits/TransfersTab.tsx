/**
 * /admin/credits → Bank transfers.
 *
 *   1. NowOpen's receiving accounts: an admin types them in (OPay, Moniepoint
 *      for naira; Grey for dollars). Buyers see them only inside a top-up they
 *      started. Every change is audited with the last four digits only.
 *   2. Transfers to check: buyers who said they've sent money. Check the bank
 *      app, then confirm with the amount that actually arrived (it must equal
 *      the price) or reject with a reason the buyer will see.
 */
import { useCallback, useEffect, useState } from 'react';
import { formatMinor } from '../../lib/create/money';
import { formatLocalDate } from '../../lib/dates';
import { formatNoc } from '../../lib/credits/noc';
import {
  parseMajorToMinor, transferAdmin, TRANSFER_STATUS_LABEL,
  type AccountInput, type AdminTransfer, type ReceivingAccount,
} from '../../lib/credits/bankTransfer';

interface Pending { title: string; message: string; tone?: 'primary' | 'danger'; run: () => Promise<unknown> }

const input = 'w-full rounded-md border border-gray-300 bg-white px-2 py-1.5 text-sm dark:border-gray-600 dark:bg-gray-800';
const btn = 'rounded-md bg-gray-900 px-3 py-1.5 text-sm font-medium text-white disabled:opacity-50 dark:bg-white dark:text-gray-900';
const btnGhost = 'rounded-md border border-gray-300 px-3 py-1.5 text-sm font-medium dark:border-gray-600';

type Acc = ReceivingAccount & { enabled: boolean; sortOrder: number };

const EMPTY: AccountInput = { provider: '', currency: 'NGN', accountName: '', accountNumber: '', enabled: true, sortOrder: 100 };

function Section({ title, hint, children }: { title: string; hint?: string; children: React.ReactNode }) {
  return (
    <section className="rounded-xl border border-gray-200 bg-white p-4 dark:border-gray-700 dark:bg-gray-900">
      <h2 className="text-sm font-semibold uppercase tracking-wide text-gray-500">{title}</h2>
      {hint && <p className="mt-1 text-sm text-gray-500">{hint}</p>}
      <div className="mt-3">{children}</div>
    </section>
  );
}

function AccountForm({ initial, onDone, confirm }: { initial: AccountInput; onDone: () => void; confirm: (p: Pending) => void }) {
  const [f, setF] = useState<AccountInput>(initial);
  const set = (k: keyof AccountInput) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) =>
    setF((x) => ({ ...x, [k]: e.target.value }));
  const usd = f.currency === 'USD';
  const ok = f.provider.trim().length >= 2 && f.accountName.trim().length >= 2 && /^[A-Za-z0-9 -]{4,40}$/.test(f.accountNumber.trim());
  const field = (k: keyof AccountInput, label: string, placeholder = '') => (
    <label className="block text-sm">
      <span className="text-gray-600 dark:text-gray-300">{label}</span>
      <input className={`${input} mt-1`} value={String(f[k] ?? '')} onChange={set(k)} placeholder={placeholder} autoComplete="off" />
    </label>
  );
  return (
    <div className="grid gap-3 rounded-lg border border-gray-200 p-3 sm:grid-cols-2 dark:border-gray-700">
      {field('provider', 'Bank or app', 'OPay, Moniepoint, Grey')}
      <label className="block text-sm">
        <span className="text-gray-600 dark:text-gray-300">Currency</span>
        <select className={`${input} mt-1`} value={f.currency} onChange={set('currency')}>
          <option value="NGN">NGN (naira)</option>
          <option value="USD">USD (dollars)</option>
        </select>
      </label>
      {field('accountName', 'Account name')}
      {field('accountNumber', 'Account number')}
      {usd && field('bankName', 'Bank behind the account', 'as shown in Grey')}
      {usd && field('routingNumber', 'Routing number (ACH)')}
      {usd && field('swiftCode', 'SWIFT code (wires)')}
      {usd && field('accountType', 'Account type', 'Checking')}
      {usd && field('bankAddress', 'Bank address')}
      <label className="block text-sm sm:col-span-2">
        <span className="text-gray-600 dark:text-gray-300">Note for buyers (optional)</span>
        <input className={`${input} mt-1`} value={f.instructions ?? ''} onChange={set('instructions')} maxLength={500}
          placeholder="e.g. Put your reference in the transfer description." />
      </label>
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" checked={f.enabled !== false} onChange={(e) => setF((x) => ({ ...x, enabled: e.target.checked }))} />
        Show to buyers
      </label>
      <div className="flex justify-end gap-2">
        <button type="button" className={btnGhost} onClick={onDone}>Cancel</button>
        <button type="button" className={btn} disabled={!ok} onClick={() => confirm({
          title: f.id ? 'Save account' : 'Add account',
          message: `${f.provider} ${f.currency}, account ending ${f.accountNumber.trim().slice(-4)}. Buyers will pay into this account, so check every digit.`,
          run: async () => { await transferAdmin.saveAccount(f); onDone(); },
        })}>Save</button>
      </div>
    </div>
  );
}

function ReviewRow({ t, confirm }: { t: AdminTransfer; confirm: (p: Pending) => void }) {
  const [received, setReceived] = useState('');
  const [reason, setReason] = useState('');
  const [linkErr, setLinkErr] = useState<string | null>(null);
  const price = formatMinor(t.amountMinor, t.currency);
  const minor = parseMajorToMinor(received);
  const openReceipt = async () => {
    setLinkErr(null);
    try { window.open(await transferAdmin.receiptLink(t.receiptPath!), '_blank', 'noopener'); } catch (e) { setLinkErr(e instanceof Error ? e.message : String(e)); }
  };
  return (
    <li className="py-3">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="text-sm">
          <div className="font-mono font-semibold text-gray-900 dark:text-gray-100">{t.reference}</div>
          <div className="text-gray-600 dark:text-gray-300">{price} · {t.packSlug} · {formatNoc(t.credits)}{t.mode === 'sandbox' ? ' · test mode' : ''}</div>
          <div className="text-gray-500">
            {t.buyerName ?? t.buyerEmail ?? 'Unknown buyer'}{t.buyerEmail && t.buyerName ? ` (${t.buyerEmail})` : ''}
          </div>
          <div className="text-gray-500">
            {TRANSFER_STATUS_LABEL[t.status]}
            {t.payerName ? ` · paid by "${t.payerName}"` : ''}
            {t.paidOn ? ` on ${formatLocalDate(t.paidOn)}` : ''}
            {t.submittedAt ? ` · told us ${formatLocalDate(t.submittedAt)}` : ` · started ${formatLocalDate(t.createdAt)}`}
          </div>
          {t.rejectReason && <div className="text-red-700">Last rejected: {t.rejectReason}</div>}
          {t.receiptPath && <button type="button" className="mt-1 text-blue-700 underline" onClick={openReceipt}>Open receipt</button>}
          {linkErr && <div className="text-red-700">{linkErr}</div>}
        </div>
        {(t.status === 'submitted' || t.status === 'awaiting_transfer') && (
          <div className="w-full max-w-sm space-y-2 text-sm">
            <label className="block">
              <span className="text-gray-600 dark:text-gray-300">Amount that arrived in the account ({t.currency})</span>
              <input className={`${input} mt-1`} inputMode="decimal" value={received} onChange={(e) => setReceived(e.target.value)} placeholder={String(t.amountMinor / 100)} />
            </label>
            {minor !== null && minor !== t.amountMinor && (
              <p className="text-amber-700">That isn't the price ({price}). Settle the difference with the buyer, or reject and say why.</p>
            )}
            <button type="button" className={`${btn} w-full`} disabled={minor !== t.amountMinor} onClick={() => confirm({
              title: 'Confirm bank transfer',
              message: `You have seen ${price} with reference ${t.reference} arrive in NowOpen's account. ${formatNoc(t.credits)} go to the buyer now, as bought credits. This can only be undone by a refund.`,
              run: () => transferAdmin.confirm(t.id, minor!),
            })}>Money arrived: add {formatNoc(t.credits)}</button>
            {t.status === 'submitted' && (
              <div className="flex gap-2">
                <input className={input} value={reason} onChange={(e) => setReason(e.target.value)} maxLength={300} placeholder="Why it doesn't match (the buyer sees this)" />
                <button type="button" className={btnGhost} disabled={reason.trim().length < 3} onClick={() => confirm({
                  title: 'Reject bank transfer', tone: 'danger',
                  message: `${t.reference} goes back to the buyer with: "${reason.trim()}". They can send the details again.`,
                  run: () => transferAdmin.reject(t.id, reason),
                })}>Reject</button>
              </div>
            )}
          </div>
        )}
      </div>
    </li>
  );
}

export default function TransfersTab({ confirm, nonce }: { confirm: (p: Pending) => void; nonce: number }) {
  const [accounts, setAccounts] = useState<Acc[] | null>(null);
  const [rows, setRows] = useState<AdminTransfer[] | null>(null);
  const [filter, setFilter] = useState<'to_check' | 'waiting' | 'all'>('to_check');
  const [editing, setEditing] = useState<AccountInput | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const [a, r] = await Promise.all([transferAdmin.accounts(), transferAdmin.list(filter)]);
      setAccounts(a);
      setRows(r);
      setErr(null);
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    }
  }, [filter]);
  useEffect(() => { void load(); }, [load, nonce]);

  const done = () => { setEditing(null); void load(); };

  return (
    <>
      {err && <p className="rounded-md bg-red-50 p-3 text-sm text-red-800">{err}</p>}

      <Section title="Transfers" hint="Check your bank app for the amount and reference before confirming. A receipt alone is not proof.">
        <div className="mb-2 flex gap-2">
          {([['to_check', 'To check'], ['waiting', 'Started, not paid'], ['all', 'Last 90 days']] as const).map(([k, l]) => (
            <button key={k} type="button" onClick={() => setFilter(k)} aria-pressed={filter === k}
              className={`rounded-full px-3 py-1 text-sm ${filter === k ? 'bg-gray-900 text-white dark:bg-white dark:text-gray-900' : 'bg-gray-100 text-gray-700 dark:bg-gray-800 dark:text-gray-300'}`}>{l}</button>
          ))}
        </div>
        {rows === null ? <p className="text-sm text-gray-500">Loading…</p> : rows.length === 0 ? (
          <p className="text-sm text-gray-500">{filter === 'to_check' ? 'Nothing to check.' : 'None.'}</p>
        ) : (
          <ul className="divide-y divide-gray-100 dark:divide-gray-800">{rows.map((t) => <ReviewRow key={t.id} t={t} confirm={confirm} />)}</ul>
        )}
      </Section>

      <Section title="NowOpen's receiving accounts" hint="Buyers see these only after starting a bank-transfer top-up. Naira accounts serve NGN packs; a dollar account (Grey) serves USD packs.">
        {accounts === null ? <p className="text-sm text-gray-500">Loading…</p> : (
          <>
            {accounts.length === 0 && !editing && <p className="text-sm text-amber-700">No accounts yet, so bank transfer is not offered to anyone.</p>}
            <ul className="space-y-2">
              {accounts.map((a) => (
                <li key={a.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-gray-200 px-3 py-2 text-sm dark:border-gray-700">
                  <span>
                    <span className="font-medium">{a.provider}</span> · {a.currency} · {a.accountName} · •••• {a.accountNumber.slice(-4)}
                    {!a.enabled && <span className="ml-2 rounded bg-gray-100 px-1.5 text-xs text-gray-600 dark:bg-gray-800">hidden</span>}
                  </span>
                  <span className="flex gap-2">
                    <button type="button" className={btnGhost} onClick={() => setEditing({
                      id: a.id, provider: a.provider, currency: a.currency, accountName: a.accountName, accountNumber: a.accountNumber,
                      bankName: a.bankName ?? '', routingNumber: a.routingNumber ?? '', swiftCode: a.swiftCode ?? '', accountType: a.accountType ?? '',
                      bankAddress: a.bankAddress ?? '', instructions: a.instructions ?? '', enabled: a.enabled, sortOrder: a.sortOrder,
                    })}>Edit</button>
                    <button type="button" className={btnGhost} onClick={() => confirm({
                      title: 'Remove account', tone: 'danger',
                      message: `${a.provider} ending ${a.accountNumber.slice(-4)} stops being shown to buyers. Open transfers keep their record.`,
                      run: async () => { await transferAdmin.archiveAccount(a.id); done(); },
                    })}>Remove</button>
                  </span>
                </li>
              ))}
            </ul>
            <div className="mt-3">
              {editing ? <AccountForm key={editing.id ?? 'new'} initial={editing} onDone={done} confirm={confirm} /> : (
                <button type="button" className={btn} onClick={() => setEditing({ ...EMPTY })}>Add an account</button>
              )}
            </div>
          </>
        )}
      </Section>
    </>
  );
}
