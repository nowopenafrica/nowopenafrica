import { useCallback, useEffect, useState } from 'react';
import { ArrowLeft, Loader2 } from 'lucide-react';
import { Link, useSearchParams } from 'react-router-dom';

import { applySeo } from '../lib/seo';
import { ui } from '../components/promote/admin/PlacementDraftForm';
import BatchProgress from '../components/admin/builder/BatchProgress';
import BatchReview from '../components/admin/builder/BatchReview';
import ChooseBusinesses from '../components/admin/builder/ChooseBusinesses';
import { loadOverview, type Overview, type Queued } from '../lib/builderQueue';

/**
 * /admin/builder, the AI Business Builder's front door: choose unclaimed
 * listings, watch them being read, review the drafts. One business on its own
 * is /admin/builder/:businessId.
 */

const errText = (e: unknown) => (e instanceof Error ? e.message : String(e));
const TABS = ['choose', 'progress', 'review'] as const;
type Tab = (typeof TABS)[number];
const POLL_MS = 15_000;

const words = (r: Queued) => [
  r.queued && `${r.queued} will be read in the background.`,
  r.materials && `${r.materials} ${r.materials === 1 ? 'needs' : 'need'} files. Add them under Progress.`,
  r.skipped.length && `Left out: ${r.skipped.map((s) => `${s.name} (${s.reason})`).join('; ')}.`,
].filter(Boolean).join(' ');

export default function AdminBuilderHome() {
  const [params, setParams] = useSearchParams();
  const tab: Tab = TABS.find((t) => t === params.get('show')) ?? 'choose';
  const [overview, setOverview] = useState<Overview | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => applySeo({ title: 'AI Business Builder — Admin', description: 'Draft many business pages at once.', path: '/admin/builder', robots: 'noindex, nofollow' }), []);

  const reload = useCallback(async () => {
    try { setOverview(await loadOverview()); setProblem(null); } catch (e) { setProblem(errText(e)); }
  }, []);
  useEffect(() => { void reload(); }, [reload]);
  const working = !!overview?.rows.some((r) => r.state === 'queued');
  useEffect(() => {
    if (!working) return;
    const t = setInterval(() => { if (!document.hidden) void reload(); }, POLL_MS);
    return () => clearInterval(t);
  }, [working, reload]);

  const show = (t: Tab) => { setMessage(null); setParams(t === 'choose' ? {} : { show: t }, { replace: true }); };
  const review = (overview?.rows ?? []).filter((r) => r.pending > 0 && !r.claimed && !r.reading && r.state !== 'queued');
  const label: Record<Tab, string> = {
    choose: 'Choose businesses', progress: `Progress${overview?.rows.length ? ` (${overview.rows.length})` : ''}`, review: `Review${review.length ? ` (${review.length})` : ''}`,
  };

  return (
    <main className="min-h-screen bg-gray-50 pb-16 dark:bg-gray-950">
      <header className="border-b border-gray-200 bg-white dark:border-gray-700 dark:bg-gray-900">
        <div className="mx-auto max-w-5xl px-4 pt-4">
          <Link to="/admin" className="inline-flex min-h-[32px] items-center gap-1 text-sm text-gray-600 hover:underline dark:text-gray-300"><ArrowLeft size={14} /> Admin</Link>
          <h1 className="font-coolvetica text-2xl text-gray-900 dark:text-white">AI Business Builder</h1>
          <p className="mt-1 text-sm text-gray-700 dark:text-gray-300">Drafts pages for unclaimed businesses from their own websites, Instagram and files. Nothing goes on a page until you approve it.</p>
          <nav aria-label="Builder" className="mt-3 flex gap-1 overflow-x-auto">
            {TABS.map((t) => (
              <button key={t} aria-current={t === tab ? 'page' : undefined} onClick={() => show(t)}
                className={`min-h-[44px] shrink-0 border-b-2 px-3 text-sm font-semibold ${t === tab ? 'border-green-700 text-gray-900 dark:text-white' : 'border-transparent text-gray-600 hover:text-gray-900 dark:text-gray-300 dark:hover:text-white'}`}>{label[t]}</button>
            ))}
          </nav>
        </div>
      </header>
      <div className="mx-auto max-w-5xl space-y-4 px-4 pt-5">
        {message && <p role="status" className={`${ui.card} text-sm font-medium text-gray-900 dark:text-white`}>{message}</p>}
        {problem && <p role="alert" className="text-sm font-medium text-red-700 dark:text-red-300">{problem}</p>}
        {tab === 'choose' && <ChooseBusinesses onQueued={async (r) => { await reload(); if (r.batch) show('progress'); setMessage(words(r)); }} />}
        {tab !== 'choose' && !overview && !problem && <p className="flex items-center gap-2 text-sm text-gray-600 dark:text-gray-300"><Loader2 size={16} className="animate-spin" /> Opening…</p>}
        {tab === 'progress' && overview && <BatchProgress overview={overview} onChanged={reload} />}
        {tab === 'review' && overview && <BatchReview rows={review} onChanged={reload} />}
      </div>
    </main>
  );
}
