import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { loadMotionKit, type MotionKit } from '../create/motionKit';
import {
  clearTemplateStart, documentFromTemplate, ensureMotionKit, letterbox, readTemplateStart, rememberTemplateStart,
  templateAssets, templateSlotTimes, templateSoundSpan,
} from './motionTemplateClip';
import { readVideoDocument, type MotionTemplateClip, type VideoDocument } from './videoDocument';
import { splitClip, trimClip } from './videoEdit';
import { checkExport } from './videoExport';

/* The real template code: these tests check the editor against the kit, not a stand-in. */
let kit: MotionKit;
beforeAll(async () => { kit = await loadMotionKit(); await ensureMotionKit(); });
afterEach(() => clearTemplateStart());

const PROMO = 'video-promo-ad';     // one clip, lengths 15/20/30, four sizes
const OPENING = 'opening-day-story'; // animated only

function promoDoc(size: 'vertical' | 'landscape' = 'vertical'): { doc: VideoDocument; clip: MotionTemplateClip } {
  const doc = documentFromTemplate(kit, { templateId: PROMO, size, duration: 20 })!;
  const clip = doc.tracks.flatMap((t) => t.clips).find((c): c is MotionTemplateClip => c.type === 'motion-template')!;
  return { doc, clip };
}

function withClipAsset(doc: VideoDocument, clip: MotionTemplateClip, kind: 'video' | 'image' | 'audio' = 'video'): VideoDocument {
  const assets = { ...doc.assets, a1: { kind, path: `u/x.${kind === 'video' ? 'mp4' : kind === 'image' ? 'jpg' : 'mp3'}`, durationMs: 60_000 } } as VideoDocument['assets'];
  const slot = Object.keys(clip.instance.media)[0];
  const next = { ...clip, instance: { ...clip.instance, media: { ...clip.instance.media, [slot]: 'a1' } } };
  return { ...doc, assets, tracks: doc.tracks.map((t) => ({ ...t, clips: t.clips.map((c) => (c.id === clip.id ? next : c)) })) };
}

describe('a project started from a template', () => {
  it('is the template\'s own size, frame rate and length, as one clip on the video track', () => {
    const { doc, clip } = promoDoc('landscape');
    const out = kit.outputOf(clip.instance);
    expect([doc.width, doc.height]).toEqual([out.width, out.height]);
    expect(clip.durationMs).toBe(20_000);
    expect(clip.inMs).toBe(0);
    expect(doc.tracks.find((t) => t.clips.includes(clip))?.kind).toBe('video');
    expect(readVideoDocument(doc).ok).toBe(true);
  });

  it('keeps the words typed on the Create page, and only for fields the template has', () => {
    const doc = documentFromTemplate(kit, { templateId: OPENING, values: { business: 'Iya Basira Kitchen', notAField: 'x' } })!;
    const clip = doc.tracks[0].clips[0] as MotionTemplateClip;
    expect(clip.instance.values.business).toBe('Iya Basira Kitchen');
    expect(clip.instance.values).not.toHaveProperty('notAField');
  });

  it('refuses a template that does not exist', () => {
    expect(documentFromTemplate(kit, { templateId: 'no-such-template' })).toBeNull();
  });

  it('falls back to a size the template offers', () => {
    const doc = documentFromTemplate(kit, { templateId: OPENING, size: 'landscape' })!;
    expect((doc.tracks[0].clips[0] as MotionTemplateClip).instance.size).toBe('vertical');
  });
});

describe('reading a saved template clip', () => {
  it('accepts a clip whose slot points at a video in the project', () => {
    const { doc, clip } = promoDoc();
    expect(readVideoDocument(withClipAsset(doc, clip)).ok).toBe(true);
  });

  it('refuses a slot that points at a missing asset, or at a sound file', () => {
    const { doc, clip } = promoDoc();
    const slot = Object.keys(clip.instance.media)[0];
    const missing = { ...doc, tracks: doc.tracks.map((t) => ({ ...t, clips: t.clips.map((c) => (c.id === clip.id ? { ...clip, instance: { ...clip.instance, media: { [slot]: 'gone' } } } : c)) })) };
    expect(readVideoDocument(missing)).toMatchObject({ ok: false });
    expect(readVideoDocument(withClipAsset(doc, clip, 'audio'))).toMatchObject({ ok: false });
  });

  it('refuses a clip that runs past the end of its template', () => {
    const { doc, clip } = promoDoc();
    const long = { ...doc, tracks: doc.tracks.map((t) => ({ ...t, clips: t.clips.map((c) => (c.id === clip.id ? { ...clip, inMs: 5000 } : c)) })) };
    const r = readVideoDocument(long);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.reason).toContain('past the end of its template');
  });
});

describe('editing a template clip on the timeline', () => {
  it('cannot be trimmed longer than the template', () => {
    const { doc, clip } = promoDoc();
    const next = trimClip(doc, clip.id, 'end', 60_000);
    expect(next).toBe(doc);
    const shorter = trimClip(doc, clip.id, 'end', 12_000);
    expect(shorter.tracks.flatMap((t) => t.clips).find((c) => c.id === clip.id)?.durationMs).toBe(12_000);
  });

  it('trimming the start moves into the template instead of restarting it', () => {
    const { doc, clip } = promoDoc();
    const next = trimClip(doc, clip.id, 'start', 3000);
    const c = next.tracks.flatMap((t) => t.clips).find((x) => x.id === clip.id) as MotionTemplateClip;
    expect([c.startMs, c.inMs, c.durationMs]).toEqual([3000, 3000, 17_000]);
    expect(readVideoDocument(next).ok).toBe(true);
  });

  it('a split carries on from where the left half stopped', () => {
    const { doc, clip } = promoDoc();
    const next = splitClip(doc, clip.id, 8000, 'right');
    const right = next.tracks.flatMap((t) => t.clips).find((x) => x.id === 'right') as MotionTemplateClip;
    expect([right.startMs, right.inMs, right.durationMs]).toEqual([8000, 8000, 12_000]);
    expect(readVideoDocument(next).ok).toBe(true);
  });
});

describe('footage and sound in a template', () => {
  it('seeks a single-clip template from its start point, moving with template time', () => {
    const { doc, clip } = promoDoc();
    const d = withClipAsset(doc, clip);
    const c = d.tracks.flatMap((t) => t.clips).find((x) => x.id === clip.id) as MotionTemplateClip;
    const slot = Object.keys(c.instance.media)[0];
    const started = { ...c, instance: { ...c.instance, values: { ...c.instance.values, [`${slot}Start`]: '2' } } };
    const [at] = templateSlotTimes(d, started, 1500);
    expect(at).toMatchObject({ assetId: 'a1', holdAt: 2 });
    expect(at.seconds).toBeCloseTo(3.5, 5);
    const later = templateSlotTimes(d, { ...started, inMs: 1000 }, 1500)[0];
    expect(later.seconds).toBeCloseTo(4.5, 5);
  });

  it('plays the clip sound only when the template keeps it', () => {
    const { doc, clip } = promoDoc();
    const d = withClipAsset(doc, clip);
    const c = d.tracks.flatMap((t) => t.clips).find((x) => x.id === clip.id) as MotionTemplateClip;
    expect(templateSoundSpan(d, c)).toMatchObject({ assetId: 'a1', offsetMs: 0 });
    const silent = { ...c, instance: { ...c.instance, values: { ...c.instance.values, sound: 'Silent' } } };
    expect(templateSoundSpan(d, silent)).toBeNull();
  });

  it('counts template media in the export checks', () => {
    const { doc, clip } = promoDoc();
    const d = withClipAsset(doc, clip);
    const linkOnly = { ...d, assets: { a1: { kind: 'video', link: { url: 'https://example.com/x.mp4' } } } } as unknown as VideoDocument;
    expect(templateAssets(d.tracks.flatMap((t) => t.clips).find((x) => x.id === clip.id) as MotionTemplateClip)).toEqual(['a1']);
    const problems = checkExport(linkOnly, { format: 'mp4', shortSide: 0, fps: 30, quality: 'standard', includeAudio: true }, { webCodecs: true, mediaRecorder: true });
    expect(problems.blocking.join(' ')).toContain('another site');
  });
});

describe('fitting a template into the frame', () => {
  it('letterboxes instead of stretching', () => {
    expect(letterbox(1080, 1920, 1920, 1080)).toEqual({ x: 0, y: 656, w: 1080, h: 608 });
    expect(letterbox(1080, 1920, 1080, 1920)).toEqual({ x: 0, y: 0, w: 1080, h: 1920 });
  });
});

describe('handing a template from Create to Video Studio', () => {
  it('reads back the same template only, and nothing after clearing', () => {
    rememberTemplateStart({ templateId: OPENING, size: 'vertical', duration: 10, values: { business: 'Ada' } });
    expect(readTemplateStart('other')).toBeNull();
    expect(readTemplateStart(OPENING)).toMatchObject({ templateId: OPENING, values: { business: 'Ada' } });
    clearTemplateStart();
    expect(readTemplateStart(OPENING)).toBeNull();
  });

  it('ignores a start older than 30 minutes', () => {
    sessionStorage.setItem('nowopen_motion_template_start', JSON.stringify({ templateId: OPENING, at: Date.now() - 31 * 60_000 }));
    expect(readTemplateStart(OPENING)).toBeNull();
  });
});
