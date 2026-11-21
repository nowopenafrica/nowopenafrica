/**
 * "Choose video file": uploads the business's own video. It goes into the MP4
 * with its sound and plays in the preview; when the spotlight has no still,
 * a frame from it becomes the still for the PNG and PDF.
 */
import { useRef, useState } from 'react';
import toast from 'react-hot-toast';
import { Film, Loader2 } from 'lucide-react';
import { setHero } from '../../../lib/spotlight/media';
import { heroOf } from '../../../lib/spotlight/types';
import { uploadBusinessVideo } from './businessVideo';
import type { WorkspaceContext } from './SpotlightWorkspace';

export default function VideoFileButton({ ctx, consent, className, label = 'Choose video file' }: {
  ctx: WorkspaceContext; consent: boolean; className: string; label?: string;
}) {
  const [busy, setBusy] = useState(false);
  const ref = useRef<HTMLInputElement>(null);
  const { project: p, update } = ctx;

  const pick = async (files: FileList | null) => {
    const file = files?.[0];
    if (ref.current) ref.current.value = '';
    if (!file) return;
    if (!consent) { toast.error('Tick the box confirming this is the business’s own video and they agreed.'); return; }
    setBusy(true);
    const r = await uploadBusinessVideo(p.id, file, !heroOf(p.media));
    setBusy(false);
    if (!('video' in r)) { toast.error(r.error); return; }
    const { video, still } = r;
    update((cur) => {
      // The business's own file leads; it plays in the preview and goes into the MP4.
      const next = [video, ...cur.media, ...(still ? [still] : [])];
      return { media: still && !heroOf(cur.media) ? setHero(next, still.id) : next };
    });
    if (r.error) toast.error(r.error);
    toast.success(still
      ? 'Video added: it goes into the MP4 with its sound, and a frame from it is the still for the image files.'
      : 'Video added: it goes into the MP4 with its sound.');
  };

  return (
    <>
      <input ref={ref} type="file" className="hidden" accept="video/mp4,video/webm,video/quicktime" onChange={(e) => void pick(e.target.files)} />
      <button type="button" className={className} disabled={!consent || busy} onClick={() => ref.current?.click()}>
        {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Film className="w-4 h-4" />} {busy ? 'Uploading…' : label}
      </button>
    </>
  );
}
