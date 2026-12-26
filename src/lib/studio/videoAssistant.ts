/**
 * The editing assistant: plain sentences to real edits.
 *
 * It works by rules, in the browser, with nothing sent anywhere and nothing
 * charged. A plan is a list of steps with plain names; each step is an
 * ordinary edit on the document, so the result is as editable as anything
 * made by hand and one Undo takes the whole request back. Anything that
 * removes footage is marked, and the panel asks before running it.
 *
 * It says so when it does not understand. It never claims an edit it did not make.
 */

import { cutSourceRanges, deleteMany, detachAudio, duplicateMany, expandGroups, freezeAt, joinAll, joinClips, patchTrack, placeClips, reframe, speedAndFollow, splitAtSource, trimProject } from './videoArrange';
import { findClip, splitClip, updateClip } from './videoEdit';
import { applyMotion } from './videoKeyframes';
import { captionClips, timeScript } from './videoCaptions';
import { FILTER_PRESETS, TRANSITION_LABELS } from './videoEffects';
import { SOUNDS, type LibrarySound } from './soundLibrary';
import { TITLE_PRESETS, titleClips } from './videoTitles';
import { clipEndMs, videoDurationMs, videoId, type AudioClip, type Clip, type ClipEffects, type MediaClip, type TextClip, type TransitionType, type VideoDocument } from './videoDocument';
import type { Range } from './videoAnalysis';

export interface AssistantContext {
  selected: string[];
  playheadMs: number;
  silences: (doc: VideoDocument, clip: MediaClip | AudioClip) => Promise<Range[]>;
  scenes: (doc: VideoDocument, clip: MediaClip) => Promise<number[]>;
}
export interface AssistantStep { label: string; destructive?: boolean; run: (doc: VideoDocument, ctx: AssistantContext) => VideoDocument | Promise<VideoDocument> }
export type AssistantPlan = { ok: true; steps: AssistantStep[] } | { ok: false; say: string };

export const ASSISTANT_EXAMPLES = [
  'Make it vertical', 'Add dissolve transitions', 'Make it cinematic', 'Add upbeat music', 'Lower the music when someone speaks', 'Remove the silences',
  'Split at scene changes', 'Trim to 15 seconds', 'Speed up 1.5x', 'Zoom in slowly', 'Add title "Grand opening"', 'Make the text bigger', 'Fade out the music', 'Add a whoosh on every cut',
];

const FRAMES: [RegExp, number, number, string][] = [
  [/\b(vertical|9\s*[:x]\s*16|reels?|tik\s*tok|shorts?|stor(y|ies))\b/, 1080, 1920, 'vertical 9:16'],
  [/\b(square|1\s*[:x]\s*1)\b/, 1080, 1080, 'square 1:1'],
  [/\b(4\s*[:x]\s*5|portrait|feed)\b/, 1080, 1350, 'portrait 4:5'],
  [/\b(landscape|horizontal|wide\s*screen|16\s*[:x]\s*9|youtube)\b/, 1920, 1080, 'landscape 16:9'],
];
const TRANSITIONS: [RegExp, TransitionType][] = [
  [/dissolve|cross\s*fade/, 'dissolve'], [/push/, 'push-left'], [/whip/, 'whip'], [/glitch/, 'glitch'], [/light\s*leak/, 'light-leak'], [/zoom/, 'zoom-through'], [/blur/, 'blur'], [/slide/, 'push-left'], [/flash/, 'flash'], [/wipe/, 'wipe-left'], [/black/, 'dip-black'], [/distort/, 'distort'], [/spin/, 'spin'],
];
const LOOKS: [RegExp, string][] = [
  [/cinema(tic)?|film\s*look|movie/, 'cinema'], [/premium|luxur/, 'premium'], [/product|clean/, 'product'], [/sunset|golden/, 'sunset'], [/harmattan|dusty/, 'harmattan'], [/neon|night\s*club/, 'neon'], [/vhs|retro|vintage/, 'vhs'],
];
const COLOURS: Record<string, string> = { red: '#dc2626', green: '#16a34a', blue: '#2563eb', yellow: '#facc15', orange: '#f97316', white: '#ffffff', black: '#111111', gold: '#d4a017', pink: '#ec4899', purple: '#7e22ce' };
const MOODS: [RegExp, LibrarySound['category']][] = [
  [/afro|african|groove|dance/, 'afrobeat'], [/upbeat|energ|fast|happy|fun/, 'energetic'], [/dramatic|serious|tense/, 'dramatic'], [/inspir|hope|warm|emotional/, 'inspirational'], [/cinema|epic/, 'cinematic'], [/corporate|business|calm|soft/, 'corporate'],
];

const each = (doc: VideoDocument, ok: (c: Clip) => boolean, fn: (d: VideoDocument, c: Clip) => VideoDocument) =>
  doc.tracks.filter((t) => !t.locked).flatMap((t) => t.clips.filter(ok)).reduce(fn, doc);
const isPicture = (c: Clip): c is MediaClip => c.type === 'media';
const main = (d: VideoDocument) => d.tracks.find((t) => t.kind === 'video' && t.clips.length > 0);
const musicTracks = (d: VideoDocument) => d.tracks.filter((t) => t.kind === 'audio' && t.role !== 'voice' && t.role !== 'sfx' && t.clips.length > 0);
const quoted = (s: string) => /["“‘']([^"”’']{1,200})["”’']/.exec(s)?.[1];

/** One instruction. Exported for the tests; the panel calls planEdit. */
function understand(raw: string, doc: VideoDocument, ctx: AssistantContext): AssistantStep[] | string {
  const s = raw.toLowerCase();
  const words = quoted(raw);
  const bare = words ? s.replace(words.toLowerCase(), '') : s;
  const has = (r: RegExp) => r.test(bare);
  const num = (r: RegExp) => { const m = r.exec(bare); return m ? parseFloat(m[1]) : NaN; };
  const sel = expandGroups(doc, ctx.selected);
  const picked = sel.map((id) => findClip(doc, id)?.clip).filter((c): c is Clip => !!c);
  /* What a step applies to: the selection when it fits, else everything of that kind. */
  const scope = <T extends Clip>(ok: (c: Clip) => c is T, plural: string) => {
    const own = picked.filter(ok).map((c) => c.id);
    return own.length ? { ids: new Set(own), of: own.length === 1 ? 'the selected clip' : `${own.length} selected clips` } : { ids: null as Set<string> | null, of: plural };
  };
  const inScope = (g: { ids: Set<string> | null }, ok: (c: Clip) => boolean) => (c: Clip) => ok(c) && (!g.ids || g.ids.has(c.id));

  // sound
  if (has(/silen(ce|t)|pauses?\b|dead air/) && has(/remove|cut|delete|trim|take out|get rid/)) {
    const clips = picked.filter((c): c is MediaClip | AudioClip => c.type === 'audio' || (c.type === 'media' && doc.assets[c.assetId]?.kind === 'video'));
    const voice = doc.tracks.filter((t) => t.role === 'voice').flatMap((t) => t.clips);
    const from = clips.length ? clips : (voice.length ? voice : main(doc)?.clips ?? []);
    const ids = from.filter((c): c is MediaClip | AudioClip => c.type === 'audio' || (c.type === 'media' && doc.assets[c.assetId]?.kind === 'video')).map((c) => c.id);
    if (!ids.length) return 'There is no clip with sound to look for silences in. Add one, or select it first.';
    return [{ label: `Find and cut silences in ${ids.length === 1 ? 'one clip' : `${ids.length} clips`}`, destructive: true, run: async (d, c) => {
      let next = d;
      for (const id of ids) { const clip = findClip(next, id)?.clip; if (clip && (clip.type === 'media' || clip.type === 'audio')) next = cutSourceRanges(next, id, await c.silences(next, clip)); }
      return next;
    } }];
  }
  if (has(/music|sound\s*track|song|beat/) && has(/lower|duck|quiet|dip/) && has(/speak|speech|voice|talk|say/)) {
    if (!musicTracks(doc).length) return 'There is no music on the timeline yet. Add some first.';
    if (!doc.tracks.some((t) => t.role === 'voice' && t.clips.length)) return 'Tell me which track is the voice: open that audio track’s settings on the timeline and choose Voice. Then ask again.';
    return [{ label: 'Lower the music while the voice speaks', run: (d) => musicTracks(d).reduce((x, t) => patchTrack(x, t.id, { duck: 0.75, role: t.role ?? 'music' }), d) }];
  }
  if (has(/\badd\b|\bput\b|\buse\b/) && has(/music|sound\s*track|song|beat/) && !has(/every cut|each cut/)) {
    const mood = MOODS.find(([r]) => r.test(bare))?.[1] ?? 'corporate';
    const sound = SOUNDS.find((x) => x.kind === 'music' && x.category === mood)!;
    const total = videoDurationMs(doc);
    if (!total) return 'Add a picture or a clip first, so the music knows how long to play.';
    return [{ label: `Add “${sound.name}” under the whole video`, run: (d) => addSound(d, sound, 0, videoDurationMs(d), 0.5, 'music') }];
  }
  if (has(/whoosh|sound effects?|sfx|\bpop\b/) && has(/cut|transition|every|each/)) {
    const t = main(doc);
    const cuts = t ? t.clips.slice(1).filter((c) => t.clips.some((p) => clipEndMs(p) === c.startMs)).map((c) => c.startMs) : [];
    if (!cuts.length) return 'There are no cuts between clips yet, so there is nowhere to put the sounds.';
    const sound = SOUNDS.find((x) => x.id === (has(/\bpop\b/) ? 'sfx:ui-pop' : 'sfx:whoosh-fast'))!;
    return [{ label: `Add “${sound.name}” at ${cuts.length} cut${cuts.length === 1 ? '' : 's'}`, run: (d) => cuts.reduce((x, at) => addSound(x, sound, Math.max(0, at - Math.round(sound.seconds * 500)), Infinity, 0.7, 'sfx'), d) }];
  }
  if (has(/\bmute\b|no sound|turn off the sound/)) {
    const g = scope(isPicture, 'every video clip');
    return [{ label: `Mute ${g.of}`, run: (d) => each(d, inScope(g, isPicture), (x, c) => updateClip(x, c.id, { volume: 0 } as never)) }];
  }
  if (has(/detach|separate|extract/) && has(/audio|sound/)) {
    const ids = picked.filter(isPicture).map((c) => c.id);
    if (!ids.length) return 'Select the video clip whose sound you want on its own track.';
    return [{ label: 'Move the clip’s sound to its own track', run: (d) => ids.reduce((x, id) => detachAudio(x, id), d) }];
  }
  if (has(/fade/) && has(/music|sound|audio/)) {
    const isAudio = (c: Clip): c is AudioClip => c.type === 'audio';
    const g = scope(isAudio, 'the music');
    const [i, o] = [has(/\bin\b/), has(/\bout\b/) || !has(/\bin\b/)];
    if (!doc.tracks.some((t) => t.clips.some(isAudio))) return 'There is no sound on the timeline to fade.';
    const long = (c: Clip) => isAudio(c) && (g.ids ? g.ids.has(c.id) : c.durationMs > 4000);
    return [{ label: `Fade ${g.of} ${i && o ? 'in and out' : i ? 'in' : 'out'}`, run: (d) => each(d, long, (x, c) => updateClip(x, c.id, { ...(i ? { fadeInMs: Math.min(1500, c.durationMs / 2 | 0) } : {}), ...(o ? { fadeOutMs: Math.min(2000, c.durationMs / 2 | 0) } : {}) } as never)) }];
  }
  if (has(/volume|louder|quieter/)) {
    const pct = num(/(\d+(?:\.\d+)?)\s*(?:%|percent)/);
    const loud = (c: Clip): c is AudioClip | MediaClip => c.type === 'audio' || (c.type === 'media' && doc.assets[c.assetId]?.kind === 'video');
    const g = has(/music/) ? { ids: new Set(musicTracks(doc).flatMap((t) => t.clips.map((c) => c.id))), of: 'the music' } : scope(loud, 'every sound');
    const to = (v: number) => Math.min(2, Math.max(0, Number.isFinite(pct) ? pct / 100 : has(/louder|up|raise|increase/) ? v * 1.4 : v * 0.6));
    return [{ label: Number.isFinite(pct) ? `Set ${g.of} to ${pct}%` : `Make ${g.of} ${has(/louder|up|raise|increase/) ? 'louder' : 'quieter'}`, run: (d) => each(d, inScope(g, loud), (x, c) => updateClip(x, c.id, { volume: Math.round(to((c as AudioClip).volume ?? 1) * 100) / 100 } as never)) }];
  }

  // words
  if (has(/caption|subtitle/) && has(/add|make|create|generate|write/)) {
    if (!words) return 'To caption what is said in the video, open Captions on the left and press Make captions from speech. To use your own words, write: add captions "your script here".';
    const total = videoDurationMs(doc);
    if (!total) return 'Add a clip first, so the captions have something to sit on.';
    return [{ label: 'Add timed captions from your words', run: (d) => placeClips(d, captionClips(timeScript(words, 0, videoDurationMs(d)), 'pop', d), { kind: 'caption', trackName: 'Captions' }) }];
  }
  const isText = (c: Clip): c is TextClip => c.type === 'text';
  if (words && has(/change|replace|set|edit|update|rename/) && has(/title|text|headline|words?|heading/)) {
    const t = picked.find(isText) ?? doc.tracks.filter((x) => x.kind !== 'caption').flatMap((x) => x.clips).filter(isText).sort((a, b) => b.style.size - a.style.size)[0];
    if (!t) return 'There are no words on the timeline to change yet.';
    return [{ label: `Change “${t.text.split('\n')[0].slice(0, 30)}” to “${words.slice(0, 40)}”`, run: (d) => updateClip(d, t.id, { text: words, words: undefined } as never) }];
  }
  if (words && has(/add|put|write|insert|show/)) {
    const p = TITLE_PRESETS.find((x) => x.key === (has(/button|call to action|cta/) ? 'button' : has(/lower third|name/) ? 'name-bar' : has(/cinema/) ? 'wide-title' : 'clean-head'))!;
    return [{ label: `Add “${words.slice(0, 40)}” at the playhead`, run: (d, c) => {
      const clips = titleClips({ ...p, lines: [{ ...p.lines[0], text: words }], plates: p.key === 'name-bar' ? undefined : p.plates }, Math.round(c.playheadMs), d);
      return placeClips(placeClips(d, clips.filter((x) => x.type === 'shape')), clips.filter(isText));
    } }];
  }
  if (has(/text|title|headline|words|caption|font/) && has(/big|small|large|colou?r|top|bottom|middle|cent(re|er)|red|green|blue|yellow|white|black|gold|orange|pink|purple/)) {
    const all = doc.tracks.flatMap((t) => t.clips).filter(isText);
    if (!all.length) return 'There are no words on the timeline yet.';
    const g = has(/caption/) ? { ids: new Set(doc.tracks.filter((t) => t.kind === 'caption').flatMap((t) => t.clips.map((c) => c.id))), of: 'the captions' } : scope(isText, 'all the words');
    const colour = Object.keys(COLOURS).find((k) => new RegExp(`\\b${k}\\b`).test(bare));
    const size = has(/bigger|larger|increase|big\b|large\b/) ? 1.25 : has(/smaller|reduce|small\b/) ? 0.8 : 1;
    const y = has(/\btop\b/) ? 0.08 : has(/bottom/) ? 0.74 : has(/middle|cent(re|er)/) ? -1 : null;
    const does = [size > 1 ? 'bigger' : size < 1 ? 'smaller' : '', colour ?? '', y !== null ? `move to the ${y === -1 ? 'middle' : y < 0.5 ? 'top' : 'bottom'}` : ''].filter(Boolean);
    if (!does.length) return 'Say which colour, size or position you want for the words.';
    return [{ label: `Make ${g.of}: ${does.join(', ')}`, run: (d) => each(d, inScope(g, isText), (x, c) => {
      const t = c as TextClip;
      const w = Math.min(0.96, t.transform.w * Math.max(1, size));
      return updateClip(x, c.id, {
        style: { ...t.style, size: t.style.size * size, ...(colour ? { color: COLOURS[colour], gradient: undefined } : {}) },
        transform: { ...t.transform, w, x: t.transform.x - (w - t.transform.w) / 2, ...(y === null ? {} : { y: y === -1 ? 0.5 - t.transform.h / 2 : y }) },
      } as never);
    }) }];
  }

  // cutting
  if (has(/scenes?/) && has(/split|cut|detect|find|separate/)) {
    const c = picked.find((x) => isPicture(x) && doc.assets[x.assetId]?.kind === 'video') ?? main(doc)?.clips.find((x) => isPicture(x) && doc.assets[x.assetId]?.kind === 'video');
    if (!c) return 'Add or select a video clip first.';
    return [{ label: 'Split the clip where the scene changes', run: async (d, k) => { const m = findClip(d, c.id)?.clip; return m?.type === 'media' ? splitAtSource(d, m.id, await k.scenes(d, m)) : d; } }];
  }
  const secs = num(/(\d+(?:\.\d+)?)\s*-?\s*(?:s\b|secs?\b|seconds?\b)/);
  if (Number.isFinite(secs) && has(/trim|shorten|cut|make it|limit|reduce|within|only/) && !has(/first|last/)) {
    if (videoDurationMs(doc) <= secs * 1000) return `The video is already ${(videoDurationMs(doc) / 1000).toFixed(1)} seconds, so there is nothing to cut.`;
    return [{ label: `Cut everything after ${secs} seconds`, destructive: true, run: (d) => trimProject(d, Math.max(500, Math.round(secs * 1000))) }];
  }
  if (has(/speed|faster|slower|slow motion|slow it|slow down/)) {
    const x = num(/(\d+(?:\.\d+)?)\s*(?:x\b|×|times)/);
    const slow = has(/slow/);
    const rate = Number.isFinite(x) ? (slow && x > 1 ? 1 / x : x) : slow ? 0.5 : 1.5;
    if (rate < 0.25 || rate > 4) return 'Speed can be anything from 0.25x to 4x.';
    const ids = picked.filter((c) => c.type === 'media' || c.type === 'audio').map((c) => c.id);
    if (!ids.length) return 'Select the clip you want to speed up or slow down.';
    return [{ label: `Play ${ids.length === 1 ? 'the selected clip' : `${ids.length} clips`} at ${Math.round(rate * 100) / 100}x`, run: (d) => ids.reduce((y, id) => speedAndFollow(y, id, rate), d) }];
  }
  if (has(/\bsplit\b|cut here|cut at/)) return [{ label: 'Split at the playhead', run: (d, c) => (sel.length ? sel : d.tracks.flatMap((t) => t.clips.filter((k) => k.startMs < c.playheadMs && clipEndMs(k) > c.playheadMs).map((k) => k.id))).reduce((x, id) => splitClip(x, id, c.playheadMs), d) }];
  if (has(/freeze/)) {
    const id = picked.find(isPicture)?.id ?? main(doc)?.clips.find((c) => c.startMs <= ctx.playheadMs && clipEndMs(c) > ctx.playheadMs)?.id;
    return id ? [{ label: 'Freeze the frame at the playhead', run: (d, c) => freezeAt(d, id, c.playheadMs) }] : 'Put the playhead on a video clip first.';
  }
  if (has(/revers|backward/)) {
    const ids = picked.filter((c) => isPicture(c) && doc.assets[c.assetId]?.kind === 'video').map((c) => c.id);
    return ids.length ? [{ label: 'Play the selected clip backwards', run: (d) => ids.reduce((x, id) => updateClip(x, id, { reverse: true } as never), d) }] : 'Select the video clip you want backwards.';
  }
  if (has(/duplicate|copy/)) return sel.length ? [{ label: 'Duplicate the selection', run: (d) => duplicateMany(d, sel).doc }] : 'Select what you want to duplicate.';
  if (has(/delete|remove|get rid/)) {
    const of = has(/caption/) ? doc.tracks.filter((t) => t.kind === 'caption').flatMap((t) => t.clips) : has(/music|sound|audio/) ? doc.tracks.filter((t) => t.kind === 'audio').flatMap((t) => t.clips) : has(/text|title|words/) ? doc.tracks.flatMap((t) => t.clips).filter(isText)
      : has(/transition/) ? null : has(/effect|filter|look/) ? undefined : picked;
    if (of === null) return [{ label: 'Remove every transition', run: (d) => each(d, (c) => !!(c.transitionIn || c.transitionOut), (x, c) => updateClip(x, c.id, { transitionIn: undefined, transitionOut: undefined })) }];
    if (of === undefined) { const g = scope(isPicture, 'every clip'); return [{ label: `Take the effects off ${g.of}`, run: (d) => each(d, inScope(g, isPicture), (x, c) => updateClip(x, c.id, { effects: undefined } as never)) }]; }
    if (!of.length) return 'Select what you want to delete first.';
    const ids = of.map((c) => c.id);
    return [{ label: `Delete ${ids.length} clip${ids.length === 1 ? '' : 's'}`, destructive: true, run: (d) => deleteMany(d, ids) }];
  }

  // look and movement
  if (has(/transition|dissolve|cross\s*fade/)) {
    const type = TRANSITIONS.find(([r]) => r.test(bare))?.[1] ?? 'dissolve';
    const one = picked.length === 1 ? picked[0] : null;
    const t = main(doc);
    if (!t || t.clips.length < 2) return 'Transitions go between two clips that touch. Add another clip next to the first.';
    return [{ label: one && !has(/all|every|between/) ? `Join the selected clip with ${TRANSITION_LABELS[type]}` : `Put ${TRANSITION_LABELS[type]} between all the clips`, run: (d) => (one && !has(/all|every|between/) ? joinClips(d, one.id, type) : joinAll(d, t.id, type)) }];
  }
  if (has(/zoom|push in|pan|ken burns|move the camera|camera/)) {
    const key = has(/pan\b/) ? 'pan' : has(/out|back/) ? 'pull-out' : 'push-in';
    const g = scope(isPicture, 'every clip');
    return [{ label: `Slow camera ${key === 'pan' ? 'pan' : key === 'pull-out' ? 'pull back' : 'push in'} on ${g.of}`, run: (d) => each(d, inScope(g, isPicture), (x, c) => applyMotion(x, c.id, key)) }];
  }
  if (has(/animate|reveal|bounce|pop in|slide in/)) {
    const ids = sel.filter((id) => { const c = findClip(doc, id)?.clip; return c && 'transform' in c; });
    if (!ids.length) return 'Select what you want to animate first.';
    const key = has(/logo/) ? 'logo-reveal' : has(/product/) ? 'product-reveal' : has(/bounce/) ? 'bounce-in' : has(/slide/) ? 'slide-in' : 'pop-in';
    return [{ label: 'Animate the selection in', run: (d) => ids.reduce((x, id) => applyMotion(x, id, key), d) }];
  }
  if (has(/blur(red)? background|fit the whole|show the whole/)) { const g = scope(isPicture, 'every clip'); return [{ label: `Show all of ${g.of} over a blurred background`, run: (d) => each(d, inScope(g, isPicture), (x, c) => updateClip(x, c.id, { fit: 'blur-fill' } as never)) }]; }

  const look = LOOKS.find(([r]) => r.test(bare))?.[1];
  const fx: Partial<ClipEffects> = {};
  if (has(/black and white|monochrome|grey\s*scale|gray\s*scale/)) fx.grayscale = 100;
  if (has(/bright/)) fx.brightness = 120;
  if (has(/dark/)) fx.brightness = 80;
  if (has(/contrast|punch/)) fx.contrast = 125;
  if (has(/vibrant|colou?rful|saturat/)) fx.saturation = 135;
  if (has(/warm/)) fx.temperature = 30;
  if (has(/\bcool|cold/)) fx.temperature = -30;
  if (has(/sharp/)) fx.sharpen = 0.5;
  if (has(/vignette/)) fx.vignette = 0.5;
  if (has(/grain/)) fx.grain = 0.4;
  if ((look && FILTER_PRESETS[look]) || Object.keys(fx).length) {
    const g = scope(isPicture, 'every clip');
    const name = [look ? FILTER_PRESETS[look].label : '', ...Object.keys(fx)].filter(Boolean).join(', ');
    return [{ label: `Apply ${name} to ${g.of}`, run: (d) => each(d, inScope(g, isPicture), (x, c) => updateClip(x, c.id, { effects: { ...(c as MediaClip).effects, ...(look ? { preset: look } : {}), ...fx } } as never)) }];
  }
  const f = FRAMES.find(([r]) => r.test(bare));
  if (f) return doc.width === f[1] && doc.height === f[2] ? `The video is already ${f[3]}.` : [{ label: `Change the frame to ${f[3]}`, run: (d) => reframe(d, f[1], f[2]) }];
  return '';
}

/** A library sound as a clip. `untilMs` trims it; music longer than its recording repeats. */
export function addSound(doc: VideoDocument, s: LibrarySound, startMs: number, untilMs: number, volume: number, role: 'music' | 'sfx' | 'voice'): VideoDocument {
  const had = Object.entries(doc.assets).find(([, a]) => a.builtin === s.id)?.[0];
  const assetId = had ?? videoId('a');
  const len = Math.round(s.seconds * 1000);
  const base = had ? doc : { ...doc, assets: { ...doc.assets, [assetId]: { kind: 'audio' as const, builtin: s.id, name: s.name, durationMs: len } } };
  const clips: AudioClip[] = [];
  for (let at = Math.round(startMs); at < Math.min(untilMs, startMs + (s.kind === 'music' && Number.isFinite(untilMs) ? Infinity : len)); at += len) {
    const durationMs = Math.min(len, untilMs - at);
    if (durationMs < 100) break;
    clips.push({ id: videoId('c'), type: 'audio', assetId, startMs: at, durationMs, inMs: 0, volume, fadeInMs: 0, fadeOutMs: 0 });
  }
  if (!clips.length) return doc;
  if (role === 'music') clips[clips.length - 1].fadeOutMs = Math.min(1500, clips[clips.length - 1].durationMs / 2 | 0);
  return placeClips(base, clips, { role, trackName: role === 'music' ? 'Music' : role === 'sfx' ? 'Sound effects' : 'Voice' });
}

/** Several instructions in one message: split on commas, "and", "then", full stops, but never inside quotes. */
export function splitRequest(text: string): string[] {
  const kept: string[] = [];
  const hidden = text.replace(/"[^"]*"|“[^”]*”/g, (m) => { kept.push(m); return `\uE000${kept.length - 1}\uE000`; });
  return hidden.split(/\s*(?:[;\n]|,\s*(?:and\s+|then\s+)?|\.(?=\s|$)|\bthen\b|\band\s+(?=(?:then|add|make|remove|cut|delete|put|trim|split|speed|slow|change|mute|lower|fade|zoom|apply|turn|set|reverse|freeze|duplicate|use)\b))\s*/i)
    .map((p) => p.replace(/\uE000(\d+)\uE000/g, (_, i) => kept[Number(i)]).trim()).filter(Boolean);
}

export function planEdit(text: string, doc: VideoDocument, ctx: AssistantContext): AssistantPlan {
  const steps: AssistantStep[] = [];
  const missed: string[] = [];
  for (const part of splitRequest(text)) {
    const r = understand(part, doc, ctx);
    if (typeof r === 'string') missed.push(r || `I did not understand “${part}”. Try “Make it cinematic”, “Add upbeat music” or “Trim to 15 seconds”.`);
    else steps.push(...r);
  }
  if (!steps.length || missed.length) return { ok: false, say: missed.join(' ') || 'Tell me what to change, for example: add dissolve transitions.' };
  return { ok: true, steps };
}

/** Run a plan. `changed` is false when no step made a difference, so the panel can say that instead of "Done". */
export async function runPlan(steps: AssistantStep[], doc: VideoDocument, ctx: AssistantContext): Promise<{ doc: VideoDocument; done: string[]; idle: string[] }> {
  const done: string[] = [];
  const idle: string[] = [];
  let next = doc;
  for (const s of steps) { const was = next; next = await s.run(next, ctx); (next === was ? idle : done).push(s.label); }
  return { doc: next, done, idle };
}
