import { describe, expect, it } from 'vitest';
import { clipAtPoint } from './videoCompositor';
import { blankVideoDocument, type Clip, type VideoDocument } from './videoDocument';

/** A 1000x1000 frame: video track below, text track on top. */
function doc(): VideoDocument {
  const d = blankVideoDocument(1000, 1000);
  const box = (x: number, y: number, w: number, h: number, rotation = 0) => ({ x, y, w, h, rotation, opacity: 1 });
  d.tracks[0].clips = [{ id: 'photo', type: 'media', assetId: 'a', startMs: 0, durationMs: 5000, transform: box(0, 0, 1, 1) } as unknown as Clip];
  d.tracks[1].clips = [
    { id: 'title', type: 'text', text: 'Hi', startMs: 0, durationMs: 2000, transform: box(0.4, 0.4, 0.2, 0.1) } as unknown as Clip,
    { id: 'tilted', type: 'text', text: 'Tilt', startMs: 3000, durationMs: 2000, transform: box(0.3, 0.45, 0.4, 0.1, 90) } as unknown as Clip,
  ];
  return d;
}

describe('clipAtPoint: click to select in the video preview', () => {
  it('picks the topmost clip under the point', () => {
    expect(clipAtPoint(doc(), 1000, 0.5, 0.45)?.clip.id).toBe('title');
  });
  it('falls through to the clip beneath outside the top one', () => {
    expect(clipAtPoint(doc(), 1000, 0.1, 0.1)?.clip.id).toBe('photo');
  });
  it('only clips playing at that moment', () => {
    expect(clipAtPoint(doc(), 2500, 0.5, 0.45)?.clip.id).toBe('photo');
  });
  it('follows rotation: a box turned 90 degrees is tall, not wide', () => {
    const d = doc();
    expect(clipAtPoint(d, 4000, 0.5, 0.35)?.clip.id).toBe('tilted');
    expect(clipAtPoint(d, 4000, 0.35, 0.5)?.clip.id).toBe('photo');
  });
  it('skips locked and hidden tracks', () => {
    const d = doc();
    d.tracks[1].locked = true;
    expect(clipAtPoint(d, 1000, 0.5, 0.45)?.clip.id).toBe('photo');
    d.tracks[0].hidden = true;
    expect(clipAtPoint(d, 1000, 0.5, 0.45)).toBeNull();
  });
  it('empty black is no clip', () => {
    expect(clipAtPoint(doc(), 9000, 0.5, 0.5)).toBeNull();
  });
});
