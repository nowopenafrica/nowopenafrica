// Example: frame-accurate offline rendering (not real time).
//
// The kit's player.ts exports by recording the canvas in real time with
// MediaRecorder. An editor usually wants every frame exact and faster or slower
// than real time: seek the clips, draw, hand the frame to the encoder, repeat.
//
// This yields one VideoFrame (WebCodecs) per output frame. Feed them to the
// editor's existing encoder/muxer. Only offer output formats that pipeline can
// actually produce: this example does not choose a container or codec.
import { type TemplateInstance, outputOf, renderInstance } from '../src/editorAdapter.ts';
import { type Asset, type TemplateClip, prepareFrame } from './timeline-clip.ts';

export async function* renderFrames(instance: TemplateInstance, resolveAsset: (id: string) => Asset | null) {
  const out = outputOf(instance);
  const canvas = new OffscreenCanvas(out.width, out.height);
  const ctx = canvas.getContext('2d') as unknown as CanvasRenderingContext2D;
  const clip: TemplateClip = { kind: 'motion-template', id: 'render', start: 0, instance };
  const total = Math.round(out.duration * out.fps);
  for (let i = 0; i < total; i++) {
    const t = i / out.fps;
    const media = await prepareFrame(clip, t, resolveAsset);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, out.width, out.height);
    renderInstance(ctx, instance, t, media);
    // Timestamps are in microseconds.
    yield new VideoFrame(canvas, { timestamp: Math.round((i * 1e6) / out.fps), duration: Math.round(1e6 / out.fps) });
  }
}

// Usage:
//   for await (const frame of renderFrames(inst, resolveAsset)) { encoder.encode(frame); frame.close(); }
