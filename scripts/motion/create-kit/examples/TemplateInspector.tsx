// Example: a React inspector panel for one template instance, with a live
// preview. Shows how the manifest-style summary maps to controls:
//   text → input, longtext → textarea, color → colour picker, select → select,
//   media slots → the editor's own asset picker (here: a file input for brevity).
// Replace the styling and the asset picker with the editor's components.
import { useEffect, useMemo, useRef, useState } from 'react';
import { type TemplateInstance, describeTemplate, renderInstance, validateInstance } from '../src/editorAdapter.ts';
import { templateById } from '../src/templates/index.ts';
import { loadImage, loadVideo } from '../src/player.ts';

export function TemplateInspector({ value, onChange }: { value: TemplateInstance; onChange: (next: TemplateInstance) => void }) {
  const tpl = templateById(value.templateId);
  const summary = useMemo(() => (tpl ? describeTemplate(tpl) : null), [tpl]);
  const [media, setMedia] = useState<Record<string, CanvasImageSource | null>>({});
  const canvas = useRef<HTMLCanvasElement>(null);
  const issues = validateInstance(value);

  // Simple looping preview. A real editor drives this from its own playhead.
  useEffect(() => {
    let raf = 0;
    const started = performance.now();
    const tick = () => {
      const c = canvas.current;
      const ctx = c?.getContext('2d');
      if (c && ctx) {
        const t = ((performance.now() - started) / 1000) % value.duration;
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.clearRect(0, 0, c.width, c.height);
        renderInstance(ctx, value, t, media, { width: c.width, height: c.height });
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [value, media]);

  if (!tpl || !summary) return <p>Unknown template.</p>;
  const size = summary.sizes.find((s) => s.key === value.size) ?? summary.sizes[0];
  const set = (key: string, v: string) => onChange({ ...value, values: { ...value.values, [key]: v } });

  return (
    <div>
      <canvas ref={canvas} width={size.width / 4} height={size.height / 4} style={{ width: '100%', aspectRatio: `${size.width} / ${size.height}` }} />
      <label>
        Size
        <select value={value.size} onChange={(e) => onChange({ ...value, size: e.target.value as TemplateInstance['size'] })}>
          {summary.sizes.map((s) => <option key={s.key} value={s.key}>{s.label || s.key} · {s.width}×{s.height}</option>)}
        </select>
      </label>
      <label>
        Length
        <select value={value.duration} onChange={(e) => onChange({ ...value, duration: Number(e.target.value) })}>
          {summary.durations.map((d) => <option key={d} value={d}>{d} seconds</option>)}
        </select>
      </label>
      {summary.slots.map((slot) => (
        <label key={slot.key}>
          {slot.label}
          <input
            type="file"
            accept={slot.kind === 'video' ? 'video/*' : 'image/*'}
            onChange={async (e) => {
              const f = e.target.files?.[0];
              if (!f) return;
              const url = URL.createObjectURL(f);
              const el = slot.kind === 'video' ? await loadVideo(url) : await loadImage(url);
              setMedia((m) => ({ ...m, [slot.key]: el }));
              // A real editor stores its own asset ID here, never the blob URL.
              onChange({ ...value, media: { ...value.media, [slot.key]: url } });
            }}
          />
          {slot.startKey && (
            <input type="number" min={0} step={0.1} value={value.values[slot.startKey] ?? '0'} onChange={(e) => set(slot.startKey!, e.target.value)} aria-label={`${slot.label}: start at (seconds)`} />
          )}
        </label>
      ))}
      {summary.fields.map((f) => (
        <label key={f.key}>
          {f.label}
          {f.type === 'longtext' ? (
            <textarea value={value.values[f.key] ?? ''} maxLength={f.maxLength} onChange={(e) => set(f.key, e.target.value)} />
          ) : f.type === 'color' ? (
            <input type="color" value={value.values[f.key] ?? '#000000'} onChange={(e) => set(f.key, e.target.value)} />
          ) : f.type === 'select' ? (
            <select value={value.values[f.key] ?? f.default} onChange={(e) => set(f.key, e.target.value)}>
              {f.options?.map((o) => <option key={o}>{o}</option>)}
            </select>
          ) : (
            <input value={value.values[f.key] ?? ''} maxLength={f.maxLength} onChange={(e) => set(f.key, e.target.value)} />
          )}
          {f.help && <small>{f.help}</small>}
        </label>
      ))}
      {issues.length > 0 && (
        <ul>
          {issues.map((i, n) => <li key={n}>{i.level}: {i.message}</li>)}
        </ul>
      )}
    </div>
  );
}
