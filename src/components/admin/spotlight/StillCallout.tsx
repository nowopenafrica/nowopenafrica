/**
 * Shown under the preview when the spotlight has no still. The video plays
 * live in the preview, but the PNG, PDF and MP4 can only use a file of ours,
 * so the business's own photo is added here in one step: tick, choose, done.
 */
import { useRef, useState } from 'react';
import toast from 'react-hot-toast';
import { Crosshair, ImagePlus, Loader2 } from 'lucide-react';
import { supabase } from '../../../lib/supabase';
import { checkMediaFile, probeMedia } from '../../../lib/studio/videoAssets';
import { newMedia, setHero } from '../../../lib/spotlight/media';
import { logEvent, uploadSpotlightFile } from '../../../lib/spotlight/store';
import type { WorkspaceContext } from './SpotlightWorkspace';
import { btnPrimary, btnQuiet } from './ui';
import VideoFileButton from './VideoFileButton';

export default function StillCallout({ ctx, onOpenMedia }: { ctx: WorkspaceContext; onOpenMedia: () => void }) {
  const { project: p, update } = ctx;
  const [consent, setConsent] = useState(false);
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const hasFileVideo = p.media.some((m) => m.kind === 'video' && !m.embed && m.storagePath);

  const add = async (files: FileList | null) => {
    const file = files?.[0];
    if (fileRef.current) fileRef.current.value = '';
    if (!file) return;
    if (!consent) { toast.error('Tick the box confirming this is the business’s own photo and they agreed.'); return; }
    const check = checkMediaFile(file);
    if (!check.ok || check.kind !== 'image') { toast.error(check.ok ? 'Choose a photo (JPG, PNG or WebP).' : check.reason); return; }
    setBusy(true);
    const size = await probeMedia(file, 'image').catch(() => ({} as { width?: number; height?: number }));
    const up = await uploadSpotlightFile(p.id, file, file.name, file.type);
    setBusy(false);
    if (up.error || !up.path) { toast.error(`Upload failed: ${up.error?.message ?? 'unknown error'}`); return; }
    const { data: who, error: whoErr } = await supabase.auth.getUser();
    if (whoErr) toast.error(`Could not record who added it: ${whoErr.message}`);
    const still = newMedia({
      role: 'hero', kind: 'image', provenance: 'business_supplied', storagePath: up.path,
      width: size.width ?? null, height: size.height ?? null, note: 'Still for the image files', addedBy: who?.user?.id ?? null,
    });
    update((cur) => ({ media: setHero([...cur.media, still], still.id) }));
    const ev = await logEvent(p.id, 'media_added', { kind: 'image', path: up.path, provenance: 'business_supplied', purpose: 'still' });
    if (ev.error) toast.error(`Activity log: ${ev.error.message}`);
    toast.success('Still added. The image files, PDF and MP4 now use it; the preview keeps playing the video.');
  };

  return (
    <div className="mt-3 rounded-xl border border-amber-200 bg-amber-50 dark:border-amber-900 dark:bg-amber-900/20 p-3 text-sm">
      <p className="font-semibold text-amber-900 dark:text-amber-100">Add a still for the image files</p>
      <p className="text-xs text-amber-900/80 dark:text-amber-100/80 mt-0.5">
        The video plays here, but the PNG, PDF and MP4 need a file of the business’s own: a photo, or their video file (a frame from it becomes the still, and the video goes into the MP4).
      </p>
      <label className="flex items-start gap-2 mt-2 text-xs text-gray-800 dark:text-gray-100">
        <input type="checkbox" className="mt-0.5 w-4 h-4" checked={consent} onChange={(e) => setConsent(e.target.checked)} />
        <span>This is the business’s own photo or video, and they agreed to NowOpen using it.</span>
      </label>
      <input ref={fileRef} type="file" className="hidden" accept="image/png,image/jpeg,image/webp" onChange={(e) => void add(e.target.files)} />
      <div className="flex flex-wrap gap-2 mt-2">
        <button type="button" className={btnPrimary} disabled={!consent || busy} onClick={() => fileRef.current?.click()}>
          {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <ImagePlus className="w-4 h-4" />} Choose photo
        </button>
        {!hasFileVideo && <VideoFileButton ctx={ctx} consent={consent} className={btnQuiet} label="Or upload their video file" />}
        {hasFileVideo && (
          <button type="button" className={btnQuiet} onClick={onOpenMedia}>
            <Crosshair className="w-4 h-4" /> Use a frame from the video
          </button>
        )}
      </div>
    </div>
  );
}
