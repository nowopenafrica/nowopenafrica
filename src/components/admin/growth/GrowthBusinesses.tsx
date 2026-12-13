import { useEffect, useState } from 'react';
import { X } from 'lucide-react';

import {
  CONTACT_STATUS_LABEL, EVENT_LABEL, MESSAGE_STATUS_LABEL, WA_STATUS_LABEL, loadBusinesses, loadTimeline,
  type BusinessFilters, type BusinessRow, type Timeline,
} from '../../../lib/activation/api';
import { STOP_REASONS } from '../../../../supabase/functions/_shared/activation';
import { Loading, ReadError } from './BusinessGrowthPanel';

const PAGE = 50;

const fmt = (iso: string | null | undefined) =>
  iso ? new Date(iso).toLocaleString('en-GB', { timeZone: 'Africa/Lagos', day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '—';

export default function GrowthBusinesses() {
  const [filters, setFilters] = useState<BusinessFilters>({ owner_run: true, status: '' , channel: '' });
  const [q, setQ] = useState('');
  const [page, setPage] = useState(0);
  const [rows, setRows] = useState<BusinessRow[] | null>(null);
  const [total, setTotal] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState<BusinessRow | null>(null);

  useEffect(() => {
    let live = true;
    setRows(null);
    loadBusinesses(filters, PAGE, page * PAGE).then(({ data, error: e }) => {
      if (!live) return;
      setError(e);
      setRows(data?.rows ?? null);
      setTotal(data?.total ?? 0);
    });
    return () => { live = false; };
  }, [filters, page]);

  const set = (patch: Partial<BusinessFilters>) => { setPage(0); setFilters((f) => ({ ...f, ...patch })); };

  return (
    <div className="space-y-4">
      <form className="flex flex-wrap items-end gap-3" onSubmit={(e) => { e.preventDefault(); set({ q }); }}>
        <label className="text-sm">
          <span className="block text-gray-600 dark:text-gray-400">Search name</span>
          <input id="growth-q" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Business name"
            className="mt-1 min-h-[44px] rounded-xl border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-900 px-3 text-base" />
        </label>
        <label className="text-sm">
          <span className="block text-gray-600 dark:text-gray-400">Contact status</span>
          <select id="growth-status" value={filters.status} onChange={(e) => set({ status: e.target.value as BusinessFilters['status'] })}
            className="mt-1 min-h-[44px] rounded-xl border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-900 px-3 text-base">
            <option value="">Any</option>
            {Object.entries(CONTACT_STATUS_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
        </label>
        <label className="text-sm">
          <span className="block text-gray-600 dark:text-gray-400">Channel</span>
          <select id="growth-channel" value={filters.channel} onChange={(e) => set({ channel: e.target.value as BusinessFilters['channel'] })}
            className="mt-1 min-h-[44px] rounded-xl border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-900 px-3 text-base">
            <option value="">Any</option>
            <option value="email">Sourced email</option>
            <option value="phone">Phone</option>
            <option value="whatsapp">WhatsApp number</option>
            <option value="whatsapp_eligible">WhatsApp: can message (opted in or wrote in 24 h)</option>
            <option value="sms">Phone with a source (SMS)</option>
            <option value="instagram">Instagram</option>
            <option value="social">Any social profile</option>
            <option value="none">No contact</option>
          </select>
        </label>
        <label className="text-sm">
          <span className="block text-gray-600 dark:text-gray-400">City</span>
          <input id="growth-location" defaultValue="" onBlur={(e) => set({ location: e.target.value.trim() })} placeholder="e.g. Lagos"
            className="mt-1 min-h-[44px] w-36 rounded-xl border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-900 px-3 text-base" />
        </label>
        <label className="inline-flex min-h-[44px] items-center gap-2 text-sm text-gray-700 dark:text-gray-300">
          <input id="growth-owner" type="checkbox" checked={filters.owner_run === true}
            onChange={(e) => set({ owner_run: e.target.checked ? true : undefined })} className="h-5 w-5" />
          Owner-run only
        </label>
        <button type="submit" className="min-h-[44px] rounded-xl bg-blue-600 px-4 text-sm font-semibold text-white">Search</button>
      </form>

      {error ? <ReadError message={error} /> : rows === null ? <Loading /> : (
        <>
          <p className="text-sm text-gray-600 dark:text-gray-400">{total.toLocaleString()} businesses</p>
          <div className="overflow-x-auto rounded-2xl border border-gray-200 dark:border-gray-700">
            <table className="w-full text-sm">
              <thead className="bg-gray-50 dark:bg-gray-800 text-left text-gray-600 dark:text-gray-400">
                <tr>
                  <th className="px-3 py-2 font-medium">Business</th>
                  <th className="px-3 py-2 font-medium">Contact</th>
                  <th className="px-3 py-2 font-medium">Channels</th>
                  <th className="px-3 py-2 font-medium">Last message</th>
                  <th className="px-3 py-2 font-medium">Next</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.business_id} className="border-t border-gray-100 dark:border-gray-800 hover:bg-gray-50 dark:hover:bg-gray-800/50">
                    <td className="px-3 py-2">
                      <button type="button" onClick={() => setOpen(r)} className="text-left font-semibold text-blue-700 dark:text-blue-400 hover:underline">
                        {r.name}
                      </button>
                      <span className="block text-xs text-gray-500">{[r.category, r.location].filter(Boolean).join(' · ') || '—'}{r.owner_run ? '' : ' · Wikidata'}</span>
                    </td>
                    <td className="px-3 py-2 text-gray-800 dark:text-gray-200">{CONTACT_STATUS_LABEL[r.contact_status]}</td>
                    <td className="px-3 py-2 text-xs text-gray-600 dark:text-gray-400">
                      {[r.email && 'Email', r.owner_email && !r.email && 'Owner email', r.has_sms && 'SMS', r.has_phone && !r.has_sms && 'Phone',
                        r.has_whatsapp && `WhatsApp (${WA_STATUS_LABEL[r.wa_status].toLowerCase()})`,
                        r.has_social && 'Social', r.has_website && 'Website'].filter(Boolean).join(', ') || 'None'}
                    </td>
                    <td className="px-3 py-2 text-xs text-gray-600 dark:text-gray-400">
                      {r.last_message ? <>{MESSAGE_STATUS_LABEL[r.last_message.status] ?? r.last_message.status}<br />{fmt(r.last_message.at)}</> : 'Never contacted'}
                    </td>
                    <td className="px-3 py-2 text-xs text-gray-600 dark:text-gray-400">
                      {r.enrollment ? <>{r.enrollment.campaign}, step {r.enrollment.step + 1}<br />{fmt(r.enrollment.next_due_at)}</> : nextAction(r)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="flex items-center gap-2">
            <button type="button" disabled={page === 0} onClick={() => setPage((p) => p - 1)}
              className="min-h-[44px] rounded-xl border border-gray-300 dark:border-gray-600 px-4 text-sm disabled:opacity-40">Previous</button>
            <span className="text-sm text-gray-600 dark:text-gray-400">Page {page + 1} of {Math.max(1, Math.ceil(total / PAGE))}</span>
            <button type="button" disabled={(page + 1) * PAGE >= total} onClick={() => setPage((p) => p + 1)}
              className="min-h-[44px] rounded-xl border border-gray-300 dark:border-gray-600 px-4 text-sm disabled:opacity-40">Next</button>
          </div>
        </>
      )}

      {open && <TimelineDrawer row={open} onClose={() => setOpen(null)} />}
    </div>
  );
}

/** A suggestion worked out from the row, not stored. */
function nextAction(r: BusinessRow): string {
  switch (r.contact_status) {
    case 'ready': return 'Can join a campaign';
    case 'unverified':
      if (r.wa_status === 'opted_in' || r.wa_status === 'window') return 'Can join a WhatsApp campaign';
      if (r.has_sms) return 'Can join an SMS campaign';
      return r.has_social ? 'Introduce on social (sent by a person)' : 'Find a sourced email';
    case 'missing': return 'Find any contact';
    case 'suppressed': return 'Do not contact';
    case 'claimed': return 'Help with onboarding';
  }
}

function TimelineDrawer({ row, onClose }: { row: BusinessRow; onClose: () => void }) {
  const [t, setT] = useState<Timeline | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    loadTimeline(row.business_id).then(({ data, error: e }) => { if (live) { setT(data); setError(e); } });
    return () => { live = false; };
  }, [row.business_id]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const profile = row.username ? `/business/${row.username}` : `/businesses/${row.business_id}`;

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/30" role="dialog" aria-modal="true" aria-label={`${row.name} relationship`} onClick={onClose}>
      <aside className="h-full w-full max-w-lg overflow-y-auto bg-white dark:bg-gray-900 p-6" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-start justify-between gap-3">
          <div>
            <h3 className="text-xl font-bold text-gray-900 dark:text-white">{row.name}</h3>
            <p className="text-sm text-gray-600 dark:text-gray-400">{[row.category, row.location].filter(Boolean).join(' · ')}</p>
            <a href={profile} target="_blank" rel="noreferrer" className="text-sm text-blue-700 dark:text-blue-400 underline">Open profile</a>
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className="min-h-[44px] min-w-[44px] rounded-xl border border-gray-300 dark:border-gray-600 inline-flex items-center justify-center"><X size={18} /></button>
        </div>

        <section className="mt-5">
          <h4 className="font-semibold text-gray-900 dark:text-white">Contact</h4>
          <dl className="mt-2 space-y-1 text-sm">
            <div><dt className="inline text-gray-500">Status: </dt><dd className="inline text-gray-900 dark:text-white">{CONTACT_STATUS_LABEL[row.contact_status]}</dd></div>
            <div><dt className="inline text-gray-500">Email used by campaigns: </dt><dd className="inline break-all text-gray-900 dark:text-white">{row.email ?? 'none'}</dd></div>
            {row.email && (
              <div className="text-xs text-gray-600 dark:text-gray-400">
                {row.email_origin === 'listing' ? 'From the listing' : 'Found by the contact sweep'}, source{' '}
                {row.email_source_url ? <a href={row.email_source_url} target="_blank" rel="noreferrer" className="underline break-all">{row.email_source_url}</a> : 'unknown'}
                , seen {fmt(row.email_seen_at)}. {row.email_verified ? 'Verified by a person.' : 'Published by the business, not verified by a person.'}
              </div>
            )}
            {row.listing_email && row.listing_email !== row.email && (
              <div className="text-xs text-amber-700 dark:text-amber-300">The listing also shows {row.listing_email}, with no recorded source, so campaigns will not use it.</div>
            )}
          </dl>
        </section>

        {error ? <div className="mt-5"><ReadError message={error} /></div> : !t ? <Loading /> : (
          <section className="mt-5">
            <h4 className="font-semibold text-gray-900 dark:text-white">Timeline</h4>
            {t.events.length === 0 && t.messages.length === 0 && t.claims.length === 0
              ? <p className="mt-2 text-sm text-gray-600 dark:text-gray-400">Nothing has happened with this business yet.</p>
              : (
                <ol className="mt-2 space-y-2 text-sm">
                  {[
                    ...t.events.map((e) => ({ at: e.at, text: `${EVENT_LABEL[e.kind] ?? e.kind}${e.campaign ? ` · ${e.campaign}` : ''}${reason(e.detail)}` })),
                    ...t.claims.map((c) => ({ at: c.at, text: `Claim request (${c.status})` })),
                    ...t.suppressions.map((s) => ({ at: s.at, text: `Opt-out list: ${STOP_REASONS[s.reason] ?? s.reason}` })),
                  ].sort((a, b) => b.at.localeCompare(a.at)).map((x, i) => (
                    <li key={i} className="border-l-2 border-blue-200 dark:border-blue-800 pl-3">
                      <span className="block text-xs text-gray-500">{fmt(x.at)}</span>
                      <span className="text-gray-900 dark:text-white">{x.text}</span>
                    </li>
                  ))}
                </ol>
              )}
          </section>
        )}
      </aside>
    </div>
  );
}

function reason(detail: Record<string, unknown>): string {
  const r = typeof detail?.reason === 'string' ? detail.reason : null;
  if (r) return ` · ${STOP_REASONS[r] ?? r}`;
  const err = typeof detail?.error === 'string' ? detail.error : null;
  return err ? ` · ${err}` : '';
}
