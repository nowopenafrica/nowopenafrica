import { useCallback, useEffect, useMemo, useState } from 'react';
import toast from 'react-hot-toast';
import { ChevronLeft, ChevronRight, Download, X } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { formatLagos, lagosDay, lagosLocalToUtc, utcToLagosLocal } from '../../lib/brandSocial';
import { pillarGroup, type EnginePillar } from '../../lib/brandPlanner';
import ConfirmDialog from '../ConfirmDialog';

/**
 * Calendar of channel versions by Lagos day. Drag a waiting post to another
 * day to move it (you then pick the time); click a post for its details.
 * Moves and cancels go through brand_social_variant_action, which is admin
 * only, refuses posts already sent or sending, and logs who did it.
 */

interface Row {
  id: string; channel: string; format: string; dispatch_status: string; planned_at: string | null; published_at: string | null;
  brand_social_content: { id: string; code: string; pillar: string; planned_at: string | null; evergreen: boolean; no_recycle: boolean };
}
interface Item extends Row { at: string }
interface Channel { id: string; label: string; active: boolean; publish_route: string }

const DAY_MS = 86_400_000;
const PILLAR_TONE: Record<EnginePillar, string> = {
  business: 'border-l-blue-500', advertise: 'border-l-amber-500', create: 'border-l-fuchsia-500', africa: 'border-l-green-600', community: 'border-l-gray-400',
};
const btn = 'inline-flex items-center justify-center gap-2 rounded-lg px-4 min-h-[44px] text-sm font-semibold transition disabled:opacity-50';
const btnPrimary = `${btn} bg-blue-600 text-white hover:bg-blue-700`;
const btnQuiet = `${btn} border border-gray-300 dark:border-gray-600 text-gray-800 dark:text-gray-100 hover:bg-gray-50 dark:hover:bg-gray-700`;
const input = 'w-full rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-900 px-3 py-2 text-sm text-gray-900 dark:text-white min-h-[44px]';

/** Lagos midnight (as a UTC ms) of the Monday on or before the given Lagos day. */
function mondayOf(day: string): number {
  const ms = new Date(`${day}T00:00:00+01:00`).getTime();
  const weekday = (new Date(ms + 3_600_000).getUTCDay() + 6) % 7; // 0 = Monday
  return ms - weekday * DAY_MS;
}
const dayLabel = (ms: number) => new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Lagos', weekday: 'short', day: 'numeric', month: 'short' }).format(new Date(ms));
const timeOf = (iso: string) => utcToLagosLocal(iso).slice(11, 16);
// Failed and missed posts are handled in the Failed tab, which warns when a post may already be live.
const movable = (r: Row) => r.dispatch_status === 'pending';

export default function MediaEngineCalendar({ onOpen }: { onOpen: (contentId: string) => void }) {
  const [view, setView] = useState<'week' | 'month'>('week');
  const [start, setStart] = useState(() => mondayOf(lagosDay(new Date())));
  const [rows, setRows] = useState<Item[]>([]);
  const [channels, setChannels] = useState<Channel[]>([]);
  const [loading, setLoading] = useState(true);
  const [moving, setMoving] = useState<{ item: Item; dayMs: number; time: string } | null>(null);
  const [open, setOpen] = useState<Item | null>(null);
  const [cancelling, setCancelling] = useState<Item | null>(null);
  const [busy, setBusy] = useState(false);

  const days = view === 'week' ? 7 : 35;
  const end = start + days * DAY_MS;

  const load = useCallback(async () => {
    setLoading(true);
    const from = new Date(start).toISOString(), to = new Date(end).toISOString();
    const sel = 'id, channel, format, dispatch_status, planned_at, published_at, brand_social_content!inner(id, code, pillar, planned_at, evergreen, no_recycle)';
    const [own, inherited, ch] = await Promise.all([
      supabase.from('brand_social_variants').select(sel).gte('planned_at', from).lt('planned_at', to).limit(1000),
      supabase.from('brand_social_variants').select(sel).is('planned_at', null)
        .gte('brand_social_content.planned_at', from).lt('brand_social_content.planned_at', to).limit(1000),
      supabase.from('brand_social_channels').select('id, label, active, publish_route').order('id'),
    ]);
    const err = own.error ?? inherited.error ?? ch.error;
    if (err) toast.error(err.message);
    const seen = new Map<string, Item>();
    for (const r of [...((own.data ?? []) as unknown as Row[]), ...((inherited.data ?? []) as unknown as Row[])]) {
      const at = r.published_at ?? r.planned_at ?? r.brand_social_content.planned_at;
      if (!at) continue;
      const ms = new Date(at).getTime();
      if (ms < start || ms >= end) continue;
      seen.set(r.id, { ...r, at });
    }
    setRows([...seen.values()].sort((a, b) => a.at.localeCompare(b.at)));
    setChannels(((ch.data ?? []) as Channel[]).filter((c) => c.active));
    setLoading(false);
  }, [start, end]);

  useEffect(() => { void load(); }, [load]);

  const dayList = useMemo(() => Array.from({ length: days }, (_, i) => start + i * DAY_MS), [start, days]);
  const shownChannels = useMemo(() => {
    const used = new Set(rows.map((r) => r.channel));
    return channels.filter((c) => used.has(c.id) || c.publish_route === 'meta_direct' || c.publish_route === 'direct');
  }, [channels, rows]);
  const cell = (ch: string, dayMs: number) => rows.filter((r) => r.channel === ch && lagosDay(r.at) === lagosDay(new Date(dayMs)));

  function onDrop(e: React.DragEvent, dayMs: number) {
    e.preventDefault();
    const id = e.dataTransfer.getData('text/plain');
    const item = rows.find((r) => r.id === id);
    if (!item || !movable(item)) return;
    setMoving({ item, dayMs, time: timeOf(item.at) });
  }

  async function confirmMove() {
    if (!moving) return;
    const when = lagosLocalToUtc(`${lagosDay(new Date(moving.dayMs))}T${moving.time}`);
    if (!when) { toast.error('Pick a time.'); return; }
    setBusy(true);
    const { error } = await supabase.rpc('brand_social_variant_action', { p_variant: moving.item.id, p_action: 'reschedule', p_planned_at: when });
    setBusy(false);
    if (error) { toast.error(error.message); return; }
    toast.success(`Moved to ${formatLagos(when)}.`);
    setMoving(null);
    void load();
  }

  async function cancel(item: Item) {
    setBusy(true);
    const { error } = await supabase.rpc('brand_social_variant_action', { p_variant: item.id, p_action: 'cancel' });
    setBusy(false);
    setCancelling(null);
    if (error) { toast.error(error.message); return; }
    toast.success('Cancelled on that channel.');
    setOpen(null);
    void load();
  }

  async function setFlag(item: Item, field: 'evergreen' | 'no_recycle', value: boolean) {
    const { error } = await supabase.from('brand_social_content').update({ [field]: value }).eq('id', item.brand_social_content.id);
    if (error) { toast.error(error.message); return; }
    const patch = (r: Item) => (r.brand_social_content.id === item.brand_social_content.id
      ? { ...r, brand_social_content: { ...r.brand_social_content, [field]: value } } : r);
    setRows((prev) => prev.map(patch));
    setOpen((o) => (o ? patch(o) : o));
  }

  function exportCsv() {
    const q = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const lines = [['when_lagos', 'channel', 'code', 'format', 'pillar', 'status'].join(',')]
      .concat(rows.map((r) => [utcToLagosLocal(r.at).replace('T', ' '), r.channel, r.brand_social_content.code, r.format, r.brand_social_content.pillar, r.dispatch_status].map(q).join(',')));
    const url = URL.createObjectURL(new Blob([lines.join('\n')], { type: 'text/csv' }));
    const a = document.createElement('a');
    a.href = url; a.download = `brand-calendar-${lagosDay(new Date(start))}.csv`; a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" className={btnQuiet} aria-label="Earlier" onClick={() => setStart((s) => s - days * DAY_MS)}><ChevronLeft size={16} /></button>
        <button type="button" className={btnQuiet} onClick={() => setStart(mondayOf(lagosDay(new Date())))}>This week</button>
        <button type="button" className={btnQuiet} aria-label="Later" onClick={() => setStart((s) => s + days * DAY_MS)}><ChevronRight size={16} /></button>
        <span className="text-sm font-semibold text-gray-900 dark:text-white">{dayLabel(start)} – {dayLabel(end - DAY_MS)}</span>
        <div className="ml-auto flex gap-2">
          {(['week', 'month'] as const).map((v) => (
            <button key={v} type="button" aria-pressed={view === v} onClick={() => setView(v)}
              className={`${btn} ${view === v ? 'bg-gray-900 text-white dark:bg-white dark:text-gray-900' : 'bg-gray-100 dark:bg-gray-800 text-gray-700 dark:text-gray-200'}`}>
              {v === 'week' ? 'Week' : '5 weeks'}
            </button>
          ))}
          <button type="button" className={btnQuiet} onClick={exportCsv} disabled={!rows.length}><Download size={16} /> CSV</button>
        </div>
      </div>
      <p className="text-xs text-gray-500 dark:text-gray-400">Times are Lagos time. Drag a waiting post to another day to move it. Sent posts stay where they ran; failed and missed ones are in the Failed tab.</p>

      {loading ? <p className="text-sm text-gray-500 dark:text-gray-400">Loading…</p> : (
        <div className="overflow-x-auto">
          <table className="min-w-full text-sm border-separate border-spacing-1">
            <thead>
              <tr>
                <th className="text-left text-xs text-gray-500 dark:text-gray-400 font-semibold w-28">Channel</th>
                {dayList.map((d) => <th key={d} className="text-left text-xs text-gray-500 dark:text-gray-400 font-semibold min-w-[8rem]">{dayLabel(d)}</th>)}
              </tr>
            </thead>
            <tbody>
              {shownChannels.map((c) => (
                <tr key={c.id}>
                  <th className="text-left align-top font-semibold text-gray-900 dark:text-white pt-2">{c.label}</th>
                  {dayList.map((d) => (
                    <td key={d} aria-label={`${c.label}, ${dayLabel(d)}`} className="align-top rounded-lg bg-gray-50 dark:bg-gray-800/60 p-1 min-h-[3rem]"
                      onDragOver={(e) => e.preventDefault()} onDrop={(e) => onDrop(e, d)}>
                      <div className="flex flex-col gap-1">
                        {cell(c.id, d).map((r) => (
                          <button key={r.id} type="button" draggable={movable(r)}
                            onDragStart={(e) => { e.dataTransfer.setData('text/plain', r.id); e.dataTransfer.effectAllowed = 'move'; }}
                            onClick={() => setOpen(r)}
                            className={`text-left rounded-md border border-gray-200 dark:border-gray-700 border-l-4 ${PILLAR_TONE[pillarGroup(r.brand_social_content.pillar)]} bg-white dark:bg-gray-900 px-2 min-h-[44px] ${movable(r) ? 'cursor-grab' : 'opacity-70'}`}>
                            <span className="block text-xs font-semibold text-gray-900 dark:text-white">{timeOf(r.at)} {r.brand_social_content.code}</span>
                            <span className="block text-[11px] text-gray-500 dark:text-gray-400">{r.format} · {r.dispatch_status}</span>
                          </button>
                        ))}
                      </div>
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
          {!shownChannels.length && <p className="text-sm text-gray-500 dark:text-gray-400">No channels are on.</p>}
        </div>
      )}

      {moving && (
        <div role="dialog" aria-modal="true" aria-label="Move post" className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-sm rounded-xl bg-white dark:bg-gray-900 p-5 space-y-3">
            <h3 className="font-semibold text-gray-900 dark:text-white">Move {moving.item.brand_social_content.code} to {dayLabel(moving.dayMs)}</h3>
            <label className="block text-sm text-gray-700 dark:text-gray-200" htmlFor="me-move-time">Time (Lagos)</label>
            <input id="me-move-time" type="time" className={input} value={moving.time} onChange={(e) => setMoving((m) => (m ? { ...m, time: e.target.value } : m))} />
            <div className="flex gap-2 justify-end">
              <button type="button" className={btnQuiet} onClick={() => setMoving(null)}>Keep it where it is</button>
              <button type="button" className={btnPrimary} disabled={busy} onClick={() => void confirmMove()}>Move here</button>
            </div>
          </div>
        </div>
      )}

      {open && (
        <div role="dialog" aria-modal="true" aria-label={`Post ${open.brand_social_content.code}`} className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-md rounded-xl bg-white dark:bg-gray-900 p-5 space-y-3">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="font-semibold text-gray-900 dark:text-white">{open.brand_social_content.code}</h3>
                <p className="text-sm text-gray-600 dark:text-gray-300">{channels.find((c) => c.id === open.channel)?.label ?? open.channel} · {open.format} · {formatLagos(open.at)} · {open.dispatch_status}</p>
              </div>
              <button type="button" aria-label="Close" className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center" onClick={() => setOpen(null)}><X size={18} /></button>
            </div>
            <label className="flex items-center gap-2 min-h-[44px] text-sm text-gray-800 dark:text-gray-100">
              <input type="checkbox" checked={open.brand_social_content.evergreen} onChange={(e) => void setFlag(open, 'evergreen', e.target.checked)} />
              Evergreen: may run again later
            </label>
            <label className="flex items-center gap-2 min-h-[44px] text-sm text-gray-800 dark:text-gray-100">
              <input type="checkbox" checked={open.brand_social_content.no_recycle} onChange={(e) => void setFlag(open, 'no_recycle', e.target.checked)} />
              Never recycle this post
            </label>
            <div className="flex flex-wrap gap-2">
              <button type="button" className={btnPrimary} onClick={() => { onOpen(open.brand_social_content.id); setOpen(null); }}>Open in editor</button>
              {movable(open) && <button type="button" className={btnQuiet} onClick={() => setCancelling(open)}>Cancel on this channel</button>}
            </div>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={!!cancelling}
        title="Cancel this post on this channel?"
        message="It will not be published here. The post itself and its other channels stay as they are."
        confirmLabel="Cancel it"
        onConfirm={() => cancelling && void cancel(cancelling)}
        onCancel={() => setCancelling(null)}
      />
    </div>
  );
}
