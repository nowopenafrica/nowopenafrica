import { describe, expect, it } from 'vitest';
import { blankTrack, blankVideoDocument, readVideoDocument, stampSchema, videoDurationMs, type AudioClip, type MediaClip, type TextClip, type VideoDocument } from './videoDocument';
import { audioSpans, clipGainAt, duckAt, stretch } from './videoAudio';
import { applyMotion, currentValue, editValues, MOTION_PRESETS, moveKey, removeKey, setKey } from './videoKeyframes';
import { captionClips, parseSubtitles, timeScript, toSrt } from './videoCaptions';
import { findScenes, findSilences } from './videoAnalysis';
import { planEdit, runPlan, splitRequest, ASSISTANT_EXAMPLES, type AssistantContext } from './videoAssistant';
import { buildQuickEdit, QUICK_PURPOSES, QUICK_STYLES, shareTime, type QuickAnswers, type QuickStyle } from './videoQuickEdit';
import { TITLE_PRESETS, titleClips } from './videoTitles';
import { findClip } from './videoEdit';
import { placeClips } from './videoArrange';
import { addLocalFile, keepVersion, listVersions, localPathsIn, markUploaded, recoveryPlan, withUploads } from './videoLocalStore';

const T = { x: 0, y: 0, w: 1, h: 1, rotation: 0, opacity: 1 };
const clip = (id: string, startMs: number, durationMs: number, over: Partial<MediaClip> = {}): MediaClip => ({ id, type: 'media', assetId: 'v', startMs, durationMs, inMs: 0, transform: T, volume: 1, ...over });
const sound = (id: string, startMs: number, durationMs: number, over: Partial<AudioClip> = {}): AudioClip => ({ id, type: 'audio', assetId: 's', startMs, durationMs, inMs: 0, volume: 1, fadeInMs: 0, fadeOutMs: 0, ...over });
const base = (): VideoDocument => ({
  ...blankVideoDocument(), assets: { v: { kind: 'video', path: 'u/v.mp4', durationMs: 60_000 }, s: { kind: 'audio', path: 'u/s.mp3', durationMs: 60_000 }, pic: { kind: 'image', path: 'u/p.png', width: 800, height: 600 } },
  tracks: [{ ...blankTrack('video', 'V', 'V'), clips: [clip('a', 0, 4000), clip('b', 4000, 4000)] }, { ...blankTrack('text', 'T', 'T'), clips: [] },
    { ...blankTrack('audio', 'M', 'M'), role: 'music', clips: [sound('m', 0, 8000)] }, { ...blankTrack('audio', 'Vo', 'Vo'), role: 'voice', clips: [sound('vo', 3000, 2000)] }],
});
const ok = (d: VideoDocument) => { const r = readVideoDocument(JSON.parse(JSON.stringify(stampSchema(d)))); if (!r.ok) throw new Error(r.reason); return d; };
const track = (d: VideoDocument, id: string) => d.tracks.find((t) => t.id === id)!;
const gain = (d: VideoDocument, id: string, ms: number) => { const r = findClip(d, id)!; return clipGainAt(d, r.track, r.clip, ms); };

describe('sound levels', () => {
  it('dips music under a voice and brings it back', () => {
    const d = base(); track(d, 'M').duck = 0.8;
    expect(duckAt(d, track(d, 'M'), 1000)).toBe(1);
    expect(duckAt(d, track(d, 'M'), 4000)).toBeCloseTo(0.2);
    expect(duckAt(d, track(d, 'M'), 2875)).toBeCloseTo(0.6);
    expect(duckAt(d, track(d, 'M'), 6000)).toBe(1);
    expect(duckAt(d, track(d, 'Vo'), 4000)).toBe(1);
  });
  it('solo silences every other track; mute wins over solo', () => {
    const d = base(); track(d, 'Vo').solo = true;
    expect([gain(d, 'm', 4000), gain(d, 'a', 1000), gain(d, 'vo', 4000)]).toEqual([0, 0, 1]);
    track(d, 'Vo').muted = true;
    expect(gain(d, 'vo', 4000)).toBe(0);
  });
  it('crosses two clips over at constant power', () => {
    const d = base(); (track(d, 'V').clips[1] as MediaClip).transitionIn = { type: 'dissolve', ms: 1000, over: true };
    const [out, into] = [gain(d, 'a', 4500), gain(d, 'b', 4500)];
    expect(out ** 2 + into ** 2).toBeCloseTo(1);
    expect(gain(d, 'a', 5001)).toBe(0);
    expect(audioSpans(d).find((s) => s.clip.id === 'a')!.endMs).toBe(5000);
  });
  it('multiplies volume keyframes, fades and track level', () => {
    const d = base(); track(d, 'M').volume = 0.5;
    Object.assign(track(d, 'M').clips[0], { fadeInMs: 1000, keyframes: [{ prop: 'volume', tMs: 0, value: 1, ease: 'linear' }, { prop: 'volume', tMs: 1000, value: 0, ease: 'linear' }] });
    expect(gain(d, 'm', 500)).toBeCloseTo(0.5 * 0.5 * 0.5);
  });
  it('changes speed without changing pitch', () => {
    const rate = 16_000; const x = Float32Array.from({ length: rate }, (_, i) => Math.sin((2 * Math.PI * 200 * i) / rate));
    for (const speed of [0.5, 1.5, 2]) {
      const [y] = stretch([x], speed, rate);
      expect(y.length).toBe(Math.round(rate / speed));
      let ups = 0; const mid = y.subarray(2000, y.length - 2000);
      for (let i = 1; i < mid.length; i++) if (mid[i - 1] < 0 && mid[i] >= 0) ups++;
      expect(ups / (mid.length / rate)).toBeGreaterThan(190); expect(ups / (mid.length / rate)).toBeLessThan(210);
    }
  });
});

describe('keyframes and motion', () => {
  it('sets, moves and removes', () => {
    let d = setKey(setKey(base(), 'a', 'opacity', 0, 0), 'a', 'opacity', 1000, 1, 'linear');
    expect(currentValue(findClip(d, 'a')!.clip, 'opacity', 500)).toBeCloseTo(0.5);
    d = moveKey(d, 'a', 'opacity', 1000, 2000);
    expect(currentValue(findClip(d, 'a')!.clip, 'opacity', 1000)).toBeCloseTo(0.5);
    expect(moveKey(d, 'a', 'opacity', 2000, 0)).toBe(d);
    expect(findClip(removeKey(removeKey(d, 'a', 'opacity', 0), 'a', 'opacity', 2000), 'a')!.clip.keyframes).toBeUndefined();
  });
  it('an edit writes a keyframe only on a property that is animated', () => {
    const d = editValues(setKey(base(), 'a', 'x', 0, 0), 'a', { x: 0.5, y: 0.2 }, 1000);
    const c = findClip(d, 'a')!.clip as MediaClip;
    expect(c.keyframes).toHaveLength(2); expect(c.transform.x).toBe(0); expect(c.transform.y).toBe(0.2);
  });
  it.each(MOTION_PRESETS.map((p) => [p.key]))('%s leaves the clip where it was and stays legal', (key) => {
    const d = ok(applyMotion(base(), 'a', key)); const p = MOTION_PRESETS.find((m) => m.key === key)!; const c = findClip(d, 'a')!.clip;
    expect(c.keyframes!.length).toBeGreaterThan(0);
    if (p.when !== 'whole') for (const prop of ['x', 'y', 'w', 'h', 'opacity', 'rotation'] as const) expect(currentValue(c, prop, 2000)).toBeCloseTo(T[prop], 5);
  });
  it('an entrance and an exit live together', () => {
    const c = findClip(applyMotion(applyMotion(base(), 'a', 'fade-in'), 'a', 'fade-out'), 'a')!.clip;
    expect([0, 2000, 3999].map((t) => Math.round(currentValue(c, 'opacity', t) * 100) / 100)).toEqual([0, 1, 0]);
  });
});

describe('captions', () => {
  it('reads SRT and VTT and writes SRT back', () => {
    const srt = '1\r\n00:00:01,000 --> 00:00:02,500\r\n<i>Hello</i> there\r\n\r\nbroken\r\n\r\n2\r\n00:00:03,000 --> 00:00:04,000\r\nBye';
    const cues = parseSubtitles(srt);
    expect(cues).toEqual([{ startMs: 1000, endMs: 2500, text: 'Hello there' }, { startMs: 3000, endMs: 4000, text: 'Bye' }]);
    expect(parseSubtitles(toSrt(cues))).toEqual(cues);
    expect(parseSubtitles('WEBVTT\n\n01:02.500 --> 01:03.000 align:start\nHi')[0]).toMatchObject({ startMs: 62_500 });
  });
  it('times a script to fill its stretch exactly, in order', () => {
    const cues = timeScript('We open at eight. Come early, bring a friend, and enjoy the music all night long with us.', 1000, 9000, 5);
    expect(cues[0].startMs).toBe(1000); expect(cues[cues.length - 1].endMs).toBe(9000);
    cues.forEach((c, i) => { expect(c.text.split(' ').length).toBeLessThanOrEqual(5); if (i) expect(c.startMs).toBe(cues[i - 1].endMs); });
    ok(placeClips(base(), captionClips(cues), { kind: 'caption' }));
  });
  it('trims cues that overlap', () => { const c = captionClips([{ startMs: 0, endMs: 3000, text: 'a' }, { startMs: 1000, endMs: 2000, text: 'b' }]); expect(c.map((x) => [x.startMs, x.durationMs])).toEqual([[0, 1000], [1000, 1000]]); });
});

describe('listening and looking', () => {
  const rate = 8000;
  const speech = (parts: [number, number][]) => Float32Array.from(parts.flatMap(([ms, amp]) => Array.from({ length: (ms * rate) / 1000 }, (_, i) => amp * Math.sin(i * 0.5) + 0.002 * Math.sin(i * 1.7))));
  it('finds a pause and leaves air around the words', () => expect(findSilences(speech([[1000, 0.5], [1500, 0], [1000, 0.5]]), rate)).toEqual([{ fromMs: 1120, toMs: 2380 }]));
  it('finds none in steady music or short breaths', () => { expect(findSilences(speech([[3000, 0.4]]), rate)).toEqual([]); expect(findSilences(speech([[1000, 0.5], [300, 0], [1000, 0.5]]), rate)).toEqual([]); });
  it('finds cuts, not movement', () => {
    const at = (i: number) => (i < 10 ? 20 + i * 2 : i < 20 ? 200 - i : 90);
    expect(findScenes(Array.from({ length: 30 }, (_, i) => ({ ms: i * 250, px: Array(64).fill(at(i)) })))).toEqual([2500, 5000]);
  });
});

describe('assistant', () => {
  const ctx = (selected: string[] = []): AssistantContext => ({ selected, playheadMs: 1000, silences: async () => [{ fromMs: 1000, toMs: 2000 }], scenes: async () => [2000] });
  const say = async (text: string, d = base(), sel: string[] = []) => { const p = planEdit(text, d, ctx(sel)); if (!p.ok) throw new Error(p.say); const r = await runPlan(p.steps, d, ctx(sel)); ok(r.doc); return { ...r, plan: p.steps }; };
  it.each(ASSISTANT_EXAMPLES.map((e) => [e]))('example “%s” makes a real edit', async (e) => {
    const d = placeClips(base(), titleClips(TITLE_PRESETS[0], 0, base()));
    const r = await say(e.replace('15 seconds', '5 seconds'), e === 'Make it vertical' ? { ...d, width: 1920, height: 1080 } : d, /Speed/.test(e) ? ['a'] : []);
    expect(r.done.length).toBeGreaterThan(0); expect(r.idle).toEqual([]);
  });
  it('does several things in one go', async () => {
    const r = await say('Make it square, add dissolve transitions and make it cinematic');
    expect([r.doc.width, r.doc.height]).toEqual([1080, 1080]); expect(r.done).toHaveLength(3);
  });
  it('asks first before removing footage, and not otherwise', () => {
    const d = base(); const risky = (t: string, s: string[] = []) => { const p = planEdit(t, d, ctx(s)); return p.ok && p.steps.some((x) => x.destructive); };
    expect([risky('remove the silences'), risky('trim to 5 seconds'), risky('delete this', ['a']), risky('make it brighter')]).toEqual([true, true, true, false]);
  });
  it('says so when it does not understand, and does nothing', () => { expect(planEdit('book me a flight', base(), ctx()).ok).toBe(false); expect(planEdit('add dissolves and then sing', base(), ctx()).ok).toBe(false); });
  it('keeps quoted words whole', () => expect(splitRequest('add title "Rice, beans and stew" and make it warm')).toEqual(['add title "Rice, beans and stew"', 'make it warm']));
  it('works on the selection when there is one', async () => { const r = await say('make it black and white', base(), ['b']); expect((findClip(r.doc, 'a')!.clip as MediaClip).effects).toBeUndefined(); expect((findClip(r.doc, 'b')!.clip as MediaClip).effects?.grayscale).toBe(100); });
});

describe('Quick Edit', () => {
  const vid = (id: string, s: number) => ({ assetId: id, asset: { kind: 'video' as const, path: `u/${id}.mp4`, durationMs: s * 1000, width: 1080, height: 1920 } });
  const pic = (id: string) => ({ assetId: id, asset: { kind: 'image' as const, path: `u/${id}.png`, width: 1600, height: 900 } });
  const ans = (o: Partial<QuickAnswers> = {}): QuickAnswers => ({ purpose: 'ad', style: 'clean', width: 1080, height: 1920, seconds: 30, headline: 'Fresh bread', support: 'Baked daily', cta: 'Order now', script: 'Warm bread every morning. Come and taste it.', title: 'Bread', music: true, clipSound: false, logo: pic('logo'), ...o });
  it.each(Object.keys(QUICK_STYLES).flatMap((s) => Object.entries(QUICK_PURPOSES).map(([p, v]) => [s, p, v] as const)))('%s %s is a legal project of the right length', (style, purpose, v) => {
    const d = ok(buildQuickEdit([vid('a', 6), vid('b', 20), pic('c')], ans({ style: style as QuickStyle, purpose: purpose as QuickAnswers['purpose'], width: v.w, height: v.h, seconds: v.seconds })));
    expect(videoDurationMs(d)).toBe(v.seconds * 1000);
    const t = d.tracks.flatMap((x) => x.clips).filter((c): c is TextClip => c.type === 'text').map((c) => c.text);
    expect(t).toContain('Fresh bread'); expect(t).toContain('Order now'); expect(t).toContain('Baked daily');
    /* No shape or picture may cover words shown at the same moment. */
    const pics = d.tracks.filter((x) => x.kind !== 'audio' && x.kind !== 'effect');
    pics.forEach((x, i) => x.clips.forEach((c) => { if (c.type === 'text') expect(pics.slice(i + 1).some((y) => y.clips.some((k) => k.type !== 'text' && k.startMs < c.startMs + c.durationMs && k.startMs + k.durationMs > c.startMs)), `${c.text} is covered`).toBe(false); }));
  });
  it('never plays footage past its own end', () => { for (const { m, ms, inMs } of shareTime([vid('a', 2), vid('b', 3)], 20_000, 2000)) expect(inMs + ms).toBeLessThanOrEqual((m.asset as { durationMs: number }).durationMs); });
  it('works with nothing but one picture', () => { expect(videoDurationMs(ok(buildQuickEdit([pic('c')], ans({ logo: undefined, headline: '', cta: '', script: '', music: false }))))).toBe(30_000); });
});

describe('titles and local files', () => {
  it.each(TITLE_PRESETS.map((p) => [p.key, p] as const))('%s fits both a phone and a wide frame', (_k, p) => {
    for (const f of [{ width: 1080, height: 1920 }, { width: 1920, height: 1080 }]) {
      const c = titleClips(p, 0, f); const d = { ...base(), ...f };
      ok(placeClips(placeClips(d, c.filter((x) => x.type === 'shape')), c.filter((x) => x.type === 'text')));
      for (const x of c) { const t = (x as TextClip).transform; expect(t.x).toBeGreaterThanOrEqual(0); expect(t.x + t.w).toBeLessThanOrEqual(1.001); }
    }
  });
  it('swaps a local file for its upload only once there is one', async () => {
    if (!URL.createObjectURL) URL.createObjectURL = () => 'blob:x';
    const p = await addLocalFile(new Blob(['x']), 'png'); const d = base(); d.assets.pic.path = p;
    expect(localPathsIn(d)).toEqual([p]); expect(withUploads(d)).toBe(d);
    await markUploaded(p, 'u/real.png'); expect(withUploads(d).assets.pic.path).toBe('u/real.png');
  });
  it('keeps versions newest first and skips a repeat', async () => {
    const d = base(); await keepVersion('p', d, 'one', 1); expect(await keepVersion('p', d, 'same', 2)).toBe(false); await keepVersion('p', { ...d, title: 'x' }, 'two', 3);
    expect((await listVersions('p')).map((v) => v.label)).toEqual(['two', 'one']);
  });
  it('does not offer edits made on an older save', () => {
    const d = base(); const r = { id: 'p', doc: { ...d, title: 'new' }, at: 1, base: 3 };
    /* The database hands objects back with their keys in another order. */
    const stored = Object.fromEntries(Object.entries(d).reverse()) as unknown as typeof d;
    expect([recoveryPlan(r, 3, d), recoveryPlan(r, 4, d), recoveryPlan({ ...r, doc: d }, 3, stored), recoveryPlan({ ...r, doc: d }, 4, stored), recoveryPlan(undefined, 3, d)])
      .toEqual(['offer', 'keep', 'none', 'none', 'none']);
  });
});
