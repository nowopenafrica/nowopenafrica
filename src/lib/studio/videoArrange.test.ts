import { describe, expect, it } from 'vitest';
import { blankTrack, blankVideoDocument, clipEndMs, readVideoDocument, stampSchema, videoDurationMs, type Clip, type MediaClip, type TextClip, type VideoDocument } from './videoDocument';
import {
  clearRange, closeGaps, cutSourceRanges, deleteMany, deleteTrack, detachAudio, duplicateMany, expandGroups, freezeAt, groupClips, insertClipAt, joinAll, joinClips,
  moveMany, moveTrack, overwriteClip, pasteClips, pickClips, placeClips, reframe, reorderClip, replaceMedia, speedAndFollow, splitAtSource, trimProject, ungroupClips,
} from './videoArrange';
import { findClip, splitClip, trimClip } from './videoEdit';

const T = { x: 0, y: 0, w: 1, h: 1, rotation: 0, opacity: 1 };
const clip = (id: string, startMs: number, durationMs: number, over: Partial<MediaClip> = {}): MediaClip => ({ id, type: 'media', assetId: 'v', startMs, durationMs, inMs: 0, transform: T, volume: 1, ...over });
const words = (id: string, startMs: number, durationMs: number): TextClip => ({ id, type: 'text', text: id, startMs, durationMs, transform: T, style: { font: 'sans', size: 0.08, weight: 700, color: '#ffffff', align: 'center', letterSpacing: 0, lineHeight: 1.1 } });
const make = (video: Clip[], text: Clip[] = []): VideoDocument => ({
  ...blankVideoDocument(),
  assets: { v: { kind: 'video', path: 'u/v.mp4', durationMs: 60_000 }, short: { kind: 'video', path: 'u/s.mp4', durationMs: 1000 }, pic: { kind: 'image', path: 'u/p.png' } },
  tracks: [{ ...blankTrack('video', 'V', 'V'), clips: video }, { ...blankTrack('text', 'T', 'T'), clips: text }, blankTrack('audio', 'A', 'A')],
});
const lane = (d: VideoDocument, id = 'V') => d.tracks.find((t) => t.id === id)!.clips.map((c) => `${c.id.startsWith('c_') ? '*' : c.id}@${c.startMs}+${c.durationMs}`);
const ok = (d: VideoDocument) => { const r = readVideoDocument(JSON.parse(JSON.stringify(stampSchema(d)))); if (!r.ok) throw new Error(r.reason); return d; };
const three = () => make([clip('a', 0, 1000), clip('b', 1000, 1000), clip('c', 2000, 1000)]);

describe('several clips at once', () => {
  it('moves together or not at all', () => {
    const d = make([clip('a', 0, 1000), clip('b', 1000, 1000), clip('c', 5000, 1000)], [words('t', 0, 500)]);
    expect(lane(ok(moveMany(d, ['a', 'b'], 2000)))).toEqual(['a@2000+1000', 'b@3000+1000', 'c@5000+1000']);
    expect(moveMany(d, ['a', 'b'], 3500)).toBe(d);
    expect(moveMany(d, ['b', 't'], -500)).toBe(d);
  });
  it('closes the hole only on a ripple delete', () => {
    expect(lane(deleteMany(three(), ['b']))).toEqual(['a@0+1000', 'c@2000+1000']);
    expect(lane(deleteMany(three(), ['b'], true))).toEqual(['a@0+1000', 'c@1000+1000']);
    expect(lane(deleteMany(three(), ['a', 'c'], true))).toEqual(['b@0+1000']);
  });
  it('leaves a locked track alone', () => {
    const d = three(); d.tracks[0].locked = true;
    expect(deleteMany(d, ['a'])).toBe(d);
  });
  it('selects, copies and ungroups a group as one', () => {
    let d = groupClips(make([clip('a', 0, 1000)], [words('t', 0, 1000)]), ['a', 't'], 'g1');
    expect(expandGroups(d, ['a']).sort()).toEqual(['a', 't']);
    const copy = duplicateMany(d, ['a', 't']);
    d = ok(copy.doc);
    expect(lane(d)).toEqual(['a@0+1000', '*@1000+1000']);
    expect(expandGroups(d, [copy.ids[0]]).sort()).toEqual(copy.ids.slice().sort());
    expect(expandGroups(ungroupClips(d, ['a']), ['a'])).toEqual(['a']);
  });
  it('pastes onto a new track when the moment is taken', () => {
    const d = three();
    const r = pasteClips(d, pickClips(d, ['a']), 500);
    expect(ok(r.doc).tracks).toHaveLength(4);
    expect(lane(r.doc)).toEqual(lane(d));
  });
});

describe('insert, overwrite, reorder', () => {
  it('insert pushes later clips and cuts the one underneath', () => {
    expect(lane(ok(insertClipAt(three(), 'V', clip('n', 1500, 400))))).toEqual(['a@0+1000', 'b@1000+500', 'n@1500+400', '*@1900+500', 'c@2400+1000']);
  });
  it('insert at a boundary does not split', () => {
    expect(lane(insertClipAt(three(), 'V', clip('n', 1000, 400)))).toEqual(['a@0+1000', 'n@1000+400', 'b@1400+1000', 'c@2400+1000']);
  });
  it('insert into empty space moves nothing', () => {
    expect(lane(insertClipAt(make([clip('a', 5000, 1000)]), 'V', clip('n', 0, 400)))).toEqual(['n@0+400', 'a@5000+1000']);
  });
  it('overwrite trims both neighbours and keeps the length', () => {
    const d = ok(overwriteClip(three(), 'V', clip('n', 500, 1000)));
    expect(lane(d)).toEqual(['a@0+500', 'n@500+1000', 'b@1500+500', 'c@2000+1000']);
    expect((findClip(d, 'b')!.clip as MediaClip).inMs).toBe(500);
  });
  it('clears the middle out of one clip', () => {
    expect(lane(ok(clearRange(make([clip('a', 0, 3000)]), 'V', 1000, 2000)))).toEqual(['a@0+1000', '*@2000+1000']);
  });
  it('reorders a sequence without gaps', () => {
    expect(lane(ok(reorderClip(three(), 'a', 2900)))).toEqual(['b@0+1000', 'c@1000+1000', 'a@2000+1000']);
    expect(lane(reorderClip(three(), 'c', 100))).toEqual(['c@0+1000', 'a@1000+1000', 'b@2000+1000']);
    const d = three();
    expect(reorderClip(d, 'b', 1200)).toBe(d);
  });
  it('closes gaps', () => expect(lane(closeGaps(make([clip('a', 500, 1000), clip('b', 4000, 1000)]), 'V'))).toEqual(['a@0+1000', 'b@1000+1000']));
});

describe('clip tools', () => {
  it('freezes the frame under the playhead and carries on after it', () => {
    const d = ok(freezeAt(make([clip('a', 0, 4000, { inMs: 1000, speed: 2 })]), 'a', 1000, 500, 'f'));
    expect(lane(d)).toEqual(['a@0+1000', 'f@1000+500', '*@1500+3000']);
    expect(findClip(d, 'f')!.clip).toMatchObject({ freeze: true, inMs: 3000 });
  });
  it('detaches sound in sync and silences the picture', () => {
    const d = ok(detachAudio(make([clip('a', 700, 2000, { inMs: 300, volume: 0.6 })]), 'a', 's'));
    expect(findClip(d, 's')!.clip).toMatchObject({ type: 'audio', startMs: 700, durationMs: 2000, inMs: 300, volume: 0.6 });
    expect((findClip(d, 'a')!.clip as MediaClip).volume).toBe(0);
  });
  it('replaces the file, keeping place and look, and shortens to fit', () => {
    const d = ok(replaceMedia(make([clip('a', 500, 3000, { effects: { preset: 'cinema' } })]), 'a', 'short'));
    expect(findClip(d, 'a')!.clip).toMatchObject({ startMs: 500, durationMs: 1000, assetId: 'short', effects: { preset: 'cinema' } });
  });
  it('cuts silences out of a clip and closes up', () => {
    const d = ok(cutSourceRanges(make([clip('a', 1000, 6000, { inMs: 2000 }), clip('b', 7000, 1000)]), 'a', [{ fromMs: 3000, toMs: 4000 }, { fromMs: 6000, toMs: 6500 }, { fromMs: 0, toMs: 1500 }]));
    expect(lane(d)).toEqual(['a@1000+1000', '*@2000+2000', '*@4000+1500', 'b@5500+1000']);
    expect(d.tracks[0].clips.map((c) => (c as MediaClip).inMs)).toEqual([2000, 4000, 6500, 0]);
  });
  it('splits at source times', () => expect(lane(splitAtSource(make([clip('a', 0, 3000, { inMs: 1000 })]), 'a', [2000, 3000]))).toEqual(['a@0+1000', '*@1000+1000', '*@2000+1000']));
  it('changes speed and brings the rest along', () => {
    expect(lane(ok(speedAndFollow(three(), 'a', 2)))).toEqual(['a@0+500', 'b@500+1000', 'c@1500+1000']);
    expect(lane(ok(speedAndFollow(three(), 'a', 0.5)))).toEqual(['a@0+2000', 'b@2000+1000', 'c@3000+1000']);
  });
  it('trims and splits a reversed clip from the right end of its footage', () => {
    const d = make([clip('a', 0, 4000, { inMs: 1000, reverse: true })]);
    /* It plays source 5000 down to 1000. Losing the last second loses source 1000..2000. */
    expect((findClip(trimClip(d, 'a', 'end', 3000), 'a')!.clip as MediaClip).inMs).toBe(2000);
    expect((findClip(trimClip(d, 'a', 'start', 1000), 'a')!.clip as MediaClip).inMs).toBe(1000);
    const s = splitClip(d, 'a', 1000, 'b');
    expect([(findClip(s, 'a')!.clip as MediaClip).inMs, (findClip(s, 'b')!.clip as MediaClip).inMs]).toEqual([4000, 1000]);
  });
});

describe('transitions, tracks, project', () => {
  it('joins only clips that touch', () => {
    const d = make([clip('a', 0, 1000), clip('b', 1000, 1000), clip('c', 3000, 1000)]);
    expect(joinClips(d, 'c', 'dissolve')).toBe(d);
    const j = ok(joinAll(d, 'V', 'dissolve', 500));
    expect(findClip(j, 'b')!.clip.transitionIn).toEqual({ type: 'dissolve', ms: 500, over: true });
    expect(findClip(j, 'a')!.clip.transitionIn).toBeUndefined();
  });
  it('keeps pictures above sound when tracks move', () => {
    const d = three();
    expect(moveTrack(d, 'V', 9).tracks.map((t) => t.id)).toEqual(['T', 'V', 'A']);
    expect(moveTrack(d, 'A', 0)).toBe(d);
  });
  it('never deletes the last track', () => { const d = { ...three(), tracks: [three().tracks[0]] }; expect(deleteTrack(d, 'V')).toBe(d); });
  it('places over a taken moment on a new track, on top', () => {
    const d = ok(placeClips(three(), [clip('logo', 0, 3000, { assetId: 'pic' })], { kind: 'overlay' }));
    expect(d.tracks.map((t) => t.kind)).toEqual(['video', 'overlay', 'text', 'audio']);
    expect(lane(placeClips(three(), [clip('n', 500, 1000)], { after: true }))[3]).toBe('n@3000+1000');
  });
  it('trims the whole project', () => { const d = ok(trimProject(make([clip('a', 0, 3000)], [words('t', 2800, 1000)]), 2000)); expect(videoDurationMs(d)).toBe(2000); expect(clipEndMs(findClip(d, 'a')!.clip)).toBe(2000); });
  it('keeps words readable when a tall video goes wide', () => {
    const d = reframe(make([], [words('t', 0, 1000)]), 1920, 1080);
    expect((findClip(d, 't')!.clip as TextClip).style.size * 1920).toBeCloseTo(0.08 * 1080, 3);
  });
});
