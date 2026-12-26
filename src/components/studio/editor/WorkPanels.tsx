import { useCallback, useEffect, useReducer, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import { Copy, Loader2, Pencil, Plus, Trash2 } from 'lucide-react';
import type { DesignObject, DesignPage } from '../../../lib/studio/designDocument';
import { commandFor, COMMANDS, repaint, suggest, type CommandKey, type Suggestion } from '../../../lib/studio/assistant';
import { applyPatch } from '../../../lib/studio/designPatch';
import { CAPABILITIES, opsFromPrompt, PROMPT_PLACEHOLDER, type PromptVariant } from '../../../lib/studio/promptOps';
import { PALETTES } from '../../../lib/design/palettes';
import { toRemixBrand, type RemixBrand, type RemixBusinessRow } from '../../../lib/create/brandRemix';
import { loadCardSettings } from '../../../lib/cardSettings';
import { supabase } from '../../../lib/supabase';
import { useAuth } from '../../../contexts/AuthContext';
import RemixForBusiness, { type RemixReport } from '../../create/RemixForBusiness';
import { chip, Empty, field, ghost, iconBtn, solid } from '../../video/studioUi';
import DesignSurface from '../DesignSurface';
import { Fold, Swatch } from './controls';
import { newPicture, newText } from './items';
import { SearchBox, type Insert } from './Panels';

/* ── assistant ─────────────────────────────────────────────────────────── */

type Reply = { say: string; options: (Suggestion & { variant?: PromptVariant })[] };

/**
 * Say what you want; see it before it happens.
 *
 * Every answer is worked out in this browser from rules, so it is free and
 * instant, and the panel says so: nothing here is a model pretending. The
 * design only changes when "Use this" is pressed, as one undo step.
 */
export function AssistantPanel({ page, accent, selectedId, onUse, onVariant }: {
  page: DesignPage; accent: string; selectedId: string | null; onUse: (next: DesignPage) => void; onVariant: (v: PromptVariant) => void;
}) {
  const [ask, setAsk] = useState('');
  const [reply, setReply] = useState<{ from: DesignPage; key?: CommandKey; prompt?: string } & Reply | null>(null);

  const command = (key: CommandKey) => {
    const options = suggest(page, key);
    setReply({ from: page, key, options, say: options.length ? '' : key === 'contrast' ? 'Every word already stands out well enough.' : 'There was nothing to change for that. Add some words first, or unlock what you want moved.' });
  };
  const run = () => {
    const text = ask.trim();
    if (!text) return;
    /* An exact instruction ("change the price to…") beats a general one. */
    const out = opsFromPrompt(text, page, selectedId);
    if (out.variant) { setReply({ from: page, prompt: text, say: '', options: [{ title: `${out.variant.label} version`, note: `Adds a ${out.variant.width} × ${out.variant.height} page beside this one. This page is not changed.`, page, variant: out.variant }] }); return; }
    const key = commandFor(text);
    if (key) { command(key); return; }
    if (!out.understood) { setReply({ from: page, prompt: text, say: `${out.say} You can also try one of the buttons below.`, options: [] }); return; }
    const done = applyPatch(page, out.ops);
    if (done.page === page) { setReply({ from: page, prompt: text, say: done.rejected[0]?.why ?? 'That is already how it looks.', options: [] }); return; }
    setReply({ from: page, prompt: text, say: '', options: [{ title: out.say, note: done.rejected[0]?.why ?? '', page: done.page }] });
  };
  /* The design moved on since the preview: applying it now would undo that work. */
  const stale = reply && reply.from !== page && reply.options.length > 0;

  return (
    <div className="space-y-3" data-testid="assistant">
      <form className="space-y-2" onSubmit={(e) => { e.preventDefault(); run(); }}>
        <textarea rows={2} aria-label="What would you like changed?" className={field} placeholder={PROMPT_PLACEHOLDER} value={ask} onChange={(e) => setAsk(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); run(); } }} />
        <button className={`${solid} w-full`} disabled={!ask.trim()}>Show me</button>
      </form>
      <div className="flex flex-wrap gap-1.5">{COMMANDS.map((c) => <button key={c.key} type="button" aria-pressed={reply?.key === c.key} className={chip(reply?.key === c.key)} onClick={() => command(c.key)}>{c.label}</button>)}</div>
      {reply?.say && <Empty>{reply.say}</Empty>}
      {stale && <Empty>The design has changed since these previews. <button type="button" className="underline" onClick={() => (reply.key ? command(reply.key) : run())}>Make them again</button></Empty>}
      {!stale && reply?.options.map((o) => (
        <div key={o.title} className="overflow-hidden rounded-lg border border-white/10 bg-white/5">
          {!o.variant && <DesignSurface page={o.page} accent={accent} />}
          <div className="space-y-2 p-2.5">
            <p className="text-sm font-semibold">{o.title}</p>
            {o.note && <p className="text-xs text-gray-400">{o.note}</p>}
            <div className="flex gap-1.5">
              <button type="button" className={`${solid} flex-1`} onClick={() => { if (o.variant) onVariant(o.variant); else onUse(o.page); setReply(null); setAsk(''); }}>Use this</button>
              <button type="button" className={ghost} onClick={() => setReply(null)}>No thanks</button>
            </div>
          </div>
        </div>
      ))}
      {!reply && <Fold title="Exact changes you can type" start={false}><ul className="list-disc space-y-1 pl-4 text-xs text-gray-300">{CAPABILITIES.map((c) => <li key={c}>{c}</li>)}</ul></Fold>}
      <p className="text-xs leading-relaxed text-gray-400">Free. It works by design rules in your browser, not a paid AI model: you see each change first, everything stays editable, and Undo takes it back.</p>
    </div>
  );
}

/* ── brand ─────────────────────────────────────────────────────────────── */

const COLUMNS = 'id, name, phone, whatsapp, website, email, address, location, tagline, logo_url, logo_source';
export function BrandPanel({ page, remix, insert, mutate }: { page: DesignPage; remix: (b: RemixBrand) => RemixReport; insert: Insert; mutate: (c: (p: DesignPage) => DesignPage) => void }) {
  const { user } = useAuth();
  const [brands, setBrands] = useState<RemixBrand[]>([]);
  useEffect(() => {
    if (!user) { setBrands([]); return undefined; }
    let live = true;
    void supabase.from('businesses').select(COLUMNS).eq('user_id', user.id).order('created_at', { ascending: false }).limit(20).then(({ data }) => {
      if (live) setBrands(((data ?? []) as RemixBusinessRow[]).map((b) => toRemixBrand(b, loadCardSettings(b.id).accentColor)));
    });
    return () => { live = false; };
  }, [user]);
  const words = (text: string, size = 0.045): DesignObject[] => newText('subheading', page).map((o) => ({ ...o, name: text.slice(0, 40), text, size, h: size * 1.3 * (page.width / page.height) } as DesignObject));
  const logo = (b: RemixBrand) => {
    const img = new Image();
    img.onload = () => insert(newPicture(b.logoUrl!, { width: img.naturalWidth, height: img.naturalHeight }, page, `${b.name} logo`, {}).map((o) => ({ ...o, w: o.w / 2.5, h: o.h / 2.5, fit: 'contain' } as DesignObject)));
    img.onerror = () => toast.error('That logo could not be loaded.');
    img.src = b.logoUrl!;
  };
  return (
    <div>
      <Fold title="Fill this design for my business"><RemixForBusiness compact run={remix} /></Fold>
      {brands.map((b) => (
        <Fold key={b.id} title={b.name} start={brands.length === 1}>
          <div className="flex flex-wrap gap-1.5">
            {b.logoUrl && <button type="button" className={chip(false)} onClick={() => logo(b)}>Add logo</button>}
            {([['Name', b.name, 0.07], ['Tagline', b.tagline, 0.04], ['Phone', b.phone, 0.04], ['Website', b.website, 0.035], ['Email', b.email, 0.035], ['Address', b.address, 0.03]] as const).filter(([, v]) => v).map(([l, v, s]) => <button key={l} type="button" className={chip(false)} title={v!} onClick={() => insert(words(v!, s))}>Add {l.toLowerCase()}</button>)}
          </div>
          {b.accent && <div className="flex items-center gap-2 text-xs text-gray-300"><Swatch css={b.accent} name="Use the brand colour on shapes" onClick={() => mutate((p) => ({ ...p, objects: p.objects.map((o) => (o.type === 'shape' && !o.locked ? { ...o, fill: b.accent! } : o)) }))} /> Brand colour: click to use it on every shape</div>}
          {!b.logoUrl && b.logoWithheld && <p className="text-xs text-gray-400">{b.logoWithheld}</p>}
        </Fold>
      ))}
      <Fold title="Colour palettes">
        <p className="text-xs text-gray-400">Recolours the page, words and shapes together. Pictures and artwork keep theirs.</p>
        {PALETTES.map((p) => (
          <button key={p.key} type="button" onClick={() => mutate((q) => repaint(q, p.colours))} className="flex w-full items-center gap-2 rounded-md bg-white/5 p-1.5 text-left text-xs hover:bg-white/15">
            <span className="flex h-6 w-24 shrink-0 overflow-hidden rounded">{Object.values(p.colours).map((c, i) => <span key={i} className="flex-1" style={{ background: c }} />)}</span>{p.name}
          </button>
        ))}
      </Fold>
    </div>
  );
}

/* ── saved designs ─────────────────────────────────────────────────────── */

interface Row { id: string; title: string; updated_at: string }
export function DesignsPanel({ currentId, onOpen, onNew, onRenamed }: { currentId: string | null; onOpen: (href: string) => void; onNew: () => void; onRenamed: (title: string) => void }) {
  const { user } = useAuth();
  const navigate = useNavigate();
  const uid = user?.id;
  const [deleted, setDeleted] = useState(false);
  const [find, setFind] = useState('');
  const [got, setGot] = useState<{ deleted: boolean; rows: Row[]; failed: boolean } | null>(null);
  const [asked, again] = useReducer((x: number) => x + 1, 0);
  const [busy, setBusy] = useState<string | null>(null);
  const [draft, setDraft] = useState<{ id: string; title: string } | null>(null);
  useEffect(() => {
    if (!uid) return undefined;
    let live = true;
    const q = supabase.from('design_projects').select('id, title, updated_at').eq('user_id', uid).eq('kind', 'design').order('updated_at', { ascending: false }).limit(100);
    void (deleted ? q.not('archived_at', 'is', null) : q.is('archived_at', null)).then(({ data, error }) => { if (live) setGot({ deleted, rows: (data ?? []) as Row[], failed: !!error }); });
    return () => { live = false; };
  }, [uid, deleted, asked]);
  const run = useCallback(async (id: string, job: () => PromiseLike<{ error: { message: string } | null }>, done: string) => {
    setBusy(id);
    const { error } = await job();
    setBusy(null);
    if (error) toast.error(`That did not work: ${error.message}`); else { toast.success(done); again(); }
  }, []);
  const table = () => supabase.from('design_projects');
  const copy = (r: Row) => run(r.id, async () => {
    const { data, error } = await table().select('document').eq('id', r.id).single();
    if (error || !data) return { error: error ?? { message: 'It could not be read.' } };
    const title = `${r.title || 'Untitled'} (copy)`;
    return table().insert({ user_id: uid, kind: 'design', title, document: { ...(data as { document: object }).document, title }, source_template_key: null });
  }, 'Copied. The copy is at the top of the list.');
  const rename = () => {
    const d = draft; setDraft(null);
    if (!d?.title.trim()) return;
    /* The open design is renamed through its own save, or the next save would put the old name back. */
    if (d.id === currentId) { onRenamed(d.title.trim()); return; }
    void run(d.id, async () => {
      const { data, error } = await table().select('document, version').eq('id', d.id).single();
      if (error || !data) return { error: error ?? { message: 'It could not be read.' } };
      const row = data as { document: object; version: number };
      const saved = await supabase.rpc('save_design_project', { p_id: d.id, p_document: { ...row.document, title: d.title.trim() }, p_expected_version: row.version, p_title: d.title.trim(), p_thumbnail_path: null });
      return { error: saved.error ?? (saved.data === null ? { message: 'It was being changed somewhere else. Try again.' } : null) };
    }, 'Renamed.');
  };

  if (!uid) return <div className="space-y-3"><button type="button" className={`${solid} w-full`} onClick={onNew}><Plus size={14} /> New design</button><Empty>Sign in to save designs and find them here.</Empty></div>;
  const shown = got?.deleted === deleted ? got : null;
  const rows = shown?.rows.filter((r) => (r.title || 'Untitled').toLowerCase().includes(find.trim().toLowerCase()));
  return (
    <div className="space-y-2">
      <button type="button" className={`${solid} w-full`} onClick={onNew}><Plus size={14} /> New design</button>
      <SearchBox value={find} onChange={setFind} label="Search your designs" />
      <div className="flex gap-1">{([[false, 'Your designs'], [true, 'Deleted']] as const).map(([k, l]) => <button key={l} type="button" aria-pressed={deleted === k} className={`${chip(deleted === k)} flex-1`} onClick={() => setDeleted(k)}>{l}</button>)}</div>
      {!shown && <Loader2 size={16} className="mx-auto animate-spin text-gray-400" />}
      {shown?.failed && <p className="text-sm text-red-300">Your designs could not be loaded. <button type="button" className="underline" onClick={again}>Try again</button></p>}
      {rows && !rows.length && !shown?.failed && <Empty>{find ? 'No design has that name.' : deleted ? 'Nothing deleted.' : 'None saved yet.'}</Empty>}
      <ul className="space-y-1">
        {rows?.map((r) => (
          <li key={r.id} className={`flex items-center gap-1 rounded-md px-2 py-1.5 ${r.id === currentId ? 'bg-green-600/20' : 'bg-white/5'}`}>
            {draft?.id === r.id ? <input autoFocus aria-label="Design name" className={field} maxLength={120} value={draft.title} onChange={(e) => setDraft({ id: r.id, title: e.target.value })} onBlur={rename} onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); if (e.key === 'Escape') { e.stopPropagation(); setDraft(null); } }} />
              : <button type="button" disabled={deleted || r.id === currentId} className="min-w-0 flex-1 text-left" onClick={() => onOpen(`/media/studio/${r.id}`)}><span className="block truncate text-sm">{r.title || 'Untitled'}</span><span className="block text-[11px] text-gray-400">{r.id === currentId ? 'Open now' : `Changed ${new Date(r.updated_at).toLocaleString()}`}</span></button>}
            {busy === r.id ? <Loader2 size={14} className="animate-spin" /> : deleted ? <button type="button" className={ghost} onClick={() => void run(r.id, () => table().update({ archived_at: null }).eq('id', r.id), 'Brought back.')}>Restore</button> : (
              <>
                <button type="button" className={iconBtn} aria-label={`Rename ${r.title}`} onClick={() => setDraft({ id: r.id, title: r.title })}><Pencil size={13} /></button>
                <button type="button" className={iconBtn} aria-label={`Copy ${r.title}`} onClick={() => void copy(r)}><Copy size={13} /></button>
                {r.id !== currentId && <button type="button" className={iconBtn} aria-label={`Delete ${r.title}`} onClick={() => void run(r.id, () => table().update({ archived_at: new Date().toISOString() }).eq('id', r.id), 'Deleted. Find it under Deleted to bring it back.')}><Trash2 size={13} /></button>}
              </>
            )}
          </li>
        ))}
      </ul>
      <button type="button" className="text-xs text-gray-400 underline" onClick={() => navigate('/media/video')}>Your videos are in the Video Studio</button>
    </div>
  );
}
