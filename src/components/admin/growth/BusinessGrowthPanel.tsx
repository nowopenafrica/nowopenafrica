import { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2, Loader2, RefreshCw } from 'lucide-react';

import {
  CONTACT_STATUS_LABEL, MESSAGE_STATUS_LABEL, loadSenderStatus, loadSummary,
  type ContactStatus, type SenderStatus, type Summary,
} from '../../../lib/activation/api';
import GrowthBusinesses from './GrowthBusinesses';
import GrowthCampaigns from './GrowthCampaigns';

/**
 * Business Growth & Activation: who NowOpen has introduced itself to, who can
 * be reached, and what happened next.
 *
 * Every figure is a count of rows from the activation_* database functions.
 * A read that fails says so; it never shows zeros. "Sent" is shown as
 * "accepted by mail service", because that is all a send proves.
 */
type View = 'overview' | 'businesses' | 'campaigns';

export default function BusinessGrowthPanel() {
  const [view, setView] = useState<View>('overview');
  const [summary, setSummary] = useState<Summary | null>(null);
  const [sender, setSender] = useState<SenderStatus | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [senderError, setSenderError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async () => {
    setLoading(true);
    const [s, st] = await Promise.all([loadSummary(), loadSenderStatus()]);
    setSummary(s.data); setError(s.error);
    setSender(st.data); setSenderError(st.error);
    setLoading(false);
  }, []);

  useEffect(() => { void refresh(); }, [refresh]);

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-2xl font-bold text-gray-900 dark:text-white">Business Growth</h2>
          <p className="mt-1 max-w-2xl text-sm text-gray-600 dark:text-gray-400">
            Every listed business, whether NowOpen can reach it, and what happened after we did.
          </p>
        </div>
        <button type="button" onClick={() => void refresh()}
          className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-gray-300 dark:border-gray-600 px-4 text-sm font-semibold text-gray-700 dark:text-gray-200">
          <RefreshCw size={16} className={loading ? 'animate-spin' : ''} /> Refresh
        </button>
      </header>

      <SenderStrip sender={sender} error={senderError} />

      <nav className="flex gap-2 overflow-x-auto" aria-label="Business Growth sections">
        {([['overview', 'Overview'], ['businesses', 'Businesses'], ['campaigns', 'Campaigns']] as const).map(([id, label]) => (
          <button key={id} type="button" onClick={() => setView(id)} aria-current={view === id ? 'page' : undefined}
            className={`min-h-[44px] flex-none rounded-xl px-4 text-sm font-semibold ${view === id
              ? 'bg-blue-600 text-white' : 'border border-gray-300 dark:border-gray-600 text-gray-700 dark:text-gray-200'}`}>
            {label}
          </button>
        ))}
      </nav>

      {view === 'overview' && (
        loading && !summary ? <Loading /> : error ? <ReadError message={error} /> : summary && <Overview s={summary} />
      )}
      {view === 'businesses' && <GrowthBusinesses />}
      {view === 'campaigns' && <GrowthCampaigns onChanged={refresh} sender={sender} />}
    </div>
  );
}

function SenderStrip({ sender, error }: { sender: SenderStatus | null; error: string | null }) {
  if (error) {
    return <p className="rounded-xl bg-amber-50 dark:bg-amber-900/20 p-3 text-sm text-amber-800 dark:text-amber-200">
      Could not read whether sending is switched on: {error}
    </p>;
  }
  if (!sender) return null;
  const sending = sender.flags.activation_outreach && sender.flags.email_outreach_enabled && sender.emailProvider && sender.automation;
  const items: [string, boolean][] = [
    ['Activation outreach switch', sender.flags.activation_outreach],
    ['Email outreach switch', sender.flags.email_outreach_enabled],
    ['Email provider', sender.emailProvider],
    ['Scheduler key', sender.automation],
    ['Delivery tracking', sender.deliveryWebhook],
  ];
  return (
    <div className={`rounded-2xl p-4 ${sending ? 'bg-blue-50 dark:bg-blue-900/20' : 'bg-gray-50 dark:bg-gray-800'}`}>
      <p className="text-sm font-semibold text-gray-900 dark:text-white">
        {sending
          ? 'Sending is on: running, approved campaigns will email businesses during Lagos daytime.'
          : 'Sending is off. Nothing leaves NowOpen until both outreach switches are on and a campaign is approved and running.'}
      </p>
      <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm">
        {items.map(([label, ok]) => (
          <li key={label} className="inline-flex items-center gap-1 text-gray-700 dark:text-gray-300">
            {ok ? <CheckCircle2 size={15} className="text-blue-600" /> : <AlertTriangle size={15} className="text-gray-400" />}
            {label}: {ok ? 'on' : 'off'}
          </li>
        ))}
      </ul>
      {!sender.deliveryWebhook && (
        <p className="mt-2 text-xs text-gray-600 dark:text-gray-400">
          Without delivery tracking a sent email shows only as accepted by the mail service, never as delivered.
        </p>
      )}
    </div>
  );
}

function Overview({ s }: { s: Summary }) {
  const contacted = s.businesses_contacted;
  const clicked = s.messages.clicked ?? 0;
  const filed = Object.values(s.claims).reduce((a, b) => a + b, 0);
  const funnel: [string, number, string][] = [
    ['Listed', s.total, 'Public listings'],
    ['Owner-run, unclaimed', s.owner_run_unclaimed, 'The first campaign’s audience'],
    ['Ready to contact', s.owner_run_status.ready, 'Owner-run with a sourced email'],
    ['Contacted', contacted, 'A message accepted for them'],
    ['Opened the claim link', clicked, 'From an email'],
    ['Claims filed', filed, `${s.claims_after_outreach} after outreach`],
    ['Claimed', s.claimed, 'Approved owners'],
  ];
  const max = Math.max(1, ...funnel.map((f) => f[1]));
  const statusOrder: ContactStatus[] = ['ready', 'unverified', 'missing', 'suppressed'];

  return (
    <div className="space-y-6">
      <section className="rounded-2xl border border-gray-200 dark:border-gray-700 p-5">
        <h3 className="text-lg font-bold text-gray-900 dark:text-white">Discover → Connect → Claim</h3>
        <div className="mt-4 space-y-2">
          {funnel.map(([label, n, note]) => (
            <div key={label} className="grid grid-cols-[minmax(0,11rem)_minmax(0,1fr)_4.5rem] items-center gap-3 text-sm">
              <span className="text-gray-700 dark:text-gray-300">{label}<span className="block text-xs text-gray-500">{note}</span></span>
              <span className="h-3 rounded-full bg-gray-100 dark:bg-gray-800">
                <span className="block h-3 rounded-full bg-blue-600" style={{ width: `${Math.max(n ? 1 : 0, (n / max) * 100)}%` }} />
              </span>
              <b className="text-right text-gray-900 dark:text-white">{n.toLocaleString()}</b>
            </div>
          ))}
        </div>
      </section>

      <div className="grid gap-4 lg:grid-cols-2">
        <section className="rounded-2xl border border-gray-200 dark:border-gray-700 p-5">
          <h3 className="font-bold text-gray-900 dark:text-white">Can we reach them?</h3>
          <p className="text-sm text-gray-600 dark:text-gray-400">Owner-run unclaimed ({s.owner_run_unclaimed.toLocaleString()}) and the whole directory ({s.unclaimed.toLocaleString()} unclaimed).</p>
          <table className="mt-3 w-full text-sm">
            <thead><tr className="text-left text-gray-500"><th className="py-1 font-medium">Status</th><th className="py-1 text-right font-medium">Owner-run</th><th className="py-1 text-right font-medium">All</th></tr></thead>
            <tbody>
              {statusOrder.map((k) => (
                <tr key={k} className="border-t border-gray-100 dark:border-gray-800">
                  <td className="py-2 text-gray-800 dark:text-gray-200">{CONTACT_STATUS_LABEL[k]}</td>
                  <td className="py-2 text-right font-semibold text-gray-900 dark:text-white">{(s.owner_run_status[k as keyof Summary['owner_run_status']] ?? 0).toLocaleString()}</td>
                  <td className="py-2 text-right text-gray-700 dark:text-gray-300">{(s.status[k] ?? 0).toLocaleString()}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>

        <section className="rounded-2xl border border-gray-200 dark:border-gray-700 p-5">
          <h3 className="font-bold text-gray-900 dark:text-white">Channels on file (whole directory)</h3>
          <dl className="mt-3 grid grid-cols-2 gap-3 text-sm">
            {([
              ['Email with a recorded source', s.channels.sourced_email],
              ['Email on the listing', s.channels.listing_email],
              ['Phone', s.channels.phone],
              ['WhatsApp', s.channels.whatsapp],
              ['Instagram', s.channels.instagram],
              ['Website', s.channels.website],
            ] as [string, number][]).map(([k, v]) => (
              <div key={k} className="rounded-xl bg-gray-50 dark:bg-gray-800 p-3">
                <dt className="text-gray-600 dark:text-gray-400">{k}</dt>
                <dd className="text-xl font-bold text-gray-900 dark:text-white">{v.toLocaleString()}</dd>
              </div>
            ))}
          </dl>
          <p className="mt-3 text-xs text-gray-500">
            Only an email with a recorded source can be used by a campaign. Instagram cannot be messaged first through its API, and SMS has no provider yet.
          </p>
        </section>
      </div>

      <section className="rounded-2xl border border-gray-200 dark:border-gray-700 p-5">
        <h3 className="font-bold text-gray-900 dark:text-white">Messages</h3>
        {Object.keys(s.messages).length === 0
          ? <p className="mt-2 text-sm text-gray-600 dark:text-gray-400">No message has been sent to any business yet.</p>
          : (
            <ul className="mt-3 flex flex-wrap gap-3 text-sm">
              {Object.entries(s.messages).map(([k, v]) => (
                <li key={k} className="rounded-xl bg-gray-50 dark:bg-gray-800 px-3 py-2">
                  <span className="text-gray-600 dark:text-gray-400">{MESSAGE_STATUS_LABEL[k] ?? k}</span>{' '}
                  <b className="text-gray-900 dark:text-white">{v.toLocaleString()}</b>
                </li>
              ))}
            </ul>
          )}
        <p className="mt-3 text-sm text-gray-600 dark:text-gray-400">
          In campaigns now: {(s.enrollments.active ?? 0).toLocaleString()} · finished: {(s.enrollments.completed ?? 0).toLocaleString()} · stopped: {(s.enrollments.stopped ?? 0).toLocaleString()} · on the opt-out list: {s.suppressions.toLocaleString()}
        </p>
      </section>
    </div>
  );
}

export function Loading() {
  return <div className="flex items-center gap-2 py-10 text-gray-500"><Loader2 className="animate-spin" size={18} /> Loading…</div>;
}

export function ReadError({ message }: { message: string }) {
  return <p className="rounded-xl bg-red-50 dark:bg-red-900/20 p-4 text-sm text-red-800 dark:text-red-200">
    Could not load this: {message}. Nothing below is a real zero.
  </p>;
}
