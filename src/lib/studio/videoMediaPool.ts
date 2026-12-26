/**
 * The players behind the preview.
 *
 * One element per playerKey (file + track + odd/even), so two clips of one
 * file never fight over a single player and a dissolve can run both sides.
 * The next clip's player is loaded and parked on its first frame before the
 * playhead arrives; players far from the playhead are let go, which is what
 * keeps a long project from holding fifty decoders.
 *
 * Sound goes straight from the element until a clip needs more than an
 * element can do (louder than 100 %, or an equaliser); only then is it routed
 * through Web Audio, because that needs a user gesture and cannot be undone.
 */

import { activeClips, playerKey, sourceSecondsAt, type MediaSource } from './videoCompositor';
import { clipGainAt } from './videoAudio';
import { clipEndMs, isEmbedAsset, speedOf, type AudioEq, type Clip, type Track, type VideoAsset, type VideoDocument } from './videoDocument';
import { templateAssets, templateSlotTimes, templateSoundAsset } from './motionTemplateClip';

const AHEAD_MS = 4000;
const BEHIND_MS = 1500;

interface Player {
  el: HTMLVideoElement | HTMLAudioElement;
  url: string;
  gain?: GainNode;
  bands?: BiquadFilterNode[];
}
export type ResolveUrl = (a: VideoAsset) => { url: string; cors: boolean } | null;

export class MediaPool {
  private players = new Map<string, Player>();
  private images = new Map<string, HTMLImageElement>();
  private ctx: AudioContext | null = null;
  private sweptAt = -Infinity;
  /** Files that would not load, by asset id. */
  readonly broken = new Set<string>();

  constructor(private resolve: ResolveUrl, private onChange: () => void) {}

  private image(assetId: string, a: VideoAsset): HTMLImageElement | null {
    const src = this.resolve(a);
    if (!src) return null;
    const had = this.images.get(assetId);
    if (had && had.dataset.src === src.url) return had;
    const img = new Image();
    if (src.cors) img.crossOrigin = 'anonymous';
    img.dataset.src = src.url;
    img.onload = () => { this.broken.delete(assetId); this.onChange(); };
    img.onerror = () => { this.broken.add(assetId); this.onChange(); };
    img.src = src.url;
    this.images.set(assetId, img);
    /* A replaced file keeps showing the old picture until the new one is ready. */
    return img;
  }

  private player(key: string, assetId: string, a: VideoAsset): Player | null {
    const src = this.resolve(a);
    if (!src) return null;
    const had = this.players.get(key);
    if (had && had.url === src.url) return had;
    if (had) this.drop(key);
    const el = document.createElement(a.kind === 'video' ? 'video' : 'audio');
    if (src.cors) el.crossOrigin = 'anonymous';
    el.preload = 'auto';
    (el as HTMLVideoElement).playsInline = true;
    for (const ev of ['loadeddata', 'seeked']) el.addEventListener(ev, () => { this.broken.delete(assetId); this.onChange(); });
    el.addEventListener('error', () => { if (el.getAttribute('src')) { this.broken.add(assetId); this.onChange(); } });
    el.src = src.url;
    const p: Player = { el, url: src.url };
    this.players.set(key, p);
    return p;
  }

  private drop(key: string) {
    const p = this.players.get(key);
    if (!p) return;
    p.el.pause();
    p.el.removeAttribute('src');
    p.el.load();
    p.gain?.disconnect();
    this.players.delete(key);
  }

  /** What the painter draws for a clip. */
  media = (assetId: string, key?: string): MediaSource | null => {
    const p = key ? this.players.get(key) : undefined;
    if (p) return p.el instanceof HTMLVideoElement ? p.el : null;
    return this.images.get(assetId) ?? null;
  };

  private level(p: Player, gain: number, eq?: AudioEq) {
    const flat = !eq || (!eq.low && !eq.mid && !eq.high);
    if (!p.gain && (gain > 1 || !flat) && this.unlocked()) {
      const ctx = this.ctx!;
      const src = ctx.createMediaElementSource(p.el);
      p.gain = ctx.createGain();
      p.bands = (['lowshelf', 'peaking', 'highshelf'] as const).map((type, i) => {
        const f = ctx.createBiquadFilter();
        f.type = type;
        f.frequency.value = [160, 1200, 5000][i];
        return f;
      });
      src.connect(p.bands[0]).connect(p.bands[1]).connect(p.bands[2]).connect(p.gain).connect(ctx.destination);
    }
    const muted = gain <= 0.0005;
    if (p.el.muted !== muted) p.el.muted = muted;
    if (p.gain) {
      if (p.el.volume !== 1) p.el.volume = 1;
      p.gain.gain.value = gain;
      p.bands!.forEach((b, i) => { b.gain.value = eq ? [eq.low, eq.mid, eq.high][i] : 0; });
    } else {
      const v = Math.min(1, Math.max(0, gain));
      if (Math.abs(p.el.volume - v) > 0.004) p.el.volume = v;
    }
  }

  private unlocked(): boolean {
    return this.ctx?.state === 'running';
  }
  /** Call from a click (Play): browsers only start sound after one. */
  unlock() {
    if (typeof AudioContext === 'undefined') return;
    this.ctx ??= new AudioContext();
    if (this.ctx.state === 'suspended') void this.ctx.resume();
  }

  private place(p: Player, want: number, rate: number, running: boolean) {
    const el = p.el;
    if (running && el.playbackRate !== rate) el.playbackRate = rate;
    const off = Math.abs(el.currentTime - want);
    /* While playing, small drift is left alone: a seek is a visible stutter. */
    if (off > (running ? 0.2 : 0.012) && !el.seeking) { try { el.currentTime = want; } catch { /* not seekable yet */ } }
    if (running && el.paused && el.readyState >= 2) void el.play().catch(() => { /* refused until a gesture */ });
    if (!running && !el.paused) el.pause();
  }

  /** Put every player where timeline time `ms` needs it. */
  sync(doc: VideoDocument, ms: number, playing: boolean) {
    const live = new Set<string>();
    const show = (track: Track, clip: Clip, at: number) => {
      if (clip.type === 'motion-template') {
        const sound = templateSoundAsset(doc, clip);
        const len = (id: string) => { const d = this.players.get(playerKey(track, clip, id))?.el.duration; return d && Number.isFinite(d) ? d : undefined; };
        for (const id of templateAssets(clip)) { const a = doc.assets[id]; if (a?.kind === 'image') this.image(id, a); }
        for (const st of templateSlotTimes(doc, clip, at - clip.startMs, len)) {
          const a = doc.assets[st.assetId];
          const key = playerKey(track, clip, st.assetId);
          const p = a && !isEmbedAsset(a) ? this.player(key, st.assetId, a) : null;
          if (!p) continue;
          live.add(key);
          this.level(p, st.assetId === sound && st.seconds !== null ? clipGainAt(doc, track, clip, at) : 0);
          this.place(p, st.seconds ?? st.holdAt, 1, playing && st.seconds !== null);
        }
        return;
      }
      if (clip.mask?.assetId && doc.assets[clip.mask.assetId]) this.image(clip.mask.assetId, doc.assets[clip.mask.assetId]);
      if (clip.type !== 'media' && clip.type !== 'audio') return;
      const a = doc.assets[clip.assetId];
      if (!a || isEmbedAsset(a)) return;
      if (a.kind === 'image') { this.image(clip.assetId, a); return; }
      const key = playerKey(track, clip, clip.assetId);
      const p = this.player(key, clip.assetId, a);
      if (!p) return;
      live.add(key);
      this.level(p, clipGainAt(doc, track, clip, at), clip.eq);
      const still = clip.type === 'media' && (clip.freeze || clip.reverse);
      const end = Number.isFinite(p.el.duration) ? p.el.duration - 0.03 : Infinity;
      const want = sourceSecondsAt(clip, at);
      this.place(p, Math.max(0, Math.min(want, end)), speedOf(clip), playing && !still && want < end);
    };
    for (const a of activeClips(doc, ms)) show(a.track, a.clip, a.clip.startMs + a.localMs);
    for (const track of doc.tracks) {
      if (track.kind === 'audio') { const c = track.clips.find((x) => ms >= x.startMs && ms < clipEndMs(x)); if (c) show(track, c, ms); }
      /* Park the next clip on its first frame. */
      const next = track.clips.find((c) => c.startMs > ms && c.startMs - ms < AHEAD_MS);
      if (next) this.park(doc, track, next, live);
    }
    for (const [k, p] of this.players) if (!live.has(k) && !p.el.paused) p.el.pause();
    const now = performance.now();
    if (now - this.sweptAt > 1000) { this.sweptAt = now; this.sweep(doc, ms, live); }
  }

  private park(doc: VideoDocument, track: Track, clip: Clip, live: Set<string>) {
    const ids = clip.type === 'media' || clip.type === 'audio' ? [clip.assetId] : clip.type === 'motion-template' ? templateAssets(clip) : [];
    for (const id of ids) {
      const a = doc.assets[id];
      if (!a || isEmbedAsset(a)) continue;
      if (a.kind === 'image') { this.image(id, a); continue; }
      const key = playerKey(track, clip, id);
      if (live.has(key)) continue;
      const p = this.player(key, id, a);
      if (!p) continue;
      live.add(key);
      if (!p.el.paused) p.el.pause();
      if (clip.type !== 'motion-template' && p.el.readyState >= 1) this.place(p, sourceSecondsAt(clip as Clip & { inMs: number }, clip.startMs), 1, false);
    }
  }

  private sweep(doc: VideoDocument, ms: number, live: Set<string>) {
    const near = new Set(live);
    for (const t of doc.tracks) for (const c of t.clips) {
      if (c.startMs - AHEAD_MS > ms || clipEndMs(c) + BEHIND_MS < ms) continue;
      if (c.type === 'media' || c.type === 'audio') near.add(playerKey(t, c, c.assetId));
      else if (c.type === 'motion-template') templateAssets(c).forEach((id) => near.add(playerKey(t, c, id)));
    }
    for (const k of [...this.players.keys()]) if (!near.has(k)) this.drop(k);
    for (const id of [...this.images.keys()]) if (!doc.assets[id]) this.images.delete(id);
  }

  pause() { for (const p of this.players.values()) if (!p.el.paused) p.el.pause(); }
  get size() { return this.players.size; }

  dispose() {
    for (const k of [...this.players.keys()]) this.drop(k);
    this.images.clear();
    void this.ctx?.close();
    this.ctx = null;
  }
}
