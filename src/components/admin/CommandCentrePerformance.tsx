import { useCallback, useEffect, useMemo, useState } from 'react';
import toast from 'react-hot-toast';
import { AlertTriangle, ExternalLink, Loader2, RefreshCw } from 'lucide-react';

import { supabase } from '../../lib/supabase';
import { formatLagos } from '../../lib/brandSocial';
import GrowthOverview from './GrowthOverview';
import { engagementRate, platformReportsNothing, summarise, topPosts, type PostMetric } from '../../lib/contentCommandCentre';

/**
 * Performance — what Facebook and Instagram actually report for NowOpen Africa's own posts,
 * collected by brand-social-insights (daily 05:30 Lagos, or "Collect now"). Posts are linked to
 * the Brand Social draft they came from, so results group by series, pillar and format.
 * Numbers are Meta's, never estimated; a platform that reports nothing is said so plainly.
 */

interface MetricRow extends PostMetric {
  id: string; platform_post_id: string; permalink: string | null; posted_at: string; media_type: string | null;
  caption_head: string | null; fetched_at: string; insights_error: string | null; content_id: string | null;
  content: { code: string; pillar: string; hook: string | null; series: { name: string } | null } | null;
}

type GroupBy = 'series' | 'pillar' | 'format';
const btn = 'inline-flex items-center justify-center gap-2 rounded-lg px-4 min-h-[44px] text-sm font-semibold transition disabled:opacity-50';
const btnPrimary = `${btn} bg-blue-600 text-white hover:bg-blue-700`;
const btnQuiet = `${btn} border border-gray-300 dark:border-gray-600 text-gray-800 dark:text-gray-100 hover:bg-gray-50 dark:hover:bg-gray-700`;
const n0 = (v: number | null | undefined) => (v == null ? '–' : Math.round(v).toLocaleString('en-GB'));
const pct = (v: number | null) => (v == null ? '–' : `${(v * 100).toFixed(1)}%`);

async function fnError(error: unknown): Promise<string> {
  const ctx = (error as { context?: Response })?.context;
  if (ctx && typeof ctx.json === 'function') {
    try { const b = await ctx.json(); if (b?.error) return String(b.error); } catch { /* fall through */ }
  }
  return (error as Error)?.message ?? 'Something went wrong.';
}

export default function CommandCentrePerformance() {
  const [rows, setRows] = useState<MetricRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState<string | null>(null);
  const [platform, setPlatform] = useState<'instagram' | 'facebook'>('instagram');
  const [groupBy, setGroupBy] = useState<GroupBy>('pillar');
  const [collecting, setCollecting] = useState(false);

  const load = useCallback(async () => {
    setLoading(true); setErr(null);
    const since = new Date(Date.now() - 90 * 86400_000).toISOString();
    const { data, error } = await supabase.from('brand_social_post_metrics')
      .select('id, platform, platform_post_id, permalink, posted_at, media_type, caption_head, reach, views, likes, comments, shares, saves, clicks, insights_error, fetched_at, content_id, '
        + 'content:brand_social_content(code, pillar, hook, series:brand_social_series(name))')
      .gte('posted_at', since).order('posted_at', { ascending: false }).limit(1000);
    if (error) { setErr(error.message); setLoading(false); return; }
    setRows((data ?? []) as unknown as MetricRow[]);
    setLoading(false);
  }, []);
  useEffect(() => { void load(); }, [load]);

  async function collectNow() {
    setCollecting(true);
    const { data, error } = await supabase.functions.invoke('brand-social-insights', { body: { action: 'collect', days: 30, maxPosts: 400 } });
    setCollecting(false);
    if (error) { toast.error(`Not collected: ${await fnError(error)}`); return; }
    const d = data as { facebook?: { posts: number }; instagram?: { posts: number }; newlyMatched?: number };
    toast.success(`Collected ${d.facebook?.posts ?? 0} Facebook and ${d.instagram?.posts ?? 0} Instagram posts`);
    void load();
  }

  const mine = useMemo(() => rows.filter((r) => r.platform === platform), [rows, platform]);
  const lastFetched = useMemo(() => rows.reduce<string | null>((a, r) => (!a || r.fetched_at > a ? r.fetched_at : a), null), [rows]);
  const fbSilent = useMemo(() => platformReportsNothing(rows, 'facebook'), [rows]);
  const unmatched = mine.filter((r) => !r.content_id).length;
  const keyOf = (r: MetricRow) => groupBy === 'series' ? (r.content?.series?.name ?? (r.content ? 'No series (older posts)' : 'Not matched to a draft'))
    : groupBy === 'pillar' ? (r.content?.pillar ?? 'Not matched to a draft')
    : (r.media_type ?? 'Post');
  const groups = useMemo(() => summarise(mine, keyOf), [mine, groupBy]); // eslint-disable-line react-hooks/exhaustive-deps
  const total = useMemo(() => summarise(mine, () => 'all')[0], [mine]);
  const top = useMemo(() => topPosts(mine, 10), [mine]);

  if (loading) return <div className="flex items-center gap-2 text-sm text-gray-600 dark:text-gray-300 p-6"><Loader2 className="animate-spin" size={16} /> Loading performance…</div>;
  if (err) return (
    <div className="rounded-xl border border-red-200 dark:border-red-800 bg-red-50 dark:bg-red-900/20 p-4 text-sm text-red-900 dark:text-red-100">
      <p className="font-semibold">Could not load performance.</p><p className="mt-1">{err}</p>
      <button type="button" onClick={() => void load()} className={`${btnQuiet} mt-3`}><RefreshCw size={16} /> Try again</button>
    </div>
  );

  return (
    <div className="space-y-4">
      <GrowthOverview />
      <hr className="border-gray-200 dark:border-gray-700" />
      <div className="flex flex-wrap items-center gap-2">
        {(['instagram', 'facebook'] as const).map((p) => (
          <button key={p} type="button" aria-pressed={platform === p} onClick={() => setPlatform(p)} className={platform === p ? btnPrimary : btnQuiet}>
            {p === 'instagram' ? 'Instagram' : 'Facebook'}
          </button>
        ))}
        <label className="sr-only" htmlFor="cc-group">Group by</label>
        <select id="cc-group" value={groupBy} onChange={(e) => setGroupBy(e.target.value as GroupBy)}
          className="rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-900 px-3 py-2 text-sm min-h-[44px] text-gray-900 dark:text-white">
          <option value="pillar">Group by pillar</option>
          <option value="series">Group by series</option>
          <option value="format">Group by format</option>
        </select>
        <button type="button" onClick={() => void collectNow()} disabled={collecting} className={btnQuiet}>
          {collecting ? <Loader2 className="animate-spin" size={16} /> : <RefreshCw size={16} />} Collect now
        </button>
        <span className="text-xs text-gray-500 dark:text-gray-400">
          Last collected {lastFetched ? formatLagos(lastFetched) : 'never'} · collects daily at 05:30 · last 90 days shown
        </span>
      </div>

      {platform === 'facebook' && fbSilent && (
        <div className="rounded-xl border border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-900/20 p-4 text-sm text-amber-900 dark:text-amber-100 flex gap-3">
          <AlertTriangle size={18} className="flex-none mt-0.5" />
          <p>Facebook returned these posts but reports no reach, views, reactions or comments for any of them. Either nobody is seeing the Page’s posts, or Meta’s new view metrics are not filled in yet. Check one post in Meta Business Suite before drawing conclusions.</p>
        </div>
      )}

      {total && (
        <div className="grid grid-cols-2 sm:grid-cols-7 gap-2">
          {[['Posts', n0(total.posts)], ['Average reach', n0(total.avgReach)], ['Best reach', n0(total.bestReach)], ['Views', n0(total.views)],
            ['Likes', n0(total.likes)], ['Shares', n0(total.shares)], ['Saves', n0(total.saves)]].map(([l, v]) => (
            <div key={l} className="rounded-lg border border-gray-200 dark:border-gray-700 p-3">
              <div className="text-xs text-gray-500 dark:text-gray-400">{l}</div>
              <div className="text-2xl font-bold text-gray-900 dark:text-white">{v}</div>
            </div>
          ))}
        </div>
      )}

      <div className="overflow-x-auto rounded-xl border border-gray-200 dark:border-gray-700">
        <table className="w-full text-sm">
          <thead className="bg-gray-50 dark:bg-gray-800 text-left text-xs text-gray-600 dark:text-gray-300">
            <tr>{['', 'Posts', 'With reach', 'Avg reach', 'Best', 'Views', 'Likes', 'Comments', 'Shares', 'Saves', 'Engagement'].map((h) => <th key={h} className="px-3 py-2 font-semibold">{h}</th>)}</tr>
          </thead>
          <tbody>
            {groups.map((g) => (
              <tr key={g.key} className="border-t border-gray-100 dark:border-gray-800 text-gray-800 dark:text-gray-100">
                <td className="px-3 py-2 font-semibold">{g.key}</td>
                <td className="px-3 py-2">{g.posts}</td><td className="px-3 py-2">{g.withReach}</td>
                <td className="px-3 py-2">{n0(g.avgReach)}</td><td className="px-3 py-2">{n0(g.bestReach)}</td><td className="px-3 py-2">{n0(g.views)}</td>
                <td className="px-3 py-2">{g.likes}</td><td className="px-3 py-2">{g.comments}</td>
                <td className="px-3 py-2">{g.shares}</td><td className="px-3 py-2">{g.saves}</td>
                <td className="px-3 py-2">{pct(g.engagement)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="text-xs text-gray-500 dark:text-gray-400">
        Averages count only posts with a reach figure. Engagement = likes, comments, shares and saves per person reached.
        {unmatched > 0 && ` ${unmatched} ${platform === 'instagram' ? 'Instagram' : 'Facebook'} posts could not be linked to a Brand Social draft (posted another way, or the caption was changed).`}
      </p>

      <section>
        <h3 className="text-sm font-bold text-gray-900 dark:text-white mb-2">Top posts {platform === 'facebook' ? 'by views' : 'by reach'}</h3>
        {top.length === 0 ? <p className="text-sm text-gray-600 dark:text-gray-300">No post on this platform has reach or views yet.</p> : (
          <ol className="space-y-2">
            {top.map((r) => (
              <li key={r.id} className="rounded-lg border border-gray-200 dark:border-gray-700 p-3 text-sm">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold text-gray-900 dark:text-white">{n0(r.reach)} reached · {n0(r.views)} views · {r.likes ?? 0} likes · {r.saves ?? 0} saves · {pct(engagementRate(r))}</span>
                  <span className="text-xs text-gray-500 dark:text-gray-400">{r.media_type ?? 'Post'} · {formatLagos(r.posted_at)}{r.content ? ` · ${r.content.code}` : ''}</span>
                </div>
                <p className="mt-1 text-gray-700 dark:text-gray-200 line-clamp-2">{r.content?.hook || r.caption_head || '(no caption)'}</p>
                {r.permalink && <a href={r.permalink} target="_blank" rel="noopener noreferrer" className="mt-1 inline-flex items-center gap-1 text-xs text-blue-600 hover:underline min-h-[44px]">Open the post <ExternalLink size={12} /></a>}
              </li>
            ))}
          </ol>
        )}
      </section>
    </div>
  );
}
