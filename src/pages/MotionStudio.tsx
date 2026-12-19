// Template Studio: browse the motion template bank, customise a template in
// the browser and export it as a video or a still image. Nothing is uploaded:
// photos and video clips stay on the customer's device and export happens in
// their browser. Video templates come in several sizes, each with its own
// layout, and offer a choice of lengths.
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import toast from 'react-hot-toast';
import { ArrowLeft, Clapperboard, Download, Image as ImageIcon, Pause, Play, Printer, RotateCcw, Send, X } from 'lucide-react';
import { TEMPLATES, templateById } from '../motion/templates/index.ts';
import { type MotionTemplate, type Shape, durationOf, shapeOf, sized, sizesOf } from '../motion/engine.ts';
import { drawFrame, loadImage, loadVideo, pauseClips, recordVideo, saveBlob, stillImage, syncClips, videoFormat, type Images } from '../motion/player.ts';
import { catalogue } from '../data/motion/catalogue.ts';
import { SPEC_PRESETS } from '../data/motion/dimensions.ts';
import { AD_DESIGNS } from '../motion/ads/index.ts';

// Templates that have a print version at /print/:id (posters, flyers, billboards).
const HAS_PRINT = new Set(AD_DESIGNS.filter((a) => a.archetype.print).map((a) => a.id));

const SHAPE_LABEL: Record<Shape, string> = { vertical: 'Vertical 9:16', portrait: 'Portrait 4:5', square: 'Square 1:1', landscape: 'Landscape 16:9' };
const SHAPE_ORDER: Shape[] = ['vertical', 'portrait', 'square', 'landscape'];
const isVideoTemplate = (t: MotionTemplate) => t.fields.some((f) => f.type === 'video');

export default function MotionStudio() {
  const { id } = useParams();
  const tpl = id ? templateById(id) : undefined;
  if (id && !tpl)
    return (
      <div className="max-w-3xl mx-auto px-4 py-16 text-center">
        <p className="text-gray-700 mb-4">That template does not exist.</p>
        <Link to="/motion/templates" className="text-purple-700 underline">See all templates</Link>
      </div>
    );
  return tpl ? <Editor key={tpl.id} tpl={tpl} /> : <Gallery />;
}

// ---------------------------------------------------------------------------
// Gallery
// ---------------------------------------------------------------------------

function Gallery() {
  const [params] = useSearchParams();
  const forId = params.get('for');
  const [shape, setShape] = useState<Shape | 'All'>('All');
  const [kind, setKind] = useState<'All' | 'Animated' | 'Your video'>('All');
  const shapes = SHAPE_ORDER.filter((s) => TEMPLATES.some((t) => sizesOf(t).some((z) => z.key === s)));
  const list = TEMPLATES.filter(
    (t) =>
      (shape === 'All' || sizesOf(t).some((z) => z.key === shape)) &&
      (kind === 'All' || (kind === 'Your video') === isVideoTemplate(t)) &&
      (!forId || t.deliverableId === forId || t.alsoFits.includes(forId)),
  );
  const forName = forId ? catalogue().deliverables.find((d) => d.id === forId)?.name : null;

  return (
    <div className="min-h-screen bg-gray-50">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-12">
        <Link to="/motion" className="inline-flex items-center gap-1 text-sm text-gray-600 hover:text-gray-900 mb-4"><ArrowLeft size={14} /> Motion &amp; animation</Link>
        <div className="flex items-center gap-3 mb-2">
          <div className="w-10 h-10 bg-purple-100 rounded-full flex items-center justify-center"><Clapperboard size={20} className="text-purple-600" /></div>
          <h1 className="text-3xl font-bold text-gray-900">Motion templates</h1>
        </div>
        <p className="text-gray-600 mb-6 max-w-2xl">
          Pick a template, type your words, add your photo, logo or video clip and download the result. Video templates come in vertical, portrait, square and landscape, each laid out for that size. Everything happens in your browser.
        </p>
        <p className="mb-4 text-sm">
          <Link to="/print" className="inline-flex items-center gap-1 text-purple-700 hover:underline"><Printer size={14} /> Print designs: posters, flyers and billboards (PNG and PDF)</Link>
        </p>
        {forName && (
          <p className="mb-4 text-sm text-gray-700">
            Showing templates for <span className="font-medium">{forName}</span>. <Link to="/motion/templates" className="text-purple-700 underline">Show all</Link>
          </p>
        )}
        <div className="flex flex-wrap gap-2 mb-3">
          {(['All', 'Your video', 'Animated'] as const).map((k) => (
            <button key={k} onClick={() => setKind(k)} className={`px-3 py-1.5 rounded-full text-sm ${kind === k ? 'bg-gray-900 text-white' : 'bg-white border border-gray-200 text-gray-700 hover:bg-gray-50'}`}>
              {k === 'All' ? 'All templates' : k === 'Your video' ? 'Uses your video' : 'Animated only'}
            </button>
          ))}
        </div>
        <div className="flex flex-wrap gap-2 mb-6">
          {(['All', ...shapes] as const).map((s) => (
            <button key={s} onClick={() => setShape(s)} className={`px-3 py-1.5 rounded-full text-sm ${shape === s ? 'bg-purple-600 text-white' : 'bg-white border border-gray-200 text-gray-700 hover:bg-gray-50'}`}>{s === 'All' ? 'Any size' : SHAPE_LABEL[s]}</button>
          ))}
        </div>
        {list.length === 0 ? (
          <p className="text-gray-600">No template for this format yet. <Link to="/motion" className="text-purple-700 underline">Send us a brief instead.</Link></p>
        ) : (
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-5">
            {list.map((t) => <Card key={t.id} tpl={t} size={shape === 'All' ? null : shape} />)}
          </div>
        )}
      </div>
    </div>
  );
}

function Card({ tpl: base, size }: { tpl: MotionTemplate; size: Shape | null }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [hover, setHover] = useState(false);
  const tpl = useMemo(() => sized(base, size), [base, size]);
  const d = durationOf(tpl, {});
  const sizes = sizesOf(base);
  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    if (!hover) {
      drawFrame(c, tpl, {}, {}, tpl.posterTime);
      return;
    }
    let raf = 0;
    const start = performance.now();
    const loop = (now: number) => {
      drawFrame(c, tpl, {}, {}, ((now - start) / 1000) % d);
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [hover, tpl, d]);
  const scale = 360 / Math.max(tpl.width, tpl.height);
  return (
    <Link
      to={`/motion/templates/${tpl.id}${size ? `?size=${size}` : ''}`}
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => setHover(false)}
      onFocus={() => setHover(true)}
      onBlur={() => setHover(false)}
      className="group bg-white rounded-xl shadow hover:shadow-lg transition overflow-hidden flex flex-col"
    >
      <div className="bg-gray-900 flex items-center justify-center aspect-[4/5] overflow-hidden">
        <canvas ref={ref} width={Math.round(tpl.width * scale)} height={Math.round(tpl.height * scale)} className="max-w-full max-h-full" aria-label={`${tpl.name} preview`} />
      </div>
      <div className="p-3">
        <p className="font-medium text-gray-900 text-sm">{tpl.name}</p>
        <p className="text-xs text-gray-500">
          {sizes.length > 1 ? `${sizes.length} sizes` : SHAPE_LABEL[shapeOf(tpl.width, tpl.height)]} · {tpl.durations ? `${tpl.durations[0]}–${tpl.durations[tpl.durations.length - 1]}s` : `${d}s`}
          {tpl.loop ? ' · loops' : ''}
          {isVideoTemplate(tpl) ? ' · your video' : ''}
        </p>
      </div>
    </Link>
  );
}

// ---------------------------------------------------------------------------
// Editor
// ---------------------------------------------------------------------------

const storeKey = (id: string) => `nowopen.motion.${id}`;

function Editor({ tpl }: { tpl: MotionTemplate }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [params, setParams] = useSearchParams();
  const sizes = sizesOf(tpl);
  const sizeKey = sizes.find((z) => z.key === params.get('size'))?.key ?? sizes[0].key;
  const view = useMemo(() => sized(tpl, sizeKey), [tpl, sizeKey]);
  const chooseSize = (k: Shape) =>
    setParams((p) => {
      const n = new URLSearchParams(p);
      n.set('size', k);
      return n;
    }, { replace: true });
  const [values, setValues] = useState<Record<string, string>>(() => {
    try {
      return JSON.parse(localStorage.getItem(storeKey(tpl.id)) || '{}');
    } catch {
      return {};
    }
  });
  const [imageUrls, setImageUrls] = useState<Record<string, string>>({});
  const [images, setImages] = useState<Images>({});
  const [playing, setPlaying] = useState(true);
  const [time, setTime] = useState(0);
  const [exporting, setExporting] = useState<number | null>(null);
  const abort = useRef<AbortController | null>(null);
  const clock = useRef({ start: performance.now(), offset: 0 });
  const d = durationOf(tpl, values);
  const hasClip = Object.values(images).some((m) => m instanceof HTMLVideoElement);
  const withSound = hasClip && (values.sound ?? tpl.fields.find((f) => f.key === 'sound')?.default) !== 'Silent';
  const format = useMemo(() => videoFormat(withSound), [withSound]);
  const soundInExport = withSound && !!format?.audio;

  const cat = useMemo(() => catalogue(), []);
  const spec = SPEC_PRESETS.find((s) => s.id === view.specId);
  const fits = [tpl.deliverableId, ...tpl.alsoFits].map((id) => cat.deliverables.find((d) => d.id === id)).filter(Boolean);

  // Remember typed values (not images) per template on this device.
  useEffect(() => {
    localStorage.setItem(storeKey(tpl.id), JSON.stringify(values));
  }, [tpl.id, values]);

  // Load chosen images and video clips (each file is read once).
  const loaded = useRef<Record<string, { url: string; media: Promise<CanvasImageSource | null> }>>({});
  useEffect(() => {
    let live = true;
    Promise.all(
      Object.entries(imageUrls).map(async ([k, url]) => {
        if (!url) return [k, null] as const;
        if (loaded.current[k]?.url !== url) {
          const isVideo = tpl.fields.find((f) => f.key === k)?.type === 'video';
          const media = (isVideo ? loadVideo(url) : loadImage(url)).catch((e: Error) => {
            toast.error(e.message);
            return null;
          });
          loaded.current[k] = { url, media };
        }
        return [k, await loaded.current[k].media] as const;
      }),
    ).then((pairs) => {
      if (live) setImages(Object.fromEntries(pairs));
    });
    return () => {
      live = false;
    };
  }, [imageUrls, tpl.fields]);
  // Stop clips when leaving the page.
  const imagesRef = useRef(images);
  imagesRef.current = images;
  useEffect(() => () => pauseClips(imagesRef.current), []);
  useEffect(() => () => Object.values(imageUrls).forEach((u) => u && URL.revokeObjectURL(u)), []); // eslint-disable-line react-hooks/exhaustive-deps

  // Paused: redraw whenever the scrubber or the content changes. Clips are
  // seeked to the moment and redrawn once the seek lands.
  useEffect(() => {
    const c = canvasRef.current;
    if (!c || playing) return;
    const draw = () => drawFrame(c, view, values, images, time);
    syncClips(view, values, images, time, false);
    draw();
    const clips = Object.values(images).filter((m): m is HTMLVideoElement => m instanceof HTMLVideoElement);
    clips.forEach((v) => v.addEventListener('seeked', draw));
    return () => clips.forEach((v) => v.removeEventListener('seeked', draw));
  }, [playing, time, view, values, images]);

  // Playing: animation loop.
  useEffect(() => {
    const c = canvasRef.current;
    if (!c || !playing) return;
    clock.current = { start: performance.now(), offset: time };
    let raf = 0;
    const loop = (now: number) => {
      let t = clock.current.offset + (now - clock.current.start) / 1000;
      if (t > d + (tpl.loop ? 0 : 1.2)) {
        clock.current = { start: now, offset: 0 };
        t = 0;
      }
      syncClips(view, values, images, Math.min(t, d), true);
      drawFrame(c, view, values, images, Math.min(t, d));
      setTime(Math.min(t, d));
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => {
      cancelAnimationFrame(raf);
      pauseClips(images);
    };
    // `time` is only read when (re)starting playback.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playing, view, values, images, d]);

  const set = (k: string, v: string) => setValues((s) => ({ ...s, [k]: v }));
  const setImage = (k: string, file: File | null) => {
    if (file && file.size > 500e6) {
      toast.error('That file is over 500 MB. Trim or compress the clip first.');
      return;
    }
    setImageUrls((s) => {
      if (s[k]) URL.revokeObjectURL(s[k]);
      return { ...s, [k]: file ? URL.createObjectURL(file) : '' };
    });
  };
  const reset = () => {
    setValues({});
    Object.keys(imageUrls).forEach((k) => setImage(k, null));
  };
  const fileBase = `${tpl.id}${sizes.length > 1 ? `-${sizeKey}` : ''}-${new Date().toISOString().slice(0, 10)}`;

  const exportVideo = async () => {
    setExporting(0);
    const ctrl = new AbortController();
    abort.current = ctrl;
    try {
      const { blob, format: f } = await recordVideo(view, values, images, setExporting, ctrl.signal);
      saveBlob(blob, `${fileBase}.${f.ext}`);
      toast.success(`Video saved (${f.label}, ${(blob.size / 1e6).toFixed(1)} MB)`);
    } catch (e) {
      if ((e as Error).name !== 'AbortError') toast.error((e as Error).message || 'Export failed');
    } finally {
      setExporting(null);
      abort.current = null;
    }
  };

  const exportStill = async () => {
    try {
      saveBlob(await stillImage(view, values, images, playing ? Math.min(tpl.posterTime, d) : time), `${fileBase}.png`);
    } catch (e) {
      toast.error((e as Error).message);
    }
  };

  const vertical = view.height >= view.width;

  return (
    <div className="min-h-screen bg-gray-50">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <Link to="/motion/templates" className="inline-flex items-center gap-1 text-sm text-gray-600 hover:text-gray-900 mb-4"><ArrowLeft size={14} /> All templates</Link>
        <h1 className="text-2xl font-bold text-gray-900">{tpl.name}</h1>
        <p className="text-gray-600 mb-4 max-w-3xl">{tpl.description}</p>
        {sizes.length > 1 && (
          <div className="flex flex-wrap items-center gap-2 mb-6" role="group" aria-label="Size">
            <span className="text-sm text-gray-700 mr-1">Size:</span>
            {sizes.map((z) => (
              <button
                key={z.key}
                onClick={() => chooseSize(z.key)}
                aria-pressed={z.key === sizeKey}
                className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-lg text-sm border ${z.key === sizeKey ? 'bg-purple-600 border-purple-600 text-white' : 'bg-white border-gray-200 text-gray-700 hover:bg-gray-50'}`}
              >
                <span className={`inline-block border-2 rounded-sm ${z.key === sizeKey ? 'border-white' : 'border-gray-500'}`} style={{ width: (z.width / Math.max(z.width, z.height)) * 16, height: (z.height / Math.max(z.width, z.height)) * 16 }} />
                {SHAPE_LABEL[z.key]}
              </button>
            ))}
          </div>
        )}
        {sizes.length === 1 && <div className="mb-2" />}

        <div className={`grid gap-6 ${vertical ? 'lg:grid-cols-[minmax(0,420px)_1fr]' : 'lg:grid-cols-[minmax(0,1.4fr)_1fr]'}`}>
          {/* Preview (stays in view on desktop while the form scrolls) */}
          <div className="lg:sticky lg:top-20 self-start">
            <div className="bg-gray-900 rounded-xl p-3 flex items-center justify-center">
              <canvas
                ref={canvasRef}
                width={Math.round(view.width / 2)}
                height={Math.round(view.height / 2)}
                className="max-w-full h-auto rounded"
                style={{ maxHeight: '70vh' }}
                aria-label={`${tpl.name} preview`}
              />
            </div>
            <div className="flex items-center gap-3 mt-3">
              <button onClick={() => setPlaying((p) => !p)} className="p-2 rounded-lg bg-white border border-gray-200 hover:bg-gray-50" aria-label={playing ? 'Pause' : 'Play'}>
                {playing ? <Pause size={16} /> : <Play size={16} />}
              </button>
              <input
                type="range"
                min={0}
                max={d}
                step={0.01}
                value={time}
                onChange={(e) => {
                  setPlaying(false);
                  setTime(Number(e.target.value));
                }}
                className="flex-1 accent-purple-600"
                aria-label="Timeline"
              />
              <span className="text-xs text-gray-600 tabular-nums w-20 text-right">{time.toFixed(1)} / {d}s</span>
            </div>

            <div className="bg-white rounded-xl shadow p-4 mt-4 space-y-3">
              {exporting !== null ? (
                <div>
                  <p className="text-sm text-gray-700 mb-2">Recording… keep this tab open and visible.</p>
                  <div className="h-2 bg-gray-100 rounded"><div className="h-2 bg-purple-600 rounded" style={{ width: `${Math.round(exporting * 100)}%` }} /></div>
                  <button onClick={() => abort.current?.abort()} className="mt-2 text-sm text-gray-600 inline-flex items-center gap-1"><X size={14} /> Cancel</button>
                </div>
              ) : (
                <div className="flex flex-wrap gap-2">
                  <button
                    onClick={exportVideo}
                    disabled={!format}
                    className="inline-flex items-center gap-2 px-4 py-2 bg-purple-600 text-white rounded-lg text-sm font-medium hover:bg-purple-700 disabled:opacity-50"
                  >
                    <Download size={16} /> Download video{format ? ` (${format.ext.toUpperCase()})` : ''}
                  </button>
                  <button onClick={exportStill} className="inline-flex items-center gap-2 px-4 py-2 bg-white border border-gray-300 text-gray-700 rounded-lg text-sm hover:bg-gray-50">
                    <ImageIcon size={16} /> Still image (PNG)
                  </button>
                </div>
              )}
              <p className="text-xs text-gray-500">
                {view.width}×{view.height} px · {tpl.fps} fps · {d} s{tpl.loop ? ' · loops' : ''} · {soundInExport ? 'with the clip’s sound' : 'silent'}.{' '}
                {withSound && format && !format.audio && 'This browser cannot record sound, so the video will be silent. '}
                {format
                  ? `This browser records ${format.label}. Export takes about ${d} seconds.`
                  : 'This browser cannot record video; you can still save a still image.'}
                {format?.ext === 'webm' && ' Instagram, TikTok and WhatsApp may not accept WebM uploads — use Chrome, Edge or Safari for MP4.'}
              </p>
              {spec && spec.source !== 'industry_standard' && (
                <p className="text-xs text-amber-700 bg-amber-50 rounded p-2">
                  Sized for {spec.name}. {spec.source === 'media_owner_defined' ? 'Screen sizes, length and file rules differ by screen owner: confirm them before you book.' : 'Platforms change their specs; check before you post.'}
                </p>
              )}
            </div>
          </div>

          {/* Fields */}
          <div className="bg-white rounded-xl shadow p-5 space-y-4 self-start">
            <div className="flex items-center justify-between">
              <h2 className="font-semibold text-gray-900">Your content</h2>
              <button onClick={reset} className="text-xs text-gray-600 inline-flex items-center gap-1 hover:text-gray-900"><RotateCcw size={12} /> Reset</button>
            </div>
            {tpl.durations && (
              <div>
                <label htmlFor="f-__duration" className="block text-sm font-medium text-gray-700 mb-1">Length</label>
                <select id="f-__duration" value={d} onChange={(e) => { set('__duration', e.target.value); setTime(0); }} className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm">
                  {tpl.durations.map((x) => <option key={x} value={x}>{x} seconds</option>)}
                </select>
              </div>
            )}
            {tpl.fields.map((f) => {
              const val = values[f.key] ?? f.default ?? '';
              const id = `f-${f.key}`;
              return (
                <div key={f.key}>
                  <label htmlFor={id} className="block text-sm font-medium text-gray-700 mb-1">{f.label}</label>
                  {f.type === 'text' && (
                    <input id={id} value={val} maxLength={f.maxLength} onChange={(e) => set(f.key, e.target.value)} className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-purple-500 focus:border-transparent" />
                  )}
                  {f.type === 'longtext' && (
                    <textarea id={id} value={val} maxLength={f.maxLength} rows={5} onChange={(e) => set(f.key, e.target.value)} className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-purple-500 focus:border-transparent" />
                  )}
                  {f.type === 'select' && (
                    <select id={id} value={val} onChange={(e) => set(f.key, e.target.value)} className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm">
                      {f.options?.map((o) => <option key={o}>{o}</option>)}
                    </select>
                  )}
                  {f.type === 'color' && (
                    <div className="flex items-center gap-2">
                      <input id={id} type="color" value={val} onChange={(e) => set(f.key, e.target.value)} className="h-9 w-12 rounded border border-gray-300" />
                      <input value={val} onChange={(e) => set(f.key, e.target.value)} className="w-28 px-2 py-1.5 border border-gray-300 rounded text-sm font-mono" aria-label={`${f.label} hex`} />
                    </div>
                  )}
                  {f.type === 'image' && (
                    <div className="flex items-center gap-2">
                      <input id={id} type="file" accept="image/png,image/jpeg,image/webp" onChange={(e) => setImage(f.key, e.target.files?.[0] ?? null)} className="text-sm text-gray-700 file:mr-3 file:px-3 file:py-1.5 file:rounded file:border-0 file:bg-gray-100 file:text-gray-700" />
                      {imageUrls[f.key] && <button onClick={() => setImage(f.key, null)} className="text-xs text-gray-600 underline">Remove</button>}
                    </div>
                  )}
                  {f.type === 'video' && (
                    <div className="flex items-center gap-2">
                      <input id={id} type="file" accept="video/mp4,video/webm,video/quicktime,video/*" onChange={(e) => setImage(f.key, e.target.files?.[0] ?? null)} className="text-sm text-gray-700 file:mr-3 file:px-3 file:py-1.5 file:rounded file:border-0 file:bg-gray-100 file:text-gray-700" />
                      {imageUrls[f.key] && <button onClick={() => setImage(f.key, null)} className="text-xs text-gray-600 underline">Remove</button>}
                    </div>
                  )}
                  {f.help && <p className="text-xs text-gray-500 mt-1">{f.help}</p>}
                </div>
              );
            })}
            <p className="text-xs text-gray-500">Your photos and clips stay on this device. Text you type is remembered in this browser. The preview is muted; the clip’s sound goes into the download unless you choose Silent.</p>

            <div className="border-t pt-4">
              <p className="text-sm font-medium text-gray-900 mb-1">Works for</p>
              <ul className="text-sm text-gray-600 list-disc pl-5 space-y-0.5">
                {fits.map((d) => <li key={d!.id}>{d!.name}</li>)}
              </ul>
              {HAS_PRINT.has(tpl.id) && (
                <Link to={`/print/${tpl.id}`} className="mt-3 flex items-center gap-2 text-sm text-purple-700 hover:underline">
                  <Printer size={14} /> Print version: poster, flyer or billboard
                </Link>
              )}
              <Link to={`/motion?d=${encodeURIComponent(tpl.deliverableId)}`} className="mt-3 inline-flex items-center gap-2 text-sm text-purple-700 hover:underline">
                <Send size={14} /> Rather have it made for you? Send a brief
              </Link>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
