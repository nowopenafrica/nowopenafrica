import { lazy, Suspense, useState } from 'react';
import { Pipette, RefreshCw } from 'lucide-react';

import { FONT_CHOICES, weightsFor, resolveWeight } from '../../lib/studio/textStyle';
import type { FontKey } from '../../lib/design/typefaces';
import {
  BLEND_MODES, clipEndMs, isEmbedAsset, MASK_KINDS, MAX_SPEED, MIN_SPEED, SHAPE_KINDS, speedOf, TEXT_ANIMS_IN, TEXT_ANIMS_LOOP, TEXT_ANIMS_OUT, TRANSITION_TYPES,
  type AdjustmentClip, type AudioClip, type AudioEq, type BlendMode, type Clip, type ClipEffects, type ClipMask, type FxProp, type MaskKind, type MediaClip, type MediaFit,
  type MotionSceneClip, type MotionTemplateClip, type ShapeClip, type TextAnimation, type TextClip,
  type TextClipStyle, type Transition, type TransitionType, type VideoDocument, type VideoShapeKind,
} from '../../lib/studio/videoDocument';
import {
  TEXT_IN_LABELS, TEXT_LOOP_LABELS, TEXT_OUT_LABELS, TRANSITION_LABELS,
} from '../../lib/studio/videoEffects';
import { MASK_LABELS, SHAPE_LABELS } from '../../lib/studio/videoShapes';
import { motionKitNow } from '../../lib/studio/motionTemplateClip';
import { findClip, setClipDuration, updateClip } from '../../lib/studio/videoEdit';
import { detachAudio, freezeAt, joinClips, replaceMedia, speedAndFollow } from '../../lib/studio/videoArrange';
import { isLocalPath, uploadedPath } from '../../lib/studio/videoLocalStore';
import type { Playhead } from '../../lib/studio/videoPlayhead';
import type { ImageObject } from '../../lib/studio/designDocument';
import RemixForBusiness from '../create/RemixForBusiness';
import { remixTemplate } from '../../lib/create/brandRemix';
import KeyframePanel, { AnimSlider, type AnimCtx } from './KeyframePanel';
import { assetName } from './VideoTimeline';
import type { StageMode } from './PreviewStage';

const BackgroundRemover = lazy(() => import('../studio/BackgroundRemover'));

/*
 * Properties of the selected clip, in tabs the way phone editors lay them
 * out. Every change ends in `edit`, whose key folds one slider drag into one
 * undo step. Sliders follow the playhead, so an animated value shows what it
 * is at this moment and changing it writes the keyframe there.
 */

interface Props {
  doc: VideoDocument;
  clip: Clip;
  locked: boolean;
  playhead: Playhead;
  edit: (doc: VideoDocument, key?: string) => void;
  seek: (ms: number) => void;
  say: (text: string) => void;
  mode: StageMode;
  setMode: (m: StageMode) => void;
}
type Patch = (patch: Record<string, unknown>) => void;

const field = 'w-full rounded border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-900 px-2 py-1 text-sm';
const label = 'block text-[11px] font-medium text-gray-600 dark:text-gray-400 mb-1';
const chip = (on: boolean) => `rounded border px-2 py-1.5 text-[11px] leading-tight text-left disabled:opacity-40 ${on ? 'border-green-500 bg-green-600/25 text-white' : 'border-white/15 bg-white/5 hover:border-white/40'}`;

function Num({ name, value, min, max, step, onChange, suffix }: { name: string; value: number; min: number; max: number; step: number; onChange: (n: number) => void; suffix?: string }) {
  return (
    <label className="block">
      <span className={label}>{name}{suffix ? ` (${suffix})` : ''}</span>
      <div className="flex items-center gap-2">
        <input type="range" min={min} max={max} step={step} value={value} aria-label={name}
          onChange={(e) => onChange(Number(e.target.value))} className="flex-1 min-w-0 accent-green-500" />
        <input type="number" min={min} max={max} step={step} value={Number(value.toFixed(3))} aria-label={`${name} value`}
          onChange={(e) => { const n = Number(e.target.value); if (Number.isFinite(n)) onChange(Math.min(max, Math.max(min, n))); }}
          className="w-16 shrink-0 rounded border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-900 px-1 py-0.5 text-xs" />
      </div>
    </label>
  );
}

function Toggle({ name, on, onChange }: { name: string; on: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="inline-flex items-center gap-1.5 text-xs">
      <input type="checkbox" checked={on} onChange={(e) => onChange(e.target.checked)} /> {name}
    </label>
  );
}

function TransformFields({ ctx }: { ctx: AnimCtx }) {
  return (
    <div className="space-y-1.5">
      <AnimSlider ctx={ctx} prop="x" min={-100} max={100} step={0.5} />
      <AnimSlider ctx={ctx} prop="y" min={-100} max={100} step={0.5} />
      <AnimSlider ctx={ctx} prop="w" min={2} max={300} step={0.5} />
      <AnimSlider ctx={ctx} prop="h" min={2} max={300} step={0.5} />
      <AnimSlider ctx={ctx} prop="rotation" min={-360} max={360} step={1} />
      <AnimSlider ctx={ctx} prop="opacity" min={0} max={100} step={1} />
    </div>
  );
}

function BlendField({ clip, onPatch }: { clip: Clip; onPatch: Patch }) {
  return (
    <label className="block"><span className={label}>Blend with what is behind</span>
      <select className={`${field} capitalize`} value={clip.blend ?? 'normal'} onChange={(e) => onPatch({ blend: e.target.value === 'normal' ? undefined : (e.target.value as BlendMode) })}>
        {BLEND_MODES.map((b) => <option key={b} value={b}>{b.replace('-', ' ')}</option>)}
      </select>
    </label>
  );
}

type Tab = { key: string; label: string };

function Tabs({ tabs, on, setOn }: { tabs: Tab[]; on: string; setOn: (k: string) => void }) {
  return (
    <div role="tablist" aria-label="Clip settings" className="flex flex-wrap gap-1 border-b border-gray-200 pb-2 dark:border-gray-800">
      {tabs.map((t) => (
        <button key={t.key} type="button" role="tab" aria-selected={on === t.key} onClick={() => setOn(t.key)}
          className={`rounded px-2.5 py-1 text-xs font-semibold ${on === t.key ? 'bg-green-600 text-white' : 'text-gray-300 hover:bg-white/10'}`}>
          {t.label}
        </button>
      ))}
    </div>
  );
}

const TABS: Record<Clip['type'], Tab[]> = {
  media: [{ key: 'basic', label: 'Basic' }, { key: 'shape', label: 'Crop & mask' }, { key: 'effects', label: 'Colour & effects' }, { key: 'speed', label: 'Speed' }, { key: 'sound', label: 'Sound' }, { key: 'transitions', label: 'Joins' }, { key: 'keys', label: 'Animate' }],
  text: [{ key: 'text', label: 'Text' }, { key: 'style', label: 'Style' }, { key: 'animation', label: 'Animation' }, { key: 'shape', label: 'Mask' }, { key: 'transitions', label: 'Joins' }, { key: 'keys', label: 'Animate' }],
  audio: [{ key: 'sound', label: 'Sound' }, { key: 'speed', label: 'Speed' }, { key: 'keys', label: 'Animate' }],
  shape: [{ key: 'basic', label: 'Shape' }, { key: 'shape', label: 'Mask' }, { key: 'transitions', label: 'Joins' }, { key: 'keys', label: 'Animate' }],
  adjustment: [{ key: 'effects', label: 'Effect' }, { key: 'shape', label: 'Mask' }, { key: 'keys', label: 'Animate' }],
  'motion-template': [{ key: 'basic', label: 'Template' }, { key: 'media', label: 'Photos & clips' }, { key: 'transitions', label: 'Joins' }],
  'motion-scene': [{ key: 'basic', label: 'Scene' }, { key: 'transitions', label: 'Joins' }],
};
const KIND_LABEL: Record<Clip['type'], string> = { media: 'Picture', text: 'Words', audio: 'Sound', shape: 'Shape', adjustment: 'Effect layer', 'motion-template': 'Motion template', 'motion-scene': 'Motion scene' };

export default function VideoInspector({ doc, clip, locked, playhead, edit, seek, say, mode, setMode }: Props) {
  const asset = 'assetId' in clip ? doc.assets[clip.assetId] : undefined;
  const tabs = TABS[clip.type].filter((t) => !(clip.type === 'media' && asset?.kind === 'image' && (t.key === 'speed' || t.key === 'sound')));
  const [tab, setTab] = useState(tabs[0].key);
  const on = tabs.some((t) => t.key === tab) ? tab : tabs[0].key;
  const onPatch: Patch = (patch) => edit(updateClip(doc, clip.id, patch as never), `p:${clip.id}:${Object.keys(patch).join()}`);
  const ctx: AnimCtx = { doc, clip, playhead, edit };
  const length = (ms: number) => {
    const next = setClipDuration(doc, clip.id, ms);
    if (next === doc && ms !== clip.durationMs) say('That length would overlap the next clip or run past the end of the footage.');
    edit(next, `len:${clip.id}`);
  };
  const templateLength = (seconds: number) => {
    if (clip.type !== 'motion-template') return;
    const room = Math.round(seconds * 1000) - clip.inMs;
    if (room < 100) { say('This clip starts after that length ends. Pull its start back first.'); return; }
    edit(setClipDuration(updateClip(doc, clip.id, { instance: { ...clip.instance, duration: seconds } } as never), clip.id, room));
  };

  return (
    <fieldset disabled={locked} className="space-y-4 text-sm" data-testid="inspector">
      <input aria-label="Layer name" placeholder={asset ? assetName(asset) : KIND_LABEL[clip.type]} className="w-full rounded border border-transparent bg-transparent px-1 py-0.5 text-sm font-semibold text-white placeholder:text-white hover:border-white/15 focus:border-green-500 focus:outline-none"
        value={clip.name ?? ''} maxLength={60} onChange={(e) => onPatch({ name: e.target.value || undefined })} />
      {locked ? <p className="text-xs text-amber-400">This clip's track is locked. Unlock it to edit.</p> : null}
      <Tabs tabs={tabs} on={on} setOn={(k) => { setTab(k); if (mode !== 'layer') setMode('layer'); }} />

      {tabs[0].key === on && (
        <Num name="Length" suffix="s" value={clip.durationMs / 1000} min={0.1} max={Math.max(60, clip.durationMs / 1000)} step={0.1} onChange={(s) => length(Math.round(s * 1000))} />
      )}

      {on === 'basic' && clip.type === 'media' && <MediaFields ctx={ctx} clip={clip} onPatch={onPatch} />}
      {on === 'basic' && clip.type === 'shape' && <ShapeFields ctx={ctx} clip={clip} onPatch={onPatch} />}
      {on === 'basic' && clip.type === 'motion-scene' && <SceneFields clip={clip} onPatch={onPatch} />}
      {on === 'basic' && clip.type === 'motion-template' && <TemplateFields clip={clip} onPatch={onPatch} onLength={templateLength} />}
      {on === 'media' && clip.type === 'motion-template' && <TemplateMedia doc={doc} clip={clip} onPatch={onPatch} />}
      {on === 'shape' && <MaskFields ctx={ctx} onPatch={onPatch} mode={mode} setMode={setMode} />}
      {on === 'speed' && (clip.type === 'media' || clip.type === 'audio') && <SpeedFields ctx={ctx} clip={clip} say={say} />}
      {on === 'sound' && (clip.type === 'media' || clip.type === 'audio') && <SoundFields ctx={ctx} clip={clip} onPatch={onPatch} say={say} />}
      {on === 'effects' && (clip.type === 'media' || clip.type === 'adjustment') && <EffectsFields ctx={ctx} clip={clip} onPatch={onPatch} />}
      {on === 'transitions' && <TransitionFields ctx={ctx} onPatch={onPatch} />}
      {on === 'text' && clip.type === 'text' && <TextFields ctx={ctx} clip={clip} onPatch={onPatch} />}
      {on === 'style' && clip.type === 'text' && <TextStyleFields clip={clip} onPatch={onPatch} />}
      {on === 'animation' && clip.type === 'text' && <TextAnimationFields clip={clip} onPatch={onPatch} />}
      {on === 'keys' && <KeyframePanel ctx={ctx} seek={seek} />}
    </fieldset>
  );
}

// ── joins ───────────────────────────────────────────────────────────────────

function TransitionPicker({ title, value, maxMs, onChange }: { title: string; value: Transition | undefined; maxMs: number; onChange: (t: Transition | undefined) => void }) {
  return (
    <div className="space-y-2">
      <label className="block"><span className={label}>{title}</span>
        <select className={field} value={value?.type ?? 'cut'} onChange={(e) => { const t = e.target.value as TransitionType; onChange(t === 'cut' ? undefined : { ...value, type: t, ms: value?.ms || Math.min(500, maxMs) }); }}>
          {TRANSITION_TYPES.map((t) => <option key={t} value={t}>{t === 'cut' ? 'None' : TRANSITION_LABELS[t]}</option>)}
        </select>
      </label>
      {value && value.type !== 'cut' && <Num name={`${title}: length`} suffix="s" value={value.ms / 1000} min={0.1} max={Math.max(0.1, maxMs / 1000)} step={0.05} onChange={(s) => onChange({ ...value, ms: Math.round(s * 1000) })} />}
    </div>
  );
}

function TransitionFields({ ctx, onPatch }: { ctx: AnimCtx; onPatch: Patch }) {
  const { doc, clip, edit } = ctx;
  const maxMs = Math.min(5000, clip.durationMs);
  const before = findClip(doc, clip.id)?.track.clips.some((c) => clipEndMs(c) === clip.startMs);
  return (
    <div className="space-y-4">
      <TransitionPicker title="In" value={clip.transitionIn} maxMs={maxMs} onChange={(t) => {
        /* Next to another clip, an entrance joins the two instead of coming up from black. */
        if (t && before && !clip.transitionIn) { const j = joinClips(doc, clip.id, t.type, t.ms); if (j !== doc) { edit(j); return; } }
        onPatch({ transitionIn: t });
      }} />
      {before && clip.transitionIn && <Toggle name="Keep the clip before it playing underneath" on={!!clip.transitionIn.over} onChange={(v) => onPatch({ transitionIn: { ...clip.transitionIn!, over: v || undefined } })} />}
      <TransitionPicker title="Out" value={clip.transitionOut} maxMs={maxMs} onChange={(t) => onPatch({ transitionOut: t })} />
      <p className="text-[11px] text-gray-400">See every join moving in the Transitions panel on the left.</p>
    </div>
  );
}

// ── pictures ────────────────────────────────────────────────────────────────

function MediaFields({ ctx, clip, onPatch }: { ctx: AnimCtx; clip: MediaClip; onPatch: Patch }) {
  const { doc, edit } = ctx;
  const asset = doc.assets[clip.assetId];
  const fit = clip.fit ?? 'cover';
  const stored = isLocalPath(asset?.path) ? uploadedPath(asset.path) : asset?.path;
  const others = Object.entries(doc.assets).filter(([id, a]) => id !== clip.assetId && a.kind !== 'audio');
  return (
    <div className="space-y-3">
      <label className="block"><span className={label}>Swap the file, keep everything else</span>
        <select className={field} data-testid="replace-media" value="" disabled={!others.length} onChange={(e) => { if (e.target.value) edit(replaceMedia(doc, clip.id, e.target.value)); }}>
          <option value="">{others.length ? 'Choose another file…' : 'Add another file in Media first'}</option>
          {others.map(([id, a]) => <option key={id} value={id}>{assetName(a)}</option>)}
        </select>
      </label>
      <div>
        <span className={label}>Fit</span>
        <div className="grid grid-cols-3 gap-1">
          {([['cover', 'Fill'], ['contain', 'Fit'], ['blur-fill', 'Fit + blur']] as [MediaFit, string][]).map(([k, l]) => (
            <button key={k} type="button" aria-pressed={fit === k} className={chip(fit === k)} onClick={() => onPatch({ fit: k === 'cover' ? undefined : k })}>{l}</button>
          ))}
        </div>
      </div>
      <div className="flex flex-wrap gap-3">
        <Toggle name="Mirror" on={!!clip.flipX} onChange={(v) => onPatch({ flipX: v || undefined })} />
        <Toggle name="Flip upside down" on={!!clip.flipY} onChange={(v) => onPatch({ flipY: v || undefined })} />
        <button type="button" className="text-xs underline" onClick={() => onPatch({ transform: { ...clip.transform, x: 0, y: 0, w: 1, h: 1, rotation: 0 } })}>
          Fill the frame
        </button>
      </div>
      <TransformFields ctx={ctx} />
      <BlendField clip={clip} onPatch={onPatch} />
      {asset?.kind === 'image' && stored && (
        <Suspense fallback={null}>
          <BackgroundRemover image={{ id: clip.id, assetId: stored } as ImageObject} onRestore={() => undefined} onApply={(path) => {
            const id = `${clip.assetId}-cut`;
            edit(replaceMedia({ ...doc, assets: { ...doc.assets, [id]: { ...asset, path, name: `${assetName(asset)} (cut out)` } } }, clip.id, id));
          }} />
        </Suspense>
      )}
      {asset?.kind === 'image' && isLocalPath(asset.path) && !stored && <p className="text-[11px] text-gray-400">Background removal is offered once this picture is saved to your account.</p>}
    </div>
  );
}

const CROP: ['l' | 't' | 'r' | 'b', string][] = [['l', 'Crop left'], ['r', 'Crop right'], ['t', 'Crop top'], ['b', 'Crop bottom']];

function MaskFields({ ctx, onPatch, mode, setMode }: { ctx: AnimCtx; onPatch: Patch; mode: StageMode; setMode: (m: StageMode) => void }) {
  const { doc, clip } = ctx;
  const m = clip.mask;
  const set = (patch: Partial<ClipMask>) => onPatch({ mask: { ...m!, ...patch } });
  const images = Object.entries(doc.assets).filter(([, a]) => a.kind === 'image');
  const start = (kind: MaskKind | null) => {
    if (!kind) { onPatch({ mask: undefined }); setMode('layer'); return; }
    if (kind === 'free') { setMode('draw-mask'); return; }
    const box = kind === 'text' || kind === 'image' ? { x: 0, y: 0, w: 1, h: 1 } : { x: 0.15, y: 0.15, w: 0.7, h: 0.7 };
    onPatch({ mask: { ...box, rotation: 0, feather: 0, ...(m ? { feather: m.feather, invert: m.invert } : {}), kind, ...(kind === 'text' ? { text: m?.text ?? 'NOW OPEN', font: 'sans', weight: resolveWeight('sans', 800) } : {}), ...(kind === 'image' ? { assetId: images[0]?.[0] } : {}) } });
  };
  const crop = clip.type === 'media' ? clip.crop ?? { l: 0, t: 0, r: 0, b: 0 } : null;
  return (
    <div className="space-y-4">
      {crop && (
        <div className="space-y-2">
          <div className="flex items-center justify-between"><p className="text-xs font-semibold">Crop</p><button type="button" className="text-[11px] underline" onClick={() => onPatch({ crop: undefined })}>Reset</button></div>
          {CROP.map(([k, l]) => {
            const other = { l: 'r', r: 'l', t: 'b', b: 't' }[k] as typeof k;
            return <Num key={k} name={l} suffix="%" min={0} max={90} step={1} value={crop[k] * 100} onChange={(v) => { const next = { ...crop, [k]: Math.min(v / 100, 0.95 - crop[other]) }; onPatch({ crop: Object.values(next).some((x) => x > 0) ? next : undefined }); }} />;
          })}
        </div>
      )}
      <div className="space-y-2">
        <p className="text-xs font-semibold">Mask: show only part of it</p>
        <div className="grid grid-cols-3 gap-1" role="group" aria-label="Mask shape">
          <button type="button" aria-pressed={!m} className={chip(!m)} onClick={() => start(null)}>None</button>
          {MASK_KINDS.map((k) => <button key={k} type="button" data-mask={k} aria-pressed={m?.kind === k} disabled={(k === 'image' && !images.length) || (k === 'free' && !('transform' in clip))} className={chip(m?.kind === k)} onClick={() => start(k)}>{MASK_LABELS[k]}</button>)}
        </div>
      </div>
      {m && (
        <div className="space-y-2">
          {'transform' in clip && <button type="button" aria-pressed={mode === 'mask'} className={`${chip(mode === 'mask')} w-full text-center`} onClick={() => setMode(mode === 'mask' ? 'layer' : 'mask')}>{mode === 'mask' ? 'Done moving the mask' : 'Move the mask in the preview'}</button>}
          {m.kind === 'free' && <button type="button" className={`${chip(false)} w-full text-center`} onClick={() => setMode('draw-mask')}>Draw it again</button>}
          {m.kind === 'text' && <>
            <label className="block"><span className={label}>Words the picture shows through</span><input className={field} value={m.text ?? ''} onChange={(e) => set({ text: e.target.value })} /></label>
            <label className="block"><span className={label}>Typeface</span><select className={field} value={m.font ?? 'sans'} onChange={(e) => set({ font: e.target.value, weight: resolveWeight(e.target.value as FontKey, m.weight ?? 800) })}>{FONT_CHOICES.map((f) => <option key={f.key} value={f.key}>{f.label}</option>)}</select></label>
          </>}
          {m.kind === 'image' && <label className="block"><span className={label}>Picture to use as the mask</span><select className={field} value={m.assetId ?? ''} onChange={(e) => set({ assetId: e.target.value })}>{images.map(([id, a]) => <option key={id} value={id}>{assetName(a)}</option>)}</select></label>}
          <Toggle name="Invert: hide the inside instead" on={!!m.invert} onChange={(v) => set({ invert: v || undefined })} />
          <AnimSlider ctx={ctx} prop="mask.feather" name="Soft edge" min={0} max={50} step={1} />
          {m.kind === 'rect' && <Num name="Round corners" suffix="%" min={0} max={50} step={1} value={(m.radius ?? 0) * 100} onChange={(v) => set({ radius: v / 100 || undefined })} />}
          <AnimSlider ctx={ctx} prop="mask.x" min={-100} max={100} step={0.5} />
          <AnimSlider ctx={ctx} prop="mask.y" min={-100} max={100} step={0.5} />
          <AnimSlider ctx={ctx} prop="mask.w" min={1} max={200} step={0.5} />
          <AnimSlider ctx={ctx} prop="mask.h" min={1} max={200} step={0.5} />
          <AnimSlider ctx={ctx} prop="mask.rotation" min={-360} max={360} step={1} />
        </div>
      )}
    </div>
  );
}

const SPEEDS = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 2, 3, 4];

function SpeedFields({ ctx, clip, say }: { ctx: AnimCtx; clip: MediaClip | AudioClip; say: Props['say'] }) {
  const { doc, playhead, edit } = ctx;
  const s = speedOf(clip);
  const set = (v: number) => edit(speedAndFollow(doc, clip.id, v), `speed:${clip.id}`);
  const video = clip.type === 'media' ? clip : null;
  return (
    <div className="space-y-3">
      {!video?.freeze && <>
        <div className="grid grid-cols-5 gap-1" role="group" aria-label="Speed">
          {SPEEDS.map((v) => <button key={v} type="button" aria-pressed={s === v} className={chip(s === v)} onClick={() => set(v)}>{v}×</button>)}
        </div>
        <Num name="Speed" suffix="×" value={s} min={MIN_SPEED} max={MAX_SPEED} step={0.05} onChange={set} />
        <p className="text-[11px] text-gray-400">The clip gets shorter or longer and the clips after it follow. Voices keep their pitch.</p>
      </>}
      {video && <>
        {!video.freeze && <Toggle name="Play backwards (silent)" on={!!video.reverse} onChange={(v) => edit(updateClip(doc, clip.id, { reverse: v || undefined } as never))} />}
        {video.freeze ? <p className="text-xs">This is a held frame.</p> : (
          <button type="button" className={chip(false)} onClick={() => { const n = freezeAt(doc, clip.id, playhead.ms); if (n === doc) say('Put the playhead inside this clip, on the frame to hold.'); else edit(n); }}>Freeze the frame at the playhead</button>
        )}
      </>}
    </div>
  );
}

const ADJUST: { key: FxProp; min: number; max: number; step: number }[] = [
  { key: 'brightness', min: 0, max: 200, step: 1 }, { key: 'contrast', min: 0, max: 200, step: 1 }, { key: 'saturation', min: 0, max: 300, step: 1 },
  { key: 'temperature', min: -100, max: 100, step: 1 }, { key: 'tint', min: -100, max: 100, step: 1 }, { key: 'highlights', min: -100, max: 100, step: 1 }, { key: 'shadows', min: -100, max: 100, step: 1 },
  { key: 'hue', min: -180, max: 180, step: 1 }, { key: 'sharpen', min: 0, max: 1, step: 0.05 }, { key: 'blur', min: 0, max: 30, step: 0.5 }, { key: 'vignette', min: 0, max: 1, step: 0.05 },
];
const EFFECTS: { key: FxProp; min: number; max: number; step: number }[] = [
  { key: 'glow', min: 0, max: 1, step: 0.05 }, { key: 'rgbSplit', min: 0, max: 1, step: 0.05 }, { key: 'glitch', min: 0, max: 1, step: 0.05 }, { key: 'pixelate', min: 0, max: 1, step: 0.05 }, { key: 'lens', min: -1, max: 1, step: 0.05 }, { key: 'leak', min: 0, max: 1, step: 0.05 },
];
const PLAIN: [keyof ClipEffects, string, number, number][] = [['grayscale', 'Black and white', 100, 1], ['sepia', 'Old photo', 100, 1], ['invert', 'Negative', 100, 1], ['grain', 'Film grain', 1, 0.05]];

function EffectsFields({ ctx, clip, onPatch }: { ctx: AnimCtx; clip: MediaClip | AdjustmentClip; onPatch: Patch }) {
  const fx = clip.effects ?? {};
  const set = (patch: Partial<ClipEffects>) => {
    const clean = Object.fromEntries(Object.entries({ ...fx, ...patch }).filter(([, v]) => v !== undefined));
    onPatch({ effects: Object.keys(clean).length || clip.type === 'adjustment' ? clean : undefined });
  };
  const pick = async () => {
    try { const r = await new (window as unknown as { EyeDropper: new () => { open(): Promise<{ sRGBHex: string }> } }).EyeDropper().open(); set({ chroma: { ...fx.chroma!, color: r.sRGBHex } }); } catch { /* closed without choosing */ }
  };
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <Toggle name="On" on={!fx.off} onChange={(v) => set({ off: v ? undefined : true })} />
        <button type="button" className="inline-flex items-center gap-1 text-[11px] underline" onClick={() => onPatch({ effects: clip.type === 'adjustment' ? {} : undefined })}><RefreshCw size={11} /> Reset all</button>
      </div>
      {clip.type === 'adjustment' && <><AnimSlider ctx={ctx} prop="opacity" name="Strength" min={0} max={100} step={1} /><BlendField clip={clip} onPatch={onPatch} /></>}
      <div className="space-y-1.5"><p className="text-xs font-semibold">Colour</p>{ADJUST.map((a) => <AnimSlider key={a.key} ctx={ctx} prop={`fx.${a.key}`} min={a.min} max={a.max} step={a.step} />)}
        {PLAIN.map(([k, n, max, step]) => <Num key={k} name={n} min={0} max={max} step={step} value={(fx[k] as number | undefined) ?? 0} onChange={(v) => set({ [k]: v || undefined } as Partial<ClipEffects>)} />)}</div>
      <div className="space-y-1.5"><p className="text-xs font-semibold">Effects</p>{EFFECTS.map((a) => <AnimSlider key={a.key} ctx={ctx} prop={`fx.${a.key}`} min={a.min} max={a.max} step={a.step} />)}</div>
      {clip.type === 'media' && (
        <div className="space-y-2">
          <Toggle name="Green screen: take one colour out" on={!!fx.chroma} onChange={(v) => set({ chroma: v ? { color: '#00b140', tolerance: 0.3, softness: 0.1 } : undefined })} />
          {fx.chroma && <>
            <div className="flex gap-2"><input type="color" aria-label="Colour to take out" className="h-8 flex-1" value={fx.chroma.color} onChange={(e) => set({ chroma: { ...fx.chroma!, color: e.target.value } })} />
              {'EyeDropper' in window && <button type="button" className={chip(false)} aria-label="Pick the colour from the preview" onClick={() => void pick()}><Pipette size={14} /></button>}</div>
            <Num name="How much to take out" value={fx.chroma.tolerance} min={0} max={1} step={0.01} onChange={(tolerance) => set({ chroma: { ...fx.chroma!, tolerance } })} />
            <Num name="Edge softness" value={fx.chroma.softness} min={0} max={1} step={0.01} onChange={(softness) => set({ chroma: { ...fx.chroma!, softness } })} />
          </>}
        </div>
      )}
    </div>
  );
}

function SoundFields({ ctx, clip, onPatch, say }: { ctx: AnimCtx; clip: AudioClip | MediaClip; onPatch: Patch; say: Props['say'] }) {
  const { doc, edit } = ctx;
  const max = clip.durationMs / 2000;
  const eq: AudioEq = clip.eq ?? { low: 0, mid: 0, high: 0 };
  const band = (k: keyof AudioEq, v: number) => { const n = { ...eq, [k]: v }; onPatch({ eq: n.low || n.mid || n.high ? n : undefined }); };
  if (clip.type === 'media' && (clip.reverse || clip.freeze)) return <p className="text-xs text-gray-400">Reversed clips and held frames are silent.</p>;
  if (isEmbedAsset(doc.assets[clip.assetId])) return <p className="text-xs text-gray-400">This video plays in its own platform’s player, so its sound cannot be changed here.</p>;
  return (
    <div className="space-y-3">
      <AnimSlider ctx={ctx} prop="volume" min={0} max={200} step={1} />
      <Num name="Fade in" suffix="s" value={(clip.fadeInMs ?? 0) / 1000} min={0} max={max} step={0.1} onChange={(s) => onPatch({ fadeInMs: Math.round(s * 1000) })} />
      <Num name="Fade out" suffix="s" value={(clip.fadeOutMs ?? 0) / 1000} min={0} max={max} step={0.1} onChange={(s) => onPatch({ fadeOutMs: Math.round(s * 1000) })} />
      <div className="space-y-2">
        <p className="text-xs font-semibold">Tone</p>
        <div className="grid grid-cols-3 gap-1">{([['Flat', { low: 0, mid: 0, high: 0 }], ['Clear voice', { low: -4, mid: 3, high: 4 }], ['More bass', { low: 6, mid: 0, high: 0 }]] as [string, AudioEq][]).map(([n, v]) => <button key={n} type="button" aria-pressed={JSON.stringify(eq) === JSON.stringify(v)} className={chip(JSON.stringify(eq) === JSON.stringify(v))} onClick={() => onPatch({ eq: v.low || v.mid || v.high ? v : undefined })}>{n}</button>)}</div>
        <Num name="Bass" suffix="dB" value={eq.low} min={-12} max={12} step={1} onChange={(v) => band('low', v)} />
        <Num name="Middle" suffix="dB" value={eq.mid} min={-12} max={12} step={1} onChange={(v) => band('mid', v)} />
        <Num name="Treble" suffix="dB" value={eq.high} min={-12} max={12} step={1} onChange={(v) => band('high', v)} />
      </div>
      {clip.type === 'media' && <button type="button" className={`${chip(false)} w-full text-center`} onClick={() => { const n = detachAudio(doc, clip.id); if (n === doc) say('This clip’s sound is already off.'); else edit(n); }}>Put the sound on its own track</button>}
    </div>
  );
}

function ShapeFields({ ctx, clip, onPatch }: { ctx: AnimCtx; clip: ShapeClip; onPatch: Patch }) {
  return (
    <div className="space-y-3">
      {clip.shape !== 'icon' && <label className="block"><span className={label}>Shape</span><select className={field} value={clip.shape} onChange={(e) => onPatch({ shape: e.target.value as VideoShapeKind })}>{SHAPE_KINDS.filter((k) => k !== 'icon').map((k) => <option key={k} value={k}>{SHAPE_LABELS[k]}</option>)}</select></label>}
      <div className="grid grid-cols-2 gap-2">
        <label className="block"><span className={label}>Colour</span><input type="color" className="h-8 w-full" value={clip.fill.startsWith('#') ? clip.fill : '#ffffff'} onChange={(e) => onPatch({ fill: e.target.value })} /></label>
        {clip.gradient && <label className="block"><span className={label}>Second colour</span><input type="color" className="h-8 w-full" value={clip.gradient.to} onChange={(e) => onPatch({ gradient: { ...clip.gradient!, to: e.target.value } })} /></label>}
      </div>
      <Toggle name="Two colours" on={!!clip.gradient} onChange={(v) => onPatch({ gradient: v ? { to: '#22c55e', angle: 90 } : undefined })} />
      {clip.gradient && <Num name="Angle" suffix="°" value={clip.gradient.angle} min={0} max={360} step={5} onChange={(angle) => onPatch({ gradient: { ...clip.gradient!, angle } })} />}
      {clip.shape === 'rect' && <Num name="Round corners" suffix="%" value={(clip.radius ?? 0) * 100} min={0} max={50} step={1} onChange={(v) => onPatch({ radius: v / 100 || undefined })} />}
      <Toggle name="Outline" on={!!clip.stroke} onChange={(v) => onPatch({ stroke: v ? { color: '#ffffff', width: 0.006 } : undefined })} />
      {clip.stroke && <><input type="color" aria-label="Outline colour" className="h-8 w-full" value={clip.stroke.color} onChange={(e) => onPatch({ stroke: { ...clip.stroke!, color: e.target.value } })} /><Num name="Outline width" suffix="%" value={clip.stroke.width * 100} min={0.1} max={10} step={0.1} onChange={(v) => onPatch({ stroke: { ...clip.stroke!, width: v / 100 } })} /></>}
      <Toggle name="Shadow" on={!!clip.shadow} onChange={(v) => onPatch({ shadow: v ? { color: '#000000', blur: 0.02, y: 0.01 } : undefined })} />
      <TransformFields ctx={ctx} />
      <BlendField clip={clip} onPatch={onPatch} />
    </div>
  );
}

function SceneFields({ clip, onPatch }: { clip: MotionSceneClip; onPatch: Patch }) {
  const el = clip.scene.elements ?? {};
  const set = (key: 'title' | 'subline', text: string) =>
    onPatch({ scene: { ...clip.scene, elements: { ...el, [key]: { ...(el[key] ?? {}), text } } } });
  return (
    <div className="space-y-3">
      <p className="text-xs text-gray-500">A Motion Studio scene. Its look comes from the motion style; the words are yours to change.</p>
      <label className="block">
        <span className={label}>Headline</span>
        <input className={field} value={el.title?.text ?? clip.scene.text} onChange={(e) => set('title', e.target.value)} />
      </label>
      <label className="block">
        <span className={label}>Sub-line</span>
        <input className={field} value={el.subline?.text ?? clip.scene.voiceover} onChange={(e) => set('subline', e.target.value)} />
      </label>
    </div>
  );
}

// ── motion templates ────────────────────────────────────────────────────────

function TemplateFields({ clip, onPatch, onLength }: { clip: MotionTemplateClip; onPatch: Patch; onLength?: (s: number) => void }) {
  const kit = motionKitNow();
  const tpl = kit?.templateById(clip.instance.templateId);
  if (!kit || !tpl) return <p className="text-xs text-gray-500">Loading the template…</p>;
  const summary = kit.describeTemplate(tpl);
  const issues = kit.validateInstance(clip.instance);
  const set = (key: string, value: string) => onPatch({ instance: { ...clip.instance, values: { ...clip.instance.values, [key]: value } } });
  return (
    <div className="space-y-3">
      <p className="text-xs text-gray-500">{tpl.name}: the template draws the whole frame. Change its words and colours here, and its photos and clips in the next tab.</p>
      <RemixForBusiness compact run={(b) => {
        const r = remixTemplate(summary.fields, [], b);
        onPatch({ instance: { ...clip.instance, values: { ...clip.instance.values, ...r.values } } });
        return r;
      }} />
      {summary.slots.some((s) => s.kind === 'image' && /logo|icon/i.test(`${s.key} ${s.label}`)) && (
        <p className="text-[11px] text-gray-500">To use your logo, add it with Add media, then choose it in the Photos and clips tab.</p>
      )}
      {summary.durations.length > 1 && (
        <label className="block">
          <span className={label}>Template length</span>
          <select className={field} value={clip.instance.duration} onChange={(e) => onLength?.(Number(e.target.value))}>
            {summary.durations.map((d) => <option key={d} value={d}>{d} seconds</option>)}
          </select>
        </label>
      )}
      {summary.fields.map((f) => {
        const val = clip.instance.values[f.key] ?? '';
        const warn = issues.find((x) => x.field === f.key);
        return (
          <label key={f.key} className="block">
            <span className={label}>{f.label}</span>
            {f.type === 'longtext' ? (
              <textarea className={field} rows={3} value={val} onChange={(e) => set(f.key, e.target.value)} />
            ) : f.type === 'select' ? (
              <select className={field} value={val} onChange={(e) => set(f.key, e.target.value)}>
                {(f.options ?? []).map((o) => <option key={o} value={o}>{o}</option>)}
              </select>
            ) : f.type === 'color' ? (
              <input type="color" className="h-8 w-full cursor-pointer rounded border border-gray-300 dark:border-gray-700" value={val || '#000000'} onChange={(e) => set(f.key, e.target.value)} />
            ) : (
              <input className={field} value={val} onChange={(e) => set(f.key, e.target.value)} />
            )}
            {f.help ? <span className="mt-0.5 block text-[11px] text-gray-500">{f.help}</span> : null}
            {warn ? <span className="mt-0.5 block text-[11px] text-amber-700 dark:text-amber-400">{warn.message}</span> : null}
          </label>
        );
      })}
    </div>
  );
}

function TemplateMedia({ doc, clip, onPatch }: { doc: VideoDocument; clip: MotionTemplateClip; onPatch: Patch }) {
  const kit = motionKitNow();
  const tpl = kit?.templateById(clip.instance.templateId);
  if (!kit || !tpl) return <p className="text-xs text-gray-500">Loading the template…</p>;
  const slots = kit.describeTemplate(tpl).slots;
  if (slots.length === 0) return <p className="text-xs text-gray-500">This template is animated only: it takes no photos or clips.</p>;
  const assets = Object.entries(doc.assets).filter(([, a]) => !!a.path);
  const setMedia = (slot: string, assetId: string) => onPatch({ instance: { ...clip.instance, media: { ...clip.instance.media, [slot]: assetId || null } } });
  const setValue = (key: string, value: string) => onPatch({ instance: { ...clip.instance, values: { ...clip.instance.values, [key]: value } } });
  const usesVideo = slots.some((s) => s.kind === 'video');
  return (
    <div className="space-y-3">
      <p className="text-xs text-gray-500">Add photos and clips with Add media; they then appear in these lists. Until a slot is filled the template shows its own placeholder.</p>
      {slots.map((s) => {
        const choices = assets.filter(([, a]) => a.kind === s.kind);
        return (
          <div key={s.key} className="space-y-1.5">
            <label className="block">
              <span className={label}>{s.label}</span>
              <select className={field} value={clip.instance.media[s.key] ?? ''} onChange={(e) => setMedia(s.key, e.target.value)}>
                <option value="">{choices.length ? 'None yet' : `No ${s.kind === 'video' ? 'clips' : 'photos'} in this project yet`}</option>
                {choices.map(([id, a]) => <option key={id} value={id}>{assetName(a)}</option>)}
              </select>
            </label>
            {s.startKey && clip.instance.media[s.key] && (
              <Num name="Start the clip at" suffix="s" value={Math.max(0, parseFloat(clip.instance.values[s.startKey] ?? '') || 0)} min={0} max={600} step={0.1}
                onChange={(n) => setValue(s.startKey!, String(n))} />
            )}
          </div>
        );
      })}
      {usesVideo && (
        <Num name="Clip sound volume" value={clip.volume ?? 1} min={0} max={2} step={0.05} onChange={(volume) => onPatch({ volume })} />
      )}
    </div>
  );
}

// ── words ───────────────────────────────────────────────────────────────────

/** Ready-made looks for words. Starting points of NowOpen's own, not copies of another app's designs. */
const TEXT_LOOKS: { name: string; style: Partial<TextClipStyle> }[] = [
  { name: 'Plain', style: { stroke: undefined, shadow: undefined, background: undefined } },
  { name: 'Outline', style: { stroke: { color: '#000000', width: 0.12 }, shadow: undefined, background: undefined } },
  { name: 'Shadow', style: { shadow: { color: '#000000', x: 0.05, y: 0.08, blur: 0.15 }, stroke: undefined, background: undefined } },
  { name: 'Caption box', style: { background: { color: '#000000', opacity: 0.65, padding: 0.3, radius: 0.2 }, stroke: undefined, shadow: undefined } },
  { name: 'Highlight', style: { background: { color: '#facc15', opacity: 1, padding: 0.2, radius: 0.1 }, color: '#111111', stroke: undefined, shadow: undefined } },
  { name: 'Neon', style: { color: '#f0abfc', shadow: { color: '#d946ef', x: 0, y: 0, blur: 0.5 }, stroke: undefined, background: undefined } },
];

function TextFields({ ctx, clip, onPatch }: { ctx: AnimCtx; clip: TextClip; onPatch: Patch }) {
  const s = clip.style;
  const font = s.font as FontKey;
  return (
    <div className="space-y-3">
      <label className="block">
        <span className={label}>Words</span>
        <textarea data-testid="clip-words" className={field} rows={3} value={clip.text} onChange={(e) => onPatch({ text: e.target.value })} />
      </label>
      <div className="grid grid-cols-2 gap-2">
        <label className="block">
          <span className={label}>Typeface</span>
          <select className={field} value={font} onChange={(e) => {
            const f = e.target.value as FontKey;
            onPatch({ style: { ...s, font: f, weight: resolveWeight(f, s.weight) } });
          }}>
            {FONT_CHOICES.map((f) => <option key={f.key} value={f.key}>{f.label}</option>)}
          </select>
        </label>
        <label className="block">
          <span className={label}>Weight</span>
          <select className={field} value={s.weight} onChange={(e) => onPatch({ style: { ...s, weight: Number(e.target.value) } })}>
            {weightsFor(font).map((w) => <option key={w} value={w}>{w}</option>)}
          </select>
        </label>
        <label className="block">
          <span className={label}>Colour</span>
          <input type="color" className="h-8 w-full" value={s.color.startsWith('#') ? s.color : '#ffffff'} onChange={(e) => onPatch({ style: { ...s, color: e.target.value } })} />
        </label>
        <label className="block">
          <span className={label}>Align</span>
          <select className={field} value={s.align} onChange={(e) => onPatch({ style: { ...s, align: e.target.value } })}>
            <option value="left">Left</option><option value="center">Centre</option><option value="right">Right</option>
          </select>
        </label>
      </div>
      <div className="flex flex-wrap gap-3">
        <Toggle name="Italic" on={!!s.italic} onChange={(v) => onPatch({ style: { ...s, italic: v || undefined } })} />
        <Toggle name="Capitals" on={!!s.uppercase} onChange={(v) => onPatch({ style: { ...s, uppercase: v || undefined } })} />
      </div>
      <Num name="Size" suffix="% of width" value={s.size * 100} min={1} max={30} step={0.5} onChange={(n) => onPatch({ style: { ...s, size: n / 100 } })} />
      <Num name="Letter spacing" suffix="em" value={s.letterSpacing} min={-0.1} max={0.5} step={0.01} onChange={(n) => onPatch({ style: { ...s, letterSpacing: n } })} />
      <Num name="Line height" value={s.lineHeight} min={0.7} max={3} step={0.05} onChange={(n) => onPatch({ style: { ...s, lineHeight: n } })} />
      <TransformFields ctx={ctx} />
      <BlendField clip={clip} onPatch={onPatch} />
    </div>
  );
}

function TextStyleFields({ clip, onPatch }: { clip: TextClip; onPatch: Patch }) {
  const s = clip.style;
  const put = (patch: Partial<TextClipStyle>) => onPatch({ style: { ...s, ...patch } });
  return (
    <div className="space-y-4">
      <div>
        <p className="mb-1 text-xs font-semibold">Looks</p>
        <div className="grid grid-cols-3 gap-1">
          {TEXT_LOOKS.map((l) => <button key={l.name} type="button" className={chip(false)} onClick={() => put(l.style)}>{l.name}</button>)}
        </div>
      </div>

      <div className="space-y-2">
        <Toggle name="Two colours" on={!!s.gradient} onChange={(v) => put({ gradient: v ? { to: '#22c55e', angle: 90 } : undefined })} />
        {s.gradient && <><input type="color" aria-label="Second colour" className="h-8 w-full" value={s.gradient.to} onChange={(e) => put({ gradient: { ...s.gradient!, to: e.target.value } })} /><Num name="Angle" suffix="°" value={s.gradient.angle} min={0} max={360} step={5} onChange={(angle) => put({ gradient: { ...s.gradient!, angle } })} /></>}
        <Num name="Curve the line" value={s.curve ?? 0} min={-1} max={1} step={0.05} onChange={(v) => put({ curve: v || undefined })} />
        <Toggle name="Colour each word as it is said" on={!!s.highlight} onChange={(v) => put({ highlight: v ? '#facc15' : undefined })} />
        {s.highlight && <input type="color" aria-label="Spoken word colour" className="h-8 w-full" value={s.highlight} onChange={(e) => put({ highlight: e.target.value })} />}
      </div>

      <div className="space-y-2">
        <Toggle name="Outline" on={!!s.stroke} onChange={(v) => put({ stroke: v ? { color: '#000000', width: 0.1 } : undefined })} />
        {s.stroke && (
          <div className="grid grid-cols-[3rem_1fr] items-end gap-2">
            <input type="color" aria-label="Outline colour" className="h-8 w-full" value={s.stroke.color} onChange={(e) => put({ stroke: { ...s.stroke!, color: e.target.value } })} />
            <Num name="Outline width" value={s.stroke.width} min={0.01} max={0.4} step={0.01} onChange={(width) => put({ stroke: { ...s.stroke!, width } })} />
          </div>
        )}
      </div>

      <div className="space-y-2">
        <Toggle name="Shadow" on={!!s.shadow} onChange={(v) => put({ shadow: v ? { color: '#000000', x: 0.05, y: 0.08, blur: 0.15 } : undefined })} />
        {s.shadow && (
          <div className="grid grid-cols-2 gap-2">
            <input type="color" aria-label="Shadow colour" className="h-8 w-full" value={s.shadow.color.startsWith('#') ? s.shadow.color : '#000000'} onChange={(e) => put({ shadow: { ...s.shadow!, color: e.target.value } })} />
            <Num name="Shadow blur" value={s.shadow.blur} min={0} max={1} step={0.01} onChange={(blur) => put({ shadow: { ...s.shadow!, blur } })} />
            <Num name="Shadow across" value={s.shadow.x} min={-0.5} max={0.5} step={0.01} onChange={(x) => put({ shadow: { ...s.shadow!, x } })} />
            <Num name="Shadow down" value={s.shadow.y} min={-0.5} max={0.5} step={0.01} onChange={(y) => put({ shadow: { ...s.shadow!, y } })} />
          </div>
        )}
      </div>

      <div className="space-y-2">
        <Toggle name="Background box" on={!!s.background} onChange={(v) => put({ background: v ? { color: '#000000', opacity: 0.6, padding: 0.25, radius: 0.15 } : undefined })} />
        {s.background && (
          <div className="grid grid-cols-2 gap-2">
            <input type="color" aria-label="Box colour" className="h-8 w-full" value={s.background.color} onChange={(e) => put({ background: { ...s.background!, color: e.target.value } })} />
            <Num name="Box opacity" value={s.background.opacity} min={0} max={1} step={0.05} onChange={(opacity) => put({ background: { ...s.background!, opacity } })} />
            <Num name="Box padding" value={s.background.padding} min={0} max={1} step={0.05} onChange={(padding) => put({ background: { ...s.background!, padding } })} />
            <Num name="Box corners" value={s.background.radius} min={0} max={1} step={0.05} onChange={(radius) => put({ background: { ...s.background!, radius } })} />
          </div>
        )}
      </div>
    </div>
  );
}

function TextAnimationFields({ clip, onPatch }: { clip: TextClip; onPatch: Patch }) {
  const a: TextAnimation = clip.animation ?? {};
  const put = (patch: Partial<TextAnimation>) => {
    const next = { ...a, ...patch };
    const empty = (!next.in || next.in.type === 'none') && (!next.out || next.out.type === 'none') && (!next.loop || next.loop === 'none');
    onPatch({ animation: empty ? undefined : next });
  };
  const maxS = Math.max(0.1, Math.min(5, clip.durationMs / 1000));
  const inType = a.in?.type ?? 'none';
  const outType = a.out?.type ?? 'none';
  const loop = a.loop ?? 'none';
  return (
    <div className="space-y-4">
      <div className="space-y-2">
        <p className="text-xs font-semibold">In</p>
        <div className="grid grid-cols-3 gap-1" role="group" aria-label="Text in">
          {TEXT_ANIMS_IN.map((t) => (
            <button key={t} type="button" aria-pressed={inType === t} className={chip(inType === t)}
              onClick={() => put({ in: t === 'none' ? undefined : { type: t, ms: a.in?.ms ?? Math.min(800, clip.durationMs) } })}>{TEXT_IN_LABELS[t]}</button>
          ))}
        </div>
        {a.in && <Num name="In length" suffix="s" value={a.in.ms / 1000} min={0.1} max={maxS} step={0.1} onChange={(s) => put({ in: { ...a.in!, ms: Math.round(s * 1000) } })} />}
      </div>
      <div className="space-y-2">
        <p className="text-xs font-semibold">Out</p>
        <div className="grid grid-cols-3 gap-1" role="group" aria-label="Text out">
          {TEXT_ANIMS_OUT.map((t) => (
            <button key={t} type="button" aria-pressed={outType === t} className={chip(outType === t)}
              onClick={() => put({ out: t === 'none' ? undefined : { type: t, ms: a.out?.ms ?? Math.min(600, clip.durationMs) } })}>{TEXT_OUT_LABELS[t]}</button>
          ))}
        </div>
        {a.out && <Num name="Out length" suffix="s" value={a.out.ms / 1000} min={0.1} max={maxS} step={0.1} onChange={(s) => put({ out: { ...a.out!, ms: Math.round(s * 1000) } })} />}
      </div>
      <div className="space-y-2">
        <p className="text-xs font-semibold">Loop (while on screen)</p>
        <div className="grid grid-cols-3 gap-1" role="group" aria-label="Text loop">
          {TEXT_ANIMS_LOOP.map((t) => (
            <button key={t} type="button" aria-pressed={loop === t} className={chip(loop === t)} onClick={() => put({ loop: t === 'none' ? undefined : t })}>{TEXT_LOOP_LABELS[t]}</button>
          ))}
        </div>
      </div>
    </div>
  );
}
