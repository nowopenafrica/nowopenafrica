import { useCallback, useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import { Download, Loader2, RefreshCw } from 'lucide-react';

import { supabase } from '../../lib/supabase';
import { formatLagos, lagosLocalToUtc } from '../../lib/brandSocial';
import ConfirmDialog from '../ConfirmDialog';

/**
 * Failed, missed and uncertain posts, one channel version per row, plus the
 * log of every publishing attempt. Actions go through the admin-only
 * brand_social_variant_action function, which records who did what.
 */

interface Row {
  id: string; channel: string; format: string | null; dispatch_status: string; attempts: number;
  planned_at: string | null; last_error: string | null; updated_at: string; next_attempt_at: string | null;
  brand_social_content: { code: string; planned_at: string | null; caption: string } | null;
}

interface Attempt {
  id: number; channel: string; route: string; trigger: string | null; started_at: string; finished_at: string | null;
  outcome: string; error: string | null; external_post_id: string | null;
}

const btn = 'inline-flex items-center justify-center gap-2 rounded-lg px-3 min-h-[44px] text-sm font-semibold transition disabled:opacity-50';
const btnQuiet = `${btn} border border-gray-300 dark:border-gray-600 text-gray-800 dark:text-gray-100 hover:bg-gray-50 dark:hover:bg-gray-700`;

const isUncertain = (r: Row) => (r.last_error ?? '').startsWith('UNCERTAIN');

function kind(r: Row): string {
  if (r.dispatch_status === 'missed') return 'Missed';
  if (isUncertain(r)) return 'Uncertain';
  if ((r.last_error ?? '').startsWith('RECONNECT')) return 'Reconnect';
  return 'Failed';
}

function csvCell(v: unknown): string {
  const s = v === null || v === undefined ? '' : String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export default function MediaEngineFailed() {
  const [rows, setRows] = useState<Row[] | null>(null);
  const [attempts, setAttempts] = useState<Attempt[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [confirmRetry, setConfirmRetry] = useState<Row | null>(null);
  const [confirmCancel, setConfirmCancel] = useState<Row | null>(null);
  const [resched, setResched] = useState<{ id: string; when: string } | null>(null);

  const load = useCallback(async () => {
    const [{ data, error }, { data: log, error: le }] = await Promise.all([
      supabase.from('brand_social_variants')
        .select('id, channel, format, dispatch_status, attempts, planned_at, last_error, updated_at, next_attempt_at, brand_social_content(code, planned_at, caption)')
        .or('dispatch_status.eq.missed,last_error.like.UNCERTAIN%,and(dispatch_status.eq.failed,next_attempt_at.is.null)')
        .order('updated_at', { ascending: false }).limit(200),
      supabase.from('brand_social_attempts')
        .select('id, channel, route, trigger, started_at, finished_at, outcome, error, external_post_id')
        .order('started_at', { ascending: false }).limit(200),
    ]);
    if (error) toast.error(error.message);
    if (le) toast.error(le.message);
    setRows((data ?? []) as unknown as Row[]);
    setAttempts((log ?? []) as unknown as Attempt[]);
  }, []);
  useEffect(() => { void load(); }, [load]);

  const act = async (r: Row, action: 'retry' | 'reschedule' | 'cancel', plannedAt: string | null = null) => {
    setBusy(r.id);
    const { error } = await supabase.rpc('brand_social_variant_action', { p_variant: r.id, p_action: action, p_planned_at: plannedAt });
    setBusy(null); setConfirmRetry(null); setConfirmCancel(null); setResched(null);
    if (error) { toast.error(error.message); return; }
    toast.success(action === 'retry' ? 'It goes out on the next run (within 5 minutes).'
      : action === 'reschedule' ? `Rescheduled for ${formatLagos(plannedAt)} Lagos.` : 'Cancelled. It will not go out.');
    void load();
  };

  const downloadLog = () => {
    const head = ['started_at', 'finished_at', 'channel', 'route', 'trigger', 'outcome', 'error', 'external_post_id'];
    const body = attempts.map((a) => head.map((k) => csvCell((a as unknown as Record<string, unknown>)[k])).join(','));
    const blob = new Blob([[head.join(','), ...body].join('\n')], { type: 'text/csv' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = `nowopen-publishing-log-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click(); URL.revokeObjectURL(a.href);
  };

  if (rows === null) return <p className="flex items-center gap-2 text-sm text-gray-500"><Loader2 size={16} className="animate-spin" /> Loading…</p>;

  return (
    <div className="space-y-8">
      <section className="space-y-3">
        <div className="flex items-center justify-between gap-3">
          <h3 className="text-lg font-semibold text-gray-900 dark:text-white">Needs a decision ({rows.length})</h3>
          <button type="button" className={btnQuiet} onClick={() => void load()}><RefreshCw size={16} /> Refresh</button>
        </div>
        {rows.length === 0 && <p className="text-sm text-gray-600 dark:text-gray-300">Nothing failed, missed or uncertain.</p>}
        <ul className="divide-y divide-gray-200 dark:divide-gray-700 rounded-xl border border-gray-200 dark:border-gray-700">
          {rows.map((r) => {
            const when = r.planned_at ?? r.brand_social_content?.planned_at ?? null;
            return (
              <li key={r.id} className="p-4 space-y-2">
                <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1 text-sm">
                  <span className="font-semibold text-gray-900 dark:text-white">{r.brand_social_content?.code ?? r.id.slice(0, 8)}</span>
                  <span className="text-gray-700 dark:text-gray-200">{r.channel}{r.format ? ` · ${r.format}` : ''}</span>
                  <span className="rounded-full bg-amber-100 dark:bg-amber-900/40 px-2 py-0.5 text-xs font-semibold text-amber-900 dark:text-amber-100">{kind(r)}</span>
                  <span className="text-gray-500">was due {formatLagos(when)}</span>
                </div>
                {r.last_error && <p className="text-sm text-gray-700 dark:text-gray-300">{r.last_error}</p>}
                <p className="text-sm text-gray-500 line-clamp-2">{r.brand_social_content?.caption}</p>
                {resched?.id === r.id ? (
                  <div className="flex flex-wrap items-end gap-2">
                    <label className="text-sm text-gray-700 dark:text-gray-200">New time (Lagos)
                      <input type="datetime-local" className="ml-2 rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 px-2 min-h-[44px]"
                        value={resched.when} onChange={(e) => setResched({ id: r.id, when: e.target.value })} />
                    </label>
                    <button type="button" className={btnQuiet} disabled={busy === r.id || !lagosLocalToUtc(resched.when)}
                      onClick={() => void act(r, 'reschedule', lagosLocalToUtc(resched.when))}>Save time</button>
                    <button type="button" className={btnQuiet} onClick={() => setResched(null)}>Close</button>
                  </div>
                ) : (
                  <div className="flex flex-wrap gap-2">
                    <button type="button" className={btnQuiet} disabled={busy === r.id}
                      onClick={() => (isUncertain(r) ? setConfirmRetry(r) : void act(r, 'retry'))}>Retry now</button>
                    <button type="button" className={btnQuiet} disabled={busy === r.id} onClick={() => setResched({ id: r.id, when: '' })}>Reschedule</button>
                    <button type="button" className={btnQuiet} disabled={busy === r.id} onClick={() => setConfirmCancel(r)}>Cancel</button>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      </section>

      <section className="space-y-3">
        <div className="flex items-center justify-between gap-3">
          <h3 className="text-lg font-semibold text-gray-900 dark:text-white">Activity log (last {attempts.length})</h3>
          <button type="button" className={btnQuiet} onClick={downloadLog} disabled={!attempts.length}><Download size={16} /> Download CSV</button>
        </div>
        <div className="overflow-x-auto rounded-xl border border-gray-200 dark:border-gray-700">
          <table className="min-w-full text-sm">
            <thead className="bg-gray-50 dark:bg-gray-800 text-left text-gray-600 dark:text-gray-300">
              <tr><th className="px-3 py-2">When (Lagos)</th><th className="px-3 py-2">Channel</th><th className="px-3 py-2">Outcome</th><th className="px-3 py-2">By</th><th className="px-3 py-2">Detail</th></tr>
            </thead>
            <tbody className="divide-y divide-gray-100 dark:divide-gray-800">
              {attempts.map((a) => (
                <tr key={a.id}>
                  <td className="px-3 py-2 whitespace-nowrap">{formatLagos(a.started_at)}</td>
                  <td className="px-3 py-2">{a.channel}</td>
                  <td className="px-3 py-2">{a.outcome}</td>
                  <td className="px-3 py-2">{a.trigger ?? ''}</td>
                  <td className="px-3 py-2 text-gray-600 dark:text-gray-300">{a.error ?? a.external_post_id ?? ''}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <ConfirmDialog
        open={Boolean(confirmRetry)}
        title="Check the channel first"
        message={<>The last try on {confirmRetry?.channel} ended without an answer. Open the channel: did it already post? If it did, retrying posts it twice. Cancel this one instead.</>}
        confirmLabel="Retry anyway" tone="danger" busy={busy === confirmRetry?.id}
        onConfirm={() => confirmRetry && void act(confirmRetry, 'retry')}
        onCancel={() => setConfirmRetry(null)}
      />
      <ConfirmDialog
        open={Boolean(confirmCancel)}
        title="Cancel this post on this channel?"
        message="It will not go out. The post itself and its other channels are not changed."
        confirmLabel="Cancel it" tone="danger" busy={busy === confirmCancel?.id}
        onConfirm={() => confirmCancel && void act(confirmCancel, 'cancel')}
        onCancel={() => setConfirmCancel(null)}
      />
    </div>
  );
}
