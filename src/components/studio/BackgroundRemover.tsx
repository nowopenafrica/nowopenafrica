import { useEffect, useRef, useState } from 'react';
import { Loader2, Scissors, Undo2, X } from 'lucide-react';

import { useAuth } from '../../contexts/AuthContext';
import { supabase } from '../../lib/supabase';
import { assetUrl, STUDIO_BUCKET } from '../../lib/studio/designAssets';
import type { ImageObject } from '../../lib/studio/designDocument';
import {
  removableSource, removalStatus, removeBackground, type RemovalStatus,
} from '../../lib/studio/removeBackground';

/**
 * Remove a picture's background (Create 2.0 stage 2).
 *
 * The rule from the brief: preview a destructive change before applying it.
 * The cut-out arrives as a PREVIEW, before and after on a checkerboard, and
 * the design changes only on "Use it". Even then the original is kept on the
 * object (`originalAssetId`), so "Restore original" is always one click, and
 * undo works as for any edit. Cost and allowance are stated before the press,
 * never discovered after it.
 */

const publicUrl = (p: string) => supabase.storage.from(STUDIO_BUCKET).getPublicUrl(p).data.publicUrl;
const CHECKER = 'repeating-conic-gradient(#e5e7eb 0% 25%, #ffffff 0% 50%) 50% / 14px 14px';

interface Props {
  image: ImageObject;
  onApply: (cutoutPath: string) => void;
  onRestore: () => void;
}

export default function BackgroundRemover({ image, onApply, onRestore }: Props) {
  const { user } = useAuth();
  const [status, setStatus] = useState<RemovalStatus | null | 'loading'>('loading');
  const [busy, setBusy] = useState(false);
  const [preview, setPreview] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [subject, setSubject] = useState<'general' | 'portrait'>('general');
  const abort = useRef<AbortController | null>(null);

  /* Asked again for each picture: a failed or stale answer never sticks. */
  useEffect(() => {
    let live = true;
    void removalStatus().then((s) => { if (live) setStatus(s); });
    return () => { live = false; abort.current?.abort(); };
  }, [user?.id, image.id]);

  /* A different picture selected: whatever was previewed belongs to the old one. */
  useEffect(() => { setPreview(null); setProblem(null); }, [image.id, image.assetId]);

  const source = removableSource(image.assetId);
  const loaded = status !== 'loading';
  const configured = loaded && status?.configured === true;
  const paused = loaded && status?.paused === true;
  const known = status !== 'loading' && status ? status : null;
  const freeLeft = known && typeof known.freeLeft === 'number' ? known.freeLeft : null;

  const run = async () => {
    if (!source.ok) return;
    setBusy(true); setProblem(null); setPreview(null);
    abort.current = new AbortController();
    const result = await removeBackground(source.source, { subject, signal: abort.current.signal });
    setBusy(false);
    if (result.ok) {
      setPreview(result.path);
      if (known && result.freeLeft !== null) setStatus({ ...known, freeLeft: result.freeLeft });
    } else if (!result.cancelled) {
      setProblem(result.message);
      if (result.reason === 'provider_unavailable' && known) setStatus({ ...known, paused: true });
    }
  };

  const note = !user
    ? 'Sign in to remove backgrounds.'
    : !loaded ? 'Checking…'
      : status === null ? 'Could not reach the background remover. Check your connection and select the picture again.'
      : !configured ? 'Background removal is not switched on yet.'
      : paused ? 'Background removal is paused for now. Try again later.'
        : !source.ok ? source.reason
          : freeLeft !== null
            ? (freeLeft > 0 ? `${freeLeft} of ${known?.freePerDay ?? 0} free today.` : 'Today’s free removals are used up.')
            : null;

  return (
    <div className="rounded-lg border border-gray-200 dark:border-gray-800 p-2 space-y-2" data-testid="background-remover">
      <p className="text-[11px] font-semibold text-gray-700 dark:text-gray-200">Background</p>

      {!preview && (
        <>
          <div className="flex gap-1" role="radiogroup" aria-label="What is in the picture">
            {(['general', 'portrait'] as const).map((s) => (
              <button
                key={s} type="button" role="radio" aria-checked={subject === s} onClick={() => setSubject(s)}
                className={`flex-1 rounded-md border px-1 py-1 text-[11px] ${subject === s ? 'border-blue-500 bg-blue-50 font-semibold dark:bg-blue-950/40' : 'border-gray-300 dark:border-gray-700'}`}
              >
                {s === 'general' ? 'Product or object' : 'Person'}
              </button>
            ))}
          </div>
          <div className="flex gap-1">
            <button
              type="button" onClick={() => void run()}
              disabled={busy || !user || !configured || paused || !source.ok || freeLeft === 0}
              className="flex flex-1 items-center justify-center gap-1 rounded-lg bg-gray-900 px-2 min-h-[34px] text-[11px] font-semibold text-white disabled:opacity-40 dark:bg-white dark:text-gray-900"
            >
              {busy ? <Loader2 size={13} className="animate-spin" /> : <Scissors size={13} />}
              {busy ? 'Removing… (up to a minute)' : 'Remove background'}
            </button>
            {busy && (
              <button type="button" onClick={() => abort.current?.abort()} className="rounded-lg border border-gray-300 px-2 text-[11px] dark:border-gray-700" aria-label="Stop waiting">
                <X size={13} />
              </button>
            )}
          </div>
        </>
      )}

      {preview && (
        <div className="space-y-2">
          <div className="grid grid-cols-2 gap-1">
            {[['Before', assetUrl(image.assetId, publicUrl)], ['After', publicUrl(preview)]].map(([label, url]) => (
              <figure key={label} className="space-y-0.5">
                <div className="aspect-square overflow-hidden rounded-md border border-gray-200 dark:border-gray-700" style={{ background: CHECKER }}>
                  <img src={url} alt={`${label}: ${image.name}`} className="h-full w-full object-contain" crossOrigin="anonymous" />
                </div>
                <figcaption className="text-center text-[10px] text-gray-500">{label}</figcaption>
              </figure>
            ))}
          </div>
          <div className="flex gap-1">
            <button
              type="button" onClick={() => { onApply(preview); setPreview(null); }}
              className="flex-1 rounded-lg bg-blue-600 px-2 min-h-[34px] text-[11px] font-semibold text-white"
            >
              Use it
            </button>
            <button
              type="button" onClick={() => setPreview(null)}
              className="flex-1 rounded-lg border border-gray-300 px-2 min-h-[34px] text-[11px] font-semibold dark:border-gray-700"
            >
              Discard
            </button>
          </div>
        </div>
      )}

      {image.originalAssetId && !preview && (
        <button type="button" onClick={onRestore} className="flex items-center gap-1 text-[11px] text-gray-600 hover:text-gray-900 dark:text-gray-300">
          <Undo2 size={12} /> Restore the original picture
        </button>
      )}

      {problem && <p role="alert" className="text-[11px] text-rose-600">{problem}</p>}
      {note && !problem && <p className="text-[11px] text-gray-400">{note}</p>}
    </div>
  );
}
