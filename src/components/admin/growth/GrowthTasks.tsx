import { useCallback, useEffect, useState } from 'react';
import { Check, Copy, ExternalLink, X } from 'lucide-react';

import { loadTasks, socialProfileLinks, taskDone, type SocialTask } from '../../../lib/activation/api';
import {
  renderShort, TEMPLATE_KEYS, TEMPLATE_LABELS, type TemplateKey,
} from '../../../../supabase/functions/_shared/activation';
import { Loading, ReadError } from './BusinessGrowthPanel';

/**
 * Campaign steps on Instagram, Facebook or LinkedIn. Those platforms do not
 * let a business open a conversation through their APIs, so NowOpen never
 * automates them: a person copies the message, sends it from NowOpen's own
 * account, and records here whether it went. Nothing is marked sent unless
 * the person says it was.
 */
export default function GrowthTasks({ onChanged }: { onChanged: () => void }) {
  const [tasks, setTasks] = useState<SocialTask[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(async () => {
    const { data, error: e } = await loadTasks(100);
    setTasks(data); setError(e);
  }, []);

  useEffect(() => { void reload(); }, [reload]);

  if (error) return <ReadError message={error} />;
  if (!tasks) return <Loading />;

  return (
    <div className="space-y-4">
      <p className="max-w-2xl text-sm text-gray-600 dark:text-gray-400">
        Messages for Instagram, Facebook and LinkedIn, waiting for a person to send them from NowOpen's own account.
        Copy the message, open the profile, send it there, then mark it sent. If you could not send it, mark it not sent.
      </p>
      {tasks.length === 0
        ? <p className="text-sm text-gray-600 dark:text-gray-400">Nothing to send by hand right now.</p>
        : (
          <ul className="space-y-3">
            {tasks.map((t) => <TaskCard key={t.id} task={t} onDone={async () => { await reload(); onChanged(); }} />)}
          </ul>
        )}
    </div>
  );
}

function TaskCard({ task, onDone }: { task: SocialTask; onDone: () => Promise<void> }) {
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [note, setNote] = useState('');
  const [err, setErr] = useState<string | null>(null);

  const known = (TEMPLATE_KEYS as string[]).includes(task.template);
  const message = known ? renderShort(task.template as TemplateKey, 'social', {
    businessName: task.business_name, category: task.category, location: task.location,
    profilePath: task.path, token: task.token, claimed: task.claimed,
  }) : null;
  const links = socialProfileLinks(task.social_links);

  const copy = async () => {
    if (!message) return;
    try {
      await navigator.clipboard.writeText(message.text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setErr('Could not copy. Select the message and copy it yourself.');
    }
  };

  const mark = async (sent: boolean) => {
    setBusy(true); setErr(null);
    const { error } = await taskDone(task.id, sent, note.trim() || undefined);
    setBusy(false);
    if (error) { setErr(error); return; }
    await onDone();
  };

  return (
    <li className="rounded-2xl border border-gray-200 dark:border-gray-700 p-4 space-y-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div>
          <b className="text-gray-900 dark:text-white">{task.business_name}</b>
          <span className="text-sm text-gray-600 dark:text-gray-400">{task.location ? ` · ${task.location}` : ''}{task.claimed ? ' · owner' : ''}</span>
        </div>
        <span className="text-xs text-gray-500">
          {task.campaign ?? 'Campaign'} · step {(task.step ?? 0) + 1}{known ? ` · ${TEMPLATE_LABELS[task.template as TemplateKey]}` : ''}
        </span>
      </div>
      {message
        ? <p className="whitespace-pre-wrap rounded-xl bg-gray-50 dark:bg-gray-800 p-3 text-sm text-gray-800 dark:text-gray-200">{message.text}</p>
        : <p className="text-sm text-red-700 dark:text-red-300">Unknown message "{task.template}". Mark it not sent.</p>}
      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={() => void copy()} disabled={!message}
          className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-gray-300 dark:border-gray-600 px-3 text-sm text-gray-700 dark:text-gray-200 disabled:opacity-50">
          <Copy size={15} /> {copied ? 'Copied' : 'Copy message'}
        </button>
        {links.map((l) => (
          <a key={l.network} href={l.url} target="_blank" rel="noopener noreferrer"
            className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-gray-300 dark:border-gray-600 px-3 text-sm text-gray-700 dark:text-gray-200">
            <ExternalLink size={15} /> Open {l.label}
          </a>
        ))}
        {links.length === 0 && <span className="self-center text-xs text-gray-500">No usable profile link on file.</span>}
      </div>
      <label className="block text-sm">
        <span className="text-gray-700 dark:text-gray-300">Note (optional)</span>
        <input value={note} onChange={(e) => setNote(e.target.value)} maxLength={400} placeholder="Sent on Instagram, or why it could not be sent"
          className="mt-1 min-h-[44px] w-full rounded-xl border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-900 px-3 text-base" />
      </label>
      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={() => void mark(true)} disabled={busy || !message}
          className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-blue-600 px-4 text-sm font-semibold text-white disabled:opacity-50">
          <Check size={15} /> I sent it
        </button>
        <button type="button" onClick={() => void mark(false)} disabled={busy}
          className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-gray-300 dark:border-gray-600 px-4 text-sm text-gray-700 dark:text-gray-200 disabled:opacity-50">
          <X size={15} /> Not sent
        </button>
      </div>
      {err && <p className="text-sm text-red-700 dark:text-red-300" role="status">{err}</p>}
    </li>
  );
}
