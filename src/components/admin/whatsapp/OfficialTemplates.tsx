import { useState } from 'react';
import toast from 'react-hot-toast';
import { Send } from 'lucide-react';
import { card, hint } from '../spotlight/ui';
import { submitTemplate, type Template } from './api';
import { NOWOPEN_TEMPLATES } from '../../../../supabase/functions/_shared/nowopenTemplates';

const STATUS_CLS: Record<string, string> = {
  APPROVED: 'text-green-600', PENDING: 'text-amber-600', IN_APPEAL: 'text-amber-600',
  REJECTED: 'text-red-600', PAUSED: 'text-red-600', DISABLED: 'text-red-600',
};

/**
 * NowOpen Africa's own templates, written in code and checked against Meta's
 * rules by tests. Submitting messages nobody; Meta reviews each one, usually
 * within minutes, and an approved one appears in New chat and Bulk messages.
 */
export default function OfficialTemplates({ onMeta, onSubmitted }: { onMeta: Template[] | null; onSubmitted: () => void }) {
  const [busy, setBusy] = useState<string | null>(null);

  const submit = async (name: string) => {
    setBusy(name);
    const r = await submitTemplate(name);
    setBusy(null);
    if (r.error || !r.data) { toast.error(r.error ?? 'Meta refused it.'); return; }
    toast.success(`${name} submitted to Meta (${r.data.status}, ${r.data.category}).`);
    onSubmitted();
  };

  return (
    <section className={card}>
      <h3 className="font-bold text-gray-900 dark:text-white">Official NowOpen Africa templates</h3>
      <p className={`${hint} mt-1 max-w-3xl`}>
        One template per job. Submit one and Meta reviews it, usually within minutes; once approved it is listed first in
        New chat and Bulk messages. Meta decides the final category: if it calls a UTILITY template MARKETING, it can only go
        to opted-in contacts.
      </p>
      <ul className="mt-4 space-y-4">
        {NOWOPEN_TEMPLATES.map((t) => {
          const live = onMeta?.find((m) => m.name === t.name);
          return (
            <li key={t.name} className="rounded-lg border border-gray-200 dark:border-gray-700 p-3 space-y-2">
              <div className="flex flex-wrap items-center gap-2">
                <code className="font-semibold text-gray-900 dark:text-white">{t.name}</code>
                <span className="text-[10px] font-bold uppercase text-gray-500">{live?.category ?? t.category}</span>
                {live
                  ? <span className={`text-[10px] font-bold uppercase ${STATUS_CLS[live.status] ?? 'text-gray-500'}`}>{live.status}</span>
                  : <span className="text-[10px] font-bold uppercase text-gray-400">{onMeta ? 'not submitted' : '…'}</span>}
                {onMeta && !live && (
                  <button type="button" onClick={() => void submit(t.name)} disabled={busy !== null}
                    className="ml-auto min-h-[36px] px-3 rounded-lg bg-blue-600 text-white text-xs font-semibold inline-flex items-center gap-1 disabled:opacity-50">
                    <Send className="w-3.5 h-3.5" /> {busy === t.name ? 'Submitting…' : 'Submit to Meta'}
                  </button>
                )}
              </div>
              <p className="text-sm font-medium text-gray-800 dark:text-gray-100">{t.purpose}</p>
              <p className={hint}>For: {t.audience}</p>
              <div className="rounded-lg bg-green-50 dark:bg-green-900/20 border border-green-200 dark:border-green-800 p-3 text-sm whitespace-pre-wrap text-gray-800 dark:text-gray-100">
                {t.body.replace(/\{\{(\d+)\}\}/g, (_, n) => `[${t.params[Number(n) - 1]}]`)}
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
