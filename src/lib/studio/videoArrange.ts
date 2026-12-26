/**
 * Timeline operations on more than one clip: groups, ripple, insert,
 * overwrite, reorder, tracks. The same rules as videoEdit.ts: pure, and the
 * SAME object comes back when an edit is refused or changes nothing.
 */

import {
  clipEndMs, MIN_CLIP_MS, speedOf, TRACK_ACCEPTS, TRANSITION_TYPES, videoId,
  type Clip, type MediaClip, type Track, type TransitionType, type VideoDocument,
} from './videoDocument';
import { deleteClip, findClip, isFree, setClipSpeed, splitClip, trimClip } from './videoEdit';

const byStart = (a: Clip, b: Clip) => a.startMs - b.startMs;

function mapTracks(doc: VideoDocument, fn: (t: Track) => Track): VideoDocument {
  let changed = false;
  const tracks = doc.tracks.map((t) => { const n = fn(t); if (n !== t) changed = true; return n; });
  return changed ? { ...doc, tracks } : doc;
}
const withClips = (t: Track, clips: Clip[]): Track => ({ ...t, clips: clips.slice().sort(byStart) });

/** The ids plus everyone in their groups. */
export function expandGroups(doc: VideoDocument, ids: Iterable<string>): string[] {
  const want = new Set(ids);
  const groups = new Set<string>();
  for (const t of doc.tracks) for (const c of t.clips) if (want.has(c.id) && c.groupId) groups.add(c.groupId);
  if (groups.size) for (const t of doc.tracks) for (const c of t.clips) if (c.groupId && groups.has(c.groupId)) want.add(c.id);
  return [...want];
}

/** Move several clips together. Refused whole when any would overlap, start before zero, or is locked. */
export function moveMany(doc: VideoDocument, ids: string[], deltaMs: number): VideoDocument {
  const by = Math.round(deltaMs);
  const set = new Set(ids);
  if (!by || !set.size) return doc;
  for (const t of doc.tracks) {
    const moving = t.clips.filter((c) => set.has(c.id));
    if (!moving.length) continue;
    if (t.locked) return doc;
    const still = { ...t, clips: t.clips.filter((c) => !set.has(c.id)) };
    for (const c of moving) if (c.startMs + by < 0 || !isFree(still, c.startMs + by, c.durationMs)) return doc;
  }
  return mapTracks(doc, (t) => (t.clips.some((c) => set.has(c.id)) ? withClips(t, t.clips.map((c) => (set.has(c.id) ? { ...c, startMs: c.startMs + by } : c))) : t));
}

/** Delete clips. `ripple` pulls later clips on the same track back over the hole. Locked tracks are left alone. */
export function deleteMany(doc: VideoDocument, ids: string[], ripple = false): VideoDocument {
  const set = new Set(ids);
  return mapTracks(doc, (t) => {
    if (t.locked || !t.clips.some((c) => set.has(c.id))) return t;
    if (!ripple) return withClips(t, t.clips.filter((c) => !set.has(c.id)));
    let shift = 0;
    const out: Clip[] = [];
    for (const c of t.clips) {
      if (set.has(c.id)) shift += c.durationMs;
      else out.push(shift ? { ...c, startMs: c.startMs - shift } : c);
    }
    return withClips(t, out);
  });
}

const cloneClip = (c: Clip, startMs: number, groupId?: string): Clip => ({ ...(JSON.parse(JSON.stringify(c)) as Clip), id: videoId('c'), startMs, groupId });

/** Put copies at `atMs`, keeping their spacing. Each goes to its own track when there is room, else a new track above. */
export function pasteClips(doc: VideoDocument, items: { clip: Clip; trackId: string }[], atMs: number): { doc: VideoDocument; ids: string[] } {
  if (!items.length) return { doc, ids: [] };
  const first = Math.min(...items.map((i) => i.clip.startMs));
  const groups = new Map<string, string>();
  const ids: string[] = [];
  let next = doc;
  for (const { clip, trackId } of items) {
    if (clip.groupId && !groups.has(clip.groupId)) groups.set(clip.groupId, videoId('g'));
    const copy = cloneClip(clip, Math.max(0, Math.round(atMs + clip.startMs - first)), clip.groupId ? groups.get(clip.groupId) : undefined);
    const src = next.tracks.find((t) => t.id === trackId);
    const fits = (t: Track) => !t.locked && TRACK_ACCEPTS[t.kind].includes(copy.type) && isFree(t, copy.startMs, copy.durationMs);
    let target = src && fits(src) ? src : next.tracks.find(fits);
    if (!target) {
      const like = src ?? next.tracks.find((t) => TRACK_ACCEPTS[t.kind].includes(copy.type));
      if (!like) continue;
      target = { ...like, id: videoId('t'), name: `${like.name} copy`, locked: false, hidden: false, clips: [] };
      const at = next.tracks.indexOf(like);
      next = { ...next, tracks: [...next.tracks.slice(0, at + 1), target, ...next.tracks.slice(at + 1)] };
    }
    const tid = target.id;
    next = mapTracks(next, (t) => (t.id === tid ? withClips(t, [...t.clips, copy]) : t));
    ids.push(copy.id);
  }
  return { doc: ids.length ? next : doc, ids };
}

export const pickClips = (doc: VideoDocument, ids: string[]) =>
  doc.tracks.flatMap((t) => t.clips.filter((c) => ids.includes(c.id)).map((clip) => ({ clip, trackId: t.id })));

/** Copies straight after the originals. */
export function duplicateMany(doc: VideoDocument, ids: string[]): { doc: VideoDocument; ids: string[] } {
  const items = pickClips(doc, ids);
  if (!items.length) return { doc, ids: [] };
  return pasteClips(doc, items, Math.max(...items.map((i) => clipEndMs(i.clip))));
}

export function groupClips(doc: VideoDocument, ids: string[], groupId = videoId('g')): VideoDocument {
  if (new Set(ids).size < 2) return doc;
  return mapTracks(doc, (t) => (t.clips.some((c) => ids.includes(c.id)) ? { ...t, clips: t.clips.map((c) => (ids.includes(c.id) ? { ...c, groupId } : c)) } : t));
}

export function ungroupClips(doc: VideoDocument, ids: string[]): VideoDocument {
  const all = expandGroups(doc, ids);
  return mapTracks(doc, (t) => (t.clips.some((c) => all.includes(c.id) && c.groupId) ? { ...t, clips: t.clips.map((c) => (all.includes(c.id) ? { ...c, groupId: undefined } : c)) } : t));
}

/** Empty [fromMs, toMs) on a track: clips inside go, clips across an edge are cut there. */
export function clearRange(doc: VideoDocument, trackId: string, fromMs: number, toMs: number): VideoDocument {
  let next = doc;
  const track = doc.tracks.find((t) => t.id === trackId);
  if (!track || track.locked || toMs <= fromMs) return doc;
  for (const c of track.clips) {
    const end = clipEndMs(c);
    if (end <= fromMs || c.startMs >= toMs) continue;
    if (c.startMs >= fromMs && end <= toMs) { next = deleteClip(next, c.id); continue; }
    let id = c.id;
    if (c.startMs < fromMs) {
      const tail = videoId('c');
      const cut = splitClip(next, id, fromMs, tail);
      /* Too close to an edge to split: trimming reaches the same place. */
      if (cut === next) { next = end - fromMs < MIN_CLIP_MS ? trimClip(next, id, 'end', fromMs) : deleteClip(next, id); continue; }
      next = cut;
      id = tail;
    }
    if (end > toMs) {
      const trimmed = trimClip(next, id, 'start', toMs);
      const left = findClip(trimmed, id);
      next = left && left.clip.startMs >= toMs ? trimmed : deleteClip(next, id);
    } else next = deleteClip(next, id);
  }
  return next;
}

/** Place a clip over whatever is there. */
export function overwriteClip(doc: VideoDocument, trackId: string, clip: Clip): VideoDocument {
  const track = doc.tracks.find((t) => t.id === trackId);
  if (!track || track.locked || !TRACK_ACCEPTS[track.kind].includes(clip.type)) return doc;
  const cleared = clearRange(doc, trackId, clip.startMs, clipEndMs(clip));
  return mapTracks(cleared, (t) => (t.id === trackId ? withClips(t, [...t.clips, clip]) : t));
}

/**
 * Push everything from `clip.startMs` on this track along to make room, and
 * put the clip in the gap. A clip under the insert point is cut there; near
 * its edge the insert point moves to that edge instead.
 */
export function insertClipAt(doc: VideoDocument, trackId: string, clip: Clip): VideoDocument {
  const track = doc.tracks.find((t) => t.id === trackId);
  if (!track || track.locked || !TRACK_ACCEPTS[track.kind].includes(clip.type)) return doc;
  let at = clip.startMs;
  let base = doc;
  const under = track.clips.find((c) => c.startMs < at && clipEndMs(c) > at);
  if (under) {
    const cut = splitClip(doc, under.id, at);
    if (cut !== doc) base = cut;
    else at = at - under.startMs < under.durationMs / 2 ? under.startMs : clipEndMs(under);
  }
  return mapTracks(base, (t) => {
    if (t.id !== trackId) return t;
    const nextStart = Math.min(Infinity, ...t.clips.filter((c) => c.startMs >= at).map((c) => c.startMs));
    const push = Math.max(0, at + clip.durationMs - nextStart);
    return withClips(t, [...t.clips.map((c) => (c.startMs >= at && push ? { ...c, startMs: c.startMs + push } : c)), { ...clip, startMs: at }]);
  });
}

/**
 * Drag a clip to a new place in the order: its old gap closes and the others
 * make room, so a sequence stays a sequence.
 */
export function reorderClip(doc: VideoDocument, clipId: string, dropMs: number, toTrackId?: string): VideoDocument {
  const ref = findClip(doc, clipId);
  if (!ref || ref.track.locked) return doc;
  const target = doc.tracks.find((t) => t.id === (toTrackId ?? ref.track.id));
  if (!target || target.locked || !TRACK_ACCEPTS[target.kind].includes(ref.clip.type)) return doc;
  const without = deleteMany(doc, [clipId], true);
  const lane = without.tracks.find((t) => t.id === target.id)!;
  /* Whole clips only: drop before the clip whose middle is past the pointer. */
  let at = 0;
  for (const c of lane.clips) { if (dropMs > c.startMs + c.durationMs / 2) at = clipEndMs(c); else break; }
  const next = insertClipAt(without, target.id, { ...ref.clip, startMs: at });
  const now = findClip(next, clipId);
  return now && now.track.id === ref.track.id && now.clip.startMs === ref.clip.startMs ? doc : next;
}

/** Slide every clip on a track back so there are no holes. */
export function closeGaps(doc: VideoDocument, trackId: string): VideoDocument {
  return mapTracks(doc, (t) => {
    if (t.id !== trackId || t.locked) return t;
    let at = 0;
    let moved = false;
    const clips = t.clips.map((c) => { const n = c.startMs === at ? c : { ...c, startMs: at }; if (n !== c) moved = true; at += c.durationMs; return n; });
    return moved ? withClips(t, clips) : t;
  });
}

// ── clip tools ──────────────────────────────────────────────────────────────

/** Hold the frame at the playhead for `holdMs`; the rest of the clip carries on after it. */
export function freezeAt(doc: VideoDocument, clipId: string, atMs: number, holdMs = 1500, newId = videoId('c')): VideoDocument {
  const ref = findClip(doc, clipId);
  if (!ref || ref.track.locked || ref.clip.type !== 'media' || ref.clip.freeze || doc.assets[ref.clip.assetId]?.kind !== 'video') return doc;
  const c = ref.clip;
  const local = atMs - c.startMs;
  if (local < 0 || local > c.durationMs) return doc;
  const inMs = Math.round(c.reverse ? c.inMs + (c.durationMs - local) * speedOf(c) : c.inMs + local * speedOf(c));
  const still: MediaClip = { ...(JSON.parse(JSON.stringify(c)) as MediaClip), id: newId, startMs: Math.round(atMs), durationMs: holdMs, inMs, freeze: true, reverse: undefined, speed: undefined, volume: 0, transitionIn: undefined, transitionOut: undefined, keyframes: undefined };
  return insertClipAt(doc, ref.track.id, still);
}

/** Put a video clip's sound on an audio track of its own, and silence the picture. */
export function detachAudio(doc: VideoDocument, clipId: string, newId = videoId('c')): VideoDocument {
  const ref = findClip(doc, clipId);
  if (!ref || ref.track.locked || ref.clip.type !== 'media') return doc;
  const c = ref.clip;
  const a = doc.assets[c.assetId];
  if (a?.kind !== 'video' || !a.path || c.freeze || c.reverse) return doc;
  const assetId = `${c.assetId}_sound`;
  const audio: Clip = {
    id: newId, type: 'audio', assetId, startMs: c.startMs, durationMs: c.durationMs, inMs: c.inMs, volume: c.volume ?? 1,
    fadeInMs: c.fadeInMs ?? 0, fadeOutMs: c.fadeOutMs ?? 0, speed: c.speed, eq: c.eq,
  };
  const quiet = mapTracks(
    { ...doc, assets: { ...doc.assets, [assetId]: { kind: 'audio', path: a.path, durationMs: a.durationMs, name: a.name ? `${a.name} (sound)` : undefined } } },
    (t) => (t.id === ref.track.id ? { ...t, clips: t.clips.map((x) => (x.id === clipId ? { ...x, volume: 0 } as Clip : x)) } : t),
  );
  const lane = quiet.tracks.find((t) => t.kind === 'audio' && !t.locked && isFree(t, audio.startMs, audio.durationMs));
  if (lane) return mapTracks(quiet, (t) => (t.id === lane.id ? withClips(t, [...t.clips, audio]) : t));
  const track: Track = { id: videoId('t'), kind: 'audio', name: 'Clip sound', muted: false, locked: false, hidden: false, clips: [audio] };
  return { ...quiet, tracks: [...quiet.tracks, track] };
}

/** Swap the file and keep everything else: place, size, look, movement. A shorter file shortens the clip. */
export function replaceMedia(doc: VideoDocument, clipId: string, assetId: string): VideoDocument {
  const ref = findClip(doc, clipId);
  const a = doc.assets[assetId];
  if (!ref || !a || ref.track.locked || ref.clip.type !== 'media' || a.kind === 'audio' || ref.clip.assetId === assetId) return doc;
  const c = ref.clip;
  const room = a.kind === 'video' && a.durationMs ? Math.max(MIN_CLIP_MS, Math.floor(a.durationMs / speedOf(c))) : Infinity;
  const next: MediaClip = { ...c, assetId, inMs: 0, durationMs: Math.min(c.durationMs, room), crop: undefined };
  if (a.kind === 'image') { delete next.speed; delete next.freeze; delete next.reverse; }
  return mapTracks(doc, (t) => (t.id === ref.track.id ? { ...t, clips: t.clips.map((x) => (x.id === clipId ? next : x)) } : t));
}

/** Change speed and let the clips after it follow, so the sequence neither gaps nor blocks. */
export function speedAndFollow(doc: VideoDocument, clipId: string, speed: number): VideoDocument {
  const ref = findClip(doc, clipId);
  if (!ref || ref.track.locked) return doc;
  const oldEnd = clipEndMs(ref.clip);
  const alone = mapTracks(doc, (t) => (t.id === ref.track.id ? { ...t, clips: t.clips.filter((c) => c.startMs < oldEnd) } : t));
  const set = setClipSpeed(alone, clipId, speed);
  const now = findClip(set, clipId);
  if (set === alone || !now) return doc;
  const by = clipEndMs(now.clip) - oldEnd;
  const later = ref.track.clips.filter((c) => c.startMs >= oldEnd).map((c) => (by ? { ...c, startMs: c.startMs + by } : c));
  return mapTracks(set, (t) => (t.id === ref.track.id ? withClips(t, [...t.clips, ...later]) : t));
}

/** Cut stretches of SOURCE time out of a clip and close the holes (silence removal). */
export function cutSourceRanges(doc: VideoDocument, clipId: string, ranges: { fromMs: number; toMs: number }[]): VideoDocument {
  const ref = findClip(doc, clipId);
  if (!ref || ref.track.locked || (ref.clip.type !== 'media' && ref.clip.type !== 'audio')) return doc;
  const c = ref.clip;
  if (c.type === 'media' && (c.reverse || c.freeze)) return doc;
  const speed = speedOf(c);
  const onTimeline = ranges
    .map((r) => ({ from: Math.max(c.startMs, Math.round(c.startMs + (r.fromMs - c.inMs) / speed)), to: Math.min(clipEndMs(c), Math.round(c.startMs + (r.toMs - c.inMs) / speed)) }))
    .filter((r) => r.to - r.from >= MIN_CLIP_MS)
    .sort((a, b) => b.from - a.from);
  let next = doc;
  for (const r of onTimeline) {
    const t = next.tracks.find((x) => x.id === ref.track.id)!;
    const from = t.clips.some((x) => x.startMs < r.from && r.from - x.startMs < MIN_CLIP_MS) ? r.from - (r.from - c.startMs) : r.from;
    const cleared = clearRange(next, t.id, from, r.to);
    next = mapTracks(cleared, (x) => (x.id === t.id ? withClips(x, x.clips.map((k) => (k.startMs >= r.to ? { ...k, startMs: k.startMs - (r.to - from) } : k))) : x));
  }
  return next;
}

/** Cut a clip at several source times (scene detection). */
export function splitAtSource(doc: VideoDocument, clipId: string, sourceMs: number[]): VideoDocument {
  const ref = findClip(doc, clipId);
  if (!ref || ref.clip.type !== 'media' || ref.clip.reverse || ref.clip.freeze) return doc;
  const c = ref.clip;
  let next = doc;
  for (const s of sourceMs.slice().sort((a, b) => b - a)) next = splitClip(next, clipId, Math.round(c.startMs + (s - c.inMs) / speedOf(c)));
  return next;
}

// ── transitions ─────────────────────────────────────────────────────────────

const MOVES: readonly TransitionType[] = TRANSITION_TYPES;

/** Join a clip to the one before it on its track. Refused when they do not touch. */
export function joinClips(doc: VideoDocument, clipId: string, type: TransitionType, ms = 600): VideoDocument {
  const ref = findClip(doc, clipId);
  if (!ref || ref.track.locked || !MOVES.includes(type)) return doc;
  const prev = ref.track.clips.find((c) => clipEndMs(c) === ref.clip.startMs);
  if (!prev) return doc;
  const len = Math.max(100, Math.min(ms, Math.round(ref.clip.durationMs * 0.8), Math.round(prev.durationMs * 0.8)));
  return mapTracks(doc, (t) => (t.id !== ref.track.id ? t : {
    ...t,
    clips: t.clips.map((c) => (c.id === clipId
      ? { ...c, transitionIn: type === 'cut' ? undefined : { type, ms: len, over: true } } as Clip
      : c.id === prev.id ? { ...c, transitionOut: undefined } as Clip : c)),
  }));
}

/** The same join at every cut on a track. */
export function joinAll(doc: VideoDocument, trackId: string, type: TransitionType, ms = 600): VideoDocument {
  let next = doc;
  for (const c of doc.tracks.find((t) => t.id === trackId)?.clips ?? []) next = joinClips(next, c.id, type, ms);
  return next;
}

// ── tracks ──────────────────────────────────────────────────────────────────

/** Move a track up or down the stack. Audio tracks stay below the pictures. */
export function moveTrack(doc: VideoDocument, trackId: string, toIndex: number): VideoDocument {
  const from = doc.tracks.findIndex((t) => t.id === trackId);
  if (from < 0) return doc;
  const visuals = doc.tracks.filter((t) => t.kind !== 'audio').length;
  const audio = doc.tracks[from].kind === 'audio';
  const to = Math.max(audio ? visuals : 0, Math.min(audio ? doc.tracks.length - 1 : visuals - 1, toIndex));
  if (to === from) return doc;
  const tracks = doc.tracks.slice();
  const [t] = tracks.splice(from, 1);
  tracks.splice(to, 0, t);
  return { ...doc, tracks };
}

export function patchTrack(doc: VideoDocument, trackId: string, patch: Partial<Omit<Track, 'id' | 'kind' | 'clips'>>): VideoDocument {
  return mapTracks(doc, (t) => (t.id === trackId && Object.entries(patch).some(([k, v]) => (t as unknown as Record<string, unknown>)[k] !== v) ? { ...t, ...patch } : t));
}

/** Remove a track and everything on it. The page asks first; at least one track always stays. */
export function deleteTrack(doc: VideoDocument, trackId: string): VideoDocument {
  const t = doc.tracks.find((x) => x.id === trackId);
  if (!t || t.locked || doc.tracks.length <= 1) return doc;
  return { ...doc, tracks: doc.tracks.filter((x) => x.id !== trackId) };
}

/** Take a file out of the project's list. Refused while a clip still uses it. */
export function removeAsset(doc: VideoDocument, assetId: string): VideoDocument {
  if (!doc.assets[assetId] || JSON.stringify(doc.tracks).includes(`"${assetId}"`)) return doc;
  const assets = { ...doc.assets };
  delete assets[assetId];
  return { ...doc, assets };
}

/** Copy everything about how a clip looks and moves, but not what it is or when it plays. */
export function copyLook(clip: Clip): Partial<Clip> {
  const keep: Record<string, unknown> = {};
  const from = clip as unknown as Record<string, unknown>;
  for (const k of ['effects', 'blend', 'mask', 'transitionIn', 'transitionOut', 'style', 'animation', 'fit', 'fill', 'gradient', 'stroke', 'shadow', 'radius']) if (from[k] !== undefined) keep[k] = JSON.parse(JSON.stringify(from[k]));
  return keep as Partial<Clip>;
}

export function pasteLook(doc: VideoDocument, ids: string[], look: Partial<Clip>, sourceType: Clip['type']): VideoDocument {
  return mapTracks(doc, (t) => {
    if (t.locked || !t.clips.some((c) => ids.includes(c.id))) return t;
    return { ...t, clips: t.clips.map((c) => {
      if (!ids.includes(c.id) || c.type === 'audio') return c;
      const { transitionIn, transitionOut, blend, mask } = look;
      return (c.type === sourceType ? { ...c, ...look } : { ...c, transitionIn, transitionOut, blend, mask }) as Clip;
    }) };
  });
}

// ── placing ─────────────────────────────────────────────────────────────────

const HOME: Record<Clip['type'], Track['kind']> = { media: 'video', 'motion-scene': 'video', 'motion-template': 'video', text: 'text', audio: 'audio', shape: 'graphic', adjustment: 'effect' };

/**
 * Put clips on the timeline where they were asked for. `after` is for the main
 * picture track: when that moment is taken, the clip goes to the end instead.
 * Otherwise a taken moment means a new track above, never a clip in the wrong place.
 */
export function placeClips(doc: VideoDocument, clips: Clip[], opts: { kind?: Track['kind']; after?: boolean; trackName?: string; role?: Track['role'] } = {}): VideoDocument {
  let next = doc;
  for (const clip of clips) {
    const kind = opts.kind ?? HOME[clip.type];
    const usable = next.tracks.filter((t) => t.kind === kind && !t.locked && !t.hidden && TRACK_ACCEPTS[kind].includes(clip.type) && (!opts.role || (t.role ?? opts.role) === opts.role || t.clips.length === 0));
    if (opts.after && usable.length) {
      const t = usable[0];
      const at = isFree(t, clip.startMs, clip.durationMs) ? clip.startMs : t.clips.reduce((m, c) => Math.max(m, clipEndMs(c)), 0);
      next = mapTracks(next, (x) => (x.id === t.id ? withClips(x, [...x.clips, { ...clip, startMs: at }]) : x));
      continue;
    }
    /* Highest first, so new things land on top of what is there: words must never go under a shape or picture shown at the same moment. */
    const onTop = kind === 'text' || kind === 'graphic';
    const meets = (c: Clip) => c.startMs < clip.startMs + clip.durationMs && clipEndMs(c) > clip.startMs;
    const above = (t: Track) => next.tracks.slice(next.tracks.indexOf(t) + 1).some((x) => x.kind !== 'audio' && x.kind !== 'effect' && x.kind !== 'caption' && x.clips.some((k) => (onTop && meets(k)) || clips.some((c) => c.id === k.id)));
    const free = [...usable].reverse().find((t) => isFree(t, clip.startMs, clip.durationMs) && !above(t));
    if (free) {
      next = mapTracks(next, (x) => (x.id === free.id ? withClips({ ...x, ...(opts.role && !x.role ? { role: opts.role } : {}) }, [...x.clips, clip]) : x));
      continue;
    }
    const n = next.tracks.filter((t) => t.kind === kind).length + 1;
    const names: Record<Track['kind'], string> = { video: 'Video', overlay: 'Overlay', text: 'Text', audio: 'Audio', graphic: 'Graphics', caption: 'Captions', effect: 'Effects' };
    const track: Track = { id: videoId('t'), kind, name: opts.trackName ?? `${names[kind]} ${n}`, muted: false, locked: false, hidden: false, clips: [clip], ...(opts.role ? { role: opts.role } : {}) };
    const at = kind === 'audio' ? next.tracks.length : next.tracks.filter((t) => t.kind !== 'audio').length;
    /* New picture tracks sit just above the other pictures, under the words: a logo added first must not hide a headline added later. */
    const under = kind === 'video' ? ['video'] : ['video', 'overlay'];
    const spot = kind === 'video' || kind === 'overlay' ? Math.max(0, ...next.tracks.map((t, i) => (under.includes(t.kind) ? i + 1 : 0))) : at;
    next = { ...next, tracks: [...next.tracks.slice(0, spot), track, ...next.tracks.slice(spot)] };
  }
  return next;
}

/** Shorten the whole project to `ms`: clips past it go, clips across it are cut there. */
export function trimProject(doc: VideoDocument, ms: number): VideoDocument {
  let next = doc;
  for (const t of doc.tracks) {
    if (t.locked) continue;
    const end = t.clips.reduce((m, c) => Math.max(m, clipEndMs(c)), 0);
    if (end > ms) next = clearRange(next, t.id, ms, end);
  }
  return next;
}

/** A new frame size. Text keeps its size against the shorter side, so words made for a phone do not fill a wide screen. */
export function reframe(doc: VideoDocument, width: number, height: number): VideoDocument {
  if (doc.width === width && doc.height === height) return doc;
  const k = (Math.min(width, height) / width) / (Math.min(doc.width, doc.height) / doc.width);
  return {
    ...doc, width, height,
    tracks: Math.abs(k - 1) < 0.001 ? doc.tracks : doc.tracks.map((t) => ({ ...t, clips: t.clips.map((c) => (c.type === 'text' ? { ...c, style: { ...c.style, size: c.style.size * k } } : c)) })),
  };
}
