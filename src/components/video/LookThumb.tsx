import { useEffect, useRef, useState } from 'react';
import { drawVideoFrame, type MediaSource } from '../../lib/studio/videoCompositor';
import type { Clip, ClipEffects, MediaClip, TransitionType, VideoDocument } from '../../lib/studio/videoDocument';
import { titleClips, type TitlePreset } from '../../lib/studio/videoTitles';
import { applyMotion } from '../../lib/studio/videoKeyframes';

/*
 * Small previews drawn by the real painter, so a thumbnail shows exactly what
 * the look will do. Still until pointed at or focused; then it plays.
 */

const W = 128;
const H = 80;
const T = { x: 0, y: 0, w: 1, h: 1, rotation: 0, opacity: 1 };
let sample: Promise<HTMLImageElement[]> | null = null;

/** Two drawn scenes to preview on when the project has no picture yet. */
function samples(): Promise<HTMLImageElement[]> {
  sample ??= Promise.all([['#f59e0b', '#7c2d12', '#fde68a'], ['#0ea5e9', '#14532d', '#e0f2fe']].map(([sky, land, sun]) => {
    const c = document.createElement('canvas');
    c.width = 256; c.height = 160;
    const x = c.getContext('2d')!;
    const g = x.createLinearGradient(0, 0, 0, 160);
    g.addColorStop(0, sky); g.addColorStop(1, sun);
    x.fillStyle = g; x.fillRect(0, 0, 256, 160);
    x.fillStyle = sun; x.beginPath(); x.arc(180, 60, 20, 0, 7); x.fill();
    x.fillStyle = land; x.beginPath(); x.moveTo(0, 160); x.lineTo(0, 110); x.lineTo(70, 70); x.lineTo(130, 115); x.lineTo(190, 88); x.lineTo(256, 125); x.lineTo(256, 160); x.fill();
    return new Promise<HTMLImageElement>((res) => { const i = new Image(); i.onload = () => res(i); i.src = c.toDataURL('image/png'); });
  }));
  return sample;
}

const media = (id: string, assetId: string, startMs: number, durationMs: number, over: Partial<MediaClip> = {}): MediaClip => ({ id, type: 'media', assetId, startMs, durationMs, inMs: 0, transform: T, ...over });
const base = (clips: Clip[], over: Clip[] = [], size = { width: W * 2, height: H * 2 }): VideoDocument => ({
  schemaVersion: 2, title: '', ...size, fps: 30, assets: { a: { kind: 'image', path: 'a' }, b: { kind: 'image', path: 'b' } },
  tracks: [{ id: 'v', kind: 'video', name: '', muted: false, locked: false, hidden: false, clips }, ...over.map((c, i) => ({ id: `o${i}`, kind: 'text' as const, name: '', muted: false, locked: false, hidden: false, clips: [c] }))],
});

export type Look = { kind: 'transition'; type: TransitionType } | { kind: 'effects'; effects: ClipEffects } | { kind: 'motion'; preset: string } | { kind: 'title'; preset: TitlePreset };

function scene(l: Look): { doc: VideoDocument; from: number; to: number; rest: number } {
  switch (l.kind) {
    case 'transition': return { doc: base([media('1', 'a', 0, 600), media('2', 'b', 600, 1400, l.type === 'cut' ? {} : { transitionIn: { type: l.type, ms: 800, over: true } })]), from: 300, to: 1700, rest: 930 };
    case 'effects': return { doc: base([media('1', 'a', 0, 2000, { effects: l.effects })]), from: 0, to: 2000, rest: 700 };
    case 'motion': {
      const d = base([media('0', 'b', 0, 1600, { effects: { brightness: 45, blur: 0.02 } })], [media('1', 'a', 0, 1600, { transform: { x: 0.22, y: 0.22, w: 0.56, h: 0.56, rotation: 0, opacity: 1 } })]);
      return { doc: applyMotion(d, '1', l.preset, { ms: 700 }), from: 0, to: 1590, rest: 250 };
    }
    case 'title': {
      const size = { width: 288, height: 180 };
      const clips = titleClips(l.preset, 0, size);
      /* The part of the frame the words sit in, not a tiny whole phone screen. */
      const top = Math.min(...clips.map((c) => ('transform' in c ? c.transform.y : 0)));
      const end = Math.max(...clips.map((c) => ('transform' in c ? c.transform.y + c.transform.h : 1)));
      const by = 0.5 - (top + end) / 2;
      const mid = clips.map((c) => ('transform' in c ? { ...c, transform: { ...c.transform, y: c.transform.y + by } } : c) as Clip);
      return { doc: base([media('1', 'b', 0, l.preset.seconds * 1000, { effects: { brightness: 35 } })], mid, size), from: 0, to: Math.min(2600, l.preset.seconds * 1000), rest: l.preset.seconds * 500 };
    }
  }
}

export default function LookThumb({ look, picture }: { look: Look; picture?: HTMLImageElement | null }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [on, setOn] = useState(false);
  const [seen, setSeen] = useState(false);
  const key = JSON.stringify(look);
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === 'undefined') { setSeen(true); return; }
    const io = new IntersectionObserver((e) => { if (e.some((x) => x.isIntersecting)) { setSeen(true); io.disconnect(); } }, { rootMargin: '120px' });
    io.observe(el);
    /* The whole tile is the target, not only the picture. */
    const tile = el.closest('button');
    const [yes, no] = [() => setOn(true), () => setOn(false)];
    tile?.addEventListener('pointerenter', yes); tile?.addEventListener('focus', yes); tile?.addEventListener('pointerleave', no); tile?.addEventListener('blur', no);
    return () => { io.disconnect(); tile?.removeEventListener('pointerenter', yes); tile?.removeEventListener('focus', yes); tile?.removeEventListener('pointerleave', no); tile?.removeEventListener('blur', no); };
  }, []);
  useEffect(() => {
    if (!seen) return;
    let raf = 0;
    let live = true;
    void samples().then(([a, b]) => {
      const ctx = ref.current?.getContext('2d');
      if (!live || !ctx) return;
      const s = scene(JSON.parse(key) as Look);
      const pic: Record<string, MediaSource> = { a: picture ?? a, b };
      const draw = (ms: number) => drawVideoFrame(ctx, s.doc, ms, { media: (id) => pic[id] ?? null });
      if (!on) { draw(s.rest); return; }
      const t0 = performance.now();
      const tick = () => { if (!live) return; draw(s.from + Math.min(s.to - s.from - 1, (performance.now() - t0) % (s.to - s.from + 300))); raf = requestAnimationFrame(tick); };
      raf = requestAnimationFrame(tick);
    });
    return () => { live = false; cancelAnimationFrame(raf); };
  }, [seen, on, key, picture]);
  const size = look.kind === 'title' ? { width: 288, height: 180 } : { width: W * 2, height: H * 2 };
  return <canvas ref={ref} {...size} aria-hidden className="block aspect-[8/5] w-full bg-black" />;
}
