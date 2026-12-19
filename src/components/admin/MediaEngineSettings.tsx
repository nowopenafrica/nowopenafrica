import { useCallback, useEffect, useMemo, useState } from 'react';
import toast from 'react-hot-toast';
import { Plus, Trash2 } from 'lucide-react';
import { supabase } from '../../lib/supabase';

/**
 * Media engine settings: daily target, pillar mix, recycling and reserve, and
 * the slot grid the planner fills. Switching a time on is what lets the
 * planner give approved posts that time; it never approves anything.
 */

type Pillar = 'business' | 'advertise' | 'create' | 'africa' | 'community';
const PILLARS: { id: Pillar; label: string; hint: string }[] = [
  { id: 'business', label: 'Business', hint: 'Spotlights, discovery, industries' },
  { id: 'advertise', label: 'Advertise', hint: 'Promote and placements' },
  { id: 'create', label: 'Create', hint: 'Creative work and tools' },
  { id: 'africa', label: 'Africa', hint: 'Topics and places' },
  { id: 'community', label: 'Community', hint: 'Education and community' },
];

interface Slot { id: string; channel: string; time_lagos: string; weekdays: number[]; formats: string[]; active: boolean }
interface Channel { id: string; label: string; active: boolean; publish_route: string }

const FORMAT_SETS: Record<string, string[]> = {
  'Posts, reels, carousels': ['post', 'reel', 'carousel'],
  Stories: ['story'],
  Reels: ['reel'],
  'Posts only': ['post'],
};

const input = 'w-full rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-900 px-3 py-2 text-sm text-gray-900 dark:text-white min-h-[44px]';
const labelCls = 'block text-xs font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400 mb-1';
const btn = 'inline-flex items-center justify-center gap-2 rounded-lg px-4 min-h-[44px] text-sm font-semibold transition disabled:opacity-50';
const btnPrimary = `${btn} bg-blue-600 text-white hover:bg-blue-700`;
const btnQuiet = `${btn} border border-gray-300 dark:border-gray-600 text-gray-800 dark:text-gray-100 hover:bg-gray-50 dark:hover:bg-gray-700`;

export default function MediaEngineSettings() {
  const [loaded, setLoaded] = useState(false);
  const [target, setTarget] = useState(12);
  const [recycle, setRecycle] = useState(30);
  const [reserve, setReserve] = useState(14);
  const [mix, setMix] = useState<Record<Pillar, number>>({ business: 35, advertise: 20, create: 20, africa: 15, community: 10 });
  const [slots, setSlots] = useState<Slot[]>([]);
  const [channels, setChannels] = useState<Channel[]>([]);
  const [saving, setSaving] = useState(false);
  const [newSlot, setNewSlot] = useState({ channel: 'facebook', time: '', formats: 'Posts, reels, carousels' });

  const load = useCallback(async () => {
    const [st, sl, ch] = await Promise.all([
      supabase.from('brand_social_settings').select('daily_unit_target, recycle_after_days, reserve_alert_days, pillar_mix').eq('id', true).maybeSingle(),
      supabase.from('brand_social_slots').select('id, channel, time_lagos, weekdays, formats, active').order('channel').order('time_lagos'),
      supabase.from('brand_social_channels').select('id, label, active, publish_route').order('id'),
    ]);
    if (st.error || sl.error || ch.error) toast.error((st.error ?? sl.error ?? ch.error)!.message);
    const s = st.data as { daily_unit_target?: number; recycle_after_days?: number; reserve_alert_days?: number; pillar_mix?: Partial<Record<Pillar, number>> } | null;
    if (s) {
      setTarget(s.daily_unit_target ?? 12);
      setRecycle(s.recycle_after_days ?? 30);
      setReserve(s.reserve_alert_days ?? 14);
      if (s.pillar_mix) setMix({ business: 0, advertise: 0, create: 0, africa: 0, community: 0, ...s.pillar_mix });
    }
    setSlots((sl.data ?? []) as Slot[]);
    setChannels((ch.data ?? []) as Channel[]);
    setLoaded(true);
  }, []);

  useEffect(() => { void load(); }, [load]);

  const total = PILLARS.reduce((n, p) => n + (Number.isFinite(mix[p.id]) ? mix[p.id] : 0), 0);
  const mixOk = total === 100 && PILLARS.every((p) => mix[p.id] >= 0);

  async function save() {
    if (!mixOk) return;
    setSaving(true);
    const { error } = await supabase.from('brand_social_settings').update({
      daily_unit_target: target, recycle_after_days: recycle, reserve_alert_days: reserve, pillar_mix: mix,
    }).eq('id', true);
    setSaving(false);
    if (error) toast.error(error.message); else toast.success('Settings saved.');
  }

  async function setActive(slot: Slot, active: boolean) {
    const { error } = await supabase.from('brand_social_slots').update({ active }).eq('id', slot.id);
    if (error) { toast.error(error.message); return; }
    setSlots((prev) => prev.map((s) => (s.id === slot.id ? { ...s, active } : s)));
  }

  async function setChannelActive(channel: string, active: boolean) {
    const { error } = await supabase.from('brand_social_slots').update({ active }).eq('channel', channel);
    if (error) { toast.error(error.message); return; }
    setSlots((prev) => prev.map((s) => (s.channel === channel ? { ...s, active } : s)));
  }

  async function remove(slot: Slot) {
    const { error } = await supabase.from('brand_social_slots').delete().eq('id', slot.id);
    if (error) { toast.error(error.message); return; }
    setSlots((prev) => prev.filter((s) => s.id !== slot.id));
  }

  async function add() {
    if (!/^([01][0-9]|2[0-3]):[0-5][0-9]$/.test(newSlot.time)) { toast.error('Pick a time.'); return; }
    const { error } = await supabase.from('brand_social_slots').insert({
      channel: newSlot.channel, time_lagos: newSlot.time, formats: FORMAT_SETS[newSlot.formats], active: false,
    });
    if (error) { toast.error(error.message.includes('duplicate') ? 'That channel already has that time.' : error.message); return; }
    setNewSlot((n) => ({ ...n, time: '' }));
    await load();
  }

  const byChannel = useMemo(() => {
    const m = new Map<string, Slot[]>();
    for (const s of slots) m.set(s.channel, [...(m.get(s.channel) ?? []), s]);
    return [...m.entries()];
  }, [slots]);
  const label = (id: string) => channels.find((c) => c.id === id)?.label ?? id;
  const route = (id: string) => channels.find((c) => c.id === id)?.publish_route;

  if (!loaded) return <p className="text-sm text-gray-500 dark:text-gray-400">Loading…</p>;

  return (
    <div className="space-y-6">
      <section className="rounded-xl border border-gray-200 dark:border-gray-700 p-4 space-y-4">
        <h3 className="font-semibold text-gray-900 dark:text-white">Plan</h3>
        <div className="grid gap-4 sm:grid-cols-3">
          <div>
            <label className={labelCls} htmlFor="me-target">Units a day</label>
            <input id="me-target" type="number" min={0} max={50} className={input} value={target} onChange={(e) => setTarget(Number(e.target.value))} />
            <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">A target to plan against. The times switched on below decide how many posts go out.</p>
          </div>
          <div>
            <label className={labelCls} htmlFor="me-recycle">Recycle after (days)</label>
            <input id="me-recycle" type="number" min={7} max={365} className={input} value={recycle} onChange={(e) => setRecycle(Number(e.target.value))} />
          </div>
          <div>
            <label className={labelCls} htmlFor="me-reserve">Warn when fewer days are filled than</label>
            <input id="me-reserve" type="number" min={1} max={90} className={input} value={reserve} onChange={(e) => setReserve(Number(e.target.value))} />
          </div>
        </div>
        <fieldset>
          <legend className={labelCls}>Pillar mix (per cent of each channel's week)</legend>
          <div className="grid gap-3 sm:grid-cols-5">
            {PILLARS.map((p) => (
              <div key={p.id}>
                <label className="block text-sm text-gray-800 dark:text-gray-100" htmlFor={`me-mix-${p.id}`}>{p.label}<span className="sr-only"> share</span></label>
                <input id={`me-mix-${p.id}`} type="number" min={0} max={100} className={input} value={mix[p.id]}
                  onChange={(e) => setMix((m) => ({ ...m, [p.id]: Number(e.target.value) }))} />
                <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">{p.hint}</p>
              </div>
            ))}
          </div>
          <p className={`text-sm mt-2 ${mixOk ? 'text-gray-500 dark:text-gray-400' : 'text-red-700 dark:text-red-300'}`} role={mixOk ? undefined : 'alert'}>
            {mixOk ? `Adds up to ${total}.` : 'The mix must add up to 100'}
          </p>
        </fieldset>
        <button type="button" className={btnPrimary} disabled={!mixOk || saving} onClick={() => void save()}>Save settings</button>
      </section>

      <section className="rounded-xl border border-gray-200 dark:border-gray-700 p-4 space-y-4">
        <div>
          <h3 className="font-semibold text-gray-900 dark:text-white">Times the planner fills (Lagos)</h3>
          <p className="text-sm text-gray-600 dark:text-gray-300 mt-1">
            Switching a time on lets the planner give it an approved post. It never approves anything for you. Only Facebook and
            Instagram are on the cloud publisher today; other channels' times are kept for when they move.
          </p>
        </div>
        {byChannel.map(([ch, list]) => (
          <div key={ch} className="space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <h4 className="font-semibold text-sm text-gray-900 dark:text-white">{label(ch)}</h4>
              <span className="text-xs text-gray-500 dark:text-gray-400">{list.filter((s) => s.active).length} of {list.length} on
                {route(ch) !== 'meta_direct' && route(ch) !== 'direct' ? ' · not on the cloud publisher yet' : ''}</span>
              <button type="button" className={btnQuiet} onClick={() => void setChannelActive(ch, true)}>All on</button>
              <button type="button" className={btnQuiet} onClick={() => void setChannelActive(ch, false)}>All off</button>
            </div>
            <ul className="flex flex-wrap gap-2">
              {list.map((s) => (
                <li key={s.id} className="flex items-center gap-1 rounded-lg border border-gray-200 dark:border-gray-700 pl-3">
                  <label className="flex items-center gap-2 min-h-[44px] text-sm text-gray-800 dark:text-gray-100">
                    <input type="checkbox" checked={s.active} onChange={(e) => void setActive(s, e.target.checked)} aria-label={`${label(s.channel)} ${s.time_lagos}`} />
                    {s.time_lagos}
                    <span className="text-xs text-gray-500 dark:text-gray-400">{s.formats.join(', ')}</span>
                  </label>
                  <button type="button" className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center text-gray-500 hover:text-red-600"
                    aria-label={`Remove ${label(s.channel)} ${s.time_lagos}`} onClick={() => void remove(s)}><Trash2 size={16} /></button>
                </li>
              ))}
            </ul>
          </div>
        ))}
        <div className="grid gap-3 sm:grid-cols-4 items-end">
          <div>
            <label className={labelCls} htmlFor="me-new-channel">Channel</label>
            <select id="me-new-channel" className={input} value={newSlot.channel} onChange={(e) => setNewSlot((n) => ({ ...n, channel: e.target.value }))}>
              {channels.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
            </select>
          </div>
          <div>
            <label className={labelCls} htmlFor="me-new-time">Time (Lagos)</label>
            <input id="me-new-time" type="time" className={input} value={newSlot.time} onChange={(e) => setNewSlot((n) => ({ ...n, time: e.target.value }))} />
          </div>
          <div>
            <label className={labelCls} htmlFor="me-new-formats">Formats</label>
            <select id="me-new-formats" className={input} value={newSlot.formats} onChange={(e) => setNewSlot((n) => ({ ...n, formats: e.target.value }))}>
              {Object.keys(FORMAT_SETS).map((k) => <option key={k}>{k}</option>)}
            </select>
          </div>
          <button type="button" className={btnQuiet} onClick={() => void add()}><Plus size={16} /> Add time</button>
        </div>
      </section>
    </div>
  );
}
