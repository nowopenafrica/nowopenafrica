/**
 * The Brand Spotlight, drawn at its true pixel size for one format.
 *
 * One component renders the preview AND the export (the exporter captures an
 * off-screen copy), so what an admin approves is what gets downloaded.
 * Everything is absolutely placed in output pixels: no responsive CSS, no
 * Tailwind, so a capture cannot reflow.
 *
 * Only confirmed facts are printed. Text that will not fit at its minimum
 * size is reported, never clipped silently.
 */
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { AtSign, Clock, Globe, Mail, MapPin, MessageCircle, Phone, Play } from 'lucide-react';
import { fontStack } from '../../../lib/design/typefaces';
import { contactLines, type ContactKind } from '../../../lib/spotlight/facts';
import { shrinkToFit } from '../../../lib/spotlight/fit';
import { SPOTLIGHT_FORMATS, type FormatKey } from '../../../lib/spotlight/formats';
import { galleryImages } from '../../../lib/spotlight/media';
import {
  copyText, factText, heroOf, logoOf, offerItems, videoOf, type MediaItem, type SpotlightProject,
} from '../../../lib/spotlight/types';

export const INK = '#172554';
export const BLUE = '#2563eb';
const NIGHT = '#0f172a';
const MUTED = '#475569';
const RULE = '#e2e8f0';
const SOFT = '#eff6ff';
const SUN = '#facc15';
const TAGLINE = 'Discover Business. Create Media. Promote Adverts. Grow with AI.';

export type CanvasVariant = 'full' | 'motion-cover' | 'end-card';

export interface CanvasReport { overflow: string[]; mediaErrors: string[] }

export interface SpotlightCanvasProps {
  project: SpotlightProject;
  format: FormatKey;
  /** PDF page, 0 or 1. */
  page?: number;
  variant?: CanvasVariant;
  qr: string | null;
  profileUrl: string | null;
  claimed: boolean;
  urlFor: (m: MediaItem) => string;
  onReport?: (r: CanvasReport) => void;
  /** Shown in the preview only: hints where something is missing. Never set for export. */
  hints?: boolean;
}

const SANS = fontStack('sans');
const MONO = fontStack('mono');

function headFace(p: SpotlightProject) {
  const key = p.design.headlineFace ?? 'editorial';
  return { fontFamily: fontStack(key), fontWeight: key === 'serif' ? 700 : 400 } as const;
}

// ── fitted text ─────────────────────────────────────────────────────────────

interface FitProps {
  k: string; text: string; max: number; min: number;
  x: number; y: number; w: number; h: number;
  style?: CSSProperties;
  report: (key: string, overflow: boolean) => void;
  align?: 'top' | 'bottom' | 'center';
}

function Fit({ k, text, max, min, x, y, w, h, style, report, align = 'top' }: FitProps) {
  const ref = useRef<HTMLDivElement>(null);
  const inner = useRef<HTMLDivElement>(null);
  const styleKey = JSON.stringify(style ?? {});
  useLayoutEffect(() => {
    const el = ref.current;
    const body = inner.current;
    if (!text.trim()) { report(k, false); return; }
    if (!el || !body) return;
    let alive = true;
    const run = () => {
      if (!alive) return;
      /*
       * Measured on the text block's own layout box, not the frame's
       * scrollHeight: with the text set to the bottom, descenders hang a few
       * pixels past the frame (always "too tall") while lines pushed out of
       * the TOP never count as scrollable at all.
       */
      const r = shrinkToFit((px) => {
        el.style.fontSize = `${px}px`;
        return body.offsetHeight <= el.clientHeight + 1 && body.scrollWidth <= el.clientWidth + 1;
      }, max, min);
      el.style.fontSize = `${r.px}px`;
      report(k, r.overflow && !!text.trim());
    };
    run();
    void document.fonts?.ready.then(run);
    return () => { alive = false; };
  }, [k, text, max, min, w, h, styleKey, report]);
  if (!text.trim()) return null;
  return (
    <div
      ref={ref}
      style={{
        position: 'absolute', left: x, top: y, width: w, height: h, overflow: 'hidden',
        display: 'flex', flexDirection: 'column',
        justifyContent: align === 'bottom' ? 'flex-end' : align === 'center' ? 'center' : 'flex-start',
        ...style,
      }}
    >
      {/* The bottom padding is room for descenders: tight display line-heights put g, y and p below the line box. */}
      <div ref={inner} style={{ whiteSpace: 'pre-line', overflowWrap: 'break-word', flex: 'none', paddingBottom: '0.14em' }}>{text}</div>
    </div>
  );
}

// ── pieces ──────────────────────────────────────────────────────────────────

function Abs({ x, y, w, h, style, children }: { x: number; y: number; w: number; h?: number; style?: CSSProperties; children?: ReactNode }) {
  return <div style={{ position: 'absolute', left: x, top: y, width: w, height: h, ...style }}>{children}</div>;
}

function issueLabel(p: SpotlightProject) {
  return p.design.issue ? `Nº ${String(p.design.issue).padStart(3, '0')}` : '';
}

function Kicker({ p, x, y, w, size, light = false }: { p: SpotlightProject; x: number; y: number; w: number; size: number; light?: boolean }) {
  const cat = p.facts.category?.confirmed ? factText(p.facts, 'category') : '';
  const city = p.facts.city?.confirmed ? factText(p.facts, 'city') : '';
  const chip = [cat, city].filter(Boolean).join(' · ');
  const issue = issueLabel(p);
  return (
    <Abs x={x} y={y} w={w} h={size * 1.9} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: size }}>
      <div style={{ fontFamily: MONO, fontWeight: 700, fontSize: size, letterSpacing: '0.16em', color: light ? '#bfdbfe' : BLUE, whiteSpace: 'nowrap' }}>
        NOWOPEN SPOTLIGHT{issue ? ` · ${issue}` : ''}
      </div>
      {chip && (
        <div style={{
          fontFamily: SANS, fontWeight: 600, fontSize: size * 0.92, color: light ? '#fff' : INK, whiteSpace: 'nowrap',
          overflow: 'hidden', textOverflow: 'ellipsis', maxWidth: w * 0.5,
          border: `${Math.max(1, size / 12)}px solid ${light ? 'rgba(255,255,255,.4)' : RULE}`, borderRadius: 999,
          padding: `${size * 0.28}px ${size * 0.8}px`, textTransform: 'uppercase', letterSpacing: '0.06em',
        }}>{chip}</div>
      )}
    </Abs>
  );
}

function Img({ m, urlFor, style, onError }: { m: MediaItem; urlFor: (m: MediaItem) => string; style?: CSSProperties; onError: (label: string) => void }) {
  return (
    <img
      src={urlFor(m)}
      crossOrigin="anonymous"
      alt=""
      draggable={false}
      onError={() => onError(m.note || m.storagePath || m.url || 'image')}
      style={{ width: '100%', height: '100%', objectFit: 'cover', objectPosition: `${m.focalX}% ${m.focalY}%`, display: 'block', ...style }}
    />
  );
}

function Hero({ p, x, y, w, h, radius, urlFor, onError, hints, badge }: {
  p: SpotlightProject; x: number; y: number; w: number; h: number; radius: number | string;
  urlFor: (m: MediaItem) => string; onError: (l: string) => void; hints?: boolean; badge: number;
}) {
  const hero = heroOf(p.media);
  const logo = logoOf(p.media);
  const hasVideo = !!videoOf(p.media);
  return (
    <Abs x={x} y={y} w={w} h={h} style={{ borderRadius: radius, overflow: 'hidden', background: SOFT }}>
      {hero ? <Img m={hero} urlFor={urlFor} onError={onError} /> : hints ? (
        <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', color: BLUE, fontFamily: SANS, fontSize: Math.max(14, w / 30), textAlign: 'center', padding: 24 }}>
          Add the business’s own photo
        </div>
      ) : null}
      {hasVideo && hero && (
        <div style={{
          position: 'absolute', right: badge * 0.4, bottom: badge * 0.4, width: badge, height: badge, borderRadius: 999,
          background: 'rgba(255,255,255,.92)', display: 'flex', alignItems: 'center', justifyContent: 'center',
          boxShadow: '0 8px 24px rgba(15,23,42,.25)',
        }}>
          <Play size={badge * 0.42} color={BLUE} fill={BLUE} style={{ marginLeft: badge * 0.06 }} />
        </div>
      )}
      {logo && (
        <div style={{
          position: 'absolute', left: badge * 0.4, bottom: badge * 0.4, width: badge * 1.1, height: badge * 1.1, borderRadius: 999,
          overflow: 'hidden', background: '#fff', border: `${badge * 0.06}px solid #fff`, boxShadow: '0 8px 24px rgba(15,23,42,.2)',
        }}>
          <Img m={logo} urlFor={urlFor} onError={onError} style={{ objectFit: 'cover', borderRadius: 999 }} />
        </div>
      )}
    </Abs>
  );
}

const ICON: Record<ContactKind, typeof Phone> = {
  instagram: AtSign, phone: Phone, whatsapp: MessageCircle, website: Globe, email: Mail, address: MapPin, hours: Clock,
};

function Contacts({ p, x, y, w, size, limit, wrap = true, color = INK, h }: {
  p: SpotlightProject; x: number; y: number; w: number; size: number; limit: number; wrap?: boolean; color?: string; h?: number;
}) {
  const lines = contactLines(p.facts, limit);
  if (!lines.length) return null;
  return (
    <Abs x={x} y={y} w={w} h={h} style={{
      display: 'flex', flexWrap: wrap ? 'wrap' : 'nowrap', flexDirection: wrap ? 'row' : 'column', alignContent: 'flex-start',
      gap: `${size * 0.5}px ${size * 1.3}px`, overflow: 'hidden', fontFamily: SANS, fontWeight: 400, fontSize: size, color,
    }}>
      {lines.map((l) => {
        const Icon = ICON[l.kind];
        return (
          <div key={l.kind} style={{ display: 'flex', alignItems: 'center', gap: size * 0.4, minWidth: 0, maxWidth: '100%' }}>
            <Icon size={size * 1.05} color={BLUE} strokeWidth={2.2} style={{ flex: 'none' }} />
            <span style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{l.text}</span>
          </div>
        );
      })}
    </Abs>
  );
}

function Mark({ size }: { size: number }) {
  return <img src="/brand/nowopen-mark.png" alt="NowOpen" width={size} height={size} style={{ width: size, height: size, borderRadius: size * 0.22, display: 'block', boxShadow: '0 0 0 1px rgba(255,255,255,.14)' }} />;
}

function Qr({ qr, size, hints }: { qr: string | null; size: number; hints?: boolean }) {
  return (
    <div style={{ width: size, height: size, background: '#fff', borderRadius: size * 0.1, padding: size * 0.06, flex: 'none', boxSizing: 'border-box' }}>
      {qr ? <img src={qr} alt="" style={{ width: '100%', height: '100%', display: 'block' }} /> : hints ? (
        <div style={{ width: '100%', height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', textAlign: 'center', fontFamily: SANS, fontSize: size * 0.1, color: MUTED }}>
          QR once the listing is live
        </div>
      ) : null}
    </div>
  );
}

function Footer({ p, x, y, w, h, s, qr, claimed, hints }: {
  p: SpotlightProject; x: number; y: number; w: number; h: number; s: number; qr: string | null; claimed: boolean; hints?: boolean;
}) {
  const claim = p.design.showClaimCta && !claimed;
  const pad = 30 * s;
  const qrSize = h - pad * 1.2;
  return (
    <Abs x={x} y={y} w={w} h={h} style={{ background: NIGHT, color: '#fff', display: 'flex', alignItems: 'center', gap: 22 * s, padding: `0 ${pad * 1.6}px`, boxSizing: 'border-box' }}>
      <Mark size={Math.min(72 * s, h * 0.6)} />
      <div style={{ flex: 1, minWidth: 0, fontFamily: SANS }}>
        <div style={{ fontSize: 24 * s, fontWeight: 800, letterSpacing: '-0.01em', whiteSpace: 'nowrap' }}>
          NowOpen Africa <span style={{ color: '#93c5fd', fontWeight: 600 }}>· Open for business</span>
        </div>
        <div style={{ fontSize: 16.5 * s, color: '#cbd5e1', marginTop: 4 * s, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{TAGLINE}</div>
        <div style={{ fontSize: 16.5 * s, marginTop: 4 * s, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
          <span style={{ color: '#fff', fontWeight: 600 }}>@nowopenafrica</span>
          {claim && <span style={{ color: SUN, fontWeight: 600 }}>{'  ·  '}Is this your business? Claim it free on NowOpen.</span>}
        </div>
      </div>
      <Qr qr={qr} size={qrSize} hints={hints} />
    </Abs>
  );
}

function Question({ p, x, y, w, h, s, report, maxPx, minPx }: {
  p: SpotlightProject; x: number; y: number; w: number; h: number; s: number;
  report: (k: string, o: boolean) => void; maxPx: number; minPx: number;
}) {
  const q = copyText(p.copy, 'question');
  if (!q) return null;
  const bg = p.design.accent || BLUE;
  const qm = Math.min(h * 0.9, 90 * s);
  return (
    <Abs x={x} y={y} w={w} h={h} style={{ background: bg, borderRadius: 22 * s, overflow: 'hidden' }}>
      <div style={{ position: 'absolute', left: 22 * s, top: -qm * 0.12, fontFamily: fontStack('editorial'), fontSize: qm, color: 'rgba(255,255,255,.28)', lineHeight: 1 }}>“</div>
      <Fit k="question" text={q} max={maxPx} min={minPx} x={70 * s} y={h * 0.12} w={w - 100 * s} h={h * 0.76} align="center" report={report}
        style={{ fontFamily: fontStack('editorial'), color: '#fff', lineHeight: 1.15 }} />
    </Abs>
  );
}

function Label({ x, y, w, size, children, color = BLUE }: { x: number; y: number; w: number; size: number; children: ReactNode; color?: string }) {
  return (
    <Abs x={x} y={y} w={w} style={{ fontFamily: MONO, fontWeight: 700, fontSize: size, letterSpacing: '0.16em', color, whiteSpace: 'nowrap' }}>
      {children}
    </Abs>
  );
}

function OfferList({ items, x, y, w, h, size, minSize, k, report, columns = 1 }: {
  items: string[]; x: number; y: number; w: number; h: number; size: number; minSize: number; k: string;
  report: (k: string, o: boolean) => void; columns?: number;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const key = items.join('\n');
  useLayoutEffect(() => {
    const el = ref.current;
    if (!items.length) { report(k, false); return; }
    if (!el) return;
    let alive = true;
    const run = () => {
      if (!alive) return;
      const r = shrinkToFit((px) => {
        el.style.fontSize = `${px}px`;
        const last = el.lastElementChild as HTMLElement | null;
        return !last || last.offsetTop + last.offsetHeight <= el.clientHeight + 1;
      }, size, minSize);
      el.style.fontSize = `${r.px}px`;
      report(k, r.overflow && items.length > 0);
    };
    run();
    void document.fonts?.ready.then(run);
    return () => { alive = false; };
  }, [key, size, minSize, h, w, k, report, items.length]);
  if (!items.length) return null;
  return (
    <div ref={ref} style={{
      position: 'absolute', left: x, top: y, width: w, height: h, overflow: 'hidden', fontFamily: SANS, color: INK,
      display: 'grid', gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))`, alignContent: 'start', columnGap: '1.2em', rowGap: '0.45em',
    }}>
      {items.map((it) => (
        <div key={it} style={{ display: 'flex', gap: '0.55em', alignItems: 'baseline', lineHeight: 1.2 }}>
          <span style={{ width: '0.42em', height: '0.42em', borderRadius: 999, background: BLUE, flex: 'none', transform: 'translateY(-0.12em)' }} />
          <span style={{ fontWeight: 600 }}>{it}</span>
        </div>
      ))}
    </div>
  );
}

// ── the canvas ──────────────────────────────────────────────────────────────

export default function SpotlightCanvas(props: SpotlightCanvasProps) {
  const { project: p, format, page = 0, variant = 'full', qr, claimed, urlFor, onReport, hints } = props;
  const spec = SPOTLIGHT_FORMATS[format];
  const overflow = useRef<Record<string, boolean>>({});
  const errors = useRef<Record<string, true>>({});
  const queued = useRef(false);
  const [, force] = useState(0);

  const flush = useCallback(() => {
    if (queued.current) return;
    queued.current = true;
    queueMicrotask(() => {
      queued.current = false;
      onReport?.({
        overflow: Object.entries(overflow.current).filter(([, v]) => v).map(([k]) => `${spec.label.toLowerCase()}${format === 'pdf' ? ` p${page + 1}` : ''}: ${k}`),
        mediaErrors: Object.keys(errors.current),
      });
    });
  }, [onReport, spec.label, format, page]);

  const report = useCallback((k: string, o: boolean) => {
    if (overflow.current[k] === o) return;
    overflow.current[k] = o;
    flush();
  }, [flush]);
  const onError = useCallback((label: string) => {
    if (errors.current[label]) return;
    errors.current[label] = true;
    flush();
    force((n) => n + 1);
  }, [flush]);

  // A replaced or removed picture must not keep blocking approval.
  const mediaKey = p.media.map((m) => `${m.id}:${m.storagePath ?? m.url ?? ''}`).join('|');
  useEffect(() => {
    if (!Object.keys(errors.current).length) return;
    errors.current = {};
    flush();
  }, [mediaKey, flush]);

  const name = factText(p.facts, 'name') || p.title;
  const headline = copyText(p.copy, 'headline') || name;
  const dek = copyText(p.copy, 'dek');
  const intro = copyText(p.copy, 'intro');
  const about = copyText(p.copy, 'about') || intro;
  const offers = offerItems(p.copy);
  const hf = headFace(p);
  const showHead = variant !== 'motion-cover';
  const W = spec.width; const H = spec.height;
  const shared = { p, urlFor, onError, hints };

  let body: ReactNode = null;

  if (variant === 'end-card') {
    const s = Math.min(W, H) / 1080;
    const qrSize = Math.round(Math.min(W, H) * 0.34);
    const landscape = W > H;
    body = (
      <>
        <Abs x={0} y={0} w={W} h={H} style={{ background: `linear-gradient(160deg, ${SOFT} 0%, #ffffff 55%)` }} />
        <Abs x={0} y={0} w={W} h={H} style={{
          display: 'flex', flexDirection: landscape ? 'row' : 'column', alignItems: 'center', justifyContent: 'center',
          gap: 56 * s, padding: 80 * s, boxSizing: 'border-box', textAlign: landscape ? 'left' : 'center',
        }}>
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: landscape ? 'flex-start' : 'center', gap: 22 * s, maxWidth: landscape ? W * 0.5 : W * 0.86 }}>
            <div style={{ fontFamily: MONO, fontWeight: 700, fontSize: 24 * s, letterSpacing: '0.16em', color: BLUE }}>FIND THEM ON NOWOPEN</div>
            <div style={{ ...hf, fontSize: 92 * s, lineHeight: 1.02, color: INK }}>{name}</div>
            {contactLines(p.facts, 4).map((l) => {
              const Icon = ICON[l.kind];
              return (
                <div key={l.kind} style={{ display: 'flex', alignItems: 'center', gap: 14 * s, fontFamily: SANS, fontSize: 32 * s, color: INK }}>
                  <Icon size={34 * s} color={BLUE} strokeWidth={2.2} /><span>{l.text}</span>
                </div>
              );
            })}
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 18 * s }}>
            <div style={{ boxShadow: '0 20px 60px rgba(37,99,235,.18)', borderRadius: qrSize * 0.1 }}><Qr qr={qr} size={qrSize} hints={hints} /></div>
            <div style={{ fontFamily: SANS, fontWeight: 600, fontSize: 26 * s, color: MUTED }}>Scan to visit their profile</div>
          </div>
        </Abs>
        <Abs x={0} y={H - 110 * s} w={W} h={110 * s} style={{ background: NIGHT, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 18 * s }}>
          <Mark size={58 * s} />
          <div style={{ fontFamily: SANS, color: '#fff', fontSize: 24 * s, fontWeight: 800 }}>NowOpen Africa <span style={{ color: '#93c5fd', fontWeight: 600 }}>· @nowopenafrica</span></div>
        </Abs>
      </>
    );
  } else if (format === 'portrait') {
    const M = 64;
    body = (
      <>
        <Kicker p={p} x={M} y={50} w={W - 2 * M} size={21} />
        {showHead && <Fit k="headline" text={headline} max={150} min={54} x={M} y={108} w={W - 2 * M} h={214} align="bottom" report={report} style={{ ...hf, color: INK, lineHeight: 1.0, letterSpacing: '-0.015em' }} />}
        {showHead && <Fit k="standfirst" text={dek} max={30} min={21} x={M} y={330} w={W - 2 * M} h={44} report={report} style={{ fontFamily: SANS, color: MUTED, lineHeight: 1.25 }} />}
        <Hero {...shared} x={M} y={392} w={W - 2 * M} h={452} radius={30} badge={92} />
        <Label x={M} y={872} w={560} size={17}>ABOUT</Label>
        <Fit k="about" text={intro || about} max={offers.length ? 25 : 28} min={18} x={M} y={904} w={offers.length ? 548 : W - 2 * M} h={160} report={report} style={{ fontFamily: SANS, color: INK, lineHeight: 1.42 }} />
        {offers.length > 0 && <Abs x={M + 580} y={872} w={2} h={190} style={{ background: RULE }} />}
        {offers.length > 0 && <Label x={M + 608} y={872} w={344} size={17}>WHAT THEY OFFER</Label>}
        <OfferList k="offer" items={offers.slice(0, 6)} x={M + 608} y={904} w={344} h={160} size={24} minSize={17} report={report} />
        <Question p={p} x={M} y={1078} w={W - 2 * M} h={84} s={1} report={report} maxPx={30} minPx={20} />
        <Contacts p={p} x={M} y={1176} w={W - 2 * M} size={20} limit={3} h={30} />
        <Footer p={p} x={0} y={1222} w={W} h={128} s={1} qr={qr} claimed={claimed} hints={hints} />
      </>
    );
  } else if (format === 'square') {
    const M = 60;
    body = (
      <>
        <Kicker p={p} x={M} y={44} w={W - 2 * M} size={19} />
        {showHead && <Fit k="headline" text={headline} max={124} min={46} x={M} y={94} w={W - 2 * M} h={168} align="bottom" report={report} style={{ ...hf, color: INK, lineHeight: 1.0, letterSpacing: '-0.015em' }} />}
        <Hero {...shared} x={M} y={282} w={W - 2 * M} h={418} radius={28} badge={84} />
        <OfferList k="offer" items={offers.slice(0, 3)} x={M} y={724} w={W - 2 * M} h={74} size={26} minSize={18} columns={3} report={report} />
        <Contacts p={p} x={M} y={818} w={W - 2 * M} size={20} limit={3} h={30} />
        <Abs x={M} y={866} w={W - 2 * M} h={2} style={{ background: RULE }} />
        <Fit k="cta" text={copyText(p.copy, 'cta') || `Find ${name} on NowOpen`} max={24} min={18} x={M} y={880} w={W - 2 * M} h={40} report={report} style={{ fontFamily: SANS, fontWeight: 600, color: BLUE }} />
        <Footer p={p} x={0} y={952} w={W} h={128} s={1} qr={qr} claimed={claimed} hints={hints} />
      </>
    );
  } else if (format === 'story') {
    const M = 72;
    body = (
      <>
        <Abs x={0} y={0} w={W} h={250} style={{ background: `linear-gradient(180deg, ${BLUE} 0%, #3b82f6 100%)` }} />
        <Abs x={0} y={1620} w={W} h={300} style={{ background: NIGHT }} />
        <Kicker p={p} x={M} y={272} w={W - 2 * M} size={22} />
        {showHead && <Fit k="headline" text={headline} max={176} min={60} x={M} y={324} w={W - 2 * M} h={292} align="bottom" report={report} style={{ ...hf, color: INK, lineHeight: 0.98, letterSpacing: '-0.02em' }} />}
        {showHead && <Fit k="standfirst" text={dek} max={34} min={24} x={M} y={628} w={W - 2 * M} h={50} report={report} style={{ fontFamily: SANS, color: MUTED, lineHeight: 1.2 }} />}
        <Hero {...shared} x={M} y={700} w={W - 2 * M} h={520} radius={36} badge={104} />
        <Abs x={M + 10} y={1246} w={W - 2 * M - 20} h={128} style={{ transform: 'rotate(-1.6deg)' }}>
          <Question p={p} x={0} y={0} w={W - 2 * M - 20} h={128} s={1.2} report={report} maxPx={40} minPx={26} />
        </Abs>
        <Fit k="offer" text={offers.slice(0, 4).join('  ·  ')} max={30} min={21} x={M} y={1400} w={W - 2 * M} h={44} report={report} style={{ fontFamily: SANS, fontWeight: 600, color: INK, whiteSpace: 'nowrap' }} />
        <Abs x={M} y={1466} w={W - 2 * M} h={134} style={{ background: SOFT, borderRadius: 26, display: 'flex', alignItems: 'center', gap: 22, padding: '0 22px', boxSizing: 'border-box' }}>
          <Mark size={78} />
          <div style={{ flex: 1, minWidth: 0, fontFamily: SANS, color: INK }}>
            <div style={{ fontSize: 30, fontWeight: 800, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{copyText(p.copy, 'cta') || `Find ${name} on NowOpen`} ↗</div>
            <div style={{ fontSize: 19, color: MUTED, marginTop: 4 }}>NowOpen Africa · Open for business · @nowopenafrica</div>
          </div>
          <Qr qr={qr} size={106} hints={hints} />
        </Abs>
      </>
    );
  } else if (format === 'landscape') {
    const L = Math.round(W * 0.55);
    const X = L + 64; const CW = W - X - 64;
    body = (
      <>
        <Hero {...shared} x={0} y={0} w={L} h={952} radius="0 0 44px 0" badge={104} />
        <Kicker p={p} x={X} y={60} w={CW} size={19} />
        {showHead && <Fit k="headline" text={headline} max={128} min={46} x={X} y={108} w={CW} h={268} align="bottom" report={report} style={{ ...hf, color: INK, lineHeight: 1.0, letterSpacing: '-0.015em' }} />}
        {showHead && <Fit k="standfirst" text={dek} max={28} min={20} x={X} y={386} w={CW} h={40} report={report} style={{ fontFamily: SANS, color: MUTED }} />}
        <Fit k="intro" text={intro} max={24} min={17} x={X} y={446} w={CW} h={168} report={report} style={{ fontFamily: SANS, color: INK, lineHeight: 1.45 }} />
        <OfferList k="offer" items={offers.slice(0, 6)} x={X} y={630} w={CW} h={100} size={22} minSize={16} columns={2} report={report} />
        <Question p={p} x={X} y={744} w={CW} h={92} s={1} report={report} maxPx={28} minPx={19} />
        <Contacts p={p} x={X} y={856} w={CW} size={19} limit={4} h={70} />
        <Footer p={p} x={0} y={952} w={W} h={128} s={1} qr={qr} claimed={claimed} hints={hints} />
      </>
    );
  } else {
    // PDF, A4 at 300 dpi, two pages.
    const s = W / 1080;
    const M = Math.round(84 * s);
    if (page === 0) {
      body = (
        <>
          <Abs x={0} y={0} w={W} h={Math.round(28 * s)} style={{ background: BLUE }} />
          <Kicker p={p} x={M} y={Math.round(80 * s)} w={W - 2 * M} size={Math.round(20 * s)} />
          {showHead && <Fit k="headline" text={headline} max={Math.round(160 * s)} min={Math.round(60 * s)} x={M} y={Math.round(140 * s)} w={W - 2 * M} h={Math.round(300 * s)} align="bottom" report={report} style={{ ...hf, color: INK, lineHeight: 0.98, letterSpacing: '-0.02em' }} />}
          {showHead && <Fit k="standfirst" text={dek} max={Math.round(32 * s)} min={Math.round(22 * s)} x={M} y={Math.round(452 * s)} w={W - 2 * M} h={Math.round(50 * s)} report={report} style={{ fontFamily: SANS, color: MUTED }} />}
          <Hero {...shared} x={M} y={Math.round(530 * s)} w={W - 2 * M} h={Math.round(560 * s)} radius={Math.round(30 * s)} badge={Math.round(96 * s)} />
          <Fit k="intro" text={intro} max={Math.round(30 * s)} min={Math.round(21 * s)} x={M} y={Math.round(1128 * s)} w={W - 2 * M} h={Math.round(220 * s)} report={report} style={{ fontFamily: fontStack('editorial'), color: INK, lineHeight: 1.38 }} />
          <Abs x={M} y={Math.round(1400 * s)} w={W - 2 * M} h={2 * s} style={{ background: RULE }} />
          <Abs x={M} y={Math.round(1420 * s)} w={W - 2 * M} style={{ fontFamily: SANS, fontSize: 18 * s, color: MUTED, display: 'flex', justifyContent: 'space-between' }}>
            <span>NowOpen Africa · Business Spotlight</span><span>nowopenafrica.com · @nowopenafrica</span>
          </Abs>
        </>
      );
    } else {
      const gallery = galleryImages(p.media).filter((m) => m.id !== heroOf(p.media)?.id).slice(0, 4);
      const gw = (W - 2 * M - 3 * 18 * s) / 4;
      body = (
        <>
          <Abs x={0} y={0} w={W} h={Math.round(28 * s)} style={{ background: BLUE }} />
          <Label x={M} y={Math.round(90 * s)} w={W} size={Math.round(19 * s)}>ABOUT {name.toUpperCase()}</Label>
          <Fit k="about" text={about} max={Math.round(30 * s)} min={Math.round(20 * s)} x={M} y={Math.round(136 * s)} w={W - 2 * M} h={Math.round(250 * s)} report={report} style={{ fontFamily: SANS, color: INK, lineHeight: 1.45 }} />
          {offers.length > 0 && <Label x={M} y={Math.round(420 * s)} w={W} size={Math.round(19 * s)}>WHAT THEY OFFER</Label>}
          <OfferList k="offer" items={offers.slice(0, 8)} x={M} y={Math.round(466 * s)} w={W - 2 * M} h={Math.round(190 * s)} size={Math.round(28 * s)} minSize={Math.round(19 * s)} columns={2} report={report} />
          {gallery.length > 0 && gallery.map((m, i) => (
            <Abs key={m.id} x={M + i * (gw + 18 * s)} y={Math.round(690 * s)} w={gw} h={gw * 1.15} style={{ borderRadius: 18 * s, overflow: 'hidden', background: SOFT }}>
              <Img m={m} urlFor={urlFor} onError={onError} />
            </Abs>
          ))}
          <Question p={p} x={M} y={Math.round(gallery.length ? 1010 : 720) * s} w={W - 2 * M} h={Math.round(120 * s)} s={s} report={report} maxPx={Math.round(36 * s)} minPx={Math.round(24 * s)} />
          <Label x={M} y={Math.round((gallery.length ? 1170 : 880) * s)} w={W} size={Math.round(19 * s)}>CONTACT</Label>
          <Contacts p={p} x={M} y={Math.round((gallery.length ? 1212 : 922) * s)} w={W - 2 * M} size={Math.round(24 * s)} limit={7} h={Math.round(170 * s)} />
          <Footer p={p} x={0} y={H - Math.round(150 * s)} w={W} h={Math.round(150 * s)} s={s} qr={qr} claimed={claimed} hints={hints} />
        </>
      );
    }
  }

  return (
    <div
      data-export-width={W}
      style={{ position: 'relative', width: W, height: H, background: '#fff', overflow: 'hidden', fontFamily: SANS, color: INK }}
    >
      {body}
    </div>
  );
}

/** The canvas scaled down to fit a column, for on-screen preview. */
export function SpotlightPreview(props: SpotlightCanvasProps & { maxWidth: number; maxHeight?: number }) {
  const spec = SPOTLIGHT_FORMATS[props.format];
  const scale = Math.min(props.maxWidth / spec.width, (props.maxHeight ?? Infinity) / spec.height, 1);
  return (
    <div style={{ width: spec.width * scale, height: spec.height * scale, position: 'relative', overflow: 'hidden', borderRadius: 8, boxShadow: '0 10px 40px rgba(15,23,42,.18)' }}>
      <div style={{ transform: `scale(${scale})`, transformOrigin: 'top left', width: spec.width, height: spec.height }}>
        <SpotlightCanvas {...props} />
      </div>
    </div>
  );
}
