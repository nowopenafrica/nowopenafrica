import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import toast from 'react-hot-toast';
import {
  AlertTriangle, Crop, Download, Image as ImageIcon, Link2, Loader2, Maximize2, Pencil, RotateCcw, Send, Trash2, Upload, X,
} from 'lucide-react';

import { MOCKUP_SCENES } from '../../lib/promote/mockupScenes';
import {
  checkResolution, clipPathFor, fitArtwork, matrix3dFor, type Fit,
} from '../../lib/promote/surface';
import {
  describeDimensions, readAdDimensions, requiredPixels, ratioOf,
} from '../../lib/promote/adDimensions';
import {
  DEFAULT_QUAD, fetchSurface, fetchSurfaceAnyStatus, isPublishable, isStale, quadColumns, squareCoverToPhoto,
  type AdSurface,
} from '../../lib/promote/adSurfaces';
import type { Quad } from '../../lib/promote/surface';
import { supabase } from '../../lib/supabase';
import CornerHandles from './CornerHandles';
import { classifyArtworkFile, classifyArtworkUrl, type ArtworkKind } from '../../lib/promote/artworkSource';
import { isStockPlaceholder } from '../../lib/stockImage';

/** The advert being previewed: an uploaded file (an object URL) or a pasted link. */
interface Artwork {
  url: string;
  width: number;
  height: number;
  name: string;
  kind: ArtworkKind;
  /** Only object URLs this page created are revoked; a pasted link is not ours to revoke. */
  objectUrl: boolean;
}

/**
 * Measure an image or video without fetching it.
 *
 * Loaded through an element, never through fetch(): fetch() of a blob: URL
 * is refused by the site's CSP in production, and an element load needs no
 * CORS for a link on another host.
 */
function measure(url: string, kind: ArtworkKind): Promise<{ width: number; height: number }> {
  return new Promise((resolve, reject) => {
    if (kind === 'video') {
      const v = document.createElement('video');
      v.preload = 'metadata';
      v.muted = true;
      v.onloadedmetadata = () => (v.videoWidth > 0 ? resolve({ width: v.videoWidth, height: v.videoHeight }) : reject(new Error('no size')));
      v.onerror = () => reject(new Error('video'));
      v.src = url;
      return;
    }
    const img = new Image();
    img.onload = () => resolve({ width: img.naturalWidth, height: img.naturalHeight });
    img.onerror = () => reject(new Error('image'));
    img.src = url;
  });
}

/**
 * Seeing an advertisement where it will actually run.
 *
 * ── WHAT THIS IS FOR ─────────────────────────────────────────────────────
 *
 * A business looking at a billboard listing knows the price and the road.
 * What they cannot picture is their own artwork on it — whether the words
 * survive at that shape, whether the logo is still readable, how much the
 * bus windows eat. This answers that before they commit to a quote.
 *
 * ── HOW THE ARTWORK IS PLACED ────────────────────────────────────────────
 *
 * A projective transform onto four corners of the scene, applied as a CSS
 * `matrix3d`, with the surface as a `clip-path`. No canvas and no 3D engine:
 * the artwork stays a live `<img>`, which is what keeps re-fitting instant
 * and keeps the whole thing a few kilobytes.
 *
 * ── WHAT IT REFUSES TO CLAIM ─────────────────────────────────────────────
 *
 * The scenes are drawn, not photographed, and say so on every preview. A
 * resolution warning is only shown when the placement's real size is known
 * — a warning computed from a size nobody confirmed is a warning about
 * nothing, and a reassurance would be worse.
 */
export default function AdPreviewStudio({
  placement,
  initialScene,
  initialArtwork,
  canEdit = false,
}: {
  /**
   * Staff only: mark and adjust where the board is on this placement's own
   * photo, right here on the preview. RLS refuses the write for anyone else;
   * this flag only decides whether the controls are drawn.
   */
  canEdit?: boolean;
  /** The real inventory row, when the preview was opened from one. */
  placement?: {
    id?: string;
    title: string;
    type: string;
    location?: string | null;
    dimensions?: string | null;
    imageUrl?: string | null;
  } | null;
  initialScene?: string;
  /** Artwork to load on mount, e.g. a plan line's own artwork (a signed link). */
  initialArtwork?: { url: string; name: string };
}) {
  const [sceneId, setSceneId] = useState<string>(
    initialScene ?? MOCKUP_SCENES[0].id,
  );
  const [artwork, setArtwork] = useState<Artwork | null>(null);
  const [linkText, setLinkText] = useState('');
  const [loading, setLoading] = useState(false);
  const [fit, setFit] = useState<Fit>('contain');
  const [scale, setScale] = useState(1);
  const [problem, setProblem] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const scene = useMemo(
    () => MOCKUP_SCENES.find((s) => s.id === sceneId) ?? MOCKUP_SCENES[0],
    [sceneId],
  );

  /*
   * The placement's own photograph, when somebody has marked where the
   * board is inside it. That is the one fact a drawn scene cannot supply,
   * and it is what lets the caveat come off: this is no longer an
   * illustration of a billboard, it is this billboard.
   */
  const [site, setSite] = useState<AdSurface | null>(null);
  const [useSite, setUseSite] = useState(true);
  /** Staff: the stored surface even when it is a draft or stale, to edit. */
  const [stored, setStored] = useState<AdSurface | null>(null);
  const [reloadSurface, setReloadSurface] = useState(0);

  /** The placement's own photo, when it is one (not stock) and can carry a surface. */
  const photoUrl = placement?.imageUrl && !isStockPlaceholder(placement.imageUrl) ? placement.imageUrl : null;

  useEffect(() => {
    let cancelled = false;
    setSite(null);
    setStored(null);
    if (!placement?.id) return undefined;
    void (canEdit ? fetchSurfaceAnyStatus(placement.id) : fetchSurface(placement.id)).then((read) => {
      if (cancelled || read.state !== 'ready' || !read.surface) return;
      setStored(read.surface);
      /* Corners drawn on a photograph that has since been replaced
         describe a board that is not there. */
      if (isStale(read.surface, placement.imageUrl)) return;
      /* A stock photograph is not this site, however carefully its corners
         were marked; showing it as "this placement's own photograph" would be
         the exact claim the caption exists to prevent. */
      if (isStockPlaceholder(placement.imageUrl) || isStockPlaceholder(read.surface.imageUrl)) return;
      setSite(read.surface);
    });
    return () => { cancelled = true; };
  }, [placement?.id, placement?.imageUrl, canEdit, reloadSurface]);

  /*
   * The photo's own shape. The preview frame takes exactly this shape, so
   * the whole photograph shows (nothing cropped off the sides of a wide
   * gantry shot) and a corner fraction means the same point at any width.
   */
  const [photoAspect, setPhotoAspect] = useState<number | null>(null);
  useEffect(() => {
    setPhotoAspect(null);
    if (!photoUrl) return undefined;
    let cancelled = false;
    measure(photoUrl, 'image')
      .then(({ width, height }) => { if (!cancelled && width > 0 && height > 0) setPhotoAspect(width / height); })
      .catch(() => { /* the frame falls back to 3:2 */ });
    return () => { cancelled = true; };
  }, [photoUrl]);

  /* ── staff editing ─────────────────────────────────────────────── */
  const [editing, setEditing] = useState(false);
  const [draftQuad, setDraftQuad] = useState<Quad>(DEFAULT_QUAD);
  const [editNote, setEditNote] = useState('');
  const [busy, setBusy] = useState(false);

  const startEditing = () => {
    const from = stored && !isStale(stored, placement?.imageUrl) ? stored : null;
    setDraftQuad(from
      ? (from.frame === 'square_cover' ? squareCoverToPhoto(from.quad, photoAspect ?? 1) : from.quad)
      : DEFAULT_QUAD);
    setEditNote(stored?.note ?? '');
    setEditing(true);
  };

  const saveSurface = async (status: 'draft' | 'published') => {
    if (!placement?.id || !photoUrl) return;
    if (status === 'published') {
      const check = isPublishable(draftQuad);
      if (!check.ok) { toast.error(check.why); return; }
    }
    setBusy(true);
    const { data: auth, error: authError } = await supabase.auth.getUser();
    if (authError || !auth.user?.id) {
      setBusy(false);
      toast.error('We could not confirm who you are signed in as. Sign in again.');
      return;
    }
    /* No `.select()` after the write: on an RLS table that turns a
       successful write into a failed read and blames the write. */
    const { error } = await supabase.from('ad_mockup_surfaces').upsert({
      advert_id: placement.id,
      image_url: photoUrl,
      ...quadColumns(draftQuad),
      frame: 'photo',
      note: editNote.trim() || null,
      status,
      created_by: auth.user.id,
      published_at: status === 'published' ? new Date().toISOString() : null,
      updated_at: new Date().toISOString(),
    }, { onConflict: 'advert_id' });
    setBusy(false);
    if (error) { toast.error(`Could not save that: ${error.message}`); return; }
    toast.success(status === 'published'
      ? 'Published. Customers now preview their artwork on this photo.'
      : 'Saved as a draft. Only staff see it.');
    setEditing(false);
    setUseSite(true);
    setReloadSurface((n) => n + 1);
  };

  const removeSurface = async () => {
    if (!placement?.id) return;
    if (!window.confirm('Remove the marked board area? Customers will see the drawn scene instead.')) return;
    setBusy(true);
    const { error } = await supabase.from('ad_mockup_surfaces').delete().eq('advert_id', placement.id);
    setBusy(false);
    if (error) { toast.error(`Could not remove that: ${error.message}`); return; }
    toast.success('Removed. This placement previews on the drawn scene.');
    setEditing(false);
    setReloadSurface((n) => n + 1);
  };

  /** Whether the preview is standing on a real photo or a drawn scene. */
  const onSite = editing || (Boolean(site) && useSite);
  /** The photo shown whole at its own shape (every surface marked since 12-19, and editing). */
  const photoFrame = editing || site?.frame === 'photo';
  const frameAspect = photoAspect ?? 1.5;

  /* Artwork handed in by the caller is measured through the same element path as a pasted link. */
  useEffect(() => {
    if (!initialArtwork) return undefined;
    let cancelled = false;
    setProblem(null);
    setLoading(true);
    measure(initialArtwork.url, 'image')
      .then((size) => {
        if (!cancelled) setArtwork({ url: initialArtwork.url, ...size, name: initialArtwork.name, kind: 'image', objectUrl: false });
      })
      .catch(() => {
        if (!cancelled) setProblem('That artwork could not be opened. Try attaching it again.');
      })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialArtwork?.url]);

  /* The object URL is revoked when it is replaced, not left to the tab. */
  useEffect(() => () => { if (artwork?.objectUrl) URL.revokeObjectURL(artwork.url); }, [artwork]);

  const dims = useMemo(
    () => readAdDimensions(placement?.dimensions),
    [placement?.dimensions],
  );

  /*
   * The surface's own shape: the placement's real ratio when it has one,
   * otherwise the medium's usual shape. Never a guess dressed as a fact —
   * which of the two was used is said under the preview.
   */
  const realRatio = ratioOf(dims);
  const ratio = realRatio ?? scene.defaultRatio;

  const SURFACE_W = 1000;
  const SURFACE_H = Math.max(1, Math.round(SURFACE_W / ratio));

  /*
   * One coordinate space for either backdrop. A drawn scene has its own
   * width and height; a photograph is rendered square and its corners are
   * already fractions, so 1000 x 1000 is as good a space as any — the
   * transform is solved against whichever is in use, and the renderer below
   * does not care which it got.
   */
  const surfaceQuad = editing ? draftQuad : onSite && site ? site.quad : scene.surface;
  const spaceW = onSite ? 1000 : scene.width;
  const spaceH = onSite ? (photoFrame ? 1000 / frameAspect : 1000) : scene.height;

  /*
   * The transform is solved in the SAME units the element is laid out in.
   *
   * MEASURED, and the reason this is not a percentage: the matrix's
   * translation is in whatever space it was solved in. Solving against a
   * notional 1000-unit canvas while the element is sized in CSS pixels of a
   * 670px box put the artwork 128px below the board — the right size, the
   * wrong place, which looks like a design decision rather than a bug.
   *
   * So the frame is measured, the surface rect is expressed in its pixels,
   * and the two cannot disagree.
   */
  const frameRef = useRef<HTMLDivElement>(null);
  const [frameW, setFrameW] = useState(0);

  useEffect(() => {
    const el = frameRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return undefined;
    const observer = new ResizeObserver(([entry]) => setFrameW(entry.contentRect.width));
    observer.observe(el);
    setFrameW(el.getBoundingClientRect().width);
    return () => observer.disconnect();
  }, []);

  const required = requiredPixels(dims);
  const downloadTemplate = useCallback(() => {
    if (!required) return;
    const url = makeTemplate(required.width, required.height, placement?.title ?? 'Your advert');
    if (!url) { toast.error('This browser could not draw the template.'); return; }
    const a = document.createElement('a');
    a.href = url;
    a.download = `nowopen-artwork-template-${required.width}x${required.height}.png`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
  }, [required, placement?.title]);

  const frameH = frameW * (spaceH / spaceW);
  /** The surface rect, in the frame's own pixels. */
  const boxW = frameW * (SURFACE_W / spaceW);
  const boxH = frameH * (SURFACE_H / spaceH);

  const transform = useMemo(
    () => (frameW > 0 ? matrix3dFor(boxW, boxH, surfaceQuad, frameW, frameH) : null),
    [surfaceQuad, frameW, frameH, boxW, boxH],
  );

  const placed = artwork
    ? fitArtwork(artwork, { width: SURFACE_W, height: SURFACE_H }, fit, scale)
    : null;

  const resolution = checkResolution(artwork, requiredPixels(dims));

  const onPick = (file: File) => {
    setProblem(null);
    const verdict = classifyArtworkFile(file);
    if (!verdict.ok) { setProblem(verdict.problem); return; }
    const url = URL.createObjectURL(file);
    setLoading(true);
    measure(url, verdict.kind)
      .then((size) => setArtwork({ url, ...size, name: file.name, kind: verdict.kind, objectUrl: true }))
      .catch(() => {
        URL.revokeObjectURL(url);
        setProblem(verdict.kind === 'video'
          ? 'That video could not be played in this browser. MP4 (H.264) plays everywhere.'
          : 'That image could not be opened. Try exporting it again as PNG or JPG.');
      })
      .finally(() => setLoading(false));
  };

  /*
   * A pasted link. When the address does not say what it is, it is tried as an
   * image first and then as a video, so a CDN link with no extension still works.
   */
  const onLink = () => {
    setProblem(null);
    const verdict = classifyArtworkUrl(linkText);
    if (!verdict.ok) { setProblem(verdict.problem); return; }
    const tries: ArtworkKind[] = verdict.kind === 'unknown' ? ['image', 'video'] : [verdict.kind];
    setLoading(true);
    const attempt = (i: number): Promise<void> =>
      measure(verdict.url, tries[i])
        .then((size) => {
          setArtwork({ url: verdict.url, ...size, name: verdict.name, kind: tries[i], objectUrl: false });
          setLinkText('');
        })
        .catch(() => (i + 1 < tries.length ? attempt(i + 1) : Promise.reject(new Error('unreadable'))));
    attempt(0)
      .catch(() => setProblem('That link did not open as an image or video. Check it opens on its own in a new tab, or download the file and upload it.'))
      .finally(() => setLoading(false));
  };

  return (
    <div className="grid gap-5 lg:grid-cols-[1fr,320px]">
      {/* ── the preview ───────────────────────────────────────────── */}
      <div>
        <div
          ref={frameRef}
          className="relative w-full overflow-hidden rounded-2xl bg-gray-100 ring-1 ring-gray-200 dark:ring-gray-700"
          style={{ aspectRatio: onSite ? (photoFrame ? `${frameAspect}` : '1 / 1') : `${scene.width} / ${scene.height}` }}
        >
          {onSite ? (
            <img
              src={placement?.imageUrl ?? site?.imageUrl}
              alt={`${placement?.title ?? 'This placement'}, photographed on site`}
              className={`absolute inset-0 h-full w-full ${photoFrame ? 'object-fill' : 'object-cover'}`}
              draggable={false}
            />
          ) : (
            <svg
              viewBox={`0 0 ${scene.width} ${scene.height}`}
              className="absolute inset-0 h-full w-full"
              aria-hidden="true"
              dangerouslySetInnerHTML={{ __html: scene.background }}
            />
          )}

          {/*
            The artwork. Positioned in the scene's own coordinate space and
            projected onto the surface, then clipped to it so a cropped
            artwork cannot paint over the scene around the board.
          */}
          {artwork && placed && transform && (
            <div
              className="absolute inset-0"
              style={{ clipPath: clipPathFor(surfaceQuad) }}
            >
              <div
                className="absolute left-0 top-0"
                style={{
                  width: `${boxW}px`,
                  height: `${boxH}px`,
                  transform,
                  transformOrigin: '0 0',
                  overflow: 'hidden',
                }}
              >
                {(() => {
                  const style = {
                    width: `${(placed.width / SURFACE_W) * 100}%`,
                    height: `${(placed.height / SURFACE_H) * 100}%`,
                    left: `${(placed.left / SURFACE_W) * 100}%`,
                    top: `${(placed.top / SURFACE_H) * 100}%`,
                    objectFit: 'fill' as const,
                  };
                  const label = `${artwork.name} previewed on a ${scene.name.toLowerCase()}`;
                  return artwork.kind === 'video' ? (
                    <video
                      src={artwork.url}
                      aria-label={label}
                      className="absolute"
                      style={style}
                      autoPlay
                      muted
                      loop
                      playsInline
                    />
                  ) : (
                    <img src={artwork.url} alt={label} className="absolute" style={style} />
                  );
                })()}
              </div>
            </div>
          )}

          {/* While marking: a stand-in advert at the real shape, so the
              surface is judged with something on it. */}
          {editing && !artwork && transform && (
            <div className="pointer-events-none absolute inset-0" style={{ clipPath: clipPathFor(surfaceQuad) }}>
              <div
                className="absolute left-0 top-0 grid place-items-center bg-blue-600/80"
                style={{ width: `${boxW}px`, height: `${boxH}px`, transform, transformOrigin: '0 0' }}
              >
                <span className="text-center text-3xl font-black leading-tight tracking-tight text-white sm:text-5xl">
                  YOUR ADVERT
                  {required && <span className="block text-base font-bold opacity-80 sm:text-xl">{required.width} × {required.height}px</span>}
                </span>
              </div>
            </div>
          )}

          {editing && <CornerHandles frameRef={frameRef} quad={draftQuad} onQuad={setDraftQuad} />}

          {!artwork && !editing && (
            <div className="absolute inset-0 grid place-items-center">
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                className="rounded-xl bg-gray-900/80 px-4 py-3 text-xs font-bold text-white backdrop-blur hover:bg-gray-900"
              >
                <Upload size={14} className="mr-1.5 inline" /> Upload an image or video of your advert
              </button>
            </div>
          )}

          {/* Painted in front: windows, wheels, device chrome. */}
          {!onSite && scene.foreground && (
            <svg
              viewBox={`0 0 ${scene.width} ${scene.height}`}
              className="pointer-events-none absolute inset-0 h-full w-full"
              aria-hidden="true"
              dangerouslySetInnerHTML={{ __html: scene.foreground }}
            />
          )}
        </div>

        {/* Said on every preview, never omitted. */}
        {/*
          The caption changes with the backdrop, because the claim does. A
          drawn scene is an illustration and says so; the placement's own
          photograph with its surface marked by a person is this board, and
          captioning that as illustrative would be underselling the truth.
        */}
        <p className="mt-2 flex items-start gap-1.5 text-[11px] leading-snug text-gray-500">
          <AlertTriangle size={12} className="mt-0.5 shrink-0" />
          {editing
            ? 'Marking the board: drag each corner onto a corner of the advertising face, or drag the middle to move it. Arrow keys nudge a focused corner (shift for more).'
            : onSite
              ? `This placement’s own photograph, with the advertising surface marked by our team.${site?.note ? ` ${site.note}.` : ''}${canEdit && site?.status === 'draft' ? ' Draft: only staff see this.' : ''} Final artwork is approved with the media owner.`
              : scene.caption}
        </p>

        {site && !editing && (
          <button
            type="button"
            onClick={() => setUseSite((v) => !v)}
            className="mt-1.5 text-[11px] font-semibold text-blue-700 hover:underline dark:text-blue-400"
          >
            {onSite ? 'Show a generic scene instead' : 'Show this placement’s own photograph'}
          </button>
        )}

        {canEdit && placement?.id && (
          <div className="mt-3 rounded-xl border border-cyan-200 bg-cyan-50/60 p-3 dark:border-cyan-900 dark:bg-cyan-950/30">
            <div className="flex flex-wrap items-center gap-2">
              <p className="text-[10px] font-bold uppercase tracking-wider text-cyan-800 dark:text-cyan-300">Staff · board area</p>
              <span className={`rounded-full px-2 py-0.5 text-[9px] font-bold uppercase ${
                !stored ? 'bg-amber-100 text-amber-800'
                  : isStale(stored, placement.imageUrl) ? 'bg-red-100 text-red-700'
                    : stored.status === 'published' ? 'bg-emerald-100 text-emerald-800' : 'bg-gray-200 text-gray-700'
              }`}
              >
                {!stored ? 'Not marked' : isStale(stored, placement.imageUrl) ? 'Photo changed' : stored.status === 'published' ? 'Live' : 'Draft'}
              </span>
            </div>
            {!photoUrl ? (
              <p className="mt-1.5 text-[11px] text-gray-600 dark:text-gray-400">
                This placement has no photo of its own yet, so there is nothing to mark. Add the site photo first.
              </p>
            ) : !editing ? (
              <>
                <p className="mt-1.5 text-[11px] text-gray-600 dark:text-gray-400">
                  {stored && isStale(stored, placement.imageUrl)
                    ? 'The photo was replaced after the corners were set. Mark the board again on the new photo.'
                    : stored?.frame === 'square_cover'
                      ? 'Marked on the old square crop. Open it once and publish to switch it to the whole photo.'
                      : 'Drag four corners onto the advertising face on this photo. Customers then see their artwork on the real board.'}
                </p>
                <button
                  type="button"
                  onClick={startEditing}
                  className="mt-2 inline-flex min-h-[36px] items-center gap-1.5 rounded-lg bg-gray-900 px-3 text-xs font-bold text-white hover:bg-gray-800 dark:bg-white dark:text-gray-900"
                >
                  <Pencil size={13} /> {stored ? 'Adjust board area' : 'Mark board area'}
                </button>
              </>
            ) : (
              <div className="mt-2 space-y-2">
                <input
                  value={editNote}
                  onChange={(e) => setEditNote(e.target.value)}
                  placeholder="Note shown under the preview, e.g. left face only"
                  aria-label="Note about this board area"
                  className="w-full rounded-lg border border-gray-300 bg-white px-2.5 py-2 text-xs dark:border-gray-600 dark:bg-gray-900 dark:text-white"
                />
                {(() => {
                  const check = isPublishable(draftQuad);
                  return !check.ok ? <p className="text-[11px] font-semibold text-amber-700 dark:text-amber-400">{check.why}</p> : null;
                })()}
                <div className="flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    onClick={() => void saveSurface('published')}
                    disabled={busy || !isPublishable(draftQuad).ok}
                    className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg bg-emerald-600 px-3 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-40"
                  >
                    {busy ? <Loader2 size={13} className="animate-spin" /> : <Send size={13} />} Publish
                  </button>
                  <button
                    type="button"
                    onClick={() => void saveSurface('draft')}
                    disabled={busy}
                    className="min-h-[36px] rounded-lg border border-gray-300 bg-white px-3 text-xs font-semibold text-gray-700 disabled:opacity-40 dark:border-gray-600 dark:bg-gray-900 dark:text-gray-200"
                  >
                    Save draft
                  </button>
                  <button
                    type="button"
                    onClick={() => setDraftQuad(DEFAULT_QUAD)}
                    className="inline-flex min-h-[36px] items-center gap-1 rounded-lg px-2.5 text-xs font-semibold text-gray-600 hover:bg-white dark:text-gray-300"
                  >
                    <RotateCcw size={12} /> Reset
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditing(false)}
                    className="min-h-[36px] rounded-lg px-2.5 text-xs font-semibold text-gray-600 hover:bg-white dark:text-gray-300"
                  >
                    Cancel
                  </button>
                  {stored && (
                    <button
                      type="button"
                      onClick={() => void removeSurface()}
                      disabled={busy}
                      className="ml-auto inline-flex min-h-[36px] items-center gap-1 rounded-lg px-2.5 text-xs font-semibold text-red-600 hover:bg-red-50 dark:hover:bg-red-950"
                    >
                      <Trash2 size={12} /> Remove
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* ── the controls ──────────────────────────────────────────── */}
      <div className="space-y-4">
        <div>
          <p className="mb-2 text-[10px] font-bold uppercase tracking-wider text-gray-500">Medium</p>
          <div className="grid grid-cols-2 gap-1.5">
            {MOCKUP_SCENES.map((s) => (
              <button
                key={s.id}
                type="button"
                onClick={() => setSceneId(s.id)}
                aria-pressed={s.id === scene.id}
                className={`rounded-lg px-2.5 py-2 text-left text-[11px] font-semibold transition ${
                  s.id === scene.id
                    ? 'bg-gray-900 text-white dark:bg-white dark:text-gray-900'
                    : 'bg-gray-100 text-gray-700 hover:bg-gray-200 dark:bg-gray-800 dark:text-gray-300'
                }`}
              >
                {s.name}
              </button>
            ))}
          </div>
          <p className="mt-1.5 text-[11px] text-gray-500">{scene.blurb}</p>
        </div>

        {placement && (
          <div className="rounded-xl border border-blue-100 bg-blue-50/70 p-3 dark:border-blue-900 dark:bg-blue-950/30">
            <p className="text-[10px] font-bold uppercase tracking-wider text-blue-800 dark:text-blue-300">Recommended artwork</p>
            {required ? (
              <>
                <p className="mt-1 text-sm font-bold text-gray-900 dark:text-white">{required.width} × {required.height}px</p>
                <p className="text-[11px] text-gray-600 dark:text-gray-400">
                  {describeDimensions(dims)} · {realRatio ? `${realRatio.toFixed(2)} : 1` : ''} · 400 px per metre. JPG or PNG, RGB. The printer will confirm the final file.
                </p>
                <button
                  type="button"
                  onClick={downloadTemplate}
                  className="mt-2 inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-blue-200 bg-white px-3 text-xs font-semibold text-blue-700 hover:bg-blue-50 dark:border-blue-800 dark:bg-gray-900 dark:text-blue-300"
                >
                  <Download size={13} /> Blank template at this size
                </button>
              </>
            ) : (
              <p className="mt-1 text-[11px] text-gray-600 dark:text-gray-400">
                This placement’s exact size is not confirmed yet. Ask for the artwork size in your quote request.
              </p>
            )}
          </div>
        )}

        <div>
          <label className="inline-flex min-h-[44px] w-full cursor-pointer items-center justify-center gap-1.5 rounded-lg bg-blue-600 px-3 text-xs font-bold text-white hover:bg-blue-700">
            <ImageIcon size={14} /> {loading ? 'Opening…' : artwork ? 'Replace advert' : 'Upload image or video'}
            <input
              ref={fileRef}
              type="file"
              accept="image/png,image/jpeg,image/webp,image/svg+xml,image/gif,image/avif,video/mp4,video/webm,video/quicktime,.jpg,.jpeg,.jfif,.png,.webp,.svg,.gif,.avif,.mp4,.m4v,.webm,.mov"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) onPick(file);
              }}
            />
          </label>
          <form
            className="mt-2 flex gap-1.5"
            onSubmit={(e) => { e.preventDefault(); onLink(); }}
          >
            <label className="sr-only" htmlFor="advert-link">Link to your advert image or video</label>
            <input
              id="advert-link"
              type="url"
              inputMode="url"
              value={linkText}
              onChange={(e) => setLinkText(e.target.value)}
              placeholder="…or paste a link to an image or video"
              className="min-h-[44px] min-w-0 flex-1 rounded-lg border border-gray-200 bg-white px-2.5 text-xs text-gray-900 dark:border-gray-700 dark:bg-gray-900 dark:text-white"
            />
            <button
              type="submit"
              disabled={loading || !linkText.trim()}
              className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center gap-1 rounded-lg bg-gray-900 px-3 text-xs font-bold text-white disabled:opacity-40 dark:bg-white dark:text-gray-900"
            >
              <Link2 size={13} /> Use link
            </button>
          </form>
          {artwork && (
            <p className="mt-1.5 flex items-center gap-1 truncate text-[11px] text-gray-500">
              <span className="truncate">{artwork.name}</span>
              <span className="shrink-0">· {artwork.kind === 'video' ? 'video, ' : ''}{artwork.width}×{artwork.height}px</span>
              <button
                type="button"
                onClick={() => setArtwork(null)}
                aria-label="Remove the uploaded advert"
                className="ml-auto shrink-0 text-gray-400 hover:text-gray-700"
              >
                <X size={12} />
              </button>
            </p>
          )}
          {problem && (
            <p className="mt-1.5 text-[11px] font-semibold text-amber-700 dark:text-amber-400">{problem}</p>
          )}
        </div>

        {artwork && (
          <>
            <div>
              <p className="mb-1.5 text-[10px] font-bold uppercase tracking-wider text-gray-500">How it sits</p>
              <div className="grid grid-cols-3 gap-1">
                {([
                  ['contain', 'Fit', Maximize2],
                  ['cover', 'Fill', Crop],
                  ['stretch', 'Stretch', Crop],
                ] as const).map(([key, label, Icon]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setFit(key)}
                    aria-pressed={fit === key}
                    className={`inline-flex min-h-[34px] items-center justify-center gap-1 rounded-lg text-[11px] font-semibold ${
                      fit === key ? 'bg-gray-900 text-white dark:bg-white dark:text-gray-900' : 'bg-gray-100 text-gray-600 dark:bg-gray-800 dark:text-gray-300'
                    }`}
                  >
                    <Icon size={11} /> {label}
                  </button>
                ))}
              </div>
              {/*
                Said plainly rather than left to be discovered at the
                printer. Distorting a logo to fill a board is the commonest
                way a preview lies about what will be produced.
              */}
              {fit === 'stretch' && (
                <p className="mt-1.5 text-[11px] font-semibold text-amber-700 dark:text-amber-400">
                  Stretching changes the proportions of your artwork. It will print distorted.
                </p>
              )}
              {fit === 'cover' && placed?.cropped && (
                <p className="mt-1.5 text-[11px] text-amber-700 dark:text-amber-400">
                  Filling the surface crops your artwork. Check nothing important is cut off.
                </p>
              )}
            </div>

            <label className="block">
              <span className="mb-1 block text-[10px] font-bold uppercase tracking-wider text-gray-500">
                Scale · {Math.round(scale * 100)}%
              </span>
              <input
                type="range"
                min={0.5}
                max={2}
                step={0.01}
                value={scale}
                onChange={(e) => setScale(Number(e.target.value))}
                className="w-full"
              />
            </label>
          </>
        )}

        {/* ── what is actually known about this placement ─────────── */}
        <div className="rounded-xl bg-gray-50 p-3 dark:bg-gray-800/60">
          <p className="mb-1.5 text-[10px] font-bold uppercase tracking-wider text-gray-500">Specification</p>
          {placement ? (
            <dl className="space-y-1 text-[11px]">
              <Row label="Placement" value={placement.title} />
              <Row label="Medium" value={placement.type} />
              {placement.location && <Row label="Location" value={placement.location} />}
              <Row label="Size" value={describeDimensions(dims)} />
              {realRatio && <Row label="Shape" value={`${realRatio.toFixed(2)} : 1`} />}
              {requiredPixels(dims) && (
                <Row
                  label="Artwork"
                  value={`${requiredPixels(dims)!.width} × ${requiredPixels(dims)!.height}px`}
                />
              )}
            </dl>
          ) : (
            <p className="text-[11px] text-gray-500">
              Open this from a placement to see its confirmed size and artwork requirements.
            </p>
          )}

          {/*
            Which shape the surface is actually using. Without this the
            preview silently implies the placement's own proportions when
            it is really showing the medium's usual ones.
          */}
          <p className="mt-2 border-t border-gray-200 pt-2 text-[11px] text-gray-500 dark:border-gray-700">
            {realRatio
              ? 'Previewed at this placement’s own proportions.'
              : `Previewed at the usual shape for this medium — this placement’s exact size is not confirmed yet.`}
          </p>

          {artwork && (
            <p className={`mt-1.5 text-[11px] ${
              resolution.verdict === 'short' ? 'font-semibold text-red-600 dark:text-red-400'
                : resolution.verdict === 'tight' ? 'text-amber-700 dark:text-amber-400'
                  : 'text-gray-500'
            }`}
            >
              {resolution.message}
            </p>
          )}
        </div>
      </div>
    </div>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex gap-2">
      <dt className="w-20 shrink-0 text-gray-500">{label}</dt>
      <dd className="min-w-0 flex-1 font-medium text-gray-900 dark:text-gray-100">{value}</dd>
    </div>
  );
}

/**
 * A blank PNG at the recommended artwork size, with a safe-area line.
 *
 * Drawn in the browser, so nothing is uploaded or stored. Very large boards
 * are drawn at a reduced size with the true size printed on them, since a
 * canvas past ~12,000px fails in some browsers.
 */
function makeTemplate(width: number, height: number, title: string): string | null {
  const scale = Math.min(1, 12000 / Math.max(width, height));
  const w = Math.max(1, Math.round(width * scale));
  const h = Math.max(1, Math.round(height * scale));
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, w, h);
  const m = Math.round(Math.min(w, h) * 0.05);
  ctx.strokeStyle = '#22d3ee';
  ctx.lineWidth = Math.max(2, Math.round(Math.min(w, h) / 300));
  ctx.setLineDash([ctx.lineWidth * 6, ctx.lineWidth * 4]);
  ctx.strokeRect(m, m, w - 2 * m, h - 2 * m);
  ctx.setLineDash([]);
  ctx.fillStyle = '#9ca3af';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const big = Math.round(Math.min(h * 0.12, w * 0.05));
  ctx.font = `bold ${big}px sans-serif`;
  ctx.fillText(`${width} × ${height} px`, w / 2, h / 2 - big * 0.7);
  ctx.font = `${Math.round(big * 0.45)}px sans-serif`;
  ctx.fillText(`${title} · keep words and logos inside the dashed line`, w / 2, h / 2 + big * 0.5);
  const data = canvas.toDataURL('image/png');
  /* A data: URL, not a blob: one: no fetch() and nothing for the CSP to refuse. */
  return data.startsWith('data:image/png') ? dataUrlToObjectUrl(data) : null;
}

function dataUrlToObjectUrl(dataUrl: string): string {
  const [, b64] = dataUrl.split(',');
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i += 1) bytes[i] = bin.charCodeAt(i);
  return URL.createObjectURL(new Blob([bytes], { type: 'image/png' }));
}
