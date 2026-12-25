import { useRef, useState } from 'react';
import { FolderUp, Loader2, Pause, Play, RotateCcw, Upload, X } from 'lucide-react';
import { Link } from 'react-router-dom';

import { Pill, ui } from '../../promote/admin/PlacementDraftForm';
import { addFile } from '../../../lib/builderMaterials';
import { matchFolders, pauseBatch, queueSession, unqueue, type Batch, type Overview, type QueueRow } from '../../../lib/builderQueue';

const errText = (e: unknown) => (e instanceof Error ? e.message : String(e));
const ACCEPT = 'image/jpeg,image/png,image/webp,application/pdf,.docx,.xlsx,.pptx,.csv';

function status(r: QueueRow, paused: boolean): { tone: 'green' | 'amber' | 'red' | 'gray' | 'blue'; words: string } {
  if (r.claimed) return { tone: 'gray', words: 'Claimed' };
  if (r.reading) return { tone: 'blue', words: 'Reading now' };
  if (r.state === 'materials') return { tone: 'amber', words: 'Needs files' };
  if (r.state === 'queued') return { tone: 'gray', words: paused ? 'Paused' : 'Waiting its turn' };
  if (r.state === 'failed') return { tone: 'red', words: 'Not read' };
  if (r.pending) return { tone: 'blue', words: `${r.pending} to review` };
  if (r.approved) return { tone: 'green', words: 'Reviewed' };
  return r.drafted_at ? { tone: 'gray', words: 'Nothing new found' } : { tone: 'gray', words: 'Not read yet' };
}

/** What happened to every business, batch by batch. */
export default function BatchProgress({ overview, onChanged }: { overview: Overview; onChanged: () => Promise<void> }) {
  const [busy, setBusy] = useState<string | null>(null);
  const [said, setSaid] = useState<string[]>([]);
  const fileInput = useRef<HTMLInputElement>(null);
  const folderInput = useRef<HTMLInputElement>(null);
  const target = useRef<{ row?: QueueRow; batch?: Batch }>({});

  const run = async (label: string, work: () => Promise<string[] | void>) => {
    setBusy(label); setSaid([]);
    try { setSaid((await work()) ?? []); } catch (e) { setSaid([errText(e)]); }
    await onChanged();
    setBusy(null);
  };

  /** Files go to one business's own session, and only then does it join the queue. */
  const upload = async (row: QueueRow, files: File[], notes: string[]) => {
    let added = 0;
    for (const [n, f] of files.entries()) {
      setBusy(`${row.name}: file ${n + 1} of ${files.length}`);
      try {
        const r = await addFile(row.session_id, f);
        added += r.added;
        if (r.note) notes.push(`${row.name}: ${r.note}`);
      } catch (e) { notes.push(`${row.name}: ${errText(e)}`); }
    }
    if (added) await queueSession(row.session_id);
    return added;
  };
  const onFiles = (files: File[]) => {
    const row = target.current.row;
    if (row && files.length) void run('Uploading…', async () => { const notes: string[] = []; await upload(row, files, notes); return notes; });
  };
  const onFolders = (files: File[]) => {
    const batch = target.current.batch;
    if (!batch || !files.length) return;
    void run('Uploading…', async () => {
      const { matched, unmatched } = matchFolders(files, overview.rows.filter((r) => r.batch_id === batch.id && !r.claimed));
      const notes: string[] = [];
      let added = 0;
      for (const m of matched) added += await upload(m.row, m.files, notes);
      if (unmatched.length) notes.push(`Left out, because no single business in this batch has that exact name: ${unmatched.slice(0, 12).join(', ')}${unmatched.length > 12 ? ` and ${unmatched.length - 12} more` : ''}.`);
      return [`${added} files added to ${matched.length} ${matched.length === 1 ? 'business' : 'businesses'}.`, ...notes];
    });
  };

  const groups: { batch: Batch | null; rows: QueueRow[] }[] = [
    ...overview.batches.map((b) => ({ batch: b as Batch | null, rows: overview.rows.filter((r) => r.batch_id === b.id) })),
    { batch: null, rows: overview.rows.filter((r) => !r.batch_id) },
  ].filter((g) => g.rows.length);

  return (
    <section aria-label="Progress" className="space-y-5">
      <input ref={fileInput} type="file" multiple hidden accept={ACCEPT} aria-label="Files for one business" onChange={(e) => { const l = [...(e.target.files ?? [])]; e.target.value = ''; onFiles(l); }} />
      <input ref={folderInput} type="file" multiple hidden aria-label="Folders for a batch" {...{ webkitdirectory: '' }} onChange={(e) => { const l = [...(e.target.files ?? [])]; e.target.value = ''; onFolders(l); }} />
      <p className="text-sm text-gray-700 dark:text-gray-300">
        Started today: <strong>{overview.started_today} of {overview.daily_limit}</strong>. The free AI allows no more, and the rest carry on tomorrow. You can close this page.
      </p>
      <div role="status" className="space-y-1 text-sm">
        {busy && <p className="flex items-center gap-2 text-gray-800 dark:text-gray-200"><Loader2 size={16} className="animate-spin" /> {busy}</p>}
        {said.map((m, n) => <p key={n} className="text-amber-800 dark:text-amber-300">{m}</p>)}
      </div>
      {!groups.length && <p className={`${ui.card} text-sm text-gray-700 dark:text-gray-300`}>Nothing here yet. Choose businesses to start.</p>}

      {groups.map(({ batch, rows }) => {
        const count = (f: (r: QueueRow) => boolean) => rows.filter(f).length;
        const failed = rows.filter((r) => r.state === 'failed' && !r.claimed && r.sources > 0);
        const title = batch?.name ?? 'Opened one at a time';
        const summary = [
          [count((r) => !r.claimed && r.state !== 'queued' && r.state !== 'failed' && !!r.drafted_at), 'read'], [count((r) => r.state === 'queued'), 'waiting'],
          [count((r) => r.state === 'materials'), 'need files'], [count((r) => r.state === 'failed'), 'not read'],
        ].filter(([n]) => n).map(([n, w]) => `${n} ${w}`).join(', ');
        return (
          <article key={batch?.id ?? 'single'} aria-label={title} className={`${ui.card} p-0`}>
            <header className="flex flex-wrap items-center gap-2 border-b border-gray-200 px-4 py-3 dark:border-gray-700">
              <div className="mr-auto min-w-0">
                <h2 className="truncate font-coolvetica text-lg text-gray-900 dark:text-white">{title}</h2>
                <p className="text-sm text-gray-700 dark:text-gray-300">{rows.length} {rows.length === 1 ? 'business' : 'businesses'}{summary && `: ${summary}`}</p>
              </div>
              {batch && (
                <>
                  <button className={`${ui.btn} min-h-[44px]`} disabled={!!busy} title="One folder per business, named exactly like it" onClick={() => { target.current = { batch }; folderInput.current?.click(); }}><FolderUp size={15} /> Add folders</button>
                  {failed.length > 1 && <button className={`${ui.btn} min-h-[44px]`} disabled={!!busy} onClick={() => void run('Retrying…', async () => { for (const r of failed) await queueSession(r.session_id); })}><RotateCcw size={15} /> Retry {failed.length}</button>}
                  {count((r) => r.state === 'queued') > 0 && (
                    <button className={`${ui.btn} min-h-[44px]`} disabled={!!busy} onClick={() => void run('Saving…', () => pauseBatch(batch.id, !batch.paused))}>{batch.paused ? <><Play size={15} /> Resume</> : <><Pause size={15} /> Pause</>}</button>
                  )}
                </>
              )}
            </header>
            <ul className="divide-y divide-gray-200 dark:divide-gray-700">
              {rows.map((r) => {
                const s = status(r, !!batch?.paused);
                return (
                  <li key={r.session_id} className="flex flex-wrap items-center gap-2 px-4 py-2">
                    <div className="min-w-[180px] flex-1">
                      <p className="flex flex-wrap items-center gap-2 text-sm font-bold text-gray-900 dark:text-white">{r.name} <Pill tone={s.tone}>{s.words}</Pill></p>
                      <p className="text-xs text-gray-600 dark:text-gray-300">
                        {[r.location, `${r.sources} ${r.sources === 1 ? 'material' : 'materials'}`, r.failed && r.state !== 'failed' ? `${r.failed} not read` : '', r.approved ? `${r.approved} on the page` : ''].filter(Boolean).join(' · ')}
                      </p>
                      {r.note && !r.reading && <p className="text-xs text-amber-800 dark:text-amber-300">{r.note}</p>}
                    </div>
                    <div className="flex gap-2">
                    {batch && !r.claimed && !r.reading && (
                      <>
                        <button aria-label={`Add files for ${r.name}`} className={`${ui.btn} min-h-[44px]`} disabled={!!busy} onClick={() => { target.current = { row: r }; fileInput.current?.click(); }}><Upload size={15} /> Files</button>
                        {r.state === 'failed' && r.sources > 0 && <button aria-label={`Retry ${r.name}`} className={`${ui.btn} min-h-[44px]`} disabled={!!busy} onClick={() => void run('Retrying…', () => queueSession(r.session_id))}><RotateCcw size={15} /> Retry</button>}
                      </>
                    )}
                    {!r.claimed && <Link to={`/admin/builder/${r.business_id}`} aria-label={`Open ${r.name}`} className={`${ui.btn} min-h-[44px]`}>Open</Link>}
                    {batch && (r.state === 'queued' || r.state === 'materials' || r.state === 'failed') && !r.reading && (
                      <button aria-label={`Take ${r.name} out of this batch`} title="Take out of this batch" className="flex h-[44px] w-[44px] items-center justify-center rounded-lg text-gray-600 hover:bg-gray-100 disabled:opacity-40 dark:text-gray-300 dark:hover:bg-gray-800" disabled={!!busy} onClick={() => void run('Saving…', () => unqueue(r.session_id))}><X size={18} /></button>
                    )}
                    </div>
                  </li>
                );
              })}
            </ul>
          </article>
        );
      })}
    </section>
  );
}
