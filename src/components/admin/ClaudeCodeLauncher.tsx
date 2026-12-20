/**
 * Claude Code launcher (2026-12-20).
 *
 * Write what you want in plain words; the launcher turns it into a brief with
 * NowOpen's house rules and opens it in Claude Code (on the web, in the Claude
 * phone app, or on this computer), filled in but not sent. You press Enter in
 * Claude, signed in with your own Claude plan. NowOpen never sees or stores a
 * Claude login; only the brief is saved here, so it can be followed up later.
 */

import { useCallback, useEffect, useMemo, useState } from 'react';
import { Check, Copy, ExternalLink, Laptop, Loader2, RefreshCw, Smartphone, Terminal } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import {
  AREAS, buildBrief, CLI_PROMPT_MAX, desktopUrl, KINDS, lengthState, parseSessionUrl, phoneUrl, REPO,
  validateBrief, webUrl, type BriefInput, type BriefKind,
} from '../../lib/claudeCodeLauncher';
import { ageLabel } from '../../lib/aiOps';

const FOLDER_KEY = 'nowopen.claudeCode.localFolder';
const BRANCH_KEY = 'nowopen.claudeCode.branch';

const field = 'w-full rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-900 px-3 py-2 text-[13px] min-h-[44px]';
const btn = 'inline-flex items-center justify-center gap-2 rounded-xl border border-gray-300 dark:border-gray-600 px-3 text-[13px] font-semibold min-h-[44px] disabled:opacity-40';
const primary = 'inline-flex items-center justify-center gap-2 rounded-xl bg-gray-900 text-white dark:bg-white dark:text-gray-900 px-4 text-[13px] font-semibold min-h-[44px]';
const label = 'flex flex-col gap-1 text-[12px] font-semibold text-gray-700 dark:text-gray-200';

function readStored(key: string): string {
  try { return window.localStorage.getItem(key) ?? ''; } catch { return ''; }
}
function store(key: string, value: string) {
  try { window.localStorage.setItem(key, value); } catch { /* private mode: keep it for this visit only */ }
}

type Target = 'web' | 'phone' | 'desktop' | 'copied';

interface SavedBrief {
  id: string; kind: BriefKind; title: string; brief: string; target: Target | null;
  status: 'draft' | 'sent' | 'done' | 'dropped'; session_url: string | null; created_at: string;
}

const EMPTY: BriefInput = { kind: 'fix', title: '', goal: '', where: '', doneMeans: '', areas: [], planFirst: true, mayDeploy: false };

export default function ClaudeCodeLauncher() {
  const [input, setInput] = useState<BriefInput>(EMPTY);
  const [edited, setEdited] = useState<string | null>(null);
  const [folder, setFolder] = useState(() => readStored(FOLDER_KEY));
  const [branch, setBranch] = useState(() => readStored(BRANCH_KEY));
  const [copied, setCopied] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [saved, setSaved] = useState<SavedBrief[] | null>(null);
  const [savedProblem, setSavedProblem] = useState<string | null>(null);
  const [lastId, setLastId] = useState<string | null>(null);

  const kind = KINDS.find((k) => k.id === input.kind) ?? KINDS[0];
  const generated = useMemo(() => buildBrief(input), [input]);
  const brief = edited ?? generated;
  const invalid = validateBrief(input);
  const length = lengthState(brief);
  const readOnly = input.kind === 'investigate' || input.kind === 'review' || input.kind === 'data';

  const loadSaved = useCallback(async () => {
    const { data, error } = await supabase.from('admin_code_briefs')
      .select('id, kind, title, brief, target, status, session_url, created_at')
      .order('created_at', { ascending: false }).limit(30);
    if (error) { setSavedProblem(error.message); return; }
    setSavedProblem(null);
    setSaved((data ?? []) as SavedBrief[]);
  }, []);
  useEffect(() => { void loadSaved(); }, [loadSaved]);
  // A new job is a new row; relaunching the same one updates its row.
  useEffect(() => setLastId(null), [input.title, input.kind]);

  const set = <K extends keyof BriefInput>(k: K, v: BriefInput[K]) => setInput((cur) => ({ ...cur, [k]: v }));

  /**
   * Saved before the link opens, never instead of it: a failed save must not
   * stop the founder reaching Claude. The same brief launched twice in a row
   * updates one row rather than adding another.
   */
  const record = async (target: Target) => {
    const title = input.title.trim() || brief.split('\n')[0].replace(/^#\s*/, '').slice(0, 120) || 'Untitled';
    if (lastId) {
      const { error } = await supabase.from('admin_code_briefs')
        .update({ target, status: 'sent', brief, updated_at: new Date().toISOString() }).eq('id', lastId);
      if (error) setSavedProblem(`Not saved: ${error.message}`);
    } else {
      const { data, error } = await supabase.from('admin_code_briefs')
        .insert({ kind: input.kind, title, brief, target, status: 'sent' }).select('id').single();
      if (error) setSavedProblem(`Not saved: ${error.message}`);
      else setLastId((data as { id: string }).id);
    }
    void loadSaved();
  };

  const onLaunch = (target: Target) => (e: React.MouseEvent) => {
    if (invalid && !edited) { e.preventDefault(); setProblem(invalid); return; }
    setProblem(null);
    void record(target);
  };

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(brief);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
      void record('copied');
    } catch {
      setProblem('The browser would not copy. Select the brief and copy it by hand.');
    }
  };

  const desktop = desktopUrl(brief, { localFolder: folder });
  // Plan mode cannot edit files: right for a planned job, and for read-only jobs always.
  const opts = { branch, planFirst: readOnly || input.planFirst };

  return (
    <div className="space-y-5">
      <div className="rounded-2xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 p-4">
        <h3 className="text-base font-bold text-gray-900 dark:text-white">Claude Code launcher</h3>
        <p className="mt-1 text-[13px] text-gray-600 dark:text-gray-300 max-w-prose">
          Say what you want in your own words. This turns it into a clear brief with NowOpen's rules and opens it in
          Claude Code, filled in and waiting for you to press Enter. It runs in Claude's own app, on your Claude plan;
          NowOpen never sees your Claude login.
        </p>
      </div>

      <div className="grid gap-5 lg:grid-cols-2">
        {/* ── the brief ─────────────────────────────────────────── */}
        <form className="rounded-2xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 p-4 space-y-4"
          onSubmit={(e) => e.preventDefault()}>
          <fieldset>
            <legend className="text-[12px] font-semibold text-gray-700 dark:text-gray-200">What kind of job?</legend>
            <div className="mt-2 grid gap-2 sm:grid-cols-2">
              {KINDS.map((k) => (
                <label key={k.id} className={`rounded-xl border p-3 cursor-pointer min-h-[44px] ${input.kind === k.id ? 'border-gray-900 dark:border-white bg-gray-50 dark:bg-gray-900' : 'border-gray-200 dark:border-gray-700'}`}>
                  <input type="radio" name="kind" className="sr-only" checked={input.kind === k.id} onChange={() => { set('kind', k.id); setEdited(null); }} />
                  <span className="block text-[13px] font-semibold text-gray-900 dark:text-white">{k.label}</span>
                  <span className="block text-[12px] text-gray-500 dark:text-gray-400">{k.hint}</span>
                </label>
              ))}
            </div>
          </fieldset>

          <label className={label}>
            Short title
            <input className={field} maxLength={120} value={input.title} placeholder="Chatbot can't find barbers in Lagos"
              onChange={(e) => { set('title', e.target.value); setEdited(null); }} />
          </label>
          <label className={label}>
            {kind.goalLabel}
            <textarea className={`${field} min-h-[120px]`} value={input.goal}
              onChange={(e) => { set('goal', e.target.value); setEdited(null); }} />
          </label>
          <label className={label}>
            Where (page link, screen, function or file), if you know
            <input className={field} value={input.where} placeholder="https://www.nowopenafrica.com/discover"
              onChange={(e) => { set('where', e.target.value); setEdited(null); }} />
          </label>
          {!readOnly && (
            <label className={label}>
              Done means
              <input className={field} value={input.doneMeans} placeholder="Searching 'barber in Lagos' shows Healthy Hair Salon"
                onChange={(e) => { set('doneMeans', e.target.value); setEdited(null); }} />
            </label>
          )}

          <fieldset>
            <legend className="text-[12px] font-semibold text-gray-700 dark:text-gray-200">Part of the platform (optional)</legend>
            <div className="mt-2 flex flex-wrap gap-2">
              {AREAS.map((a) => {
                const on = input.areas?.includes(a) ?? false;
                return (
                  <button key={a} type="button" aria-pressed={on}
                    className={`rounded-full border px-3 text-[12px] min-h-[44px] ${on ? 'border-gray-900 bg-gray-900 text-white dark:border-white dark:bg-white dark:text-gray-900' : 'border-gray-300 dark:border-gray-600'}`}
                    onClick={() => { set('areas', on ? (input.areas ?? []).filter((x) => x !== a) : [...(input.areas ?? []), a]); setEdited(null); }}>
                    {a}
                  </button>
                );
              })}
            </div>
          </fieldset>

          {!readOnly && (
            <div className="space-y-2">
              <label className="flex items-start gap-3 text-[13px] min-h-[44px]">
                <input type="checkbox" className="mt-1" checked={input.planFirst} onChange={(e) => { set('planFirst', e.target.checked); setEdited(null); }} />
                <span><b>Plan first.</b> Claude investigates and shows a plan, then waits for your go-ahead before editing.</span>
              </label>
              <label className="flex items-start gap-3 text-[13px] min-h-[44px]">
                <input type="checkbox" className="mt-1" checked={input.mayDeploy} onChange={(e) => { set('mayDeploy', e.target.checked); setEdited(null); }} />
                <span><b>May deploy to the live site</b> when the work is done and checked. Off: it commits on a branch and tells you.</span>
              </label>
            </div>
          )}
        </form>

        {/* ── preview and launch ────────────────────────────────── */}
        <div className="rounded-2xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 p-4 space-y-4">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <h4 className="text-[13px] font-bold text-gray-900 dark:text-white">The brief Claude will get</h4>
            {edited !== null && (
              <button type="button" className={btn} onClick={() => setEdited(null)}><RefreshCw size={14} /> Rebuild from the form</button>
            )}
          </div>
          <textarea aria-label="Brief" className={`${field} font-mono text-[12px] min-h-[320px]`} value={brief}
            onChange={(e) => setEdited(e.target.value)} />
          <p className={`text-[12px] ${length === 'ok' ? 'text-gray-500 dark:text-gray-400' : 'text-amber-700 dark:text-amber-400'}`}>
            {brief.length.toLocaleString()} characters.
            {length === 'long_for_desktop' && ` Over ${CLI_PROMPT_MAX.toLocaleString()}, so "This computer" is off; shorten it or copy it.`}
            {length === 'long_for_links' && ' Long enough that a link may be cut short; copying it is safer.'}
            {' '}You can edit the brief directly. Don't paste passwords, keys or customers' personal details.
          </p>

          {problem && <p role="alert" className="text-[13px] text-red-600 dark:text-red-400">{problem}</p>}

          <div className="grid gap-2 sm:grid-cols-2">
            <a className={primary} href={webUrl(brief)} target="_blank" rel="noopener noreferrer" onClick={onLaunch('web')}>
              <ExternalLink size={16} /> Claude Code on the web
            </a>
            {desktop ? (
              <a className={btn} href={desktop} onClick={onLaunch('desktop')}>
                <Laptop size={16} /> This computer
              </a>
            ) : (
              <button type="button" className={btn} disabled><Laptop size={16} /> This computer (brief too long)</button>
            )}
            <a className={btn} href={phoneUrl(brief, opts)} target="_blank" rel="noopener noreferrer" onClick={onLaunch('phone')}>
              <Smartphone size={16} /> Claude app on your phone
            </a>
            <button type="button" className={btn} onClick={() => void copy()}>
              {copied ? <Check size={16} /> : <Copy size={16} />} {copied ? 'Copied' : 'Copy the brief'}
            </button>
          </div>

          <details className="rounded-xl border border-gray-200 dark:border-gray-700 p-3 text-[12px] text-gray-600 dark:text-gray-300">
            <summary className="cursor-pointer font-semibold text-gray-800 dark:text-gray-100 min-h-[32px]">Where each button works, and settings</summary>
            <ul className="mt-2 space-y-2 list-disc pl-5">
              <li>
                <b>Web and phone</b> work on the GitHub copy of the code ({REPO}), connected to your Claude account at claude.ai/code.
                They only see what has been pushed to GitHub, so push the branch you want first.
              </li>
              <li>
                <b>This computer</b> opens Claude Code in a new terminal window, in the folder below. It needs Claude Code
                installed and used once on this computer, and works on the code exactly as it is on disk.
              </li>
              <li>In every case the brief is filled in but not sent: read it, then press Enter in Claude.</li>
            </ul>
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              <label className={label}>
                Project folder on this computer
                <input className={field} value={folder} placeholder="C:\Users\you\Documents\…\nowopen"
                  onChange={(e) => { setFolder(e.target.value); store(FOLDER_KEY, e.target.value); }} />
                <span className="font-normal text-gray-500">Blank: Claude Code picks a copy of {REPO} it has opened before.</span>
              </label>
              <label className={label}>
                Branch for the phone app
                <input className={field} value={branch} placeholder="the repo's default"
                  onChange={(e) => { setBranch(e.target.value); store(BRANCH_KEY, e.target.value); }} />
              </label>
            </div>
          </details>
        </div>
      </div>

      {/* ── sent briefs ───────────────────────────────────────── */}
      <SavedBriefs saved={saved} problem={savedProblem} reload={loadSaved}
        onReuse={(b) => { setEdited(b.brief); setLastId(null); setInput((cur) => ({ ...cur, kind: b.kind, title: b.title })); window.scrollTo({ top: 0, behavior: 'smooth' }); }} />
    </div>
  );
}

function SavedBriefs({ saved, problem, reload, onReuse }: {
  saved: SavedBrief[] | null; problem: string | null; reload: () => Promise<void>; onReuse: (b: SavedBrief) => void;
}) {
  const [links, setLinks] = useState<Record<string, string>>({});
  const [rowProblem, setRowProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const update = async (id: string, patch: Partial<SavedBrief>) => {
    setBusy(id); setRowProblem(null);
    const { error } = await supabase.from('admin_code_briefs').update({ ...patch, updated_at: new Date().toISOString() }).eq('id', id);
    setBusy(null);
    if (error) { setRowProblem(error.message); return; }
    await reload();
  };

  return (
    <div className="rounded-2xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 p-4">
      <div className="flex items-center justify-between gap-2">
        <h4 className="text-[13px] font-bold text-gray-900 dark:text-white"><Terminal size={14} className="inline mr-1" />Briefs you've sent</h4>
        <button type="button" className={btn} onClick={() => void reload()}><RefreshCw size={14} /> Reload</button>
      </div>
      {problem && <p role="alert" className="mt-2 text-[13px] text-red-600 dark:text-red-400">{problem}</p>}
      {rowProblem && <p role="alert" className="mt-2 text-[13px] text-red-600 dark:text-red-400">{rowProblem}</p>}
      {saved === null && !problem && <p className="mt-2 text-[13px] text-gray-500"><Loader2 size={14} className="inline animate-spin" /> Loading…</p>}
      {saved?.length === 0 && <p className="mt-2 text-[13px] text-gray-500">Nothing sent yet. Each brief you open or copy is kept here.</p>}
      {saved && saved.length > 0 && (
        <ul className="mt-3 divide-y divide-gray-100 dark:divide-gray-700">
          {saved.map((b) => (
            <li key={b.id} className="py-3 space-y-2">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px]">
                <span className="font-semibold text-gray-900 dark:text-white">{b.title}</span>
                <span className="text-gray-500">{KINDS.find((k) => k.id === b.kind)?.label} · {ageLabel(b.created_at)} ago{b.target ? ` · ${b.target === 'copied' ? 'copied' : `opened on ${b.target}`}` : ''}</span>
                {b.session_url && <a className="text-blue-700 dark:text-blue-400 underline" href={b.session_url} target="_blank" rel="noopener noreferrer">Open the session</a>}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <select aria-label={`Status of ${b.title}`} className="rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-900 px-2 text-[12px] min-h-[44px]"
                  value={b.status} disabled={busy === b.id} onChange={(e) => void update(b.id, { status: e.target.value as SavedBrief['status'] })}>
                  <option value="draft">Draft</option><option value="sent">Sent</option><option value="done">Done</option><option value="dropped">Dropped</option>
                </select>
                {!b.session_url && (
                  <>
                    <input aria-label={`Claude session link for ${b.title}`} placeholder="Paste the claude.ai/code session link"
                      className="rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-900 px-2 text-[12px] min-h-[44px] min-w-[240px]"
                      value={links[b.id] ?? ''} onChange={(e) => setLinks({ ...links, [b.id]: e.target.value })} />
                    <button type="button" className={btn} disabled={busy === b.id || !links[b.id]} onClick={() => {
                      const url = parseSessionUrl(links[b.id] ?? '');
                      if (!url) { setRowProblem('That is not a claude.ai/code session link.'); return; }
                      void update(b.id, { session_url: url });
                    }}>Save link</button>
                  </>
                )}
                <button type="button" className={btn} onClick={() => onReuse(b)}>Use again</button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
