import { useEffect, useState } from 'react';
import { RefreshCw } from 'lucide-react';

import { supabase } from '../../lib/supabase';
import { EXPERIENCE_EVENTS, experienceStats, type ExperienceStats } from '../../lib/journeys/experienceStats';

const DAYS = 30;
/** PostgREST returns at most 1000 rows per request unless told otherwise. */
const CAP = 1000;

/**
 * Welcome & journeys: is the first-visit guidance used, and does it lead to
 * outcomes (enquiries, quotes, creative orders), not just clicks.
 *
 * Staff-only by the existing RLS on analytics_events. Counts are events, not
 * people; the notes under each figure say so.
 */
export default function ExperiencePanel() {
  const [stats, setStats] = useState<ExperienceStats | null>(null);
  const [capped, setCapped] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const load = async () => {
    setLoading(true);
    setError(null);
    const since = new Date(Date.now() - DAYS * 864e5).toISOString();
    const { data, error: err } = await supabase
      .from('analytics_events')
      .select('name,props')
      .in('name', [...EXPERIENCE_EVENTS])
      .gte('created_at', since)
      .order('created_at', { ascending: false })
      .limit(CAP);
    if (err) { setError(err.message); setLoading(false); return; }
    const rows = (data ?? []) as Array<{ name: string; props: unknown }>;
    setCapped(rows.length >= CAP);
    setStats(experienceStats(rows));
    setLoading(false);
  };

  useEffect(() => { void load(); }, []);

  if (loading) return <p className="text-sm text-gray-500">Reading {DAYS} days of welcome activity…</p>;
  if (error) {
    return (
      <div className="rounded-xl border border-red-200 bg-red-50 dark:bg-red-900/20 dark:border-red-800 p-4 text-sm">
        <p className="font-medium text-red-800 dark:text-red-200">Could not read welcome events: {error}</p>
        <button onClick={() => void load()} className="mt-2 text-red-700 dark:text-red-300 underline">Try again</button>
      </div>
    );
  }
  if (!stats) return null;
  const c = stats.counts;

  const tile = (label: string, n: number, note?: string) => (
    <div className="rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 p-4">
      <p className="text-xs text-gray-500 dark:text-gray-400">{label}</p>
      <p className="mt-1 text-2xl font-bold tabular-nums text-gray-900 dark:text-white">{n}</p>
      {note && <p className="mt-0.5 text-xs text-gray-500 dark:text-gray-400">{note}</p>}
    </div>
  );

  return (
    <div className="space-y-5">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h3 className="text-lg font-bold text-gray-900 dark:text-white">Welcome & journeys</h3>
          <p className="text-sm text-gray-600 dark:text-gray-400 mt-0.5">
            Last {DAYS} days. Counts are events, not people. Outcomes are counted only when the request succeeded.
          </p>
        </div>
        <button onClick={() => void load()} className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-gray-300 dark:border-gray-600 text-sm shrink-0">
          <RefreshCw size={15} /> Refresh
        </button>
      </div>

      {capped && (
        <p className="rounded-lg bg-amber-50 dark:bg-amber-900/20 px-3 py-2 text-xs text-amber-800 dark:text-amber-200">
          Showing the newest {CAP} events only; older ones in this window are not counted.
        </p>
      )}
      {c.welcome_viewed === 0 && (
        <p className="rounded-lg bg-gray-100 dark:bg-gray-800 px-3 py-2 text-xs text-gray-600 dark:text-gray-300">
          No welcome events yet. If the feature is live and this stays at zero, check that migration
          20261220150000_welcome_journey_events.sql has been applied: until it is, the database rejects these event names.
        </p>
      )}

      <div className="grid gap-3 grid-cols-2 lg:grid-cols-4">
        {tile('Welcome shown', c.welcome_viewed)}
        {tile('Skipped', c.welcome_skipped, stats.welcomeOutcome ? `${stats.welcomeOutcome.skipped}% of views` : undefined)}
        {tile('Picked a pillar', c.welcome_pillar_selected, stats.welcomeOutcome ? `${stats.welcomeOutcome.pillar}% of views` : undefined)}
        {tile('Opened "Get started"', c.journey_selector_opened, stats.welcomeOutcome ? `${stats.welcomeOutcome.guided}% of views` : undefined)}
        {tile('Chose a journey', c.journey_selected)}
        {tile('Tours finished', c.tour_completed, stats.tourCompletion !== null ? `${stats.tourCompletion}% of ${c.tour_started} started` : `${c.tour_started} started`)}
        {tile('Checklist steps opened', c.checklist_task_opened)}
        {tile('Help opened', c.help_opened)}
      </div>

      <div>
        <h4 className="text-sm font-semibold text-gray-900 dark:text-white">Outcomes in the same window</h4>
        <div className="mt-2 grid gap-3 grid-cols-2 lg:grid-cols-4">
          {tile('Business enquiries sent', c.enquiry_sent)}
          {tile('Placement quotes requested', c.placement_quote_requested)}
          {tile('Creative orders sent', c.create_order_requested)}
          {tile('Sign-ups', c.signup)}
        </div>
      </div>

      {(stats.pillars.length > 0 || stats.journeys.length > 0) && (
        <div className="grid gap-4 md:grid-cols-2">
          {[['What first-time visitors picked', stats.pillars], ['Journeys chosen', stats.journeys]].map(([title, list]) => (
            <div key={title as string} className="rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 p-4">
              <p className="text-sm font-semibold text-gray-900 dark:text-white">{title as string}</p>
              <ul className="mt-2 space-y-1 text-sm">
                {(list as Array<{ key: string; n: number }>).map((r) => (
                  <li key={r.key} className="flex justify-between gap-3 text-gray-700 dark:text-gray-300">
                    <span>{r.key.replace(/_/g, ' ')}</span><span className="tabular-nums">{r.n}</span>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
