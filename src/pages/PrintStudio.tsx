// Print designs: posters, flyers, billboards and street-pole banners for the
// ten launch-campaign industries. These are static print deliverables, kept
// apart from motion templates. Everything happens in the browser: photos stay
// on the device, and the PNG or PDF is made here.
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import toast from 'react-hot-toast';
import { ArrowLeft, Clapperboard, Download, FileText, Printer, RotateCcw } from 'lucide-react';
import { KIND_LABEL, PLACEHOLDER_ASPECT, PRINT_DESIGNS, type PrintDesign, type PrintKind, drawPrint, paperSize, printDesignById } from '../print/designs.ts';
import { CUSTOM_MAX_MM, CUSTOM_MIN_MM, DEFAULT_BLEED_MM, DPI_CHOICES, type PaperId, type PrintPixels, printPixels } from '../print/sizes.ts';
import { jpegPdf, pngWithDpi } from '../print/pdf.ts';
import { loadImage, saveBlob, type Images } from '../motion/player.ts';
import { INDUSTRIES } from '../motion/ads/industries.ts';
import { catalogue } from '../data/motion/catalogue.ts';

export default function PrintStudio() {
  const { id } = useParams();
  const design = id ? printDesignById(id) : undefined;
  if (id && !design)
    return (
      <div className="max-w-3xl mx-auto px-4 py-16 text-center">
        <p className="text-gray-700 mb-4">That print design does not exist.</p>
        <Link to="/print" className="text-purple-700 underline">See all print designs</Link>
      </div>
    );
  return design ? <Editor key={design.id} p={design} /> : <Gallery />;
}

/** Trim size (mm) a design opens with in the gallery: its first paper, or a stand-in shape for custom sizes. */
function previewTrim(p: PrintDesign) {
  if (p.papers !== 'custom') return paperSize(p.papers[0], p.orientation);
  const a = PLACEHOLDER_ASPECT[p.orientation];
  return a >= 1 ? { w: 1000 * a, h: 1000 } : { w: 1000, h: 1000 / a };
}

function renderInto(canvas: HTMLCanvasElement, p: PrintDesign, values: Record<string, string>, img: Images, trim: { w: number; h: number }, bleed: number, longSide: number, guides: boolean) {
  const probe = printPixels({ trimW: trim.w, trimH: trim.h, bleed, dpi: 25.4 });
  const dpi = (longSide / Math.max(probe.pageW, probe.pageH)) * 25.4;
  const px = printPixels({ trimW: trim.w, trimH: trim.h, bleed, dpi });
  canvas.width = px.width;
  canvas.height = px.height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.clearRect(0, 0, px.width, px.height);
  drawPrint(ctx, p, values, img, px);
  if (guides) drawGuides(ctx, px);
}

function drawGuides(ctx: CanvasRenderingContext2D, px: PrintPixels) {
  ctx.save();
  ctx.lineWidth = Math.max(1, px.width / 600);
  ctx.setLineDash([6, 4]);
  ctx.strokeStyle = 'rgba(255,0,170,0.9)';
  ctx.strokeRect(px.trim.x, px.trim.y, px.trim.w, px.trim.h);
  ctx.strokeStyle = 'rgba(0,200,255,0.9)';
  ctx.strokeRect(px.safe.x, px.safe.y, px.safe.w, px.safe.h);
  ctx.restore();
}

// ---------------------------------------------------------------------------
// Gallery
// ---------------------------------------------------------------------------

const KINDS = Object.keys(KIND_LABEL) as PrintKind[];

function Gallery() {
  const [industry, setIndustry] = useState<string>('All');
  const [kind, setKind] = useState<PrintKind | 'All'>('All');
  const list = PRINT_DESIGNS.filter((p) => (industry === 'All' || p.industry.id === industry) && (kind === 'All' || p.kind === kind));
  return (
    <div className="min-h-screen bg-gray-50">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-12">
        <Link to="/motion/templates" className="inline-flex items-center gap-1 text-sm text-gray-600 hover:text-gray-900 mb-4"><ArrowLeft size={14} /> Motion templates</Link>
        <div className="flex items-center gap-3 mb-2">
          <div className="w-10 h-10 bg-purple-100 rounded-full flex items-center justify-center"><Printer size={20} className="text-purple-600" /></div>
          <h1 className="text-3xl font-bold text-gray-900">Print designs</h1>
        </div>
        <p className="text-gray-600 mb-6 max-w-2xl">
          Posters, flyers, billboards and street-pole banners for product launches and offers. Each one is the printed version of an animated template, with the same layout. Choose a paper size, or type the size your printer or media owner gives you, then download a PNG or a PDF with bleed. The brands shown are made-up placeholders.
        </p>
        <div className="flex flex-wrap gap-2 mb-3">
          {['All', ...INDUSTRIES.map((i) => i.id)].map((k) => (
            <button key={k} onClick={() => setIndustry(k)} className={`px-3 py-1.5 rounded-full text-sm ${industry === k ? 'bg-gray-900 text-white' : 'bg-white border border-gray-200 text-gray-700 hover:bg-gray-50'}`}>
              {k === 'All' ? 'All industries' : INDUSTRIES.find((i) => i.id === k)!.short}
            </button>
          ))}
        </div>
        <div className="flex flex-wrap gap-2 mb-6">
          {(['All', ...KINDS] as const).map((k) => (
            <button key={k} onClick={() => setKind(k)} className={`px-3 py-1.5 rounded-full text-sm ${kind === k ? 'bg-purple-600 text-white' : 'bg-white border border-gray-200 text-gray-700 hover:bg-gray-50'}`}>
              {k === 'All' ? 'Every kind' : KIND_LABEL[k]}
            </button>
          ))}
        </div>
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-5">
          {list.map((p) => <Card key={p.id} p={p} />)}
        </div>
      </div>
    </div>
  );
}

function Card({ p }: { p: PrintDesign }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    // Draw when the card scrolls into view.
    const io = new IntersectionObserver((es) => {
      if (es.some((e) => e.isIntersecting)) {
        renderInto(c, p, {}, {}, previewTrim(p), 0, 420, false);
        io.disconnect();
      }
    });
    io.observe(c);
    return () => io.disconnect();
  }, [p]);
  return (
    <Link to={`/print/${p.id}`} className="group bg-white rounded-xl shadow hover:shadow-lg transition overflow-hidden flex flex-col">
      <div className="bg-gray-200 flex items-center justify-center aspect-[4/5] overflow-hidden p-3">
        <canvas ref={ref} width={10} height={10} className="max-w-full max-h-full shadow" aria-label={`${p.name} preview`} />
      </div>
      <div className="p-3">
        <p className="font-medium text-gray-900 text-sm">{p.name}</p>
        <p className="text-xs text-gray-500">{KIND_LABEL[p.kind].replace(/s$/, '')} · {p.papers === 'custom' ? 'your size' : `${p.papers[0]}–${p.papers[p.papers.length - 1]}`}</p>
      </div>
    </Link>
  );
}

// ---------------------------------------------------------------------------
// Editor
// ---------------------------------------------------------------------------

const storeKey = (id: string) => `nowopen.print.${id}`;

interface Setup {
  paper: PaperId | 'custom';
  flip: boolean;
  customW: string;
  customH: string;
  bleed: string;
  dpi: number;
}

function Editor({ p }: { p: PrintDesign }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const saved = useMemo(() => {
    try {
      return JSON.parse(localStorage.getItem(storeKey(p.id)) || '{}') as { values?: Record<string, string>; setup?: Partial<Setup> };
    } catch {
      return {};
    }
  }, [p.id]);
  const [values, setValues] = useState<Record<string, string>>(saved.values ?? {});
  const [setup, setSetup] = useState<Setup>({
    paper: p.papers === 'custom' ? 'custom' : p.papers[0],
    flip: false,
    customW: '',
    customH: '',
    bleed: String(DEFAULT_BLEED_MM),
    dpi: p.papers === 'custom' ? 100 : 300,
    ...saved.setup,
  });
  const [guides, setGuides] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [imageUrls, setImageUrls] = useState<Record<string, string>>({});
  const [images, setImages] = useState<Images>({});

  useEffect(() => {
    localStorage.setItem(storeKey(p.id), JSON.stringify({ values, setup }));
  }, [p.id, values, setup]);

  useEffect(() => {
    let live = true;
    Promise.all(Object.entries(imageUrls).map(async ([k, url]) => [k, url ? await loadImage(url).catch((e: Error) => (toast.error(e.message), null)) : null] as const)).then((pairs) => {
      if (live) setImages(Object.fromEntries(pairs));
    });
    return () => {
      live = false;
    };
  }, [imageUrls]);
  useEffect(() => () => Object.values(imageUrls).forEach((u) => u && URL.revokeObjectURL(u)), []); // eslint-disable-line react-hooks/exhaustive-deps

  // Trim size in mm, or null while a custom size is missing or out of range.
  const bleed = Math.min(20, Math.max(0, parseFloat(setup.bleed) || 0));
  const trim = useMemo(() => {
    if (setup.paper === 'custom') {
      const w = parseFloat(setup.customW);
      const h = parseFloat(setup.customH);
      const ok = (x: number) => Number.isFinite(x) && x >= CUSTOM_MIN_MM && x <= CUSTOM_MAX_MM;
      return ok(w) && ok(h) ? { w, h } : null;
    }
    const s = paperSize(setup.paper, p.orientation);
    return setup.flip ? { w: s.h, h: s.w } : s;
  }, [setup, p.orientation]);
  const full = trim ? printPixels({ trimW: trim.w, trimH: trim.h, bleed, dpi: setup.dpi }) : null;

  useEffect(() => {
    const c = canvasRef.current;
    if (!c) return;
    renderInto(c, p, values, images, trim ?? previewTrim(p), trim ? bleed : 0, 1200, guides);
  }, [p, values, images, trim, bleed, guides]);

  const set = (k: string, v: string) => setValues((o) => ({ ...o, [k]: v }));
  const setS = (patch: Partial<Setup>) => setSetup((o) => ({ ...o, ...patch }));
  const setImage = (k: string, file: File | null) => setImageUrls((o) => ({ ...o, [k]: file ? URL.createObjectURL(file) : '' }));
  const reset = () => {
    setValues({});
    setImageUrls({});
  };

  const sizeName = trim ? `${setup.paper === 'custom' ? `${trim.w}x${trim.h}mm` : setup.paper}` : '';
  async function exportAs(kind: 'png' | 'pdf') {
    if (!trim || !full) return;
    setBusy(kind === 'png' ? 'Making the PNG…' : 'Making the PDF…');
    await new Promise((r) => setTimeout(r, 30));
    try {
      const c = document.createElement('canvas');
      c.width = full.width;
      c.height = full.height;
      const ctx = c.getContext('2d');
      if (!ctx) throw new Error('canvas');
      drawPrint(ctx, p, values, images, full);
      const blob = await new Promise<Blob | null>((res) => c.toBlob(res, kind === 'png' ? 'image/png' : 'image/jpeg', 0.92));
      c.width = c.height = 1;
      if (!blob) throw new Error('blob');
      const bytes = new Uint8Array(await blob.arrayBuffer());
      const base = `${p.id}-${sizeName}`;
      if (kind === 'png') saveBlob(new Blob([pngWithDpi(bytes, full.dpi)], { type: 'image/png' }), `${base}.png`);
      else saveBlob(new Blob([jpegPdf({ jpeg: bytes, pxW: full.width, pxH: full.height, pageW: full.pageW, pageH: full.pageH, bleed, title: p.name })], { type: 'application/pdf' }), `${base}.pdf`);
    } catch {
      toast.error('This browser could not make a file this large. Choose a lower resolution and try again.');
    } finally {
      setBusy(null);
    }
  }

  const cat = useMemo(() => catalogue(), []);
  const staticOf = cat.deliverables.find((d) => d.id === p.staticOf);
  const landscapeView = (trim ?? previewTrim(p)).w > (trim ?? previewTrim(p)).h;

  return (
    <div className="min-h-screen bg-gray-50">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <Link to="/print" className="inline-flex items-center gap-1 text-sm text-gray-600 hover:text-gray-900 mb-4"><ArrowLeft size={14} /> All print designs</Link>
        <h1 className="text-2xl font-bold text-gray-900">{p.name}</h1>
        <p className="text-gray-600 mb-6 max-w-3xl">{p.description}</p>

        <div className={`grid gap-6 ${landscapeView ? 'lg:grid-cols-[minmax(0,1.4fr)_1fr]' : 'lg:grid-cols-[minmax(0,460px)_1fr]'}`}>
          <div className="lg:sticky lg:top-20 self-start">
            <div className="bg-gray-200 rounded-xl p-4 flex items-center justify-center relative">
              <canvas ref={canvasRef} className="max-w-full h-auto shadow" style={{ maxHeight: '70vh' }} aria-label={`${p.name} preview`} />
              {!trim && <p className="absolute inset-x-4 bottom-4 text-center text-sm bg-white/90 rounded p-2 text-gray-800">Enter the size from your printer or media owner to download.</p>}
            </div>
            <label className="mt-2 inline-flex items-center gap-2 text-xs text-gray-700">
              <input type="checkbox" checked={guides} onChange={(e) => setGuides(e.target.checked)} />
              Show guides: <span className="text-pink-600">trim edge</span> and <span className="text-sky-600">safe area</span> (not printed)
            </label>

            <div className="bg-white rounded-xl shadow p-4 mt-4 space-y-3">
              <div className="grid grid-cols-2 gap-3">
                {p.papers !== 'custom' ? (
                  <div>
                    <label htmlFor="p-paper" className="block text-sm font-medium text-gray-700 mb-1">Paper</label>
                    <select id="p-paper" value={setup.paper} onChange={(e) => setS({ paper: e.target.value as PaperId })} className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm">
                      {p.papers.map((x) => {
                        const s = paperSize(x, p.orientation);
                        return <option key={x} value={x}>{x} · {s.w}×{s.h} mm</option>;
                      })}
                    </select>
                    <label className="mt-1 inline-flex items-center gap-2 text-xs text-gray-700">
                      <input type="checkbox" checked={setup.flip} onChange={(e) => setS({ flip: e.target.checked })} /> Turn sideways
                    </label>
                  </div>
                ) : (
                  <div className="col-span-2">
                    <p className="block text-sm font-medium text-gray-700 mb-1">Finished size (mm)</p>
                    <div className="flex items-center gap-2">
                      <input aria-label="Width in mm" inputMode="decimal" placeholder="Width" value={setup.customW} onChange={(e) => setS({ customW: e.target.value })} className="w-28 px-3 py-2 border border-gray-300 rounded-lg text-sm" />
                      <span className="text-gray-500">×</span>
                      <input aria-label="Height in mm" inputMode="decimal" placeholder="Height" value={setup.customH} onChange={(e) => setS({ customH: e.target.value })} className="w-28 px-3 py-2 border border-gray-300 rounded-lg text-sm" />
                    </div>
                    <p className="text-xs text-gray-500 mt-1">
                      {p.kind === 'Printed lamppost banner' ? 'Street-pole banner' : 'Billboard'} sizes differ from site to site: use the size from your printer or media owner ({CUSTOM_MIN_MM}–{CUSTOM_MAX_MM} mm).
                    </p>
                  </div>
                )}
                <div>
                  <label htmlFor="p-dpi" className="block text-sm font-medium text-gray-700 mb-1">Resolution</label>
                  <select id="p-dpi" value={setup.dpi} onChange={(e) => setS({ dpi: Number(e.target.value) })} className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm">
                    {DPI_CHOICES.map((x) => <option key={x} value={x}>{x} dpi</option>)}
                  </select>
                </div>
                <div>
                  <label htmlFor="p-bleed" className="block text-sm font-medium text-gray-700 mb-1">Bleed (mm)</label>
                  <input id="p-bleed" inputMode="decimal" value={setup.bleed} onChange={(e) => setS({ bleed: e.target.value })} className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm" />
                  <p className="text-xs text-gray-500 mt-1">Ask your printer; 3 mm is common.</p>
                </div>
              </div>
              {full && trim && (
                <p className="text-xs text-gray-600">
                  Finished {trim.w}×{trim.h} mm, page with bleed {+full.pageW.toFixed(1)}×{+full.pageH.toFixed(1)} mm · {full.width.toLocaleString()}×{full.height.toLocaleString()} px at {full.dpi} dpi.
                  {full.reduced && <span className="text-amber-700"> That is lower than you chose: a browser cannot make an image this large at {setup.dpi} dpi. Ask your printer what resolution they need for this size.</span>}
                </p>
              )}
              <div className="flex flex-wrap gap-2">
                <button onClick={() => exportAs('pdf')} disabled={!trim || !!busy} className="inline-flex items-center gap-2 px-4 py-2 bg-purple-600 text-white rounded-lg text-sm font-medium hover:bg-purple-700 disabled:opacity-50">
                  <FileText size={16} /> Download PDF
                </button>
                <button onClick={() => exportAs('png')} disabled={!trim || !!busy} className="inline-flex items-center gap-2 px-4 py-2 bg-white border border-gray-300 text-gray-700 rounded-lg text-sm hover:bg-gray-50 disabled:opacity-50">
                  <Download size={16} /> Download PNG
                </button>
                {busy && <span className="text-sm text-gray-600 self-center">{busy}</span>}
              </div>
              <p className="text-xs text-amber-800 bg-amber-50 rounded p-2">
                The PDF holds one RGB image with the bleed and trim size marked. Colours are not converted to CMYK and there are no crop marks: check with your printer that they accept an RGB PDF, and ask for a proof before a large run.
              </p>
            </div>
          </div>

          <div className="bg-white rounded-xl shadow p-5 space-y-4 self-start">
            <div className="flex items-center justify-between">
              <h2 className="font-semibold text-gray-900">Your content</h2>
              <button onClick={reset} className="text-xs text-gray-600 inline-flex items-center gap-1 hover:text-gray-900"><RotateCcw size={12} /> Reset</button>
            </div>
            {p.fields.map((f) => {
              const val = values[f.key] ?? f.default ?? '';
              const id = `f-${f.key}`;
              return (
                <div key={f.key}>
                  <label htmlFor={id} className="block text-sm font-medium text-gray-700 mb-1">{f.label}</label>
                  {f.type === 'text' && <input id={id} value={val} maxLength={f.maxLength} onChange={(e) => set(f.key, e.target.value)} className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-purple-500 focus:border-transparent" />}
                  {f.type === 'longtext' && <textarea id={id} value={val} maxLength={f.maxLength} rows={5} onChange={(e) => set(f.key, e.target.value)} className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-purple-500 focus:border-transparent" />}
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
            <p className="text-xs text-gray-500">Your photos stay on this device; use large, sharp photos for print. Text you type is remembered in this browser.</p>
            <div className="border-t pt-4 text-sm text-gray-600 space-y-2">
              <p><span className="font-medium text-gray-900">What this is:</span> {p.kind.toLowerCase()} — the print product listed with {staticOf ? <em>{staticOf.name}</em> : 'its animated counterpart'} in the catalogue.</p>
              <Link to={`/motion/templates/${p.id}`} className="inline-flex items-center gap-2 text-purple-700 hover:underline"><Clapperboard size={14} /> The animated version of this design</Link>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
