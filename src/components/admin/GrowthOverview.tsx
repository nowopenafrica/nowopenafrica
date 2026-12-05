import { useCallback, useEffect, useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle2, CircleSlash, Loader2 } from 'lucide-react';

import { supabase } from '../../lib/supabase';
import { formatLagos } from '../../lib/brandSocial';
import {
  PLATFORM_STATUS, growthFlags, postsPerDay, retentionSummary, windowTotals,
  type AccountDay, type RetentionPost,
} from '../../lib/growthMetrics';

/**
 * Growth overview (Growth Engine phase 1). Every figure is what the platform reported, collected by
 * brand-social-insights into brand_social_account_daily / brand_social_post_metrics. A dash means
 * "the platform did not report this", never zero. Platforms we cannot read yet say why.
 */

const n0 = (v: number | null | undefined) => (v == null ? '–' : Math.round(v).toLocaleString('en-GB'));
const pct = (v: number | null | undefined) => (v == null ? '–' : `${Math.round(v * 100)}%`);
const secs = (ms: number | null | undefined) => (ms == null ? '–' : `${(ms / 1000).toFixed(1)} s`);
const WINDOW = 14;

export default function GrowthOverview() {
  const [days, setDays] = useState<AccountDay[]>([]);
  const [posts, setPosts] = useState<RetentionPost[]>([]);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true); setErr(null);
    const sinceDay = new Date(Date.now() - (WINDOW + 1) * 86400_000).toISOString().slice(0, 10);
    const sincePost = new Date(Date.now() - WINDOW * 86400_000).toISOString();
    const [d, p] = await Promise.all([
      supabase.from('brand_social_account_daily')
        .select('platform, day, followers, following, new_followers, reach, reach_followers, reach_non_followers, views, interactions, accounts_engaged, profile_link_taps, errors, fetched_at')
        .gte('day', sinceDay).order('day', { ascending: false }).limit(500),
      supabase.from('brand_social_post_metrics')
        .select('platform, posted_at, media_type, reach, skip_rate, avg_watch_ms, saves, shares, follows')
        .gte('posted_at', sincePost).limit(1000),
    ]);
    if (d.error || p.error) { setErr((d.error ?? p.error)!.message); setLoading(false); return; }
    setDays((d.data ?? []) as AccountDay[]);
    setPosts((p.data ?? []) as RetentionPost[]);
    setLoading(false);
  }, []);
  useEffect(() => { void load(); }, [load]);

  const ig = useMemo(() => days.filter((d) => d.platform === 'instagram'), [days]);
  const igCompleted = useMemo(() => ig.filter((d) => d.reach != null || d.views != null || d.profile_link_taps != null), [ig]);
  const igPosts = useMemo(() => posts.filter((p) => p.platform === 'instagram'), [posts]);
  const totals = useMemo(() => windowTotals(ig), [ig]);
  const retention = useMemo(() => retentionSummary(igPosts), [igPosts]);
  const flags = useMemo(() => growthFlags(igCompleted.length ? ig : [], igPosts), [ig, igCompleted, igPosts]);
  const perDay = useMemo(() => postsPerDay(igPosts), [igPosts]);
  const latestFollowers = (platform: string) =>
    days.filter((d) => d.platform === platform && d.followers != null).sort((a, b) => b.day.localeCompare(a.day))[0];

  if (loading) return <div className="flex items-center gap-2 text-sm text-gray-600 dark:text-gray-300 p-4"><Loader2 className="animate-spin" size={16} /> Loading growth overview…</div>;
  if (err) return <p className="rounded-xl border border-red-200 dark:border-red-800 bg-red-50 dark:bg-red-900/20 p-4 text-sm text-red-900 dark:text-red-100">Could not load the growth overview: {err}</p>;

  return (
    <section className="space-y-4" aria-labelledby="growth-overview-h">
      <div>
        <h3 id="growth-overview-h" className="text-base font-bold text-gray-900 dark:text-white">Growth overview</h3>
        <p className="text-xs text-gray-500 dark:text-gray-400">Last {WINDOW} days. Every number is what the platform reported. A dash means the platform did not report it.</p>
      </div>

      {flags.length > 0 && (
        <div className="rounded-xl border border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-900/20 p-4 text-sm text-amber-900 dark:text-amber-100">
          <p className="font-semibold flex items-center gap-2"><AlertTriangle size={16} /> What the Instagram numbers say</p>
          <ul className="mt-2 list-disc pl-5 space-y-1">{flags.map((f) => <li key={f}>{f}</li>)}</ul>
        </div>
      )}

      <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-2">
        {PLATFORM_STATUS.map((s) => {
          const f = latestFollowers(s.platform);
          return (
            <div key={s.platform} className="rounded-lg border border-gray-200 dark:border-gray-700 p-3">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-gray-700 dark:text-gray-200">
                {s.availability === 'collected' ? <CheckCircle2 size={14} className="text-green-600" aria-hidden /> : <CircleSlash size={14} className="text-gray-400" aria-hidden />}
                {s.label}
              </div>
              <div className="mt-1 text-xl font-bold text-gray-900 dark:text-white">{f ? n0(f.followers) : '–'}</div>
              <div className="text-[11px] text-gray-500 dark:text-gray-400">{f ? `followers · ${f.day}` : s.availability === 'collected' ? 'followers not collected yet' : 'not measured'}</div>
              <p className="mt-1 text-[11px] leading-snug text-gray-500 dark:text-gray-400">{s.why}</p>
            </div>
          );
        })}
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2">
        {([
          ['IG reach', n0(totals.reach)], ['From followers', n0(totals.reachFollowers)], ['From non-followers', n0(totals.reachNonFollowers)],
          ['Views', n0(totals.views)], ['Interactions', n0(totals.interactions)], ['Profile link taps', n0(totals.linkTaps)],
          ['Followers seeing anything / day', pct(totals.followerReachShare)],
        ] as const).map(([l, v]) => (
          <div key={l} className="rounded-lg border border-gray-200 dark:border-gray-700 p-3">
            <div className="text-xs text-gray-500 dark:text-gray-400">{l}</div>
            <div className="text-2xl font-bold text-gray-900 dark:text-white">{v}</div>
          </div>
        ))}
      </div>

      <div className="rounded-xl border border-gray-200 dark:border-gray-700 p-4">
        <h4 className="text-sm font-bold text-gray-900 dark:text-white">Reel retention (Instagram)</h4>
        {retention.measured === 0 ? (
          <p className="mt-1 text-sm text-gray-600 dark:text-gray-300">No reel has a skip rate yet. It is collected from the next run on.</p>
        ) : (
          <p className="mt-1 text-sm text-gray-700 dark:text-gray-200">
            {retention.measured} of {retention.reels} reels measured. Median 3-second skip <strong>{pct(retention.medianSkip)}</strong>,
            median watch <strong>{secs(retention.medianWatchMs)}</strong>. <strong>{retention.overGate}</strong> are above the {pct(retention.gate)} skip gate.
          </p>
        )}
      </div>

      <div className="overflow-x-auto rounded-xl border border-gray-200 dark:border-gray-700">
        <table className="w-full text-sm">
          <caption className="sr-only">Instagram by day</caption>
          <thead className="bg-gray-50 dark:bg-gray-800 text-left text-xs text-gray-600 dark:text-gray-300">
            <tr>{['Day', 'Posts', 'Reach', 'Followers reached', 'Non-followers', 'Views', 'Interactions', 'Link taps', 'Followers'].map((h) => <th key={h} scope="col" className="px-3 py-2 font-semibold">{h}</th>)}</tr>
          </thead>
          <tbody>
            {ig.length === 0 ? (
              <tr><td colSpan={9} className="px-3 py-3 text-gray-600 dark:text-gray-300">No daily account figures yet. They arrive with the next collection.</td></tr>
            ) : ig.map((d) => (
              <tr key={d.day} className="border-t border-gray-100 dark:border-gray-800 text-gray-800 dark:text-gray-100">
                <td className="px-3 py-2 font-semibold whitespace-nowrap">{d.day}</td>
                <td className="px-3 py-2">{perDay.get(d.day) ?? 0}</td>
                <td className="px-3 py-2">{n0(d.reach)}</td><td className="px-3 py-2">{n0(d.reach_followers)}</td>
                <td className="px-3 py-2">{n0(d.reach_non_followers)}</td><td className="px-3 py-2">{n0(d.views)}</td>
                <td className="px-3 py-2">{n0(d.interactions)}</td><td className="px-3 py-2">{n0(d.profile_link_taps)}</td>
                <td className="px-3 py-2">{n0(d.followers)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {ig[0] && <p className="text-xs text-gray-500 dark:text-gray-400">Account figures last collected {formatLagos(ig[0].fetched_at)}. Today’s row only has the follower count until the day is over.</p>}
    </section>
  );
}
