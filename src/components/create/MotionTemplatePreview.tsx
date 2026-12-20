import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AlertTriangle, Clapperboard, Pause, Play, Upload, X } from 'lucide-react';
import { loadMotionKit, type MotionKit, type TemplateInstance } from '../../lib/create/motionKit';
import { SHAPE_LABELS, STATUS_LABELS, type MotionShape, type ShownMotionTemplate } from '../../lib/create/motionTemplates';
import { rememberTemplateStart } from '../../lib/studio/motionTemplateClip';
import { remixTemplate, type RemixResult } from '../../lib/create/brandRemix';
import RemixForBusiness from './RemixForBusiness';

/*
 * One motion template, playing live from its own code, with its words,
 * colours, size and length editable. A photo or clip chosen here is read from
 * this device only (an object URL): nothing is uploaded and nothing is saved.
 */
export default function MotionTemplatePreview({ template, initialShape, onClose }: {
  template: ShownMotionTemplate;
  initialShape: MotionShape | null;
  onClose: () => void;
}) {
  const navigate = useNavigate();
  const [kit, setKit] = useState<MotionKit | null>(null);
  const [failed, setFailed] = useState(false);
  const [inst, setInst] = useState<TemplateInstance | null>(null);
  const [playing, setPlaying] = useState(true);
  const [media, setMedia] = useState<Record<string, { url: string; el: HTMLVideoElement | HTMLImageElement }>>({});
  const canvas = useRef<HTMLCanvasElement | null>(null);
  const instRef = useRef<TemplateInstance | null>(null);
  const mediaRef = useRef(media);
  const clock = useRef({ t: 0, last: 0 });

  useEffect(() => {
    let live = true;
    loadMotionKit().then((k) => {
      if (!live) return;
      setKit(k);
      const size = template.sizes.some((s) => s.key === initialShape) ? initialShape ?? undefined : undefined;
      setInst(k.createInstance(template.id, { size }));
    }).catch(() => { if (live) setFailed(true); });
    return () => { live = false; };
  }, [template, initialShape]);

  useEffect(() => { instRef.current = inst; }, [inst]);
  useEffect(() => { mediaRef.current = media; }, [media]);
  useEffect(() => () => { for (const m of Object.values(mediaRef.current)) URL.revokeObjectURL(m.url); }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const tpl = useMemo(() => (kit ? kit.templateById(template.id) : undefined), [kit, template.id]);
  const summary = useMemo(() => (kit && tpl ? kit.describeTemplate(tpl) : null), [kit, tpl]);
  const size = template.sizes.find((s) => s.key === inst?.size) ?? template.sizes[0];

  useEffect(() => {
    if (!kit) return;
    let raf = 0;
    const frame = (now: number) => {
      const c = canvas.current;
      const i = instRef.current;
      const ctx = c?.getContext('2d');
      if (c && i && ctx) {
        const dt = clock.current.last ? (now - clock.current.last) / 1000 : 0;
        clock.current.last = now;
        if (playing) clock.current.t = (clock.current.t + dt) % i.duration;
        const t = clock.current.t;
        const drawn: Record<string, CanvasImageSource | null> = {};
        for (const [key, m] of Object.entries(mediaRef.current)) {
          if (m.el instanceof HTMLVideoElement) {
            const at = kit.clipSourceTime(i, key, t, Number.isFinite(m.el.duration) ? m.el.duration : undefined);
            const want = at ?? 0;
            if (Math.abs(m.el.currentTime - want) > 0.3) m.el.currentTime = want;
            if (playing && at !== null && m.el.paused) void m.el.play().catch(() => {});
            if ((!playing || at === null) && !m.el.paused) m.el.pause();
          }
          drawn[key] = m.el;
        }
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        try { kit.renderInstance(ctx, i, t, drawn, { width: c.width, height: c.height }); } catch { /* shown below as a failure */ }
      }
      raf = requestAnimationFrame(frame);
    };
    clock.current.last = 0;
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [kit, playing]);

  const setValue = (key: string, value: string) => setInst((i) => (i ? { ...i, values: { ...i.values, [key]: value } } : i));

  const pick = (key: string, kind: 'video' | 'image', file: File | undefined) => {
    if (!file) return;
    const url = URL.createObjectURL(file);
    let el: HTMLVideoElement | HTMLImageElement;
    if (kind === 'video') {
      const v = document.createElement('video');
      v.muted = true; v.playsInline = true; v.loop = false; v.preload = 'auto'; v.src = url;
      el = v;
    } else {
      const img = new Image();
      img.src = url;
      el = img;
    }
    setMedia((m) => {
      if (m[key]) URL.revokeObjectURL(m[key].url);
      return { ...m, [key]: { url, el } };
    });
  };

  // Remix for my business: the words and accent go into the instance (so they
  // carry into Video Studio); the logo is drawn from the business's own image.
  const remix = (r: RemixResult) => {
    setInst((i) => (i ? { ...i, values: { ...i.values, ...r.values } } : i));
    if (r.logo) {
      const { slot, url } = r.logo;
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.src = url;
      setMedia((m) => {
        if (m[slot]?.url.startsWith('blob:')) URL.revokeObjectURL(m[slot].url);
        return { ...m, [slot]: { url, el: img } };
      });
    }
  };

  const issues = kit && inst ? kit.validateInstance(inst).filter((x) => x.level === 'warning' && x.field) : [];
  const scale = 720 / Math.max(size.width, size.height);
  const input = 'w-full rounded-lg border border-gray-300 bg-white px-2.5 py-1.5 text-sm dark:border-gray-700 dark:bg-gray-900';

  return (
    <div className="fixed inset-0 z-[60] grid place-items-center bg-black/60 p-3 sm:p-6" role="dialog" aria-modal="true" aria-labelledby="motion-preview-title" data-testid="motion-preview">
      <div className="flex max-h-full w-full max-w-5xl flex-col overflow-hidden rounded-2xl bg-white shadow-xl dark:bg-gray-900">
        <div className="flex items-start justify-between gap-3 border-b border-gray-200 p-4 dark:border-gray-800">
          <div className="min-w-0">
            <h2 id="motion-preview-title" className="text-lg font-bold text-gray-900 dark:text-white">{template.name}</h2>
            <p className="text-xs text-gray-500 dark:text-gray-400">
              {template.group}
              {template.status !== 'published' ? <> · <span className="font-semibold text-amber-700 dark:text-amber-300">{STATUS_LABELS[template.status]}</span></> : null}
            </p>
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className="rounded-lg p-2 hover:bg-gray-100 dark:hover:bg-gray-800"><X size={18} /></button>
        </div>

        <div className="grid min-h-0 flex-1 gap-4 overflow-y-auto p-4 md:grid-cols-[minmax(0,1fr)_320px]">
          <div className="flex flex-col items-center gap-3">
            <div className="grid w-full place-items-center rounded-xl bg-gray-950 p-2" style={{ minHeight: 320 }}>
              {failed ? (
                <p className="p-6 text-center text-sm text-gray-300">The template code could not load. Check your connection and try again.</p>
              ) : (
                <canvas ref={canvas} width={Math.round(size.width * scale)} height={Math.round(size.height * scale)}
                  className="max-h-[60vh] max-w-full rounded" style={{ aspectRatio: `${size.width} / ${size.height}` }} aria-label={`${template.name} playing`} />
              )}
            </div>
            <button type="button" onClick={() => setPlaying((p) => !p)}
              className="inline-flex min-h-[40px] items-center gap-2 rounded-xl border border-gray-300 px-4 text-sm font-semibold dark:border-gray-700">
              {playing ? <><Pause size={14} /> Pause</> : <><Play size={14} /> Play</>}
            </button>
            <p className="max-w-md text-center text-xs text-gray-500 dark:text-gray-400">{template.description}</p>
          </div>

          <div className="space-y-4">
            {inst && summary && (
              <>
                <div className="grid grid-cols-2 gap-2">
                  <label className="text-xs font-semibold text-gray-700 dark:text-gray-300">Size
                    <select className={`${input} mt-1`} value={inst.size}
                      onChange={(e) => setInst((i) => (i ? { ...i, size: e.target.value as MotionShape } : i))}>
                      {template.sizes.map((s) => <option key={s.key} value={s.key}>{SHAPE_LABELS[s.key]}</option>)}
                    </select>
                  </label>
                  <label className="text-xs font-semibold text-gray-700 dark:text-gray-300">Length
                    <select className={`${input} mt-1`} value={inst.duration}
                      onChange={(e) => { clock.current.t = 0; setInst((i) => (i ? { ...i, duration: Number(e.target.value) } : i)); }}>
                      {summary.durations.map((d) => <option key={d} value={d}>{d} seconds</option>)}
                    </select>
                  </label>
                </div>

                {summary.slots.length > 0 && (
                  <fieldset className="space-y-2">
                    <legend className="text-xs font-semibold text-gray-700 dark:text-gray-300">Your photos and clips</legend>
                    {summary.slots.map((s) => (
                      <label key={s.key} className="flex cursor-pointer items-center gap-2 rounded-lg border border-dashed border-gray-300 px-3 py-2 text-xs hover:border-green-400 dark:border-gray-700">
                        <Upload size={14} className="shrink-0 text-gray-400" aria-hidden />
                        <span className="min-w-0 flex-1 truncate">{media[s.key] ? `${s.label}: added` : s.label}</span>
                        <input type="file" className="sr-only" accept={s.kind === 'video' ? 'video/*' : 'image/*'}
                          onChange={(e) => pick(s.key, s.kind, e.target.files?.[0])} />
                      </label>
                    ))}
                    <p className="text-[11px] text-gray-500 dark:text-gray-400">For this preview only: your files stay on this device and are not uploaded.</p>
                  </fieldset>
                )}

                <RemixForBusiness run={(b) => { const r = remixTemplate(summary.fields, summary.slots, b); remix(r); return r; }} />

                <fieldset className="space-y-3">
                  <legend className="text-xs font-semibold text-gray-700 dark:text-gray-300">Words and colours</legend>
                  {summary.fields.map((f) => {
                    const val = inst.values[f.key] ?? '';
                    const warn = issues.find((x) => x.field === f.key);
                    return (
                      <label key={f.key} className="block text-xs text-gray-700 dark:text-gray-300">
                        {f.label}
                        {f.type === 'longtext' ? (
                          <textarea className={`${input} mt-1`} rows={3} value={val} onChange={(e) => setValue(f.key, e.target.value)} />
                        ) : f.type === 'select' ? (
                          <select className={`${input} mt-1`} value={val} onChange={(e) => setValue(f.key, e.target.value)}>
                            {(f.options ?? []).map((o) => <option key={o} value={o}>{o}</option>)}
                          </select>
                        ) : f.type === 'color' ? (
                          <input type="color" className="mt-1 h-9 w-full cursor-pointer rounded-lg border border-gray-300 dark:border-gray-700" value={val || '#000000'} onChange={(e) => setValue(f.key, e.target.value)} />
                        ) : (
                          <input type="text" className={`${input} mt-1`} value={val} onChange={(e) => setValue(f.key, e.target.value)} />
                        )}
                        {f.help ? <span className="mt-0.5 block text-[11px] text-gray-500">{f.help}</span> : null}
                        {warn ? <span className="mt-0.5 block text-[11px] text-amber-700 dark:text-amber-300">{warn.message}</span> : null}
                      </label>
                    );
                  })}
                </fieldset>

                {template.notes?.length ? (
                  <div role="note" data-testid="template-notes" className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900 dark:border-amber-700 dark:bg-amber-950/40 dark:text-amber-200">
                    <p className="flex items-center gap-1.5 font-semibold"><AlertTriangle size={14} aria-hidden /> Check before you post</p>
                    <ul className="mt-1 list-disc space-y-1 pl-5">
                      {template.notes.map((n) => <li key={n}>{n}</li>)}
                    </ul>
                  </div>
                ) : null}

                <div className="space-y-2 rounded-xl bg-gray-50 p-3 dark:bg-gray-800">
                  <button type="button" data-testid="use-template"
                    onClick={() => {
                      rememberTemplateStart({ templateId: template.id, size: inst.size, duration: inst.duration, values: inst.values });
                      navigate(`/media/video?template=${encodeURIComponent(template.id)}&size=${inst.size}`);
                    }}
                    className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-green-600 px-4 text-sm font-semibold text-white hover:bg-green-700">
                    <Clapperboard size={16} aria-hidden /> Use this template
                  </button>
                  <p className="text-[11px] text-gray-600 dark:text-gray-300">
                    Opens in Video Studio with your words. Add your photos and clips there, then export the video.
                    {summary.slots.length > 0 ? ' Files you picked here stay on this device and are not carried over.' : ''}
                  </p>
                </div>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
