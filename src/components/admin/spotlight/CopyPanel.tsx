/**
 * Copy: written by the model from confirmed facts, guarded, editable, and
 * regenerable one section at a time. When the model is unavailable the plain
 * rules writer fills in, and the admin is told which one they are looking at.
 */
import { useState } from 'react';
import toast from 'react-hot-toast';
import { Loader2, RefreshCw, ShieldCheck, Sparkles, Wand2 } from 'lucide-react';
import { supabase } from '../../../lib/supabase';
import { confirmedFacts } from '../../../lib/spotlight/facts';
import { logEvent } from '../../../lib/spotlight/store';
import { COPY_KEYS, COPY_LABEL, copyText, type CopyKey, type SpotlightCopy } from '../../../lib/spotlight/types';
import { guardCopy, mergeSection, parseWriterOutput, rulesCopy, writerBrief } from '../../../lib/spotlight/writer';
import type { WorkspaceContext } from './SpotlightWorkspace';
import { area, btnPrimary, btnQuiet, btnSmall, card, hint, panelTitle } from './ui';

const WHY: Record<string, string> = {
  no_provider: 'No AI provider is configured.',
  // The server already waited and retried (up to about a minute) before saying this.
  rate_limited: 'The free AI tier stayed busy even after waiting. Try again in a minute. Adding a second AI key (a free OpenRouter key, or Anthropic credit) gives it a fallback.',
  auth: 'The AI provider refused the request.',
  error: 'The AI provider did not answer.',
};

export default function CopyPanel({ ctx }: { ctx: WorkspaceContext }) {
  const { project: p, update } = ctx;
  const [busy, setBusy] = useState<CopyKey | 'all' | null>(null);
  const [removed, setRemoved] = useState<string[]>([]);
  const [tone, setTone] = useState('');
  const confirmed = confirmedFacts(p.facts);
  const hasName = !!confirmed.name?.value;

  const write = async (section?: CopyKey) => {
    if (!hasName) { toast.error('Confirm the business name in Facts first.'); return; }
    setBusy(section ?? 'all');
    const { data, error } = await supabase.functions.invoke('spotlight-write', {
      body: { facts: writerBrief(p.facts), section: section ?? null, tone: tone.trim() || null, projectId: p.id },
    });
    setBusy(null);
    let fresh: SpotlightCopy | null = null;
    let note = '';
    if (error || !data?.ok) {
      const why = data?.reason ? WHY[data.reason] ?? data.reason : error?.message ?? 'unknown error';
      note = `AI writing failed: ${why}`;
    } else {
      const parsed = parseWriterOutput(String(data.text ?? ''));
      if (parsed.ok) fresh = parsed.copy;
      else note = `The AI answer could not be used: ${parsed.reason}`;
    }
    const usedAi = !!fresh;
    if (!fresh) {
      fresh = rulesCopy(confirmed);
      toast(`${note} Plain copy from the facts is shown instead.`, { icon: '⚠️', duration: 7000 });
    }
    const g = guardCopy(fresh, p.facts);
    setRemoved(g.removed);
    // Applied to the copy as it is NOW: edits made while the model was writing survive.
    update((cur) => ({ copy: section ? mergeSection(cur.copy, section, g.copy) : { ...cur.copy, ...g.copy } }));
    const { error: evErr } = await logEvent(p.id, section ? 'copy_regenerated' : 'copy_generated', {
      section: section ?? 'all', by: usedAi ? 'ai' : 'rules', provider: usedAi ? data?.provider ?? null : null, removed: g.removed.length,
    });
    if (evErr) toast.error(`Activity log: ${evErr.message}`);
  };

  const plain = () => {
    if (!hasName) { toast.error('Confirm the business name in Facts first.'); return; }
    const g = guardCopy(rulesCopy(confirmed), p.facts);
    setRemoved(g.removed);
    update((cur) => ({ copy: { ...cur.copy, ...g.copy } }));
  };

  const empty = !COPY_KEYS.some((k) => copyText(p.copy, k));

  return (
    <div className="space-y-3">
      <div className={card}>
        <h3 className={panelTitle}>Write the copy</h3>
        <p className={`${hint} mt-1`}>Written only from confirmed facts. Any contact detail or offer the facts do not support is removed automatically.</p>
        <input className="mt-3 w-full rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-900 px-3 py-2 text-sm min-h-[40px]"
          placeholder="Tone note (optional), e.g. warm, family-run" value={tone} onChange={(e) => setTone(e.target.value)} aria-label="Tone note" />
        <div className="flex flex-wrap gap-2 mt-3">
          <button type="button" className={btnPrimary} onClick={() => void write()} disabled={!!busy || !hasName}>
            {busy === 'all' ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />} {empty ? 'Write with AI' : 'Rewrite everything'}
          </button>
          <button type="button" className={btnQuiet} onClick={plain} disabled={!!busy || !hasName}><Wand2 className="w-4 h-4" /> Plain copy</button>
        </div>
        {!hasName && <p className="text-xs text-amber-700 mt-2">Confirm the business name in Facts to start.</p>}
        {removed.length > 0 && (
          <div className="mt-3 rounded-lg bg-emerald-50 dark:bg-emerald-900/20 p-2.5 text-xs text-emerald-900 dark:text-emerald-100">
            <div className="flex items-center gap-1.5 font-semibold mb-1"><ShieldCheck className="w-4 h-4" /> Removed because the facts do not support it</div>
            <ul className="list-disc pl-5 space-y-0.5">{removed.map((r) => <li key={r}>{r}</li>)}</ul>
          </div>
        )}
      </div>

      {COPY_KEYS.map((k) => {
        const s = p.copy[k];
        const text = copyText(p.copy, k);
        return (
          <div key={k} className={card}>
            <div className="flex items-center justify-between gap-2 mb-2">
              <h4 className="text-xs font-bold uppercase tracking-wide text-gray-600 dark:text-gray-300">{COPY_LABEL[k]}</h4>
              <div className="flex items-center gap-1.5">
                {s && <span className={hint}>{s.generatedBy === 'ai' ? 'AI' : s.generatedBy === 'rules' ? 'Plain' : 'Edited'}</span>}
                <button type="button" className={btnSmall} onClick={() => void write(k)} disabled={!!busy || !hasName} aria-label={`Regenerate ${COPY_LABEL[k]}`}>
                  {busy === k ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5" />}
                </button>
              </div>
            </div>
            {s && s.options.length > 1 && (
              <div className="flex flex-wrap gap-1.5 mb-2">
                {s.options.map((o, i) => (
                  <button key={`${i}-${o.slice(0, 12)}`} type="button" title={o}
                    onClick={() => update({ copy: { ...p.copy, [k]: { ...s, chosen: i, edited: null } } })}
                    className={`text-xs px-2 py-1 rounded-md border max-w-full truncate ${s.chosen === i && !s.edited ? 'border-blue-500 bg-blue-50 text-blue-800 dark:bg-blue-900/30 dark:text-blue-100' : 'border-gray-300 dark:border-gray-600 text-gray-700 dark:text-gray-200'}`}>
                    {i + 1}. {o.length > 42 ? `${o.slice(0, 42)}…` : o}
                  </button>
                ))}
              </div>
            )}
            <textarea className={area} rows={k === 'intro' || k === 'about' || k === 'offer' ? 4 : 2}
              placeholder={k === 'offer' ? 'One item per line' : 'Empty'} value={text}
              onChange={(e) => update({
                copy: { ...p.copy, [k]: { options: s?.options ?? [], chosen: s?.chosen ?? 0, edited: e.target.value, generatedBy: 'admin' } },
              }, { coalesce: `copy-${k}` })} />
          </div>
        );
      })}
    </div>
  );
}
