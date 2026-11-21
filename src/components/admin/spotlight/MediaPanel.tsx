/**
 * The business's own media: uploaded with their permission, a link of any
 * kind, or the owner's own listing photos.
 *
 * A link to a file (.mp4, .jpg…) is copied into our storage. A link to an
 * Instagram, YouTube, TikTok, Vimeo or Facebook video plays in the frame from
 * that platform's own player (muted, looping, no controls) and is never
 * copied — so the image files and the MP4 use a still. YouTube supplies its
 * own still; for the others, add the business's photo or a frame.
 */
import { useRef, useState } from 'react';
import toast from 'react-hot-toast';
import { ArrowDown, ArrowUp, Crosshair, ExternalLink, Film, ImagePlus, Link as LinkIcon, Loader2, RefreshCw, Sparkles, Star, Trash2, Upload } from 'lucide-react';
import { supabase } from '../../../lib/supabase';
import { checkMediaFile, probeMedia } from '../../../lib/studio/videoAssets';
import { bestInstagramPost, linkedVideo, moveMedia, newMedia, pickListingHero, platformStill, removeMedia, replaceMedia, setFocal, setHero } from '../../../lib/spotlight/media';
import type { IgResult } from '../../../lib/spotlight/facts';
import { loadGallery } from '../../../lib/spotlight/research';
import { logEvent, uploadSpotlightFile } from '../../../lib/spotlight/store';
import { heroOf, type MediaItem, type MediaProvenance } from '../../../lib/spotlight/types';
import type { WorkspaceContext } from './SpotlightWorkspace';
import { btnPrimary, btnSmall, card, hint, input, label, panelTitle } from './ui';

const PROVENANCE: Record<MediaProvenance, string> = {
  listing: 'Owner’s listing photo',
  business_supplied: 'Supplied by the business',
  direct_url: 'Imported from a link',
  instagram_logo_copy: 'Logo copied from Instagram',
  platform_link: 'Plays from its platform (not copied)',
};

const PLATFORM_NAME: Record<string, string> = { instagram: 'Instagram', youtube: 'YouTube', tiktok: 'TikTok', vimeo: 'Vimeo', facebook: 'Facebook' };

function probeUrl(url: string, kind: 'image' | 'video'): Promise<{ width?: number; height?: number; durationMs?: number }> {
  return new Promise((resolve) => {
    if (kind === 'image') {
      const img = new Image();
      img.onload = () => resolve({ width: img.naturalWidth, height: img.naturalHeight });
      img.onerror = () => resolve({});
      img.src = url;
    } else {
      const v = document.createElement('video');
      v.preload = 'metadata';
      v.onloadedmetadata = () => resolve({ width: v.videoWidth, height: v.videoHeight, durationMs: Math.round(v.duration * 1000) });
      v.onerror = () => resolve({});
      v.src = url;
    }
  });
}


const count = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`;
export default function MediaPanel({ ctx }: { ctx: WorkspaceContext }) {
  const { project: p, update, urlFor } = ctx;
  const [consent, setConsent] = useState(false);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [link, setLink] = useState('');
  const [logoOk, setLogoOk] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const replaceTarget = useRef<string | null>(null);
  const media = p.media;
  const setMedia = (next: MediaItem[]) => update({ media: next });

  const userId = async () => (await supabase.auth.getUser()).data.user?.id ?? null;

  const addFiles = async (files: FileList | null) => {
    if (!files?.length) return;
    if (!consent) { toast.error('Tick the box confirming this is the business’s own media and they agreed.'); return; }
    const added: MediaItem[] = [];
    let replaced: { id: string; item: MediaItem } | null = null;
    const who = await userId();
    for (const file of Array.from(files)) {
      const check = checkMediaFile(file);
      if (!check.ok) { toast.error(`${file.name}: ${check.reason}`); continue; }
      if (check.kind === 'audio') { toast.error(`${file.name}: sound files are not used in a spotlight.`); continue; }
      setBusy(`Uploading ${file.name}…`);
      const facts = await probeMedia(file, check.kind).catch(() => ({} as { width?: number; height?: number; durationMs?: number }));
      const up = await uploadSpotlightFile(p.id, file, file.name, file.type);
      if (up.error || !up.path) { toast.error(`${file.name}: ${up.error?.message ?? 'upload failed'}`); continue; }
      const kind = check.kind;
      const item = newMedia({
        role: kind === 'video' ? 'video' : (heroOf([...media, ...added]) ? 'gallery' : 'hero'), kind, provenance: 'business_supplied',
        storagePath: up.path, width: facts.width ?? null, height: facts.height ?? null, durationMs: facts.durationMs ?? null,
        note: note.trim() || null, addedBy: who,
      });
      if (replaceTarget.current) {
        replaced = { id: replaceTarget.current, item };
        replaceTarget.current = null;
      } else {
        added.push(item);
      }
      const { error } = await logEvent(p.id, 'media_added', { kind, path: up.path, provenance: 'business_supplied', note: note.trim() || null });
      if (error) toast.error(`Activity log: ${error.message}`);
    }
    setBusy(null);
    if (added.length || replaced) {
      const r = replaced;
      update((cur) => ({ media: [...(r ? replaceMedia(cur.media, r.id, r.item) : cur.media), ...added] }));
    }
    if (fileRef.current) fileRef.current.value = '';
  };

  const importLink = async () => {
    if (!consent) { toast.error('Tick the box confirming this is the business’s own media and they agreed.'); return; }
    const url = link.trim();
    if (!/^https?:\/\//i.test(url) && !/^(www\.)?(instagram|youtube|youtu|tiktok|vimeo|facebook)\./i.test(url)) {
      toast.error('Paste a full link: a video on Instagram, YouTube, TikTok, Vimeo or Facebook, or an image or video file.');
      return;
    }
    const platform = linkedVideo(url);
    if (platform) {
      await addPlatformVideo(platform, `${note.trim() ? `${note.trim()} · ` : ''}${PLATFORM_NAME[platform.embed?.platform ?? ''] ?? 'Platform'} link`);
      setLink('');
      return;
    }
    setBusy('Fetching the file…');
    const { data, error } = await supabase.functions.invoke('video-studio-import', { body: { url } });
    if (error || !data?.ok) { setBusy(null); toast.error(data?.reason ?? data?.error ?? error?.message ?? 'The file could not be fetched.'); return; }
    const kind = data.kind === 'video' ? 'video' : data.kind === 'image' ? 'image' : null;
    if (!kind) { setBusy(null); toast.error('Only images and videos can be used.'); return; }
    const facts = await probeUrl(urlFor({ storagePath: data.path } as MediaItem), kind);
    setBusy(null);
    const item = newMedia({
      role: kind === 'video' ? 'video' : 'gallery', kind, provenance: 'direct_url',
      storagePath: data.path, width: facts.width ?? null, height: facts.height ?? null, durationMs: facts.durationMs ?? null,
      note: `${note.trim() ? `${note.trim()} · ` : ''}from ${url.slice(0, 120)}`, addedBy: await userId(),
    });
    update((cur) => ({ media: [...cur.media, kind === 'image' && !heroOf(cur.media) ? { ...item, role: 'hero' as const } : item] }));
    setLink('');
    const { error: evErr } = await logEvent(p.id, 'media_added', { kind, path: data.path, provenance: 'direct_url', source: url });
    if (evErr) toast.error(`Activity log: ${evErr.message}`);
  };

  /** A platform video plays in the frame; YouTube's own still comes with it for the files. */
  const addPlatformVideo = async (video: MediaItem, noteText: string) => {
    const v = { ...video, note: noteText };
    let still = platformStill(v);
    if (still) {
      // Use YouTube's large still only if it really exists (a missing one is a 120×90 placeholder).
      const max = platformStill(v, new Date(), 'max');
      const big = max?.url ? await probeUrl(max.url, 'image') : {};
      if (max && (big.width ?? 0) > 200) still = platformStill(v, new Date(), 'max', { width: big.width!, height: big.height! });
    }
    const s = still;
    update((cur) => {
      // Replace only other PLATFORM videos (and the stills that came with them).
      // A video file the business supplied stays: the MP4 needs its footage.
      const gone = new Set(cur.media.filter((m) => m.kind === 'video' && m.embed && m.id !== v.id).map((m) => m.id));
      const kept = cur.media.filter((m) => !gone.has(m.id) && !(m.posterOf && gone.has(m.posterOf)));
      const next = [...kept, v, ...(s ? [s] : [])];
      return { media: s && !heroOf(kept) ? setHero(next, s.id) : next };
    });
    void logEvent(p.id, 'media_added', { kind: 'video', provenance: 'platform_link', url: v.embed?.originalUrl ?? null }).then(({ error }) => {
      if (error) toast.error(`Activity log: ${error.message}`);
    });
    toast.success(still ? 'Plays in the frame. YouTube’s own still is used for the image files.' : 'Plays in the frame. For the image files and the MP4, also add a still: the business’s photo or a frame.');
  };

  /** The brand's best-performing recent Instagram post, preferring videos and Reels. */
  const pickBestPost = async () => {
    if (!p.instagramHandle) { toast.error('This spotlight has no Instagram handle.'); return; }
    setBusy('Reading the brand’s recent Instagram posts…');
    const { data, error } = await supabase.functions.invoke('extract-instagram', { body: { handle: p.instagramHandle, mediaLimit: 25, liveMedia: true } });
    setBusy(null);
    const ig = data as IgResult | null;
    if (error || !ig?.ok) { toast.error(`Instagram could not be read: ${ig?.reason ?? error?.message ?? 'unknown error'}`); return; }
    const best = bestInstagramPost(ig.profile?.media ?? []);
    const video = best?.permalink ? linkedVideo(best.permalink) : null;
    if (!best || !video) { toast('No recent Instagram post with a usable link.', { icon: 'ℹ️' }); return; }
    const likes = (best as { likeCount?: number | null }).likeCount ?? 0;
    const comments = (best as { commentsCount?: number | null }).commentsCount ?? 0;
    await addPlatformVideo(video, `Best recent Instagram ${/\/p\//.test(best.permalink ?? '') ? 'post' : 'Reel'} · ${count(likes, 'like')}, ${count(comments, 'comment')}`);
  };

  const addListingPhoto = async () => {
    if (!p.businessId) { toast.error('Link a listing first.'); return; }
    setBusy('Looking at the listing’s photos…');
    const g = await loadGallery(p.businessId);
    setBusy(null);
    if (g.error) { toast.error(g.error); return; }
    const hero = pickListingHero(g.rows, ctx.listing);
    if (!hero) { toast('The listing has no photo uploaded by its owner. Ask the business for one.', { icon: 'ℹ️' }); return; }
    if (media.some((m) => m.url === hero.url)) { toast('That photo is already here.'); return; }
    const facts = await probeUrl(hero.url ?? '', 'image');
    update((cur) => (cur.media.some((m) => m.url === hero.url) ? {} : { media: setHero([...cur.media, { ...hero, width: facts.width ?? null, height: facts.height ?? null }], hero.id) }));
  };

  const copyLogo = async () => {
    if (!p.instagramHandle) { toast.error('This spotlight has no Instagram handle.'); return; }
    if (!logoOk) { toast.error('Tick the box confirming the profile picture is the business’s own logo.'); return; }
    setBusy('Copying the logo…');
    const { data, error } = await supabase.functions.invoke('instagram-logo', { body: { handle: p.instagramHandle } });
    setBusy(null);
    if (error || !data?.ok) { toast.error(data?.reason ?? error?.message ?? 'The logo could not be copied.'); return; }
    const facts = await probeUrl(data.logoUrl, 'image');
    const item = newMedia({ role: 'logo', kind: 'image', provenance: 'instagram_logo_copy', url: data.logoUrl, width: facts.width ?? null, height: facts.height ?? null, note: `Copied ${String(data.copiedAt ?? '').slice(0, 10)}` });
    update((cur) => ({ media: [...cur.media.filter((m) => m.role !== 'logo'), item] }));
  };

  return (
    <div className="space-y-3">
      <div className={card}>
        <h3 className={panelTitle}>Add the business’s own media</h3>
        <label className="flex items-start gap-2 mt-3 text-sm text-gray-800 dark:text-gray-100">
          <input type="checkbox" className="mt-1 w-4 h-4" checked={consent} onChange={(e) => setConsent(e.target.checked)} />
          <span>This is the business’s own photo or video, and they agreed to NowOpen using it.</span>
        </label>
        <div className="mt-3">
          <label className={label} htmlFor="sp-media-note">Where it came from (optional)</label>
          <input id="sp-media-note" className={input} placeholder="e.g. sent by the owner on WhatsApp, 20 Nov" value={note} onChange={(e) => setNote(e.target.value)} />
        </div>
        <input ref={fileRef} type="file" className="hidden" multiple accept="image/png,image/jpeg,image/webp,video/mp4,video/webm,video/quicktime"
          onChange={(e) => void addFiles(e.target.files)} />
        <div className="flex flex-wrap gap-2 mt-3">
          <button type="button" className={btnPrimary} disabled={!consent || !!busy} onClick={() => { replaceTarget.current = null; fileRef.current?.click(); }}>
            <Upload className="w-4 h-4" /> Upload photos or video
          </button>
          <button type="button" className={btnSmall} disabled={!!busy} onClick={() => void addListingPhoto()}><ImagePlus className="w-3.5 h-3.5" /> Owner’s listing photo</button>
        </div>
        <div className="mt-3 flex gap-2">
          <input className={input} placeholder="Any video or image link: Instagram, YouTube, TikTok, .mp4…" value={link} onChange={(e) => setLink(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter' && consent && !busy && link.trim()) void importLink(); }} aria-label="Media link" />
          <button type="button" className={btnSmall} disabled={!consent || !!busy || !link.trim()} onClick={() => void importLink()}><LinkIcon className="w-3.5 h-3.5" /> Add</button>
        </div>
        {busy && <p className={`${hint} mt-2 flex items-center gap-1.5`}><Loader2 className="w-3.5 h-3.5 animate-spin" /> {busy}</p>}
      </div>

      <div className={card}>
        <h3 className={panelTitle}>In this spotlight</h3>
        {!media.length && <p className={`${hint} mt-2`}>Nothing yet. A spotlight needs at least one photo of the business’s own.</p>}
        <ul className="mt-3 space-y-3">
          {media.map((m) => (
            <MediaRow key={m.id} m={m} urlFor={urlFor}
              onHero={() => setMedia(setHero(media, m.id))}
              onUp={() => setMedia(moveMedia(media, m.id, -1))}
              onDown={() => setMedia(moveMedia(media, m.id, 1))}
              onRemove={() => setMedia(removeMedia(media, m.id))}
              onFocal={(x, y) => update({ media: setFocal(media, m.id, x, y) }, { coalesce: `focal-${m.id}` })}
              onReplace={() => {
                if (!consent) { toast.error('Tick the permission box first.'); return; }
                replaceTarget.current = m.id; fileRef.current?.click();
              }}
              onPoster={async (blob) => {
                const up = await uploadSpotlightFile(p.id, blob, 'poster.jpg', 'image/jpeg');
                if (up.error || !up.path) { toast.error(up.error?.message ?? 'Could not save the frame.'); return; }
                const still = newMedia({ role: 'gallery', kind: 'image', provenance: m.provenance, storagePath: up.path, width: m.width, height: m.height, posterOf: m.id, note: 'Frame from the business’s video' });
                update((cur) => ({ media: setHero([...cur.media.filter((x) => x.posterOf !== m.id), still], still.id) }));
                toast.success('That frame is now the main photo.');
              }}
            />
          ))}
        </ul>
      </div>

      <div className={card}>
        <h3 className={panelTitle}>Logo and Instagram</h3>
        <label className="flex items-start gap-2 mt-3 text-sm text-gray-800 dark:text-gray-100">
          <input type="checkbox" className="mt-1 w-4 h-4" checked={logoOk} onChange={(e) => setLogoOk(e.target.checked)} />
          <span>The Instagram profile picture is the business’s own logo.</span>
        </label>
        <button type="button" className={`${btnSmall} mt-2`} disabled={!logoOk || !!busy || !p.instagramHandle} onClick={() => void copyLogo()}>
          <RefreshCw className="w-3.5 h-3.5" /> Copy logo from @{p.instagramHandle ?? '…'}
        </button>
        <button type="button" className={`${btnPrimary} w-full mt-4`} disabled={!!busy || !p.instagramHandle} onClick={() => void pickBestPost()}>
          <Sparkles className="w-4 h-4" /> Use their best Instagram post
        </button>
        <p className={`${hint} mt-1`}>
          Picks the most liked and commented of their 25 most recent posts, videos and Reels first, and plays it in the frame.
          Meta does not say which posts are pinned. It is shown from Instagram, not copied, so the image files and the MP4 use a still.
        </p>
      </div>
    </div>
  );
}

function MediaRow({ m, urlFor, onHero, onUp, onDown, onRemove, onFocal, onReplace, onPoster }: {
  m: MediaItem; urlFor: (m: MediaItem) => string;
  onHero: () => void; onUp: () => void; onDown: () => void; onRemove: () => void;
  onFocal: (x: number, y: number) => void; onReplace: () => void; onPoster: (blob: Blob) => Promise<void>;
}) {
  const vref = useRef<HTMLVideoElement>(null);
  const [grabbing, setGrabbing] = useState(false);
  const src = urlFor(m);
  const pick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (m.kind !== 'image') return;
    const r = e.currentTarget.getBoundingClientRect();
    onFocal(((e.clientX - r.left) / r.width) * 100, ((e.clientY - r.top) / r.height) * 100);
  };
  const grab = async () => {
    const v = vref.current;
    if (!v || !v.videoWidth) { toast.error('Let the video load, then pause on the frame you want.'); return; }
    setGrabbing(true);
    try {
      const c = document.createElement('canvas');
      c.width = v.videoWidth; c.height = v.videoHeight;
      c.getContext('2d')?.drawImage(v, 0, 0);
      const blob = await new Promise<Blob | null>((res) => c.toBlob(res, 'image/jpeg', 0.92));
      if (!blob) throw new Error('The frame could not be captured.');
      await onPoster(blob);
    } catch (e) {
      toast.error((e as Error).message || 'The frame could not be captured.');
    } finally {
      setGrabbing(false);
    }
  };
  return (
    <li className="rounded-lg border border-gray-200 dark:border-gray-700 p-2">
      <div className="flex gap-3">
        <div className="relative w-28 h-28 flex-none rounded-md overflow-hidden bg-gray-100 dark:bg-gray-900 cursor-crosshair" onClick={pick} title={m.kind === 'image' ? 'Click the part that must stay in view' : undefined}>
          {m.embed
            ? <div className="w-full h-full flex flex-col items-center justify-center gap-1 text-xs font-semibold text-gray-600 dark:text-gray-300"><Film className="w-6 h-6" />{PLATFORM_NAME[m.embed.platform]}</div>
            : m.kind === 'image'
              ? <img src={src} alt="" className="w-full h-full object-cover" style={{ objectPosition: `${m.focalX}% ${m.focalY}%` }} />
              : <video ref={vref} src={src} crossOrigin="anonymous" className="w-full h-full object-cover" controls muted playsInline preload="metadata" />}
          {m.kind === 'image' && (
            <span className="absolute w-3 h-3 rounded-full border-2 border-white bg-blue-600 shadow" style={{ left: `calc(${m.focalX}% - 6px)`, top: `calc(${m.focalY}% - 6px)` }} />
          )}
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-gray-800 dark:text-gray-100">
            {m.kind === 'video' ? <Film className="w-3.5 h-3.5" /> : m.role === 'hero' ? <Star className="w-3.5 h-3.5 text-amber-500" /> : null}
            {m.role === 'hero' ? 'Main photo' : m.role === 'logo' ? 'Logo' : m.kind === 'video' ? 'Video' : 'Gallery'}
            {m.width ? <span className="font-normal text-gray-500">· {m.width}×{m.height}{m.durationMs ? ` · ${Math.round(m.durationMs / 1000)}s` : ''}</span> : null}
          </div>
          <div className={`${hint} truncate`}>{PROVENANCE[m.provenance]}{m.note ? ` · ${m.note}` : ''}</div>
          <div className="flex flex-wrap gap-1 mt-2">
            {m.kind === 'image' && m.role !== 'hero' && m.role !== 'logo' && <button type="button" className={btnSmall} onClick={onHero}><Star className="w-3 h-3" /> Main</button>}
            {m.kind === 'video' && !m.embed && <button type="button" className={btnSmall} onClick={() => void grab()} disabled={grabbing}><Crosshair className="w-3 h-3" /> Use this frame</button>}
            {m.embed && <a className={btnSmall} href={m.embed.originalUrl} target="_blank" rel="noreferrer"><ExternalLink className="w-3 h-3" /> Open</a>}
            <button type="button" className={btnSmall} onClick={onUp} aria-label="Move up"><ArrowUp className="w-3 h-3" /></button>
            <button type="button" className={btnSmall} onClick={onDown} aria-label="Move down"><ArrowDown className="w-3 h-3" /></button>
            {m.provenance !== 'listing' && m.provenance !== 'instagram_logo_copy' && m.provenance !== 'platform_link' && <button type="button" className={btnSmall} onClick={onReplace}>Replace</button>}
            <button type="button" className={btnSmall} onClick={onRemove} aria-label="Remove"><Trash2 className="w-3 h-3" /></button>
          </div>
        </div>
      </div>
    </li>
  );
}
