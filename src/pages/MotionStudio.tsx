// Template Studio: browse the motion template bank, customise a template in
// the browser and export it as a video or a still image. Nothing is uploaded:
// images stay on the customer's device and export happens in their browser.
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import toast from 'react-hot-toast';
import { ArrowLeft, Clapperboard, Download, Image as ImageIcon, Pause, Play, RotateCcw, Send, X } from 'lucide-react';
import { TEMPLATES, templateById } from '../motion/templates/index.ts';
import type { MotionTemplate } from '../motion/engine.ts';
import { drawFrame, loadImage, recordVideo, saveBlob, stillImage, videoFormat, type Images } from '../motion/player.ts';
import { catalogue } from '../data/motion/catalogue.ts';
import { SPEC_PRESETS } from '../data/motion/dimensions.ts';

const ORIENT = (t: MotionTemplate) => (t.height > t.width ? (t.height / t.width > 1.5 ? 'Vertical 9:16' : 'Portrait 4:5') : t.height === t.width ? 'Square 1:1' : 'Landscape 16:9');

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
  const [shape, setShape] = useState('All');
  const shapes = ['All', ...new Set(TEMPLATES.map(ORIENT))];
  const list = TEMPLATES.filter((t) => (shape === 'All' || ORIENT(t) === shape) && (!forId || t.deliverableId === forId || t.alsoFits.includes(forId)));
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
          Pick a template, type your words, add your photo or logo and download the video. Everything happens in your browser.
        </p>
        {forName && (
          <p className="mb-4 text-sm text-gray-700">
            Showing templates for <span className="font-medium">{forName}</span>. <Link to="/motion/templates" className="text-purple-700 underline">Show all</Link>
          </p>
        )}
        <div className="flex flex-wrap gap-2 mb-6">
          {shapes.map((s) => (
            <button key={s} onClick={() => setShape(s)} className={`px-3 py-1.5 rounded-full text-sm ${shape === s ? 'bg-purple-600 text-white' : 'bg-white border border-gray-200 text-gray-700 hover:bg-gray-50'}`}>{s}</button>
          ))}
        </div>
        {list.length === 0 ? (
          <p className="text-gray-600">No template for this format yet. <Link to="/motion" className="text-purple-700 underline">Send us a brief instead.</Link></p>
        ) : (
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-5">
            {list.map((t) => <Card key={t.id} tpl={t} />)}
          </div>
        )}
      </div>
    </div>
  );
}

function Card({ tpl }: { tpl: MotionTemplate }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [hover, setHover] = useState(false);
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
      drawFrame(c, tpl, {}, {}, ((now - start) / 1000) % tpl.duration);
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [hover, tpl]);
  const scale = 360 / Math.max(tpl.width, tpl.height);
  return (
    <Link
      to={`/motion/templates/${tpl.id}`}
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
        <p className="text-xs text-gray-500">{ORIENT(tpl)} · {tpl.duration}s{tpl.loop ? ' · loops' : ''}</p>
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
  const format = useMemo(() => videoFormat(), []);

  const cat = useMemo(() => catalogue(), []);
  const spec = SPEC_PRESETS.find((s) => s.id === tpl.specId);
  const fits = [tpl.deliverableId, ...tpl.alsoFits].map((id) => cat.deliverables.find((d) => d.id === id)).filter(Boolean);

  // Remember typed values (not images) per template on this device.
  useEffect(() => {
    localStorage.setItem(storeKey(tpl.id), JSON.stringify(values));
  }, [tpl.id, values]);

  // Load chosen images.
  useEffect(() => {
    let live = true;
    Promise.all(Object.entries(imageUrls).map(async ([k, url]) => [k, url ? await loadImage(url).catch(() => null) : null] as const)).then((pairs) => {
      if (live) setImages(Object.fromEntries(pairs));
    });
    return () => {
      live = false;
    };
  }, [imageUrls]);
  useEffect(() => () => Object.values(imageUrls).forEach((u) => u && URL.revokeObjectURL(u)), []); // eslint-disable-line react-hooks/exhaustive-deps

  // Paused: redraw whenever the scrubber or the content changes.
  useEffect(() => {
    const c = canvasRef.current;
    if (c && !playing) drawFrame(c, tpl, values, images, time);
  }, [playing, time, tpl, values, images]);

  // Playing: animation loop.
  useEffect(() => {
    const c = canvasRef.current;
    if (!c || !playing) return;
    clock.current = { start: performance.now(), offset: time };
    let raf = 0;
    const loop = (now: number) => {
      let t = clock.current.offset + (now - clock.current.start) / 1000;
      if (t > tpl.duration + (tpl.loop ? 0 : 1.2)) {
        clock.current = { start: now, offset: 0 };
        t = 0;
      }
      drawFrame(c, tpl, values, images, Math.min(t, tpl.duration));
      setTime(Math.min(t, tpl.duration));
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
    // `time` is only read when (re)starting playback.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playing, tpl, values, images]);

  const set = (k: string, v: string) => setValues((s) => ({ ...s, [k]: v }));
  const setImage = (k: string, file: File | null) => {
    setImageUrls((s) => {
      if (s[k]) URL.revokeObjectURL(s[k]);
      return { ...s, [k]: file ? URL.createObjectURL(file) : '' };
    });
  };
  const reset = () => {
    setValues({});
    Object.keys(imageUrls).forEach((k) => setImage(k, null));
  };
  const fileBase = `${tpl.id}-${new Date().toISOString().slice(0, 10)}`;

  const exportVideo = async () => {
    setExporting(0);
    const ctrl = new AbortController();
    abort.current = ctrl;
    try {
      const { blob, format: f } = await recordVideo(tpl, values, images, setExporting, ctrl.signal);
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
      saveBlob(await stillImage(tpl, values, images, playing ? tpl.posterTime : time), `${fileBase}.png`);
    } catch (e) {
      toast.error((e as Error).message);
    }
  };

  const vertical = tpl.height >= tpl.width;

  return (
    <div className="min-h-screen bg-gray-50">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <Link to="/motion/templates" className="inline-flex items-center gap-1 text-sm text-gray-600 hover:text-gray-900 mb-4"><ArrowLeft size={14} /> All templates</Link>
        <h1 className="text-2xl font-bold text-gray-900">{tpl.name}</h1>
        <p className="text-gray-600 mb-6 max-w-3xl">{tpl.description}</p>

        <div className={`grid gap-6 ${vertical ? 'lg:grid-cols-[minmax(0,420px)_1fr]' : 'lg:grid-cols-[minmax(0,1.4fr)_1fr]'}`}>
          {/* Preview (stays in view on desktop while the form scrolls) */}
          <div className="lg:sticky lg:top-20 self-start">
            <div className="bg-gray-900 rounded-xl p-3 flex items-center justify-center">
              <canvas
                ref={canvasRef}
                width={Math.round(tpl.width / 2)}
                height={Math.round(tpl.height / 2)}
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
                max={tpl.duration}
                step={0.01}
                value={time}
                onChange={(e) => {
                  setPlaying(false);
                  setTime(Number(e.target.value));
                }}
                className="flex-1 accent-purple-600"
                aria-label="Timeline"
              />
              <span className="text-xs text-gray-600 tabular-nums w-20 text-right">{time.toFixed(1)} / {tpl.duration}s</span>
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
                {tpl.width}×{tpl.height} px · {tpl.fps} fps · {tpl.duration} s{tpl.loop ? ' · loops' : ''} · silent.{' '}
                {format
                  ? `This browser records ${format.label}. Export takes about ${tpl.duration} seconds.`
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
                  {f.help && <p className="text-xs text-gray-500 mt-1">{f.help}</p>}
                </div>
              );
            })}
            <p className="text-xs text-gray-500">Your photos stay on this device. Text you type is remembered in this browser.</p>

            <div className="border-t pt-4">
              <p className="text-sm font-medium text-gray-900 mb-1">Works for</p>
              <ul className="text-sm text-gray-600 list-disc pl-5 space-y-0.5">
                {fits.map((d) => <li key={d!.id}>{d!.name}</li>)}
              </ul>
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
