import { FlipHorizontal2, FlipVertical2, Paintbrush, ClipboardPaste, RotateCcw } from 'lucide-react';

import type { DesignObject, ImageObject } from '../../lib/studio/designDocument';
import BackgroundRemover from './BackgroundRemover';
import {
  BLEND_LABELS, BLEND_MODES, MASK_LABELS, MASKS, readAdjustments, readBlend, readCrop, readMask,
  readOutline, readShadow, safeColour, isNeutralAdjustments,
  restoreOriginal, applyCutout,
  type Adjustments, type BlendMode, type CopiedStyle, type MaskShape, type Shadow,
} from '../../lib/studio/appearance';

/**
 * Appearance controls for one selected object (Create 2.0 stage 1): blend,
 * flip, shadow, outline, and for pictures adjustments, crop and mask.
 *
 * Every control writes a value the renderer already draws, through the same
 * `onChange` the rest of the properties panel uses, so each change is one
 * undo step and autosaves like any other edit. Nothing here is decoration
 * waiting for a later release.
 */

interface Props {
  object: DesignObject;
  onChange: (update: (o: DesignObject) => DesignObject) => void;
  copied: CopiedStyle | null;
  onCopyStyle: () => void;
  onPasteStyle: () => void;
}

const DEFAULT_SHADOW: Shadow = { x: 0, y: 0.012, blur: 0.025, colour: '#000000', opacity: 0.35 };

const box = 'rounded-lg border border-gray-200 dark:border-gray-800 p-2 space-y-2';
const label = 'block text-[11px] text-gray-500 mb-1';
const smallBtn = 'rounded-lg border border-gray-300 dark:border-gray-700 px-2 min-h-[32px] text-[11px] font-semibold disabled:opacity-40';

function Slider({ name, value, min, max, step, onChange, format }: {
  name: string; value: number; min: number; max: number; step: number;
  onChange: (v: number) => void; format?: (v: number) => string;
}) {
  return (
    <label className="block">
      <span className="flex justify-between text-[11px] text-gray-500 mb-0.5">
        <span>{name}</span>
        <span className="tabular-nums">{format ? format(value) : value}</span>
      </span>
      <input
        type="range" min={min} max={max} step={step} value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="w-full"
        aria-label={name}
      />
    </label>
  );
}

export default function AppearancePanel({ object, onChange, copied, onCopyStyle, onPasteStyle }: Props) {
  if (object.type === 'group') return null;
  const isImage = object.type === 'image';
  const canFlip = object.type === 'image' || object.type === 'shape' || object.type === 'icon';
  const set = (patch: Record<string, unknown>) => onChange((o) => ({ ...o, ...patch } as DesignObject));

  const shadow = readShadow(object.shadow);
  const outline = readOutline(object.outline);
  const blend = readBlend(object.blend);

  return (
    <div className="space-y-3" data-testid="appearance-panel">
      <div className={box}>
        <p className="text-[11px] font-semibold text-gray-700 dark:text-gray-200">Appearance</p>

        <label className="block">
          <span className={label}>Blend with what is underneath</span>
          <select
            value={blend}
            onChange={(e) => set({ blend: e.target.value === 'normal' ? undefined : (e.target.value as BlendMode) })}
            className="w-full rounded-lg border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-800 px-2 py-1.5 text-xs"
          >
            {BLEND_MODES.map((m) => <option key={m} value={m}>{BLEND_LABELS[m]}</option>)}
          </select>
        </label>

        {canFlip && (
          <div className="flex gap-1">
            <button
              type="button" className={`${smallBtn} flex flex-1 items-center justify-center gap-1`}
              aria-pressed={!!object.flipX} onClick={() => set({ flipX: !object.flipX || undefined })}
            >
              <FlipHorizontal2 size={13} /> Flip across
            </button>
            <button
              type="button" className={`${smallBtn} flex flex-1 items-center justify-center gap-1`}
              aria-pressed={!!object.flipY} onClick={() => set({ flipY: !object.flipY || undefined })}
            >
              <FlipVertical2 size={13} /> Flip down
            </button>
          </div>
        )}

        <label className="flex items-center gap-2 text-[11px] font-semibold">
          <input
            type="checkbox" checked={!!shadow}
            onChange={(e) => set({ shadow: e.target.checked ? DEFAULT_SHADOW : undefined })}
          />
          Shadow
        </label>
        {shadow && (
          <div className="space-y-1.5 pl-1">
            <input
              type="color" value={shadow.colour.length === 7 ? shadow.colour : '#000000'}
              onChange={(e) => set({ shadow: { ...shadow, colour: e.target.value } })}
              aria-label="Shadow colour"
              className="h-8 w-full cursor-pointer rounded-lg border border-gray-300 bg-white dark:border-gray-700 dark:bg-gray-800"
            />
            <Slider name="Across" min={-50} max={50} step={1} value={Math.round(shadow.x * 1000)} onChange={(v) => set({ shadow: { ...shadow, x: v / 1000 } })} />
            <Slider name="Down" min={-50} max={50} step={1} value={Math.round(shadow.y * 1000)} onChange={(v) => set({ shadow: { ...shadow, y: v / 1000 } })} />
            <Slider name="Softness" min={0} max={80} step={1} value={Math.round(shadow.blur * 1000)} onChange={(v) => set({ shadow: { ...shadow, blur: v / 1000 } })} />
            <Slider name="Strength" min={0} max={100} step={1} value={Math.round(shadow.opacity * 100)} format={(v) => `${v}%`} onChange={(v) => set({ shadow: { ...shadow, opacity: v / 100 } })} />
          </div>
        )}

        {/* Shapes already have their own outline control above. */}
        {(object.type === 'text' || object.type === 'image') && (
          <div>
            <span className={label}>{object.type === 'text' ? 'Letter outline' : 'Frame outline'}</span>
            <div className="flex items-center gap-2">
              <input
                type="color" value={safeColour(outline?.colour, '#111827').slice(0, 7)}
                onChange={(e) => set({ outline: { colour: e.target.value, width: outline?.width || 0.003 } })}
                aria-label="Outline colour"
                className="h-8 w-12 shrink-0 cursor-pointer rounded-lg border border-gray-300 bg-white dark:border-gray-700 dark:bg-gray-800"
              />
              <input
                type="range" min={0} max={object.type === 'text' ? 10 : 30} step={1}
                value={Math.round((outline?.width ?? 0) * 1000)}
                onChange={(e) => {
                  const width = Number(e.target.value) / 1000;
                  set({ outline: width > 0 ? { colour: outline?.colour ?? '#111827', width } : undefined });
                }}
                aria-label="Outline thickness"
                className="w-full"
              />
            </div>
          </div>
        )}
      </div>

      {isImage && (
        <BackgroundRemover
          image={object as ImageObject}
          onApply={(path) => onChange((o) => applyCutout(o as ImageObject, path) as DesignObject)}
          onRestore={() => onChange((o) => restoreOriginal(o as ImageObject) as DesignObject)}
        />
      )}

      {isImage && <PictureControls image={object as ImageObject} set={set} />}

      <div className="flex gap-1">
        <button type="button" onClick={onCopyStyle} className={`${smallBtn} flex flex-1 items-center justify-center gap-1`} title="Copy style (Ctrl+Alt+C)">
          <Paintbrush size={13} /> Copy style
        </button>
        <button
          type="button" onClick={onPasteStyle} disabled={!copied}
          className={`${smallBtn} flex flex-1 items-center justify-center gap-1`}
          title={copied ? 'Paste style (Ctrl+Alt+V)' : 'Copy a style from another object first.'}
        >
          <ClipboardPaste size={13} /> Paste style
        </button>
      </div>
    </div>
  );
}

function PictureControls({ image, set }: { image: ImageObject; set: (patch: Record<string, unknown>) => void }) {
  const adj = readAdjustments(image.adjust);
  const crop = readCrop(image.crop);
  const mask = readMask(image.mask);
  const setAdj = (patch: Adjustments) => {
    const next = { ...adj, ...patch };
    set({ adjust: isNeutralAdjustments(next) ? undefined : next });
  };

  return (
    <>
      <div className={box}>
        <div className="flex items-center justify-between">
          <p className="text-[11px] font-semibold text-gray-700 dark:text-gray-200">Crop</p>
          <button
            type="button" onClick={() => set({ crop: undefined })} disabled={!image.crop}
            className="flex items-center gap-1 text-[11px] text-gray-500 disabled:opacity-30" title="Back to the whole picture"
          >
            <RotateCcw size={11} /> Reset
          </button>
        </div>
        <Slider name="Zoom" min={100} max={500} step={5} value={Math.round(crop.zoom * 100)} format={(v) => `${v}%`} onChange={(v) => set({ crop: { ...crop, zoom: v / 100 } })} />
        <Slider name="Show more of the left or right" min={0} max={100} step={1} value={Math.round(crop.x * 100)} format={(v) => `${v}%`} onChange={(v) => set({ crop: { ...crop, x: v / 100 } })} />
        <Slider name="Show more of the top or bottom" min={0} max={100} step={1} value={Math.round(crop.y * 100)} format={(v) => `${v}%`} onChange={(v) => set({ crop: { ...crop, y: v / 100 } })} />
        <p className="text-[11px] text-gray-400">Your original picture is kept whole, so you can change the crop any time.</p>
      </div>

      <div className={box}>
        <p className="text-[11px] font-semibold text-gray-700 dark:text-gray-200">Frame shape</p>
        <div className="grid grid-cols-3 gap-1" role="radiogroup" aria-label="Frame shape">
          {MASKS.map((m: MaskShape) => (
            <button
              key={m} type="button" role="radio" aria-checked={mask.shape === m}
              onClick={() => set({ mask: m === 'none' ? undefined : { shape: m, feather: mask.feather } })}
              className={`rounded-md border px-1 py-1.5 text-[11px] ${mask.shape === m ? 'border-blue-500 bg-blue-50 font-semibold dark:bg-blue-950/40' : 'border-gray-300 dark:border-gray-700'}`}
            >
              {MASK_LABELS[m]}
            </button>
          ))}
        </div>
        {(mask.shape === 'circle' || mask.shape === 'ellipse') && (
          <Slider name="Soft edge" min={0} max={40} step={1} value={Math.round((mask.feather ?? 0) * 100)} format={(v) => `${v}%`} onChange={(v) => set({ mask: { ...mask, feather: v / 100 } })} />
        )}
      </div>

      <div className={box}>
        <div className="flex items-center justify-between">
          <p className="text-[11px] font-semibold text-gray-700 dark:text-gray-200">Adjust</p>
          <button
            type="button" onClick={() => set({ adjust: undefined })} disabled={!image.adjust}
            className="flex items-center gap-1 text-[11px] text-gray-500 disabled:opacity-30"
          >
            <RotateCcw size={11} /> Reset
          </button>
        </div>
        <Slider name="Brightness" min={0} max={200} step={1} value={Math.round(adj.brightness * 100)} format={(v) => `${v - 100 > 0 ? '+' : ''}${v - 100}`} onChange={(v) => setAdj({ brightness: v / 100 })} />
        <Slider name="Contrast" min={0} max={200} step={1} value={Math.round(adj.contrast * 100)} format={(v) => `${v - 100 > 0 ? '+' : ''}${v - 100}`} onChange={(v) => setAdj({ contrast: v / 100 })} />
        <Slider name="Saturation" min={0} max={300} step={1} value={Math.round(adj.saturation * 100)} format={(v) => `${v - 100 > 0 ? '+' : ''}${v - 100}`} onChange={(v) => setAdj({ saturation: v / 100 })} />
        <Slider name="Black and white" min={0} max={100} step={1} value={Math.round(adj.grayscale * 100)} format={(v) => `${v}%`} onChange={(v) => setAdj({ grayscale: v / 100 })} />
        <Slider name="Warm vintage" min={0} max={100} step={1} value={Math.round(adj.sepia * 100)} onChange={(v) => setAdj({ sepia: v / 100 })} />
        <Slider name="Blur" min={0} max={50} step={1} value={Math.round(adj.blur * 1000)} onChange={(v) => setAdj({ blur: v / 1000 })} />
      </div>
    </>
  );
}
