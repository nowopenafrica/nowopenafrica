import { useEffect, useState } from 'react';
import { CheckCircle2, AlertTriangle, CircleDashed, Hand } from 'lucide-react';
import { supabase } from '../../../lib/supabase';
import { card, hint } from '../spotlight/ui';
import { describeError, latestTemplateSendResult, windowOpen } from './api';
import type { SectionId } from './WhatsAppCommandCentre';

interface Probe {
  unreachable?: boolean; missing?: string[]; warnings?: string[]; advisories?: string[];
  readyToSend?: boolean; productionReady?: boolean;
  deliveryWebhook?: { appSecretSet: boolean; verifyTokenSet: boolean; wabaSubscribed: boolean | null; note: string };
}

/** PostgREST returns at most 1000 rows per request; a full page means "at least". */
const ROW_CAP = 1000;

interface Stats {
  capped: boolean;
  threads: number; unread: number; openWindows: number; open: number; pending: number; resolved: number;
  optedIn: number; optedOut: number;
  inbound7d: number; outbound: Record<string, number>; delivery: Record<string, number>;
  lastFailure: { code: number | null; detail: string | null; advice: string | null; at: string } | null;
  published: number; queued: number;
}

/** What each capability actually rests on today. Stated, never implied. */
const CAPABILITIES: Array<{ name: string; how: string; state: 'live' | 'untested' | 'blocked' | 'manual' | 'not_built' }> = [
  { name: 'Receive messages', how: 'Meta webhook, signature-checked (whatsapp-webhook)', state: 'live' },
  { name: 'Reply within 24 hours', how: 'Cloud API free text, admin-approved, via whatsapp-inbox. Flip to Working after the first reply shows "delivered"', state: 'untested' },
  { name: 'Delivery and read receipts', how: 'Meta status webhook', state: 'live' },
  { name: 'AI-drafted replies', how: 'Copilot: AI drafts from approved facts, a person sends. Depends on the shared AI provider keys', state: 'untested' },
  { name: 'Business-initiated templates', how: 'Cloud API templates; last attempts failed with Meta 131042 (no payment method on the WABA)', state: 'blocked' },
  { name: 'New chat / bulk from the official number', how: 'Approved templates via the Cloud API. Built; blocked by Meta 131042 until a payment method is on the WABA', state: 'blocked' },
  { name: 'New chat / bulk from your phone', how: 'Personal wa.me link per contact, sent from the WhatsApp app on your device. No API or billing needed', state: 'manual' },
  { name: 'Contact import', how: 'CSV or pasted list, with recorded consent; opt-outs can never be overwritten', state: 'untested' },
  { name: 'Marketing campaigns', how: 'Need an approved MARKETING template and contacts with a recorded opt-in', state: 'blocked' },
  { name: 'Channel posts', how: 'No Meta API publishes to Channels. Prepared here, posted from the phone, recorded here', state: 'manual' },
  { name: 'Status updates', how: 'No Meta API publishes Status. Prepared here, posted from the phone, recorded here', state: 'manual' },
  { name: 'AI autopilot', how: 'Not built. Replies always need a person', state: 'not_built' },
];

const stateUi = {
  live: { icon: CheckCircle2, cls: 'text-green-600', label: 'Working' },
  untested: { icon: CircleDashed, cls: 'text-blue-600', label: 'Built, not yet tested live' },
  blocked: { icon: AlertTriangle, cls: 'text-amber-600', label: 'Blocked' },
  manual: { icon: Hand, cls: 'text-blue-600', label: 'Manual' },
  not_built: { icon: CircleDashed, cls: 'text-gray-400', label: 'Not built' },
};

export default function OverviewView({ onOpen }: { onOpen: (s: SectionId) => void }) {
  const [probe, setProbe] = useState<Probe | null>(null);
  const [stats, setStats] = useState<Stats | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    supabase.functions.invoke('selftest-whatsapp', { body: {} })
      .then(({ data, error: e }) => { if (alive) setProbe(e ? { unreachable: true } : (data as Probe)); })
      .catch(() => { if (alive) setProbe({ unreachable: true }); });
    return () => { alive = false; };
  }, []);

  useEffect(() => {
    let alive = true;
    (async () => {
      const since = new Date(Date.now() - 7 * 86400_000).toISOString();
      const [threads, inbound7d, outbound, publish, lastFail] = await Promise.all([
        supabase.from('whatsapp_threads').select('status, unread_count, last_inbound_at, marketing_consent').limit(ROW_CAP),
        supabase.from('whatsapp_inbound').select('id', { count: 'exact', head: true }).gte('received_at', since),
        supabase.from('whatsapp_outbound').select('status, delivery_status').limit(ROW_CAP),
        supabase.from('whatsapp_publish_items').select('status').limit(ROW_CAP),
        latestTemplateSendResult(),
      ]);
      if (!alive) return;
      const err = threads.error ?? inbound7d.error ?? outbound.error ?? publish.error;
      if (err) { setError(describeError(err)); return; }
      if (lastFail.error) setError(`Could not read the last template send: ${lastFail.error}`);
      const t = threads.data ?? [];
      const o = outbound.data ?? [];
      const count = <T,>(rows: T[], key: (r: T) => string | null) =>
        rows.reduce<Record<string, number>>((acc, r) => { const k = key(r) ?? 'none'; acc[k] = (acc[k] ?? 0) + 1; return acc; }, {});
      const lf = lastFail.row?.delivery_status === 'failed' ? lastFail.row : null;
      setStats({
        capped: t.length >= ROW_CAP || o.length >= ROW_CAP || (publish.data ?? []).length >= ROW_CAP,
        threads: t.length,
        unread: t.reduce((n, r) => n + (r.unread_count ?? 0), 0),
        openWindows: t.filter((r) => windowOpen(r.last_inbound_at)).length,
        open: t.filter((r) => r.status === 'open').length,
        pending: t.filter((r) => r.status === 'pending').length,
        resolved: t.filter((r) => r.status === 'resolved').length,
        optedIn: t.filter((r) => r.marketing_consent === 'opted_in').length,
        optedOut: t.filter((r) => r.marketing_consent === 'opted_out').length,
        inbound7d: inbound7d.count ?? 0,
        outbound: count(o, (r) => r.status),
        delivery: count(o.filter((r) => r.status === 'sent'), (r) => r.delivery_status),
        lastFailure: lf ? { code: lf.failure_code, detail: lf.failure_detail, advice: lf.failure_advice, at: lf.created_at } : null,
        published: (publish.data ?? []).filter((r) => r.status === 'published').length,
        queued: (publish.data ?? []).filter((r) => r.status === 'draft' || r.status === 'ready').length,
      });
    })();
    return () => { alive = false; };
  }, []);

  const Tile = ({ label, value, sub, to }: { label: string; value: number | string; sub?: string; to?: SectionId }) => (
    <button type="button" onClick={to ? () => onOpen(to) : undefined} disabled={!to}
      className={`${card} text-left ${to ? 'hover:border-blue-400 transition' : 'cursor-default'}`}>
      <div className="text-xs font-semibold text-gray-500 dark:text-gray-400">{label}</div>
      <div className="text-2xl font-bold text-gray-900 dark:text-white mt-1">{value}</div>
      {sub && <div className={`${hint} mt-1`}>{sub}</div>}
    </button>
  );

  return (
    <div className="space-y-6">
      <section className={card}>
        <h3 className="font-bold text-gray-900 dark:text-white">Connection</h3>
        {!probe && <p className={`${hint} mt-2`}>Asking Meta about the account…</p>}
        {probe?.unreachable && <p className="text-sm text-red-600 mt-2">The WhatsApp self-test could not be reached.</p>}
        {probe && !probe.unreachable && (
          <div className="mt-2 space-y-2 text-sm">
            <p className={probe.readyToSend ? 'text-green-700 dark:text-green-400' : 'text-amber-700 dark:text-amber-400'}>
              {probe.readyToSend ? 'Configured: the server can call the WhatsApp Cloud API.' : 'Not ready to send.'}
              {probe.deliveryWebhook && (probe.deliveryWebhook.appSecretSet && probe.deliveryWebhook.verifyTokenSet
                ? ' Webhook secrets are set, so incoming messages and receipts are accepted.'
                : ' The webhook is missing a secret, so incoming messages are refused.')}
            </p>
            {[...(probe.missing ?? []).map((m) => `Missing: ${m}`), ...(probe.warnings ?? []), ...(probe.advisories ?? [])].map((w) => (
              <p key={w} className="text-amber-700 dark:text-amber-400">{w}</p>
            ))}
          </div>
        )}
        {stats?.lastFailure && (
          <div className="mt-3 rounded-lg bg-amber-50 dark:bg-amber-900/20 p-3 text-sm text-amber-900 dark:text-amber-200">
            Last business-initiated send failed on {new Date(stats.lastFailure.at).toLocaleDateString()}
            {stats.lastFailure.code ? ` with Meta code ${stats.lastFailure.code}` : ''}: {stats.lastFailure.detail}
            {stats.lastFailure.advice && <span className="block mt-1">{stats.lastFailure.advice}</span>}
            <span className="block mt-1 text-xs">Shown until a newer send succeeds. Replies inside the 24-hour window are a different message type and are tested on their own.</span>
          </div>
        )}
      </section>

      {error && <p className="text-sm text-red-600">{error}</p>}
      {stats && (
        <>
          {stats.capped && <p className="text-xs text-amber-700">Over 1,000 rows: the figures below count the first 1,000 only.</p>}
          <div>
            <h3 className="font-bold text-gray-900 dark:text-white mb-2">Conversations <span className={hint}>from the webhook</span></h3>
            <div className="grid gap-3 grid-cols-2 md:grid-cols-4">
              <Tile label="Conversations" value={stats.threads} sub={`${stats.open} open · ${stats.pending} pending · ${stats.resolved} resolved`} to="inbox" />
              <Tile label="Unread messages" value={stats.unread} to="inbox" />
              <Tile label="Reply windows open" value={stats.openWindows} sub="Wrote in within 24 hours" to="inbox" />
              <Tile label="Messages in, last 7 days" value={stats.inbound7d} />
            </div>
          </div>
          <div>
            <h3 className="font-bold text-gray-900 dark:text-white mb-2">Replies sent from here <span className={hint}>Meta-reported delivery</span></h3>
            <div className="grid gap-3 grid-cols-2 md:grid-cols-4">
              <Tile label="Accepted by Meta" value={stats.outbound.sent ?? 0} sub={`${stats.delivery.delivered ?? 0} delivered · ${stats.delivery.read ?? 0} read`} />
              <Tile label="Failed at Meta" value={(stats.outbound.failed ?? 0) + (stats.delivery.failed ?? 0)} />
              <Tile label="Refused before sending" value={stats.outbound.refused ?? 0} sub="Window closed" />
              <Tile label="Marketing consent" value={stats.optedIn} sub={`${stats.optedOut} opted out · rest unknown`} to="contacts" />
            </div>
          </div>
          <div>
            <h3 className="font-bold text-gray-900 dark:text-white mb-2">Channel and Status <span className={hint}>recorded by hand</span></h3>
            <div className="grid gap-3 grid-cols-2 md:grid-cols-4">
              <Tile label="Queued to post" value={stats.queued} to="channel" />
              <Tile label="Recorded as posted" value={stats.published} to="status" />
            </div>
          </div>
        </>
      )}

      <section className={card}>
        <h3 className="font-bold text-gray-900 dark:text-white">What works today</h3>
        <ul className="mt-3 divide-y divide-gray-100 dark:divide-gray-700">
          {CAPABILITIES.map((c) => {
            const ui = stateUi[c.state];
            const Icon = ui.icon;
            return (
              <li key={c.name} className="py-2 flex items-start gap-3 text-sm">
                <Icon className={`w-4 h-4 mt-0.5 flex-none ${ui.cls}`} aria-hidden />
                <div className="min-w-0 flex-1">
                  <span className="font-semibold text-gray-900 dark:text-white">{c.name}</span>
                  <span className={`ml-2 text-xs font-semibold ${ui.cls}`}>{ui.label}</span>
                  <div className={hint}>{c.how}</div>
                </div>
              </li>
            );
          })}
        </ul>
      </section>
    </div>
  );
}
