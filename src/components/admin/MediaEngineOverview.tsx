import { useCallback, useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import { Loader2, XOctagon, Play, RefreshCw } from 'lucide-react';

import { supabase } from '../../lib/supabase';
import { formatLagos } from '../../lib/brandSocial';
import ConfirmDialog from '../ConfirmDialog';

/**
 * Media engine overview: is publishing on, is the cloud publisher running,
 * how each channel is doing, what goes out next, and the emergency stop.
 * Everything shown is read from the database; nothing here is assumed.
 */

interface Settings {
  direct_publish_enabled: boolean; direct_publish_last_tick: string | null; direct_publish_last_result?: Record<string, unknown> | null;
  stopped_at: string | null; stop_reason: string | null; reserve_alert_days: number;
  planner_last_result?: { coverage?: Record<string, number> } | null;
}
interface Channel { id: string; label: string | null; active: boolean; publish_route: string }
interface Upcoming { channel: string; at: string; code: string }

const CLOUD_ROUTES = ['meta_direct', 'direct'];
const TICK_LATE_MS = 20 * 60_000;
const btn = 'inline-flex items-center justify-center gap-2 rounded-lg px-4 min-h-[44px] text-sm font-semibold transition disabled:opacity-50';
const btnQuiet = `${btn} border border-gray-300 dark:border-gray-600 text-gray-800 dark:text-gray-100 hover:bg-gray-50 dark:hover:bg-gray-700`;

export default function MediaEngineOverview() {
  const [settings, setSettings] = useState<Settings | null>(null);
  const [channels, setChannels] = useState<Channel[]>([]);
  const [stats, setStats] = useState<Record<string, { today: number; week: number; failed: number }>>({});
  const [upcoming, setUpcoming] = useState<Upcoming[]>([]);
  const [toApprove, setToApprove] = useState<number | null>(null);
  const [needsDecision, setNeedsDecision] = useState<number | null>(null);
  const [stopOpen, setStopOpen] = useState(false);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [loaded, setLoaded] = useState(false);

  const load = useCallback(async () => {
    const now = new Date();
    const weekAgo = new Date(now.getTime() - 7 * 86_400_000).toISOString();
    const lagosToday = new Date(now.getTime() + 3_600_000).toISOString().slice(0, 10);
    const todayStart = new Date(`${lagosToday}T00:00:00+01:00`).toISOString();
    const [s, ch, sent, att, pend, rev, dec] = await Promise.all([
      supabase.from('brand_social_settings').select('*').eq('id', true).maybeSingle(),
      supabase.from('brand_social_channels').select('id, label, active, publish_route').order('id'),
      supabase.from('brand_social_variants').select('channel, published_at').eq('dispatch_status', 'sent').gte('published_at', weekAgo).limit(1000),
      supabase.from('brand_social_attempts').select('channel, outcome').gte('started_at', weekAgo).in('outcome', ['failed', 'retry', 'auth', 'uncertain']).limit(1000),
      supabase.from('brand_social_variants').select('channel, planned_at, brand_social_content!inner(code, planned_at, status, approved_by)')
        .eq('dispatch_status', 'pending').in('brand_social_content.status', ['approved', 'sent']).not('brand_social_content.approved_by', 'is', null).limit(1000),
      supabase.from('brand_social_content').select('id', { count: 'exact', head: true }).eq('status', 'in_review'),
      supabase.from('brand_social_variants').select('id', { count: 'exact', head: true })
        .or('dispatch_status.eq.missed,last_error.like.UNCERTAIN%,and(dispatch_status.eq.failed,next_attempt_at.is.null)'),
    ]);
    for (const r of [s, ch, sent, att, pend, rev, dec]) if (r.error) toast.error(r.error.message);
    setSettings((s.data ?? null) as Settings | null);
    const chans = ((ch.data ?? []) as Channel[]);
    setChannels(chans);
    const st: Record<string, { today: number; week: number; failed: number }> = {};
    for (const c of chans) st[c.id] = { today: 0, week: 0, failed: 0 };
    for (const v of (sent.data ?? []) as { channel: string; published_at: string }[]) {
      if (!st[v.channel]) continue;
      st[v.channel].week++;
      if (v.published_at >= todayStart) st[v.channel].today++;
    }
    for (const a of (att.data ?? []) as { channel: string }[]) if (st[a.channel]) st[a.channel].failed++;
    setStats(st);
    const cloud = new Set(chans.filter((c) => CLOUD_ROUTES.includes(c.publish_route)).map((c) => c.id));
    const nowIso = now.toISOString();
    const next = ((pend.data ?? []) as unknown as { channel: string; planned_at: string | null; brand_social_content: { code: string; planned_at: string | null } }[])
      .filter((v) => cloud.has(v.channel))
      .map((v) => ({ channel: v.channel, at: v.planned_at ?? v.brand_social_content.planned_at ?? '', code: v.brand_social_content.code }))
      .filter((v) => v.at && new Date(v.at).toISOString() >= nowIso)
      .sort((a, b) => a.at.localeCompare(b.at)).slice(0, 10);
    setUpcoming(next);
    setToApprove(rev.count ?? 0);
    setNeedsDecision(dec.count ?? 0);
    setLoaded(true);
  }, []);
  useEffect(() => { void load(); }, [load]);

  const setStop = async (stop: boolean) => {
    setBusy(true);
    const { error } = await supabase.rpc('brand_social_emergency_stop', { p_stop: stop, p_reason: stop ? reason.trim() : null });
    setBusy(false);
    if (error) { toast.error(error.message); return; }
    setStopOpen(false); setReason('');
    toast.success(stop ? 'Publishing is stopped. Nothing was deleted.' : 'Publishing is back on.');
    void load();
  };

  if (loaded && !settings) {
    return <p className="text-sm text-red-700 dark:text-red-300">Could not read the publishing settings. Sign in with an admin account and refresh.</p>;
  }
  if (!settings) return <p className="flex items-center gap-2 text-sm text-gray-500"><Loader2 size={16} className="animate-spin" /> Loading…</p>;

  const on = settings.direct_publish_enabled;
  const tickAge = settings.direct_publish_last_tick ? Date.now() - new Date(settings.direct_publish_last_tick).getTime() : Infinity;
  const tickLate = on && tickAge > TICK_LATE_MS;
  const coverage = settings.planner_last_result?.coverage ?? {};

  return (
    <div className="space-y-6">
      <section className={`rounded-xl border p-4 flex flex-wrap items-center justify-between gap-4 ${on ? 'border-green-200 dark:border-green-800 bg-green-50 dark:bg-green-900/20' : 'border-red-200 dark:border-red-800 bg-red-50 dark:bg-red-900/20'}`}>
        <div className="space-y-1 text-sm">
          <p className="text-base font-semibold text-gray-900 dark:text-white">{on ? 'Publishing is on' : 'Publishing is stopped'}</p>
          {!on && settings.stopped_at && <p className="text-gray-700 dark:text-gray-200">Stopped {formatLagos(settings.stopped_at)}{settings.stop_reason ? `: ${settings.stop_reason}` : ''}</p>}
          <p className={tickLate ? 'font-semibold text-red-700 dark:text-red-300' : 'text-gray-600 dark:text-gray-300'}>
            Cloud publisher last ran {settings.direct_publish_last_tick ? formatLagos(settings.direct_publish_last_tick) : 'never'}{tickLate ? '. It should run every 5 minutes.' : ''}
          </p>
        </div>
        <div className="flex gap-2">
          <button type="button" className={btnQuiet} onClick={() => void load()}><RefreshCw size={16} /> Refresh</button>
          {on
            ? <button type="button" className={`${btn} bg-red-600 hover:bg-red-700 text-white`} onClick={() => setStopOpen(true)}><XOctagon size={16} /> Stop all publishing</button>
            : <button type="button" className={`${btn} bg-green-600 hover:bg-green-700 text-white`} disabled={busy} onClick={() => void setStop(false)}><Play size={16} /> Resume publishing</button>}
        </div>
      </section>

      <section className="grid gap-3 sm:grid-cols-2">
        <div className="rounded-xl border border-gray-200 dark:border-gray-700 p-4 text-sm"><p className="text-gray-500">Waiting for approval</p><p className="text-2xl font-semibold text-gray-900 dark:text-white">{toApprove ?? '–'}</p></div>
        <div className="rounded-xl border border-gray-200 dark:border-gray-700 p-4 text-sm"><p className="text-gray-500">Need a decision (Failed tab)</p><p className="text-2xl font-semibold text-gray-900 dark:text-white">{needsDecision ?? '–'}</p></div>
      </section>

      <section className="space-y-2">
        <h3 className="text-lg font-semibold text-gray-900 dark:text-white">Channels</h3>
        <div className="overflow-x-auto rounded-xl border border-gray-200 dark:border-gray-700">
          <table className="min-w-full text-sm">
            <thead className="bg-gray-50 dark:bg-gray-800 text-left text-gray-600 dark:text-gray-300">
              <tr><th className="px-3 py-2">Channel</th><th className="px-3 py-2">Sent by</th><th className="px-3 py-2">Today</th><th className="px-3 py-2">7 days</th><th className="px-3 py-2">Failed tries (7 days)</th><th className="px-3 py-2">Days filled</th></tr>
            </thead>
            <tbody className="divide-y divide-gray-100 dark:divide-gray-800">
              {channels.map((c) => {
                const cloud = CLOUD_ROUTES.includes(c.publish_route);
                const cov = coverage[c.id];
                return (
                  <tr key={c.id}>
                    <td className="px-3 py-2">{c.label ?? c.id}{c.active ? '' : ' (paused)'}</td>
                    <td className="px-3 py-2">{cloud ? 'Cloud engine' : 'Not the cloud engine yet'}</td>
                    <td className="px-3 py-2">{stats[c.id]?.today ?? 0}</td>
                    <td className="px-3 py-2">{stats[c.id]?.week ?? 0}</td>
                    <td className="px-3 py-2">{stats[c.id]?.failed ?? 0}</td>
                    <td className="px-3 py-2">
                      {typeof cov === 'number' ? (
                        <span className="inline-flex items-center gap-2">
                          <span aria-hidden="true" className="relative inline-block h-2 w-24 rounded-full bg-gray-200 dark:bg-gray-700 overflow-hidden">
                            <span className={`block h-full ${cov < settings.reserve_alert_days ? 'bg-amber-500' : 'bg-green-500'}`} style={{ width: `${Math.min(100, (cov / 90) * 100)}%` }} />
                            <span className="absolute top-0 h-full w-0.5 bg-gray-900 dark:bg-white" style={{ left: `${Math.min(100, (settings.reserve_alert_days / 90) * 100)}%` }} />
                          </span>
                          <span>{cov} of 90 days filled{cov < settings.reserve_alert_days ? `, under the ${settings.reserve_alert_days}-day reserve` : ''}</span>
                        </span>
                      ) : cloud ? 'No times switched on' : '–'}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <p className="text-xs text-gray-500">Channels not on the cloud engine are still posted from the office PC (Postiz) or not at all. They move over one by one.</p>
      </section>

      <section className="space-y-2">
        <h3 className="text-lg font-semibold text-gray-900 dark:text-white">Next on the cloud engine</h3>
        {upcoming.length === 0 ? <p className="text-sm text-gray-600 dark:text-gray-300">Nothing approved and scheduled.</p> : (
          <ul className="text-sm divide-y divide-gray-100 dark:divide-gray-800 rounded-xl border border-gray-200 dark:border-gray-700">
            {upcoming.map((u, i) => <li key={`${u.code}-${u.channel}-${i}`} className="px-3 py-2 flex gap-3"><span className="w-40 text-gray-500">{formatLagos(u.at)}</span><span className="w-24">{u.channel}</span><span className="font-medium">{u.code}</span></li>)}
          </ul>
        )}
      </section>

      <ConfirmDialog
        open={stopOpen}
        title="Stop all publishing?"
        message={(
          <div className="space-y-3">
            <p>Nothing is deleted. Posts wait until you resume. Anything whose time passes while stopped follows the missed rules.</p>
            <label className="block text-gray-800 dark:text-gray-100">Why are you stopping it?
              <textarea className="mt-1 w-full rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-900 p-2" rows={2}
                value={reason} onChange={(e) => setReason(e.target.value)} />
            </label>
          </div>
        )}
        confirmLabel="Stop publishing" tone="danger" busy={busy} confirmDisabled={!reason.trim()}
        onConfirm={() => void setStop(true)}
        onCancel={() => { setStopOpen(false); setReason(''); }}
      />
    </div>
  );
}
