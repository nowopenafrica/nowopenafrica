/**
 * AI model registry: the switchboard for what Studio can generate with.
 *
 * Stage 1 of the AI generation engine (2026-11-30). A model reaches people
 * only when all three hold, and the database enforces the first:
 *   1. a test generation run from here succeeded (last_test_ok + last_verified_at),
 *   2. its commercial-use terms were reviewed and marked "allowed",
 *   3. an admin pressed Switch on.
 * A failed re-test takes an active model out of service automatically.
 *
 * Every test is a real provider call. On a paid provider it costs money, so the
 * button says roughly how much and never runs on mount.
 */

import { useCallback, useEffect, useState } from 'react';
import { Loader2, FlaskConical, Power, PowerOff, RefreshCw } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { generationAuthHeader } from '../../lib/generationAuth';
import { canSwitchOn, testCostLabel, type RegistryModel } from '../../lib/aiRegistry';

const LIFECYCLE_STYLE: Record<string, string> = {
  active: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300',
  approved: 'bg-sky-100 text-sky-800 dark:bg-sky-900/40 dark:text-sky-300',
  testing: 'bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300',
  under_review: 'bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300',
  discovered: 'bg-gray-100 text-gray-700 dark:bg-gray-700 dark:text-gray-200',
  deprecated: 'bg-gray-100 text-gray-500 dark:bg-gray-700 dark:text-gray-400 line-through',
};

export default function AiModelRegistry() {
  const [rows, setRows] = useState<RegistryModel[] | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [preview, setPreview] = useState<{ id: string; url: string } | null>(null);
  const [note, setNote] = useState<string | null>(null);

  const load = useCallback(async () => {
    setProblem(null);
    const { data, error } = await supabase
      .from('ai_models')
      .select('id, provider_id, label, developer, modality, access_tier, classification, commercial_use, licence, price_unit, price_usd, daily_limit_per_user, lifecycle, last_test_at, last_test_ok, last_test_detail, last_verified_at, sort, notes')
      .order('modality')
      .order('sort');
    if (error) { setProblem(error.message); setRows(null); return; }
    setRows((data ?? []) as RegistryModel[]);
  }, []);

  useEffect(() => { void load(); }, [load]);

  const runTest = async (m: RegistryModel) => {
    setBusy(m.id);
    setNote(null);
    setPreview(null);
    try {
      const auth = await generationAuthHeader();
      if (!auth) { setNote('Sign in first.'); return; }
      const res = await fetch(`${import.meta.env.VITE_SUPABASE_URL}/functions/v1/generate-image`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: auth },
        body: JSON.stringify({
          prompt: 'A bowl of jollof rice on a wooden table, soft window light, food photography',
          width: 512, height: 512, seed: 7, model: m.id, test: true,
        }),
      });
      const out = await res.json().catch(() => null);
      if (out?.ok && typeof out.dataUrl === 'string') {
        setPreview({ id: m.id, url: out.dataUrl });
        setNote(`${m.label}: test passed.`);
      } else {
        setNote(`${m.label}: test failed — ${out?.reason ?? res.status}${out?.detail ? ` (${String(out.detail).slice(0, 160)})` : ''}`);
      }
    } finally {
      setBusy(null);
      void load();
    }
  };

  const update = async (m: RegistryModel, patch: Partial<RegistryModel>, done: string) => {
    setBusy(m.id);
    setNote(null);
    const { error } = await supabase.from('ai_models').update(patch).eq('id', m.id);
    setBusy(null);
    if (error) { setNote(`${m.label}: ${error.message}`); return; }
    setNote(done);
    void load();
  };

  return (
    <div className="rounded-2xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 p-4">
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div>
          <h3 className="text-sm font-bold text-gray-900 dark:text-white">AI model registry</h3>
          <p className="text-[11px] text-gray-500 dark:text-gray-400">
            What Studio can generate with. A model goes live after a passing test, a reviewed licence and Switch on.
          </p>
        </div>
        <button
          onClick={() => void load()}
          className="inline-flex items-center gap-2 rounded-xl border border-gray-300 dark:border-gray-600 px-4 text-[12px] font-semibold min-h-[44px]"
        >
          <RefreshCw size={14} /> Reload
        </button>
      </div>

      {problem && <p role="alert" className="mt-3 text-[12px] text-red-600 dark:text-red-400">{problem}</p>}
      {note && <p role="status" className="mt-3 text-[12px] text-gray-700 dark:text-gray-200">{note}</p>}
      {rows === null && !problem && <p className="mt-3 text-[12px] text-gray-500"><Loader2 size={12} className="inline animate-spin" /> Loading…</p>}
      {rows !== null && rows.length === 0 && (
        <p className="mt-3 text-[12px] text-gray-500">No models in the registry. Apply migration 20261130120000.</p>
      )}

      {rows && rows.length > 0 && (
        <div className="mt-3 overflow-x-auto">
          <table className="w-full text-left text-[12px] min-w-[760px]">
            <thead className="text-[10px] uppercase tracking-wide text-gray-500">
              <tr>
                <th className="py-2 pr-3">Model</th>
                <th className="py-2 pr-3">State</th>
                <th className="py-2 pr-3">Cost</th>
                <th className="py-2 pr-3">Licence</th>
                <th className="py-2 pr-3">Last test</th>
                <th className="py-2">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100 dark:divide-gray-700">
              {rows.map((m) => {
                const gate = canSwitchOn(m);
                return (
                  <tr key={m.id} className="align-top">
                    <td className="py-2 pr-3">
                      <div className="font-semibold text-gray-900 dark:text-white">{m.label}</div>
                      <div className="font-mono text-[10px] text-gray-500 break-all">{m.id}</div>
                      <div className="text-[10px] text-gray-500">{m.classification} · {m.access_tier} · {m.daily_limit_per_user}/day each</div>
                    </td>
                    <td className="py-2 pr-3">
                      <span className={`inline-block rounded-full px-2 py-0.5 text-[10px] font-semibold ${LIFECYCLE_STYLE[m.lifecycle] ?? ''}`}>
                        {m.lifecycle.replace('_', ' ')}
                      </span>
                    </td>
                    <td className="py-2 pr-3 text-gray-700 dark:text-gray-200">{testCostLabel(m)}</td>
                    <td className="py-2 pr-3">
                      <label className="sr-only" htmlFor={`cu-${m.id}`}>Commercial use for {m.label}</label>
                      <select
                        id={`cu-${m.id}`}
                        value={m.commercial_use}
                        disabled={busy === m.id || m.lifecycle === 'deprecated'}
                        onChange={(e) => void update(m, { commercial_use: e.target.value as RegistryModel['commercial_use'] }, `${m.label}: licence marked ${e.target.value}.`)}
                        className="rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-900 px-2 min-h-[36px] text-[11px]"
                      >
                        <option value="unknown">Not reviewed</option>
                        <option value="allowed">Commercial use allowed</option>
                        <option value="restricted">Restricted</option>
                      </select>
                      {m.licence && <div className="mt-1 text-[10px] text-gray-500">{m.licence}</div>}
                    </td>
                    <td className="py-2 pr-3 text-[11px]">
                      {m.last_test_at ? (
                        <>
                          <span className={m.last_test_ok ? 'text-emerald-700 dark:text-emerald-400 font-semibold' : 'text-red-600 dark:text-red-400 font-semibold'}>
                            {m.last_test_ok ? 'Passed' : 'Failed'}
                          </span>{' '}
                          <span className="text-gray-500">{new Date(m.last_test_at).toLocaleString()}</span>
                          {m.last_test_detail && <div className="text-[10px] text-gray-500 break-words max-w-[260px]">{m.last_test_detail}</div>}
                        </>
                      ) : <span className="text-gray-500">Never</span>}
                      {preview?.id === m.id && <img src={preview.url} alt={`Test output from ${m.label}`} className="mt-2 w-24 h-24 rounded-lg object-cover" />}
                    </td>
                    <td className="py-2">
                      <div className="flex flex-wrap gap-2">
                        <button
                          onClick={() => void runTest(m)}
                          disabled={busy !== null || m.lifecycle === 'deprecated' || m.modality !== 'image'}
                          title={m.modality !== 'image' ? 'Video and audio tests arrive with their stages.' : undefined}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-gray-300 dark:border-gray-600 px-3 min-h-[36px] text-[11px] font-semibold disabled:opacity-40"
                        >
                          {busy === m.id ? <Loader2 size={12} className="animate-spin" /> : <FlaskConical size={12} />} Run test
                        </button>
                        {m.lifecycle === 'active' ? (
                          <button
                            onClick={() => void update(m, { lifecycle: 'approved' }, `${m.label} switched off.`)}
                            disabled={busy !== null}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-gray-300 dark:border-gray-600 px-3 min-h-[36px] text-[11px] font-semibold disabled:opacity-40"
                          >
                            <PowerOff size={12} /> Switch off
                          </button>
                        ) : (
                          <button
                            onClick={() => void update(m, { lifecycle: 'active' }, `${m.label} is live in Studio.`)}
                            disabled={busy !== null || !gate.ok}
                            title={gate.ok ? undefined : gate.why}
                            className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white px-3 min-h-[36px] text-[11px] font-semibold disabled:opacity-40"
                          >
                            <Power size={12} /> Switch on
                          </button>
                        )}
                      </div>
                      {!gate.ok && m.lifecycle !== 'active' && m.lifecycle !== 'deprecated' && (
                        <div className="mt-1 text-[10px] text-gray-500">{gate.why}</div>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
