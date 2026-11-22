/**
 * Approved spotlights without a current reel, rendered to Brand Social drafts.
 *
 * The unattended runner (scripts/spotlight-reels/render-reels.mjs) opens
 * /admin?tab=spotlight&view=autopilot&autorender=15 in a signed-in admin
 * browser profile. This panel then renders the next 15 due spotlights and
 * writes the outcome to <html data-spotlight-reels="…json…"> for the runner
 * to read and log. Due = spotlight_reels_due(): approved, and never rendered
 * or edited since it was.
 */
import { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Film, RefreshCw } from 'lucide-react';
import { supabase } from '../../../lib/supabase';
import type { QueueRow } from '../../../lib/spotlight/autopilot';
import { readProject } from '../../../lib/spotlight/types';
import BulkMp4, { type ReelSummary, type SpotlightAsset } from './BulkMp4';
import { btnQuiet, card, hint } from './ui';

interface Counts { due: number; reels: number; stills: number; refused: number; failed: number }

const BATCH = 15;

function report(state: Record<string, unknown>) {
  document.documentElement.dataset.spotlightReels = JSON.stringify({ at: new Date().toISOString(), ...state });
}

export default function ReelRenderPanel() {
  const [params] = useSearchParams();
  const autoParam = params.get('autorender');
  const auto = autoParam ? Math.max(1, Math.min(50, Number(autoParam) || BATCH)) : null;
  const [counts, setCounts] = useState<Counts | null>(null);
  const [rows, setRows] = useState<QueueRow[]>([]);
  const [needs, setNeeds] = useState<Record<string, SpotlightAsset[]>>({});
  const [last, setLast] = useState<ReelSummary | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadCounts = useCallback(async () => {
    const [due, reels] = await Promise.all([
      supabase.rpc('spotlight_reels_due', { p_limit: 50 }),
      supabase.from('spotlight_reels').select('status, asset'),
    ]);
    if (due.error || reels.error) { setError((due.error ?? reels.error)!.message); return null; }
    const all = reels.data ?? [];
    const by = (s: string, a?: string) => all.filter((r) => r.status === s && (!a || r.asset === a)).length;
    // A refusal is recorded on both files of a spotlight; count spotlights, not files.
    const c = { due: (due.data ?? []).length, reels: by('rendered', 'reel'), stills: by('rendered', 'still'), refused: by('refused', 'reel'), failed: by('failed') };
    setCounts(c);
    return c;
  }, []);

  const pick = useCallback(async (n: number) => {
    const { data, error: e } = await supabase.rpc('spotlight_reels_due', { p_limit: n });
    if (e) { setError(e.message); return []; }
    const due = (data ?? []) as Array<{ project_id: string; project_version: number; title: string; needs: SpotlightAsset[] | null }>;
    const picked = due.map((r) => ({
      ...readProject({ id: r.project_id, title: r.title, status: 'approved', version: r.project_version }), origin: null,
    })) as QueueRow[];
    setNeeds(Object.fromEntries(due.map((r) => [r.project_id, r.needs?.length ? r.needs : ['reel', 'still']])));
    setRows(picked);
    return picked;
  }, []);

  useEffect(() => {
    void loadCounts();
    if (!auto) return;
    report({ state: 'starting', batch: auto });
    void pick(auto).then((picked) => { if (!picked.length) report({ state: 'done', rendered: [], refused: [], failed: [], skipped: [], note: 'nothing due' }); });
  }, [auto, loadCounts, pick]);

  const done = (s: ReelSummary) => {
    setLast(s);
    setRows([]);
    void loadCounts().then((c) => { if (auto) report({ state: 'done', ...s, remaining: c?.due ?? null }); });
  };

  return (
    <div className={`${card} space-y-2`}>
      <div className="flex flex-wrap items-center gap-2">
        <Film className="w-4 h-4 text-blue-600" />
        <p className="font-semibold text-sm">Spotlight sets for Brand Social</p>
        <p className={hint}>
          {counts ? `${counts.due >= 50 ? '50+' : counts.due} due · ${counts.reels} reels and ${counts.stills} stills made · ${counts.refused} sent back · ${counts.failed} failed` : 'Counting…'}
        </p>
        <button type="button" className={btnQuiet} onClick={() => void loadCounts()} aria-label="Recount"><RefreshCw className="w-4 h-4" /></button>
        {!rows.length && (
          <button type="button" className={btnQuiet} disabled={!counts?.due} onClick={() => void pick(BATCH)}>
            Pick the next {BATCH} due
          </button>
        )}
      </div>
      <p className={hint}>
        Each approved spotlight becomes a 9:16, 15-second reel and a 4:5 still, checked for placeholders, garbled contacts and missing pictures; each is its own Brand Social draft.
        The hourly schedule writes the caption and books it. Ones that fail the check go back to review with the reason.
      </p>
      {error && <p className="text-sm text-red-600">Could not read the reel list: {error}</p>}
      {rows.length > 0 && <BulkMp4 rows={rows} needs={needs} onDone={done} autoStart={!!auto} />}
      {last && (
        <p className={hint}>
          Last run: {last.rendered.length} made{last.refused.length ? `, ${last.refused.length} sent back (${last.refused.join('; ')})` : ''}
          {last.failed.length ? `, ${last.failed.length} failed (${last.failed.join('; ')})` : ''}.
        </p>
      )}
    </div>
  );
}
