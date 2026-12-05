/**
 * Growth Engine phase 1 — pure helpers behind the Growth overview (Brand social → Command Centre →
 * Performance). Inputs are rows of brand_social_account_daily and brand_social_post_metrics as
 * collected by brand-social-insights. Nothing here estimates: a value the platform did not report
 * stays null and the UI says "not reported".
 */

export interface AccountDay {
  platform: string; day: string;
  followers: number | null; following: number | null; new_followers: number | null;
  reach: number | null; reach_followers: number | null; reach_non_followers: number | null;
  views: number | null; interactions: number | null; accounts_engaged: number | null; profile_link_taps: number | null;
  errors: Record<string, string> | null; fetched_at: string;
}

export interface RetentionPost {
  platform: string; posted_at: string; media_type: string | null;
  reach: number | null; skip_rate: number | null; avg_watch_ms: number | null;
  saves: number | null; shares: number | null; follows: number | null;
}

export type Availability = 'collected' | 'not_collected';
export interface PlatformStatus { platform: string; label: string; availability: Availability; why: string }

/** Which platforms the Growth Engine reads, and plainly why the others are not read yet (5 Dec 2026). */
export const PLATFORM_STATUS: PlatformStatus[] = [
  { platform: 'instagram', label: 'Instagram', availability: 'collected', why: 'Instagram Graph API, daily at 05:30 Lagos.' },
  { platform: 'facebook', label: 'Facebook', availability: 'collected', why: 'Facebook Graph API, daily at 05:30 Lagos. Per-post reach comes back as 0; views are real.' },
  { platform: 'threads', label: 'Threads', availability: 'not_collected', why: 'The Threads token lives only in Postiz; the Meta system token lacks threads_manage_insights.' },
  { platform: 'youtube', label: 'YouTube', availability: 'not_collected', why: 'Needs a YouTube Data API key stored as a Supabase secret.' },
  { platform: 'tiktok', label: 'TikTok', availability: 'not_collected', why: 'The TikTok app is still in review; uploads go to the inbox as drafts.' },
  { platform: 'x', label: 'X', availability: 'not_collected', why: 'Publishing is off (no API credit); reading analytics also needs paid access.' },
  { platform: 'linkedin', label: 'LinkedIn', availability: 'not_collected', why: 'There is no LinkedIn company page to measure.' },
  { platform: 'pinterest', label: 'Pinterest', availability: 'not_collected', why: 'The Pinterest app is waiting for trial approval.' },
];

const sum = (xs: (number | null)[]) => {
  const known = xs.filter((x): x is number => typeof x === 'number');
  return known.length ? known.reduce((a, b) => a + b, 0) : null;
};

export function median(xs: number[]): number | null {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b), m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

/** Totals over a run of days. followers = the latest snapshot in the window. */
export function windowTotals(days: AccountDay[]) {
  const withFollowers = days.filter((d) => d.followers != null).sort((a, b) => b.day.localeCompare(a.day));
  const reach = sum(days.map((d) => d.reach)), rf = sum(days.map((d) => d.reach_followers));
  return {
    days: days.length,
    followers: withFollowers[0]?.followers ?? null,
    reach, reachFollowers: rf, reachNonFollowers: sum(days.map((d) => d.reach_non_followers)),
    views: sum(days.map((d) => d.views)), interactions: sum(days.map((d) => d.interactions)),
    linkTaps: sum(days.map((d) => d.profile_link_taps)),
    /** Average share of the follower base that saw anything on a day. */
    followerReachShare: withFollowers[0]?.followers && rf != null && days.length
      ? rf / days.filter((d) => d.reach_followers != null || d.reach != null).length / withFollowers[0].followers
      : null,
  };
}

/** Reel retention summary. Threshold 0.8 = the "retention gate" proposed in the diagnosis. */
export function retentionSummary(posts: RetentionPost[], gate = 0.8) {
  const reels = posts.filter((p) => p.media_type === 'REEL');
  const skips = reels.map((p) => p.skip_rate).filter((x): x is number => typeof x === 'number');
  const watch = reels.map((p) => p.avg_watch_ms).filter((x): x is number => typeof x === 'number');
  return {
    reels: reels.length,
    measured: skips.length,
    medianSkip: median(skips),
    medianWatchMs: median(watch),
    overGate: skips.filter((s) => s > gate).length,
    gate,
  };
}

/** Posts per Lagos day (for the volume-vs-reach comparison). */
export function postsPerDay(posts: { posted_at: string }[]): Map<string, number> {
  const m = new Map<string, number>();
  for (const p of posts) {
    const day = new Date(Date.parse(p.posted_at) + 3600_000).toISOString().slice(0, 10);
    m.set(day, (m.get(day) ?? 0) + 1);
  }
  return m;
}

/** Plain-language flags for the founder. Only states what the numbers show. */
export function growthFlags(days: AccountDay[], posts: RetentionPost[]): string[] {
  const flags: string[] = [];
  const t = windowTotals(days);
  const r = retentionSummary(posts);
  if (t.linkTaps === 0 && days.length >= 7) flags.push(`No one tapped the profile link in the last ${days.length} days.`);
  if (r.medianSkip != null && r.medianSkip > 0.6) flags.push(`Half the reels lose ${Math.round(r.medianSkip * 100)}% or more of viewers in the first 3 seconds.`);
  if (r.measured >= 10 && r.overGate / r.measured > 0.25) flags.push(`${r.overGate} of ${r.measured} measured reels are above the ${Math.round(r.gate * 100)}% skip gate.`);
  const saves = sum(posts.map((p) => p.saves));
  if (posts.length >= 20 && saves === 0) flags.push(`${posts.length} posts and not one save.`);
  if (t.followerReachShare != null && t.followerReachShare < 0.1) flags.push(`On an average day under ${Math.max(1, Math.ceil(t.followerReachShare * 100))}% of followers see anything.`);
  return flags;
}
