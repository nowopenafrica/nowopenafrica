import { lazy, Suspense, useEffect, useMemo, useReducer, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import { ArrowLeft, Copy, LayoutTemplate, Loader2, Ruler, Trash2, Wand2 } from 'lucide-react';

import { supabase } from '../../lib/supabase';
import { useAuth } from '../../contexts/AuthContext';
import { checkFrameSize, MAX_PIXELS_PER_SIDE, MIN_PIXELS_PER_SIDE } from '../../lib/studio/videoDocument';
import { readRecovery, type Recovery } from '../../lib/studio/videoLocalStore';
import { loadMotionProjects, type MotionProject } from '../../lib/motionProject';

const TemplateLibraryPanel = lazy(() => import('../templates/TemplateLibraryPanel'));

export const FORMATS: { key: string; label: string; w: number; h: number }[] = [
  { key: '9x16', label: 'Vertical 9:16 — Reels, TikTok, Shorts', w: 1080, h: 1920 },
  { key: '1x1', label: 'Square 1:1', w: 1080, h: 1080 },
  { key: '4x5', label: 'Portrait 4:5', w: 1080, h: 1350 },
  { key: '16x9', label: 'Landscape 16:9 — YouTube, screens', w: 1920, h: 1080 },
];

export default function VideoStart({ onBlank, onMotion, preselect, onQuick, onResume }: {
  onBlank: (w: number, h: number) => void;
  onMotion: (p: MotionProject) => Promise<void>;
  preselect: string | null;
  onQuick: () => void;
  onResume: (r: Recovery) => void;
}) {
  const projects = useMemo(() => loadMotionProjects(), []);
  const [busy, setBusy] = useState<string | null>(null);
  const started = useRef(false);
  const [unsaved, setUnsaved] = useState<Recovery[]>([]);
  useEffect(() => { void Promise.all([readRecovery(null), readRecovery('previous')]).then((r) => setUnsaved(r.filter((x): x is Recovery => !!x && x.doc.tracks.some((t) => t.clips.length > 0)))); }, []);
  const [customOpen, setCustomOpen] = useState(false);
  const [library, setLibrary] = useState(false);
  const [customW, setCustomW] = useState('1280');
  const [customH, setCustomH] = useState('720');
  const [customError, setCustomError] = useState<string | null>(null);

  /* Arriving from Motion Studio with ?motion=<id> opens that project straight away. */
  useEffect(() => {
    if (!preselect || started.current) return;
    const p = projects.find((x) => x.id === preselect);
    if (!p) return;
    started.current = true;
    setBusy(p.id);
    void onMotion(p).finally(() => setBusy(null));
  }, [preselect, projects, onMotion]);

  return (
    <div className="min-h-screen bg-gray-50 text-gray-900 dark:text-gray-100 dark:bg-gray-950 px-4 py-10">
      <div className="max-w-3xl mx-auto space-y-8">
        <div>
          <Link to="/media" className="text-sm inline-flex items-center gap-1 text-gray-600 dark:text-gray-400"><ArrowLeft size={14} /> Create</Link>
          <h1 className="text-2xl font-semibold mt-3">Video Studio</h1>
          <p className="text-sm text-gray-600 dark:text-gray-400 mt-1">Edit footage, pictures, words and sound on a timeline.</p>
        </div>
        <section className="grid gap-3 sm:grid-cols-2">
          <button type="button" onClick={onQuick} data-testid="start-quick" className="rounded-xl bg-green-600 p-4 text-left text-white hover:bg-green-700">
            <span className="flex items-center gap-2 text-base font-semibold"><Wand2 size={18} /> Quick Edit</span>
            <span className="mt-1 block text-sm">Add your clips, answer a few questions, get a finished first cut you can change.</span>
          </button>
          {unsaved.map((r) => (
            <button key={r.id} type="button" onClick={() => onResume(r)} data-testid="resume-unsaved" className="rounded-xl border border-amber-400 bg-amber-50 p-4 text-left text-gray-900 hover:bg-amber-100 dark:bg-amber-950/40 dark:text-gray-100">
              <span className="block text-base font-semibold">Carry on: {r.doc.title}</span>
              <span className="mt-1 block text-sm">Not saved to your account. Last changed {new Date(r.at).toLocaleString()}, on this device.</span>
            </button>
          ))}
        </section>
        <YourVideos />
        <section aria-labelledby="start-template">
          <h2 id="start-template" className="text-sm font-semibold mb-2">Start from a template</h2>
          <button type="button" onClick={() => setLibrary(true)} data-testid="start-from-template"
            className="inline-flex items-center gap-2 rounded-xl border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-900 px-4 py-3 text-sm font-semibold hover:border-blue-500">
            <LayoutTemplate size={16} /> Browse video templates and designs
          </button>
        </section>
        {library && (
          <div className="fixed inset-0 z-50 flex justify-end bg-black/30" onClick={(e) => { if (e.target === e.currentTarget) setLibrary(false); }}>
            <div className="h-full w-full max-w-[380px] shadow-xl">
              <Suspense fallback={<div className="grid h-full place-items-center bg-white dark:bg-gray-900"><Loader2 size={16} className="animate-spin text-gray-400" /></div>}>
                <TemplateLibraryPanel
                  initialTab="video"
                  onClose={() => setLibrary(false)}
                  videoHint="Starts a new video holding the template, at its own size."
                  designHint="Opens the design in the design editor, where every word can be changed."
                  onVideo={(t) => window.location.assign(`/media/video?template=${encodeURIComponent(t.id)}`)}
                  onDesign={(b) => window.location.assign(`/media/studio?bank=${encodeURIComponent(b.id)}`)}
                />
              </Suspense>
            </div>
          </div>
        )}

        <section>
          <h2 className="text-sm font-semibold mb-3">Start a new video</h2>
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-3">
            {FORMATS.map((f) => (
              <button key={f.key} type="button" onClick={() => onBlank(f.w, f.h)}
                className="rounded-lg border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-900 p-3 text-left hover:border-blue-500">
                <span className="block mx-auto mb-2 max-h-16 bg-gray-200 dark:bg-gray-700 rounded" style={{ aspectRatio: `${f.w} / ${f.h}`, ...(f.w > f.h ? { width: '100%', maxWidth: 114 } : { height: 64 }) }} aria-hidden />
                <span className="block text-xs font-medium">{f.label}</span>
                <span className="block text-[11px] text-gray-500">{f.w}×{f.h}</span>
              </button>
            ))}
            <button type="button" onClick={() => setCustomOpen((o) => !o)} aria-expanded={customOpen} aria-controls="video-custom-size"
              className={`rounded-lg border bg-white dark:bg-gray-900 p-3 text-left hover:border-blue-500 ${customOpen ? 'border-blue-500' : 'border-dashed border-gray-300 dark:border-gray-700'}`}>
              <span className="mx-auto mb-2 grid place-items-center rounded border border-dashed border-gray-300 dark:border-gray-600 text-gray-400" style={{ width: 64, height: 64 }} aria-hidden>
                <Ruler size={20} />
              </span>
              <span className="block text-xs font-medium">Custom size</span>
              <span className="block text-[11px] text-gray-500">Any width × height</span>
            </button>
          </div>

          {customOpen && (
            <form id="video-custom-size" className="mt-3 flex flex-wrap items-end gap-3 rounded-lg border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-900 p-3"
              onSubmit={(e) => {
                e.preventDefault();
                const r = checkFrameSize(customW, customH);
                if (!r.ok) { setCustomError(r.reason); return; }
                onBlank(r.width, r.height);
              }}>
              <label className="text-xs">
                <span className="block mb-1 text-gray-600 dark:text-gray-400">Width (px)</span>
                <input inputMode="numeric" value={customW} onChange={(e) => { setCustomW(e.target.value); setCustomError(null); }}
                  className="w-24 rounded border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-950 px-2 py-1.5 text-sm" aria-label="Width in pixels" autoFocus />
              </label>
              <span className="pb-2 text-gray-400" aria-hidden>×</span>
              <label className="text-xs">
                <span className="block mb-1 text-gray-600 dark:text-gray-400">Height (px)</span>
                <input inputMode="numeric" value={customH} onChange={(e) => { setCustomH(e.target.value); setCustomError(null); }}
                  className="w-24 rounded border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-950 px-2 py-1.5 text-sm" aria-label="Height in pixels" />
              </label>
              <button type="submit" className="text-sm px-3 py-1.5 rounded bg-blue-600 text-white">Create video</button>
              <p className="w-full text-[11px] text-gray-500">
                {MIN_PIXELS_PER_SIDE}–{MAX_PIXELS_PER_SIDE} px per side, even numbers. You can switch to a standard size later from the editor.
              </p>
              {customError && <p role="alert" className="w-full text-xs text-red-700 dark:text-red-400">{customError}</p>}
            </form>
          )}
        </section>

        <section>
          <h2 className="text-sm font-semibold mb-1">Open a Motion Studio project</h2>
          <p className="text-xs text-gray-500 mb-3">
            Motion Studio keeps projects in this browser only. Opening one here copies it into your account as an editable video; the original stays where it is.
          </p>
          {projects.length === 0 ? (
            <p className="text-sm text-gray-500">No Motion Studio projects in this browser.</p>
          ) : (
            <ul className="divide-y divide-gray-200 dark:divide-gray-800 rounded-lg border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-900">
              {projects.map((p) => (
                <li key={p.id} className="flex items-center gap-3 px-3 py-2">
                  <span className="flex-1 min-w-0">
                    <span className="block text-sm font-medium truncate">{p.name}</span>
                    <span className="block text-[11px] text-gray-500">{p.brief.style} · {p.brief.aspect} · updated {new Date(p.updatedAt).toLocaleDateString()}</span>
                  </span>
                  <button type="button" disabled={busy !== null}
                    onClick={() => { setBusy(p.id); void onMotion(p).finally(() => setBusy(null)); }}
                    className="text-xs px-3 py-1.5 rounded bg-blue-600 text-white disabled:opacity-50 inline-flex items-center gap-1">
                    {busy === p.id ? <Loader2 size={12} className="animate-spin" /> : null} Open as video
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}

interface Row { id: string; title: string; updated_at: string }

/** The signed-in person's saved videos: open, copy, delete, and bring back a deleted one. */
export function YourVideos() {
  const { user } = useAuth();
  const navigate = useNavigate();
  /* Each answer remembers which list it is, so one list's rows never sit under the other's buttons. */
  const [got, setGot] = useState<{ deleted: boolean; rows: Row[]; failed: boolean } | null>(null);
  const [deleted, setDeleted] = useState(false);
  const [asked, ask] = useReducer((n: number) => n + 1, 0);
  const [busy, setBusy] = useState<string | null>(null);
  const uid = user?.id;
  useEffect(() => {
    if (!uid) return;
    let gone = false;
    const q = supabase.from('design_projects').select('id, title, updated_at').eq('user_id', uid).eq('kind', 'video').order('updated_at', { ascending: false }).limit(30);
    void (deleted ? q.not('archived_at', 'is', null) : q.is('archived_at', null)).then(({ data, error }) => {
      if (!gone) setGot({ deleted, rows: (data ?? []) as Row[], failed: !!error });
    });
    return () => { gone = true; };
  }, [uid, deleted, asked]);
  if (!uid) return null;
  const shown = got?.deleted === deleted ? got : null;
  const rows = shown?.rows;
  const failed = !!shown?.failed;
  const run = async (id: string, job: () => PromiseLike<{ error: { message: string } | null }>, done: string) => {
    setBusy(id);
    const { error } = await job();
    setBusy(null);
    if (error) toast.error(`That did not work: ${error.message}`); else { toast.success(done); ask(); }
  };
  const copy = (r: Row) => run(r.id, async () => {
    const { data, error } = await supabase.from('design_projects').select('document').eq('id', r.id).single();
    if (error || !data) return { error: error ?? { message: 'It could not be read.' } };
    const title = `${r.title} (copy)`;
    return supabase.from('design_projects').insert({ user_id: uid, kind: 'video', title, document: { ...(data as { document: object }).document, title }, source_template_key: null });
  }, 'Copied.');
  return (
    <section aria-labelledby="your-videos">
      <div className="mb-2 flex items-center justify-between"><h2 id="your-videos" className="text-sm font-semibold">{deleted ? 'Deleted videos' : 'Your videos'}</h2><button type="button" className="text-xs underline" onClick={() => setDeleted(!deleted)}>{deleted ? 'Back to your videos' : 'Deleted videos'}</button></div>
      {failed && <p className="text-sm text-red-700 dark:text-red-400">Your videos could not be loaded. <button type="button" className="underline" onClick={ask}>Try again</button></p>}
      {!failed && rows && !rows.length && <p className="text-sm text-gray-500">{deleted ? 'Nothing deleted.' : 'None saved yet.'}</p>}
      {!!rows?.length && (
        <ul className="divide-y divide-gray-200 rounded-lg border border-gray-300 bg-white dark:divide-gray-800 dark:border-gray-700 dark:bg-gray-900">
          {rows.map((r) => (
            <li key={r.id} className="flex items-center gap-2 px-3 py-2">
              <button type="button" disabled={deleted} className="min-w-0 flex-1 text-left" onClick={() => navigate(`/media/video/${r.id}`)}><span className="block truncate text-sm font-medium">{r.title || 'Untitled video'}</span><span className="block text-[11px] text-gray-500">Changed {new Date(r.updated_at).toLocaleString()}</span></button>
              {busy === r.id ? <Loader2 size={15} className="animate-spin" /> : deleted ? (
                <button type="button" className="rounded border border-gray-300 px-3 py-1.5 text-xs dark:border-gray-700" onClick={() => void run(r.id, () => supabase.from('design_projects').update({ archived_at: null }).eq('id', r.id), 'Brought back.')}>Restore</button>
              ) : (
                <>
                  <button type="button" className="rounded p-2 hover:bg-gray-100 dark:hover:bg-gray-800" aria-label={`Copy ${r.title}`} onClick={() => void copy(r)}><Copy size={15} /></button>
                  <button type="button" className="rounded p-2 hover:bg-gray-100 dark:hover:bg-gray-800" aria-label={`Delete ${r.title}`} onClick={() => void run(r.id, () => supabase.from('design_projects').update({ archived_at: new Date().toISOString() }).eq('id', r.id), 'Deleted. Find it under Deleted videos to bring it back.')}><Trash2 size={15} /></button>
                </>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
