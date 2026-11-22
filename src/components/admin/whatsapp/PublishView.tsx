import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import toast from 'react-hot-toast';
import { Copy, ExternalLink, CheckCircle2, Plus, Trash2 } from 'lucide-react';
import { supabase } from '../../../lib/supabase';
import { useAuth } from '../../../contexts/AuthContext';
import { card, hint, input } from '../spotlight/ui';
import { describeError, fmtWhen, type PublishItem, type Settings } from './api';
import MediaSourceInput from '../../MediaSourceInput';
import VideoEmbedFrame from '../../VideoEmbedFrame';
import { isVideoUrl } from '../../../lib/galleryMedia';
import { parseVideoEmbed } from '../../../lib/videoEmbeds';

const COPY = {
  channel: {
    title: 'Channel posts',
    explain: 'Meta has no API that publishes to a WhatsApp Channel, so nothing here posts for you. Prepare the post, copy the caption, post it from the phone that admins the Channel, then record it as published with its link.',
  },
  status: {
    title: 'Status updates',
    explain: 'Meta has no API that publishes WhatsApp Status. Prepare a 9:16 creative and caption here, post it from the business phone, then record it as published. Status disappears after 24 hours, so record it the same day.',
  },
} as const;

const blank = { title: '', caption: '', media_url: '', link_url: '', scheduled_for: '' };

function isHttpUrl(s: string) {
  try { const u = new URL(s); return u.protocol === 'https:' || u.protocol === 'http:'; } catch { return false; }
}

export default function PublishView({ surface }: { surface: 'channel' | 'status' }) {
  const { user } = useAuth();
  const [items, setItems] = useState<PublishItem[]>([]);
  const [settings, setSettings] = useState<Settings | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [form, setForm] = useState(blank);
  const [saving, setSaving] = useState(false);
  const [recording, setRecording] = useState<string | null>(null);
  const [pubUrl, setPubUrl] = useState('');

  const load = useCallback(async () => {
    const [it, st] = await Promise.all([
      supabase.from('whatsapp_publish_items').select('*').eq('surface', surface)
        .order('status').order('scheduled_for', { ascending: true, nullsFirst: false }).limit(200),
      supabase.from('whatsapp_settings').select('channel_name, channel_url, ai_mode').eq('id', true).maybeSingle(),
    ]);
    const e = it.error ?? st.error;
    if (e) { setError(describeError(e)); return; }
    setError(null);
    setItems((it.data ?? []) as PublishItem[]);
    setSettings(st.data as Settings | null);
  }, [surface]);
  useEffect(() => { void load(); }, [load]);

  const save = async () => {
    if (!form.title.trim()) { toast.error('Give the post a title.'); return; }
    for (const u of [form.media_url, form.link_url]) if (u && !isHttpUrl(u)) { toast.error(`Not a web address: ${u}`); return; }
    setSaving(true);
    const { error: e } = await supabase.from('whatsapp_publish_items').insert({
      surface, title: form.title.trim(), caption: form.caption.trim() || null, media_url: form.media_url.trim() || null,
      link_url: form.link_url.trim() || null,
      scheduled_for: form.scheduled_for ? new Date(form.scheduled_for).toISOString() : null,
      status: 'draft',
    });
    setSaving(false);
    if (e) { toast.error(describeError(e)); return; }
    setForm(blank);
    toast.success('Saved to the queue.');
    await load();
  };

  const setStatus = async (id: string, patch: Partial<PublishItem>) => {
    const { error: e } = await supabase.from('whatsapp_publish_items').update(patch).eq('id', id);
    if (e) { toast.error(describeError(e)); return false; }
    await load();
    return true;
  };

  const recordPublished = async (id: string) => {
    if (pubUrl && !isHttpUrl(pubUrl)) { toast.error('The link must be a web address.'); return; }
    const ok = await setStatus(id, {
      status: 'published', published_at: new Date().toISOString(), published_url: pubUrl.trim() || null,
      ...(user ? { published_by: user.id } as Partial<PublishItem> : {}),
    });
    if (ok) { setRecording(null); setPubUrl(''); toast.success('Recorded as published.'); }
  };

  const remove = async (id: string) => {
    const { error: e } = await supabase.from('whatsapp_publish_items').delete().eq('id', id);
    if (e) { toast.error(describeError(e)); return; }
    await load();
  };

  const copyCaption = async (it: PublishItem) => {
    const text = [it.caption, it.link_url].filter(Boolean).join('\n\n');
    try { await navigator.clipboard.writeText(text); toast.success('Caption copied.'); }
    catch { toast.error('Could not copy. Select the caption and copy it by hand.'); }
  };

  const copy = COPY[surface];

  return (
    <div className="space-y-4">
      <section className={card}>
        <h3 className="font-bold text-gray-900 dark:text-white">{copy.title}</h3>
        <p className={`${hint} mt-1 max-w-3xl`}>{copy.explain}</p>
        <p className={`${hint} mt-2`}>
          Make the artwork in <Link className="text-blue-600 hover:underline" to="/admin?tab=spotlight">Spotlight Studio</Link> or{' '}
          <Link className="text-blue-600 hover:underline" to="/media">Create</Link>, then paste its link below.
          {surface === 'status' && ' Status works best at 1080 × 1920.'}
        </p>
        {surface === 'channel' && <ChannelSettings settings={settings} onSaved={load} />}
      </section>

      {error && <p className="text-sm text-red-600">{error}</p>}

      <section className={card}>
        <h4 className="font-semibold text-gray-900 dark:text-white mb-3 flex items-center gap-2"><Plus className="w-4 h-4" /> New {surface === 'channel' ? 'Channel post' : 'Status'}</h4>
        <div className="grid gap-3 md:grid-cols-2">
          <input className={input} placeholder="Title (for the team, e.g. Business of the Day: Meat Club)" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} aria-label="Title" />
          <input className={input} type="datetime-local" value={form.scheduled_for} onChange={(e) => setForm({ ...form, scheduled_for: e.target.value })} aria-label="Planned time" />
          <textarea className={`${input} md:col-span-2 min-h-[96px]`} placeholder="Caption" value={form.caption} onChange={(e) => setForm({ ...form, caption: e.target.value })} aria-label="Caption" />
          <div className="md:col-span-2">
            <MediaSourceInput
              value={form.media_url}
              onChange={(url) => setForm({ ...form, media_url: url })}
              accept="both"
              allowCamera
              cameraMaxSeconds={60}
              pathPrefix={surface === 'status' ? 'whatsapp-status' : 'whatsapp-channel'}
              label={surface === 'status' ? 'Status image or video' : 'Image or video'}
              hint="Upload a file, paste a link (YouTube, TikTok, Instagram, a direct video), or record with OpenReel."
            />
          </div>
          <input className={input} placeholder="Link to include (optional)" value={form.link_url} onChange={(e) => setForm({ ...form, link_url: e.target.value })} aria-label="Link" />
        </div>
        <button type="button" onClick={() => void save()} disabled={saving}
          className="mt-3 min-h-[44px] px-5 rounded-lg bg-blue-600 text-white text-sm font-semibold disabled:opacity-50">{saving ? 'Saving…' : 'Save to queue'}</button>
      </section>

      <section className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
        {items.length === 0 && !error && <p className={hint}>Nothing queued yet.</p>}
        {items.map((it) => (
          <article key={it.id} className={`${card} flex flex-col gap-2`}>
            {it.media_url && (
              <div className={`${surface === 'status' ? 'aspect-[9/16] max-h-80' : 'aspect-video'} w-full overflow-hidden rounded-lg bg-gray-100 dark:bg-gray-900`}>
                {parseVideoEmbed(it.media_url)
                  ? <VideoEmbedFrame url={it.media_url} fill className="w-full h-full" />
                  : isVideoUrl(it.media_url) || /\.(mp4|webm|mov)(\?|$)/i.test(it.media_url)
                    ? <video src={it.media_url} className="w-full h-full object-cover" muted controls playsInline />
                    : <img src={it.media_url} alt="" className="w-full h-full object-cover" loading="lazy" />}
              </div>
            )}
            <div className="flex items-center gap-2">
              <span className={`text-[10px] font-bold uppercase ${it.status === 'published' ? 'text-green-600' : it.status === 'ready' ? 'text-blue-600' : it.status === 'skipped' ? 'text-gray-400' : 'text-amber-600'}`}>{it.status}</span>
              {it.scheduled_for && it.status !== 'published' && <span className={hint}>planned {fmtWhen(it.scheduled_for)}</span>}
              <button type="button" onClick={() => void remove(it.id)} aria-label="Delete" className="ml-auto text-gray-400 hover:text-red-600 min-w-[36px] min-h-[36px] inline-flex items-center justify-center"><Trash2 className="w-4 h-4" /></button>
            </div>
            <h4 className="font-semibold text-gray-900 dark:text-white">{it.title}</h4>
            {it.caption && <p className="text-sm whitespace-pre-wrap text-gray-700 dark:text-gray-200">{it.caption}</p>}
            {it.link_url && <a href={it.link_url} target="_blank" rel="noreferrer" className="text-xs text-blue-600 break-all">{it.link_url}</a>}
            {it.status === 'published' && (
              <p className="text-xs text-green-700 dark:text-green-400 inline-flex items-center gap-1">
                <CheckCircle2 className="w-3.5 h-3.5" /> Posted {fmtWhen(it.published_at)}
                {it.published_url && <> · <a className="underline" href={it.published_url} target="_blank" rel="noreferrer">view</a></>}
              </p>
            )}
            {it.status !== 'published' && it.status !== 'skipped' && (
              <div className="flex flex-wrap gap-2 mt-auto pt-2">
                <button type="button" onClick={() => void copyCaption(it)} className="min-h-[40px] px-3 rounded-lg border text-xs inline-flex items-center gap-1"><Copy className="w-3.5 h-3.5" /> Copy caption</button>
                {it.media_url && <a href={it.media_url} target="_blank" rel="noreferrer" className="min-h-[40px] px-3 rounded-lg border text-xs inline-flex items-center gap-1"><ExternalLink className="w-3.5 h-3.5" /> {parseVideoEmbed(it.media_url) ? 'Open video link' : 'Open / save media'}</a>}
                {surface === 'channel' && settings?.channel_url && (
                  <a href={settings.channel_url} target="_blank" rel="noreferrer" className="min-h-[40px] px-3 rounded-lg border text-xs inline-flex items-center gap-1"><ExternalLink className="w-3.5 h-3.5" /> Open Channel</a>
                )}
                {it.status === 'draft' && <button type="button" onClick={() => void setStatus(it.id, { status: 'ready' })} className="min-h-[40px] px-3 rounded-lg border text-xs">Approve</button>}
                <button type="button" onClick={() => { setRecording(it.id); setPubUrl(''); }} className="min-h-[40px] px-3 rounded-lg bg-green-600 text-white text-xs font-semibold">I posted it</button>
                <button type="button" onClick={() => void setStatus(it.id, { status: 'skipped' })} className="min-h-[40px] px-3 text-xs text-gray-500">Skip</button>
              </div>
            )}
            {recording === it.id && (
              <div className="space-y-2 rounded-lg bg-green-50 dark:bg-green-900/20 p-3">
                <input className={input} placeholder={surface === 'channel' ? 'Link to the post (optional)' : 'Link, if you have one (optional)'} value={pubUrl} onChange={(e) => setPubUrl(e.target.value)} aria-label="Published link" />
                <div className="flex gap-2">
                  <button type="button" onClick={() => void recordPublished(it.id)} className="min-h-[40px] px-3 rounded-lg bg-green-600 text-white text-xs font-semibold">Record as posted now</button>
                  <button type="button" onClick={() => setRecording(null)} className="min-h-[40px] px-3 text-xs">Cancel</button>
                </div>
              </div>
            )}
          </article>
        ))}
      </section>
    </div>
  );
}

function ChannelSettings({ settings, onSaved }: { settings: Settings | null; onSaved: () => Promise<void> }) {
  const [name, setName] = useState(settings?.channel_name ?? '');
  const [url, setUrl] = useState(settings?.channel_url ?? '');
  useEffect(() => { setName(settings?.channel_name ?? ''); setUrl(settings?.channel_url ?? ''); }, [settings]);

  const save = async () => {
    if (url && !/^https:\/\/(www\.)?whatsapp\.com\/channel\//.test(url)) {
      toast.error('A Channel link looks like https://whatsapp.com/channel/…');
      return;
    }
    const { error } = await supabase.from('whatsapp_settings').update({ channel_name: name.trim() || null, channel_url: url.trim() || null }).eq('id', true);
    if (error) { toast.error(describeError(error)); return; }
    toast.success('Channel details saved.');
    await onSaved();
  };

  return (
    <div className="mt-3 grid gap-2 md:grid-cols-[1fr_2fr_auto]">
      <input className={input} placeholder="Channel name" value={name} onChange={(e) => setName(e.target.value)} aria-label="Channel name" />
      <input className={input} placeholder="https://whatsapp.com/channel/…" value={url} onChange={(e) => setUrl(e.target.value)} aria-label="Channel link" />
      <button type="button" onClick={() => void save()} className="min-h-[44px] px-4 rounded-lg border text-sm">Save</button>
    </div>
  );
}
