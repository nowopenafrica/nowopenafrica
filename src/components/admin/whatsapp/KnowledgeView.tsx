import { useCallback, useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import { supabase } from '../../../lib/supabase';
import { useAuth } from '../../../contexts/AuthContext';
import { card, hint, input } from '../spotlight/ui';
import { describeError, type KnowledgeFact, type Settings } from './api';

/**
 * The AI reply assistant may state ONLY what is written here. If a customer
 * asks something these facts do not cover, the draft says the team will
 * follow up and is flagged for a person. So this list is how the assistant
 * gets better, and an admin owns every word of it.
 */
export default function KnowledgeView() {
  const { user } = useAuth();
  const [facts, setFacts] = useState<KnowledgeFact[]>([]);
  const [mode, setMode] = useState<Settings['ai_mode']>('copilot');
  const [error, setError] = useState<string | null>(null);
  const [topic, setTopic] = useState('');
  const [answer, setAnswer] = useState('');
  const [editing, setEditing] = useState<string | null>(null);

  const load = useCallback(async () => {
    const [k, s] = await Promise.all([
      supabase.from('whatsapp_knowledge').select('id, topic, answer, active, updated_at').order('topic'),
      supabase.from('whatsapp_settings').select('ai_mode').eq('id', true).maybeSingle(),
    ]);
    const e = k.error ?? s.error;
    if (e) { setError(describeError(e)); return; }
    setError(null);
    setFacts((k.data ?? []) as KnowledgeFact[]);
    if (s.data?.ai_mode) setMode(s.data.ai_mode as Settings['ai_mode']);
  }, []);
  useEffect(() => { void load(); }, [load]);

  const save = async () => {
    if (!topic.trim() || !answer.trim()) { toast.error('A fact needs a topic and an answer.'); return; }
    const row = { topic: topic.trim(), answer: answer.trim(), updated_by: user?.id ?? null };
    const { error: e } = editing
      ? await supabase.from('whatsapp_knowledge').update(row).eq('id', editing)
      : await supabase.from('whatsapp_knowledge').insert(row);
    if (e) { toast.error(describeError(e)); return; }
    setTopic(''); setAnswer(''); setEditing(null);
    await load();
  };

  const toggle = async (f: KnowledgeFact) => {
    const { error: e } = await supabase.from('whatsapp_knowledge').update({ active: !f.active }).eq('id', f.id);
    if (e) toast.error(describeError(e)); else await load();
  };

  const setAiMode = async (m: Settings['ai_mode']) => {
    const { error: e } = await supabase.from('whatsapp_settings').update({ ai_mode: m }).eq('id', true);
    if (e) { toast.error(describeError(e)); return; }
    setMode(m);
  };

  return (
    <div className="space-y-4">
      <section className={card}>
        <h3 className="font-bold text-gray-900 dark:text-white">AI reply assistant</h3>
        <div className="mt-3 flex flex-wrap gap-2" role="radiogroup" aria-label="AI mode">
          {([
            ['copilot', 'Copilot', 'AI drafts a reply when asked. A person reads, edits and sends it.'],
            ['off', 'Off', 'No AI drafts.'],
          ] as const).map(([v, label, d]) => (
            <button key={v} type="button" role="radio" aria-checked={mode === v} onClick={() => void setAiMode(v)}
              className={`text-left rounded-lg border p-3 max-w-xs ${mode === v ? 'border-blue-500 bg-blue-50 dark:bg-blue-900/20' : 'border-gray-200 dark:border-gray-700'}`}>
              <div className="font-semibold text-sm text-gray-900 dark:text-white">{label}</div>
              <div className={hint}>{d}</div>
            </button>
          ))}
          <div className="rounded-lg border border-dashed border-gray-300 dark:border-gray-600 p-3 max-w-xs opacity-70">
            <div className="font-semibold text-sm text-gray-900 dark:text-white">Autopilot</div>
            <div className={hint}>Not built. It should only come after Copilot drafts have been checked against real conversations for a while.</div>
          </div>
        </div>
      </section>

      <section className={card}>
        <h3 className="font-bold text-gray-900 dark:text-white">Approved facts</h3>
        <p className={`${hint} mt-1 max-w-3xl`}>
          The only things the assistant may tell a customer. No prices are listed on purpose: add one only when it is current
          and you are happy for it to be quoted word for word.
        </p>
        {error && <p className="text-sm text-red-600 mt-2">{error}</p>}
        <ul className="mt-3 divide-y divide-gray-100 dark:divide-gray-700">
          {facts.map((f) => (
            <li key={f.id} className={`py-3 text-sm flex gap-3 ${f.active ? '' : 'opacity-50'}`}>
              <div className="min-w-0 flex-1">
                <div className="font-semibold text-gray-900 dark:text-white">{f.topic}</div>
                <p className="text-gray-700 dark:text-gray-200 whitespace-pre-wrap">{f.answer}</p>
              </div>
              <div className="flex flex-col gap-1 flex-none">
                <button type="button" className="min-h-[36px] px-3 rounded-lg border text-xs" onClick={() => { setEditing(f.id); setTopic(f.topic); setAnswer(f.answer); }}>Edit</button>
                <button type="button" className="min-h-[36px] px-3 rounded-lg border text-xs" onClick={() => void toggle(f)}>{f.active ? 'Turn off' : 'Turn on'}</button>
              </div>
            </li>
          ))}
        </ul>
        <div className="mt-4 grid gap-2">
          <input className={input} placeholder="Topic, e.g. Advertising enquiries" value={topic} onChange={(e) => setTopic(e.target.value)} aria-label="Topic" maxLength={120} />
          <textarea className={`${input} min-h-[80px]`} placeholder="What the assistant may say" value={answer} onChange={(e) => setAnswer(e.target.value)} aria-label="Answer" maxLength={2000} />
          <div className="flex gap-2">
            <button type="button" onClick={() => void save()} className="min-h-[44px] px-5 rounded-lg bg-blue-600 text-white text-sm font-semibold">{editing ? 'Save changes' : 'Add fact'}</button>
            {editing && <button type="button" onClick={() => { setEditing(null); setTopic(''); setAnswer(''); }} className="min-h-[44px] px-4 text-sm">Cancel</button>}
          </div>
        </div>
      </section>
    </div>
  );
}
