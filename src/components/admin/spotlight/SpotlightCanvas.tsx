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
import { AtSign, Clock, Globe, Mail, MapPin, MessageCircle, Phone } from 'lucide-react';
import { fontStack } from '../../../lib/design/typefaces';
import { contactLines, type ContactKind } from '../../../lib/spotlight/facts';
import { displayHeadline, displayIntro, displayOffers } from '../../../lib/spotlight/display';
import type { LiveSource } from '../../../lib/spotlight/liveInstagram';
import { shrinkToFit } from '../../../lib/spotlight/fit';
import { stack } from '../../../lib/spotlight/stack';
import { SPOTLIGHT_FORMATS, type FormatKey } from '../../../lib/spotlight/formats';
import { aspectOf, featuredVisual, fitFor, galleryImages, orientationOf } from '../../../lib/spotlight/media';
import {
  copyText, factText, heroOf, logoOf, videoOf, type MediaItem, type SpotlightProject,
} from '../../../lib/spotlight/types';

/*
 * NowOpen Africa design system (design-systems/nowopen-africa/DESIGN.md):
 * white canvas, Ink text, ONE blue, Blue Tint as the only large blue field,
 * 1px rules instead of shadows, radii 10/14/20, one typeface (Coolvetica).
 * Green, red and amber mean open / closed / unconfirmed and are never decoration.
 */
export const INK = '#111827';
export const BLUE = '#2563eb';
const MUTED = '#4b5563';
const RULE = '#e5e7eb';
const SOFT = '#eff6ff';
const SURFACE = '#f9fafb';
const RING = `1px solid ${RULE}`;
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
  /** Preview only: play the business's video in the frame. Exports always use the still. */
  live?: boolean;
  /** Preview only: the admin pressed Play preview — sound on, platform player pressable. */
  playing?: boolean;
  /** Preview only: playable files for Instagram posts, by media id (memory only, never saved). */
  liveSources?: Record<string, LiveSource>;
}

/** Coolvetica does display and text work through weight and size; there is no second face. */
const BRAND = fontStack('coolvetica');
const SANS = BRAND;
const MONO = BRAND;
const HEAD = { fontFamily: BRAND, fontWeight: 700 } as const;
/** Headline leading and tracking from the system: --leading-tight 1.15, --tracking-display -0.01em. */
const HEAD_SET = { lineHeight: 1.15, letterSpacing: '-0.01em' } as const;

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
      data-fit={k}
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
          fontFamily: SANS, fontWeight: 700, fontSize: size * 0.92, color: light ? '#fff' : INK, whiteSpace: 'nowrap',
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
      style={{ width: '100%', height: '100%', objectFit: 'cover', objectPosition: `${m.focalX}% ${m.focalY}%`, display: 'block', maxWidth: 'none', maxHeight: 'none', ...style }}
    />
  );
}

/**
 * The business's picture in a frame of any shape. Close in shape: fill the
 * frame around the focal point. Far apart (a 9:16 Reel in a wide frame, a
 * banner in a tall one): the whole picture over a blurred copy of itself, so
 * the subject is never cut off and there are no dead bars. Matches the video
 * exporter's blur-fill (blur 3% of the frame, brightness 85%).
 */
function MediaFill({ m, urlFor, onError, w, h }: { m: MediaItem; urlFor: (m: MediaItem) => string; onError: (l: string) => void; w: number; h: number }) {
  const fit = fitFor(aspectOf(m), w / h);
  if (fit === 'cover') return <Img m={m} urlFor={urlFor} onError={onError} />;
  const blur = Math.max(8, Math.round(Math.max(w, h) * 0.03));
  return (
    <>
      <Img m={m} urlFor={urlFor} onError={onError} style={{
        position: 'absolute', left: -blur * 3, top: -blur * 3, width: w + blur * 6, height: h + blur * 6,
        objectPosition: '50% 50%', filter: `blur(${blur}px) brightness(85%)`,
      }} />
      <Img m={m} urlFor={urlFor} onError={onError} style={{ position: 'absolute', left: 0, top: 0, objectFit: 'contain', objectPosition: '50% 50%' }} />
    </>
  );
}

/** A business's logo is never cropped: whole, on a white tile shaped to the logo (square up to 2.6:1), with a 1px rule. */
function LogoTile({ m, urlFor, onError, size, x, bottom, top }: { m: MediaItem; urlFor: (m: MediaItem) => string; onError: (l: string) => void; size: number; x: number; bottom?: number; top?: number }) {
  return (
    <div style={{
      position: 'absolute', left: x, bottom, top, width: size * Math.min(2.6, Math.max(1, aspectOf(m) ?? 1)), height: size, borderRadius: 14, background: '#ffffff', border: RING,
      padding: size * 0.1, boxSizing: 'border-box', overflow: 'hidden',
    }}>
      <Img m={m} urlFor={urlFor} onError={onError} style={{ objectFit: 'contain', objectPosition: '50% 50%' }} />
    </div>
  );
}

/**
 * A video playing in the frame: muted, looping, no controls, nothing on top.
 * A stored file plays in a <video>; a platform link plays in that platform's
 * own player, made control-free where the platform allows it and cropped to
 * the picture. Preview only — a player cannot be drawn into a PNG, PDF or MP4,
 * so files use the still.
 */
/**
 * A video file playing with its own sound. Browsers only allow sound once the
 * person has interacted with the page (they have, in the workspace); if one
 * refuses, it carries on muted rather than stopping behind a play button.
 * No controls, loops, never captured into exports.
 */
function SoundVideo({ src, poster, style, crossOrigin }: { src: string; poster?: string; style: CSSProperties; crossOrigin?: boolean }) {
  const ref = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    const v = ref.current;
    if (!v) return;
    v.muted = false;
    v.volume = 1;
    v.play().catch(() => { v.muted = true; void v.play().catch(() => undefined); });
  }, [src]);
  return (
    <video ref={ref} src={src} poster={poster} autoPlay loop playsInline disablePictureInPicture preload="auto"
      crossOrigin={crossOrigin ? 'anonymous' : undefined} style={style} />
  );
}

/** The same player with its sound on (for Play preview). */
function withSound(url: string): string {
  return url.replace(/([?&])mute=1/, '$1mute=0').replace(/([?&])muted=1/, '$1muted=0').replace(/([?&])muted=true/, '$1muted=false');
}

function LiveVideo({ m, urlFor, w, h, still, playing, live }: {
  m: MediaItem; urlFor: (m: MediaItem) => string; w: number; h: number; still: MediaItem | null; playing?: boolean; live?: LiveSource;
}) {
  // Always fills the frame: the layout is chosen from the video's own shape,
  // so the crop is small; whatever is left over is trimmed evenly.
  const ar = aspectOf(m) ?? 16 / 9;
  const wider = ar > w / h;
  const vw = wider ? h * ar : w;
  const vh = wider ? h : w / ar;
  const box = { position: 'absolute' as const, left: (w - vw) / 2, top: (h - vh) / 2, width: vw, height: vh };
  if (live) {
    // The post's own file: autoplays, loops, no player chrome at all.
    return live.kind === 'video'
      ? <SoundVideo key={playing ? 'playing' : 'ambient'} src={live.src} poster={live.poster ?? undefined}
        style={{ ...box, objectFit: 'cover', maxWidth: 'none', maxHeight: 'none' }} />
      : <img src={live.src} alt="" style={{ ...box, objectFit: 'cover', maxWidth: 'none', maxHeight: 'none' }} />;
  }
  if (m.embed) {
    // Instagram's player carries its own header and footer; the frame is cut
    // to the picture by drawing the player taller and lifting it.
    const ig = m.embed.platform === 'instagram';
    const head = ig ? 54 : 0;
    const foot = ig ? Math.max(400, vh) : 0;
    return (
      <div style={{ ...box, overflow: 'hidden', background: INK }}>
        <iframe
          key={playing ? 'playing' : 'ambient'}
          title="Business video"
          src={playing ? withSound(m.embed.embedUrl) : m.embed.embedUrl}
          allow="autoplay; encrypted-media; picture-in-picture"
          loading="lazy"
          scrolling="no"
          tabIndex={-1}
          style={{ position: 'absolute', left: 0, top: -head, width: vw, height: vh + head + foot, border: 0, pointerEvents: playing ? 'auto' : 'none' }}
        />
      </div>
    );
  }
  return (
    <SoundVideo
      key={playing ? 'playing' : 'ambient'}
      src={urlFor(m)}
      poster={still ? urlFor(still) : undefined}
      crossOrigin
      style={{ ...box, objectFit: 'cover', maxWidth: 'none', maxHeight: 'none' }}
    />
  );
}

function Hero({ p, x, y, w, h, radius, urlFor, onError, hints, badge, live, logoTop, playing, liveSources }: {
  p: SpotlightProject; x: number; y: number; w: number; h: number; radius: number | string;
  urlFor: (m: MediaItem) => string; onError: (l: string) => void; hints?: boolean; badge: number; live?: boolean;
  /** Put the business logo near the top (when a card covers the bottom of the picture). */
  logoTop?: number;
  playing?: boolean;
  liveSources?: Record<string, LiveSource>;
}) {
  const hero = heroOf(p.media);
  const logo = logoOf(p.media);
  const video = videoOf(p.media);
  const playable = video && (video.embed || video.storagePath || video.url) ? video : null;
  const showVideo = !!(live && playable);
  return (
    <Abs x={x} y={y} w={w} h={h} style={{ borderRadius: radius, overflow: 'hidden', background: SOFT }}>
      {showVideo && playable ? <LiveVideo m={playable} urlFor={urlFor} w={w} h={h} still={hero} playing={playing} live={liveSources?.[playable.id]} />
        : hero ? <MediaFill m={hero} urlFor={urlFor} onError={onError} w={w} h={h} /> : hints ? (
          <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', color: BLUE, fontFamily: SANS, fontSize: Math.max(14, w / 30), textAlign: 'center', padding: 24 }}>
            {video ? 'The video plays in the preview. For the image files, add a still in Media' : 'Add the business’s own photo or video'}
          </div>
        ) : null}
      {logo && <LogoTile m={logo} urlFor={urlFor} onError={onError} size={badge * 1.15} x={badge * 0.4} {...(logoTop != null ? { top: logoTop } : { bottom: badge * 0.4 })} />}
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

/** The NowOpen Africa colour wheel, as in the site header and favicon (static: no glow, no spin in print). */
const WHEEL = 'conic-gradient(from 0deg, #3b82f6, #8b5cf6, #ec4899, #f97316, #eab308, #22c55e, #3b82f6)';

function Ring({ size, hub }: { size: number; hub: string }) {
  return (
    <div aria-hidden style={{ position: 'relative', width: size, height: size, borderRadius: 999, background: WHEEL, flex: 'none' }}>
      <div style={{ position: 'absolute', inset: size / 6, borderRadius: 999, background: hub }} />
    </div>
  );
}

/** The NowOpen Africa lockup: wheel + NOWOPEN (blue) AFRICA (grey), as the site header draws it. */
function Lockup({ size, hub }: { size: number; hub: string }) {
  return (
    <div role="img" aria-label="NowOpen Africa" style={{ display: 'flex', alignItems: 'center', gap: size * 0.36, whiteSpace: 'nowrap' }}>
      <Ring size={size} hub={hub} />
      <span style={{ fontFamily: BRAND, fontWeight: 700, fontSize: size * 0.66, lineHeight: 1, letterSpacing: '0.01em' }}>
        <span style={{ color: BLUE }}>NOWOPEN</span><span style={{ color: MUTED }}> AFRICA</span>
      </span>
    </div>
  );
}

function Qr({ qr, size, hints }: { qr: string | null; size: number; hints?: boolean }) {
  return (
    <div style={{ width: size, height: size, background: '#fff', border: RING, borderRadius: 10, padding: size * 0.06, flex: 'none', boxSizing: 'border-box' }}>
      {qr ? <img src={qr} alt="" style={{ width: '100%', height: '100%', display: 'block' }} /> : hints ? (
        <div style={{ width: '100%', height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', textAlign: 'center', fontFamily: SANS, fontSize: size * 0.1, color: MUTED }}>
          QR once the listing is live
        </div>
      ) : null}
    </div>
  );
}

/** The profile address as people type it: nowopenafrica.com/<brand name>. */
function profileLabel(url: string | null | undefined): string {
  return String(url ?? '').replace(/^https?:\/\//, '').replace(/^www\./, '').replace(/\/$/, '');
}

function Footer({ p, x, y, w, h, s, qr, claimed, hints, link }: {
  p: SpotlightProject; x: number; y: number; w: number; h: number; s: number; qr: string | null; claimed: boolean; hints?: boolean; link?: string | null;
}) {
  const claim = p.design.showClaimCta && !claimed;
  const pad = 30 * s;
  const qrSize = h - pad * 1.2;
  return (
    <Abs x={x} y={y} w={w} h={h} style={{ background: SURFACE, borderTop: RING, color: INK, display: 'flex', alignItems: 'center', gap: 22 * s, padding: `0 ${pad * 1.6}px`, boxSizing: 'border-box' }}>
      <div style={{ flex: 1, minWidth: 0, fontFamily: SANS }}>
        <Lockup size={30 * s} hub={SURFACE} />
        <div style={{ fontSize: 16.5 * s, color: MUTED, marginTop: 9 * s, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{TAGLINE}</div>
        <div style={{ fontSize: 16.5 * s, marginTop: 4 * s, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
          <span style={{ color: INK, fontWeight: 700 }}>Open for business · @nowopenafrica</span>
          {claim && <span style={{ color: BLUE, fontWeight: 700 }}>{'  ·  '}Is this your business? Claim it free.</span>}
        </div>
      </div>
      {link && (
        <div style={{ flex: 'none', textAlign: 'right', fontFamily: SANS, maxWidth: w * 0.36, minWidth: 0 }}>
          <div style={{ fontSize: 13 * s, letterSpacing: '0.14em', color: MUTED, fontWeight: 700 }}>VISIT</div>
          <div style={{ fontSize: 21 * s, fontWeight: 700, color: BLUE, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', marginTop: 2 * s }}>{profileLabel(link)}</div>
        </div>
      )}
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
  const bg = BLUE;
  const qm = Math.min(h * 0.9, 90 * s);
  return (
    <Abs x={x} y={y} w={w} h={h} style={{ background: bg, borderRadius: 14 * s, overflow: 'hidden' }}>
      <div style={{ position: 'absolute', left: 22 * s, top: -qm * 0.12, fontFamily: BRAND, fontWeight: 700, fontSize: qm, color: 'rgba(255,255,255,.28)', lineHeight: 1 }}>“</div>
      <Fit k="question" text={q} max={maxPx} min={minPx} x={70 * s} y={h * 0.12} w={w - 100 * s} h={h * 0.76} align="center" report={report}
        style={{ fontFamily: BRAND, fontWeight: 700, color: '#fff', lineHeight: 1.15 }} />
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
          <span style={{ fontWeight: 700 }}>{it}</span>
        </div>
      ))}
    </div>
  );
}

// ── the canvas ──────────────────────────────────────────────────────────────

export default function SpotlightCanvas(props: SpotlightCanvasProps) {
  const { project: p, format, page = 0, variant = 'full', qr, profileUrl, claimed, urlFor, onReport, hints, live, playing, liveSources } = props;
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
  const headline = displayHeadline(p);
  const dek = copyText(p.copy, 'dek');
  const intro = displayIntro(p);
  const about = copyText(p.copy, 'about') || intro;
  const offers = displayOffers(p);
  const hf = HEAD;
  const showHead = variant !== 'motion-cover';
  const W = spec.width; const H = spec.height;
  const shared = { p, urlFor, onError, hints, live, playing, liveSources };
  /** Shape of what the layout is built around — the business's video when there is one, else its main photo. */
  const shape = orientationOf(featuredVisual(p.media));

  let body: ReactNode = null;

  if (variant === 'end-card') {
    const endLogo = logoOf(p.media);
    const s = Math.min(W, H) / 1080;
    const qrSize = Math.round(Math.min(W, H) * 0.34);
    const landscape = W > H;
    body = (
      <>
        <Abs x={0} y={0} w={W} h={H} style={{ background: '#ffffff' }} />
        <Abs x={0} y={0} w={W} h={H} style={{
          display: 'flex', flexDirection: landscape ? 'row' : 'column', alignItems: 'center', justifyContent: 'center',
          gap: 56 * s, padding: 80 * s, boxSizing: 'border-box', textAlign: landscape ? 'left' : 'center',
        }}>
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: landscape ? 'flex-start' : 'center', gap: 22 * s, maxWidth: landscape ? W * 0.5 : W * 0.86 }}>
            {endLogo && (
              <div style={{
                height: 132 * s, width: 132 * s * Math.min(2.6, Math.max(1, aspectOf(endLogo) ?? 1)), background: '#ffffff', border: RING,
                borderRadius: 14, padding: 14 * s, boxSizing: 'border-box', position: 'relative', overflow: 'hidden', marginBottom: 6 * s,
              }}>
                <Img m={endLogo} urlFor={urlFor} onError={onError} style={{ objectFit: 'contain', objectPosition: '50% 50%' }} />
              </div>
            )}
            <div style={{ fontFamily: MONO, fontWeight: 700, fontSize: 24 * s, letterSpacing: '0.16em', color: BLUE }}>FIND THEM ON NOWOPEN AFRICA</div>
            <div style={{ ...hf, ...HEAD_SET, fontSize: 92 * s, color: INK }}>{name}</div>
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
            <Qr qr={qr} size={qrSize} hints={hints} />
            <div style={{ fontFamily: SANS, fontWeight: 400, fontSize: 24 * s, color: MUTED }}>Scan, or visit</div>
            {profileUrl && <div style={{ fontFamily: SANS, fontWeight: 700, fontSize: 30 * s, color: BLUE }}>{profileLabel(profileUrl)}</div>}
          </div>
        </Abs>
        <Abs x={0} y={H - 110 * s} w={W} h={110 * s} style={{ background: SURFACE, borderTop: RING, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 18 * s }}>
          <Lockup size={40 * s} hub={SURFACE} />
          <div style={{ fontFamily: SANS, color: MUTED, fontSize: 24 * s, fontWeight: 400 }}>@nowopenafrica</div>
        </Abs>
      </>
    );
  } else if (format === 'portrait' && (shape === 'portrait' || shape === 'square')) {
    // Tall or square picture: the picture on the left at its own shape, the story beside it.
    const M = 64;
    const hw = shape === 'square' ? 560 : 452;
    const RX = M + hw + 40; const RW = W - M - RX;
    body = (
      <>
        <Kicker p={p} x={M} y={50} w={W - 2 * M} size={21} />
        {showHead && <Fit k="headline" text={headline} max={210} min={54} x={M} y={108} w={W - 2 * M} h={214} align="bottom" report={report} style={{ ...hf, color: INK, ...HEAD_SET }} />}
        {showHead && <Fit k="standfirst" text={dek} max={30} min={21} x={M} y={330} w={W - 2 * M} h={44} report={report} style={{ fontFamily: SANS, color: MUTED, lineHeight: 1.25 }} />}
        <Hero {...shared} x={M} y={392} w={hw} h={660} radius={20} badge={84} />
        <Label x={RX} y={392} w={RW} size={17}>ABOUT</Label>
        <Fit k="about" text={intro || about} max={34} min={17} x={RX} y={424} w={RW} h={offers.length ? 290 : 620} report={report} style={{ fontFamily: SANS, color: INK, lineHeight: 1.45 }} />
        {offers.length > 0 && <Abs x={RX} y={736} w={RW} h={1} style={{ background: RULE }} />}
        {offers.length > 0 && <Label x={RX} y={760} w={RW} size={17}>WHAT THEY OFFER</Label>}
        <OfferList k="offer" items={offers.slice(0, 7)} x={RX} y={792} w={RW} h={260} size={32} minSize={17} report={report} />
        <Question p={p} x={M} y={1078} w={W - 2 * M} h={84} s={1} report={report} maxPx={30} minPx={20} />
        <Contacts p={p} x={M} y={1170} w={W - 2 * M} size={19} limit={4} h={48} />
        <Footer p={p} x={0} y={1222} w={W} h={128} s={1} qr={qr} claimed={claimed} hints={hints} link={profileUrl} />
      </>
    );
  } else if (format === 'portrait') {
    const M = 64;
    body = (
      <>
        <Kicker p={p} x={M} y={50} w={W - 2 * M} size={21} />
        {showHead && <Fit k="headline" text={headline} max={210} min={54} x={M} y={108} w={W - 2 * M} h={214} align="bottom" report={report} style={{ ...hf, color: INK, ...HEAD_SET }} />}
        {showHead && <Fit k="standfirst" text={dek} max={30} min={21} x={M} y={330} w={W - 2 * M} h={44} report={report} style={{ fontFamily: SANS, color: MUTED, lineHeight: 1.25 }} />}
        <Hero {...shared} x={M} y={392} w={W - 2 * M} h={452} radius={20} badge={92} />
        <Label x={M} y={872} w={560} size={17}>ABOUT</Label>
        <Fit k="about" text={intro || about} max={offers.length ? 25 : 28} min={18} x={M} y={904} w={offers.length ? 548 : W - 2 * M} h={160} report={report} style={{ fontFamily: SANS, color: INK, lineHeight: 1.42 }} />
        {offers.length > 0 && <Abs x={M + 580} y={872} w={2} h={190} style={{ background: RULE }} />}
        {offers.length > 0 && <Label x={M + 608} y={872} w={344} size={17}>WHAT THEY OFFER</Label>}
        <OfferList k="offer" items={offers.slice(0, 6)} x={M + 608} y={904} w={344} h={160} size={24} minSize={17} report={report} />
        <Question p={p} x={M} y={1078} w={W - 2 * M} h={84} s={1} report={report} maxPx={30} minPx={20} />
        <Contacts p={p} x={M} y={1170} w={W - 2 * M} size={19} limit={4} h={48} />
        <Footer p={p} x={0} y={1222} w={W} h={128} s={1} qr={qr} claimed={claimed} hints={hints} link={profileUrl} />
      </>
    );
  } else if (format === 'square' && (shape === 'portrait' || shape === 'square')) {
    // Tall picture: the picture on the left at its own shape, offers and contact beside it.
    const M = 60;
    const hw = 480; const RX = M + hw + 36; const RW = W - M - RX;
    body = (
      <>
        <Kicker p={p} x={M} y={44} w={W - 2 * M} size={19} />
        {showHead && <Fit k="headline" text={headline} max={180} min={46} x={M} y={94} w={W - 2 * M} h={168} align="bottom" report={report} style={{ ...hf, color: INK, ...HEAD_SET }} />}
        <Hero {...shared} x={M} y={282} w={hw} h={560} radius={20} badge={80} />
        {offers.length > 0 && <Label x={RX} y={282} w={RW} size={16}>WHAT THEY OFFER</Label>}
        <OfferList k="offer" items={offers.slice(0, 5)} x={RX} y={314} w={RW} h={330} size={34} minSize={18} report={report} />
        <Contacts p={p} x={RX} y={680} w={RW} size={19} limit={3} wrap={false} h={160} />
        <Abs x={M} y={866} w={W - 2 * M} h={2} style={{ background: RULE }} />
        <Fit k="cta" text={copyText(p.copy, 'cta') || `Find ${name} on NowOpen Africa`} max={24} min={18} x={M} y={880} w={W - 2 * M} h={40} report={report} style={{ fontFamily: SANS, fontWeight: 700, color: BLUE }} />
        <Footer p={p} x={0} y={952} w={W} h={128} s={1} qr={qr} claimed={claimed} hints={hints} link={profileUrl} />
      </>
    );
  } else if (format === 'square') {
    const M = 60;
    body = (
      <>
        <Kicker p={p} x={M} y={44} w={W - 2 * M} size={19} />
        {showHead && <Fit k="headline" text={headline} max={180} min={46} x={M} y={94} w={W - 2 * M} h={168} align="bottom" report={report} style={{ ...hf, color: INK, ...HEAD_SET }} />}
        <Hero {...shared} x={M} y={282} w={W - 2 * M} h={418} radius={20} badge={84} />
        <OfferList k="offer" items={offers.slice(0, 3)} x={M} y={724} w={W - 2 * M} h={74} size={26} minSize={18} columns={3} report={report} />
        <Contacts p={p} x={M} y={818} w={W - 2 * M} size={20} limit={3} h={30} />
        <Abs x={M} y={866} w={W - 2 * M} h={2} style={{ background: RULE }} />
        <Fit k="cta" text={copyText(p.copy, 'cta') || `Find ${name} on NowOpen Africa`} max={24} min={18} x={M} y={880} w={W - 2 * M} h={40} report={report} style={{ fontFamily: SANS, fontWeight: 700, color: BLUE }} />
        <Footer p={p} x={0} y={952} w={W} h={128} s={1} qr={qr} claimed={claimed} hints={hints} link={profileUrl} />
      </>
    );
  } else if (format === 'story' && shape === 'portrait') {
    // Tall picture or Reel: it fills the whole story; the words sit on a white card over its lower part.
    // The card carries the whole spotlight (about, offers, question, contacts) and grows with what there is.
    const C = 48; const CW = W - 2 * C; const IN = 44; const IW = CW - 2 * IN;
    const rich = !!(intro || about) || offers.length > 0;
    const CY = rich ? 740 : 1000; const CH = 1872 - CY;
    const CTA_H = 110;
    const st = stack([
      { key: 'kicker', h: 30 },
      { key: 'headline', h: 180, min: 130 },
      { key: 'dek', h: 46, drop: 1, show: !!dek },
      { key: 'about', h: 150, min: 96, drop: 3, show: !!(intro || about) },
      { key: 'offers', h: 92, min: 70, drop: 4, show: offers.length > 0 },
      { key: 'question', h: 104, min: 86, drop: 2, show: !!copyText(p.copy, 'question') },
      { key: 'contacts', h: 0, flex: true, min: 110 },
    ], 34, CH - CTA_H - 30, 16);
    const cSize = 23;
    body = (
      <>
        <Hero {...shared} x={0} y={0} w={W} h={H} radius={0} badge={104} logoTop={270} />
        <Abs x={C} y={CY} w={CW} h={CH} style={{ background: '#ffffff', border: RING, borderRadius: 20, overflow: 'hidden' }}>
          <Kicker p={p} x={IN} y={st.kicker.y} w={IW} size={20} />
          {showHead && <Fit k="headline" text={headline} max={150} min={52} x={IN} y={st.headline.y} w={IW} h={st.headline.h} align="center" report={report} style={{ ...hf, color: INK, ...HEAD_SET }} />}
          {st.dek && <Fit k="standfirst" text={dek} max={30} min={20} x={IN} y={st.dek.y} w={IW} h={st.dek.h} report={report} style={{ fontFamily: SANS, color: MUTED, lineHeight: 1.2 }} />}
          {st.about && <Fit k="about" text={intro || about} max={30} min={18} x={IN} y={st.about.y} w={IW} h={st.about.h} report={report} style={{ fontFamily: SANS, color: INK, lineHeight: 1.4 }} />}
          {st.offers && <OfferList k="offer" items={offers.slice(0, 6)} x={IN} y={st.offers.y} w={IW} h={st.offers.h} size={26} minSize={18} columns={2} report={report} />}
          {st.question && <Question p={p} x={IN} y={st.question.y} w={IW} h={st.question.h} s={1.05} report={report} maxPx={34} minPx={22} />}
          <Contacts p={p} x={IN} y={st.contacts.y} w={IW} size={cSize} wrap={false} limit={Math.max(1, Math.min(6, Math.floor((st.contacts.h + cSize * 0.5) / (cSize * 1.6))))} h={st.contacts.h} />
          <Abs x={IN} y={CH - CTA_H - 22} w={IW} h={CTA_H} style={{ display: 'flex', alignItems: 'center', gap: 22, borderTop: RING, paddingTop: 12, boxSizing: 'border-box' }}>
            <div style={{ flex: 1, minWidth: 0, fontFamily: SANS, color: INK }}>
              <div style={{ fontSize: 28, fontWeight: 700, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{copyText(p.copy, 'cta') || `Find ${name} on NowOpen Africa`} ↗</div>
              <div style={{ marginTop: 10, display: 'flex', alignItems: 'center', gap: 14 }}>
                <Lockup size={24} hub="#ffffff" />
                <span style={{ fontSize: 19, color: BLUE, fontWeight: 700 }}>{profileUrl ? profileLabel(profileUrl) : 'Open for business'}</span>
              </div>
            </div>
            <Qr qr={qr} size={96} hints={hints} />
          </Abs>
        </Abs>
      </>
    );
  } else if (format === 'story') {
    // Square or wide picture: edge to edge at the top at its own shape, the whole spotlight beneath it.
    const M = 72;
    const H1 = shape === 'landscape' ? 560 : 760;
    const wide = shape === 'landscape';
    const CTA_Y = 1600; const FOOT_Y = 1764;
    const st = stack([
      { key: 'kicker', h: 32 },
      { key: 'headline', h: wide ? 230 : 180, min: 130 },
      { key: 'dek', h: 46, drop: 1, show: !!dek },
      { key: 'about', h: 160, min: 100, drop: 3, show: !!(intro || about) },
      { key: 'offers', h: 96, min: 72, drop: 4, show: offers.length > 0 },
      { key: 'question', h: 112, min: 90, drop: 2, show: !!copyText(p.copy, 'question') },
      { key: 'contacts', h: 0, flex: true, min: 110 },
    ], H1 + 34, CTA_Y - 24, 16);
    const cSize = 25;
    body = (
      <>
        <Hero {...shared} x={0} y={0} w={W} h={H1} radius={0} badge={104} logoTop={270} />
        <Kicker p={p} x={M} y={st.kicker.y} w={W - 2 * M} size={22} />
        {showHead && <Fit k="headline" text={headline} max={170} min={56} x={M} y={st.headline.y} w={W - 2 * M} h={st.headline.h} align="bottom" report={report} style={{ ...hf, color: INK, ...HEAD_SET }} />}
        {st.dek && <Fit k="standfirst" text={dek} max={34} min={22} x={M} y={st.dek.y} w={W - 2 * M} h={st.dek.h} report={report} style={{ fontFamily: SANS, color: MUTED, lineHeight: 1.2 }} />}
        {st.about && <Fit k="about" text={intro || about} max={32} min={19} x={M} y={st.about.y} w={W - 2 * M} h={st.about.h} report={report} style={{ fontFamily: SANS, color: INK, lineHeight: 1.4 }} />}
        {st.offers && <OfferList k="offer" items={offers.slice(0, 6)} x={M} y={st.offers.y} w={W - 2 * M} h={st.offers.h} size={28} minSize={19} columns={2} report={report} />}
        {st.question && <Question p={p} x={M} y={st.question.y} w={W - 2 * M} h={st.question.h} s={1.1} report={report} maxPx={38} minPx={24} />}
        <Contacts p={p} x={M} y={st.contacts.y} w={W - 2 * M} size={cSize} wrap={false} limit={Math.max(1, Math.min(6, Math.floor((st.contacts.h + cSize * 0.5) / (cSize * 1.6))))} h={st.contacts.h} />
        <Abs x={M} y={CTA_Y} w={W - 2 * M} h={134} style={{ background: SOFT, borderRadius: 20, display: 'flex', alignItems: 'center', gap: 22, padding: '0 22px', boxSizing: 'border-box' }}>
          <div style={{ flex: 1, minWidth: 0, fontFamily: SANS, color: INK }}>
            <div style={{ fontSize: 30, fontWeight: 700, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{copyText(p.copy, 'cta') || `Find ${name} on NowOpen Africa`} ↗</div>
            <div style={{ marginTop: 12, display: 'flex', alignItems: 'center', gap: 14 }}>
              <Lockup size={26} hub={SOFT} />
              <span style={{ fontSize: 19, color: BLUE, fontWeight: 700 }}>{profileUrl ? profileLabel(profileUrl) : 'Open for business · @nowopenafrica'}</span>
            </div>
          </div>
          <Qr qr={qr} size={106} hints={hints} />
        </Abs>
        <Abs x={0} y={FOOT_Y} w={W} h={H - FOOT_Y} style={{ background: SURFACE, borderTop: RING, display: 'flex', alignItems: 'center', justifyContent: 'center', boxSizing: 'border-box' }}>
          <Lockup size={40} hub={SURFACE} />
        </Abs>
      </>
    );
  } else if (format === 'landscape' && shape === 'landscape') {
    // Wide picture: a 16:9 frame top-left, About and offers beneath it, the headline column on the right.
    const L = Math.round(W * 0.55);
    const X = L + 64; const CW = W - X - 64;
    const HH = Math.round(L * 9 / 16);
    body = (
      <>
        <Hero {...shared} x={0} y={0} w={L} h={HH} radius="0 0 20px 0" badge={96} />
        <Label x={64} y={HH + 34} w={L - 96} size={17}>ABOUT</Label>
        <Fit k="intro" text={intro || about} max={24} min={17} x={64} y={HH + 66} w={L - 96} h={offers.length ? 150 : 270} report={report} style={{ fontFamily: SANS, color: INK, lineHeight: 1.45 }} />
        <OfferList k="offer" items={offers.slice(0, 6)} x={64} y={HH + 232} w={L - 96} h={952 - HH - 232 - 24} size={22} minSize={16} columns={3} report={report} />
        <Abs x={L + 31} y={64} w={1} h={952 - 128} style={{ background: RULE }} />
        <Kicker p={p} x={X} y={60} w={CW} size={19} />
        {showHead && <Fit k="headline" text={headline} max={180} min={46} x={X} y={108} w={CW} h={330} align="bottom" report={report} style={{ ...hf, color: INK, ...HEAD_SET }} />}
        {showHead && <Fit k="standfirst" text={dek} max={28} min={20} x={X} y={448} w={CW} h={40} report={report} style={{ fontFamily: SANS, color: MUTED }} />}
        <Question p={p} x={X} y={520} w={CW} h={120} s={1} report={report} maxPx={30} minPx={19} />
        <Contacts p={p} x={X} y={672} w={CW} size={20} limit={4} wrap={false} h={240} />
        <Footer p={p} x={0} y={952} w={W} h={128} s={1} qr={qr} claimed={claimed} hints={hints} link={profileUrl} />
      </>
    );
  } else if (format === 'landscape') {
    const L = Math.round(W * 0.55);
    const X = L + 64; const CW = W - X - 64;
    body = (
      <>
        <Hero {...shared} x={0} y={0} w={L} h={952} radius="0 0 20px 0" badge={104} />
        <Kicker p={p} x={X} y={60} w={CW} size={19} />
        {showHead && <Fit k="headline" text={headline} max={180} min={46} x={X} y={108} w={CW} h={268} align="bottom" report={report} style={{ ...hf, color: INK, ...HEAD_SET }} />}
        {showHead && <Fit k="standfirst" text={dek} max={28} min={20} x={X} y={386} w={CW} h={40} report={report} style={{ fontFamily: SANS, color: MUTED }} />}
        <Fit k="intro" text={intro} max={32} min={17} x={X} y={446} w={CW} h={168} report={report} style={{ fontFamily: SANS, color: INK, lineHeight: 1.45 }} />
        <OfferList k="offer" items={offers.slice(0, 6)} x={X} y={630} w={CW} h={100} size={28} minSize={16} columns={2} report={report} />
        <Question p={p} x={X} y={744} w={CW} h={92} s={1} report={report} maxPx={28} minPx={19} />
        <Contacts p={p} x={X} y={856} w={CW} size={19} limit={4} h={70} />
        <Footer p={p} x={0} y={952} w={W} h={128} s={1} qr={qr} claimed={claimed} hints={hints} link={profileUrl} />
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
          {showHead && <Fit k="headline" text={headline} max={Math.round(220 * s)} min={Math.round(60 * s)} x={M} y={Math.round(140 * s)} w={W - 2 * M} h={Math.round(300 * s)} align="bottom" report={report} style={{ ...hf, color: INK, ...HEAD_SET }} />}
          {showHead && <Fit k="standfirst" text={dek} max={Math.round(32 * s)} min={Math.round(22 * s)} x={M} y={Math.round(452 * s)} w={W - 2 * M} h={Math.round(50 * s)} report={report} style={{ fontFamily: SANS, color: MUTED }} />}
          <Hero {...shared} x={M} y={Math.round(530 * s)} w={W - 2 * M} h={Math.round(560 * s)} radius={Math.round(20 * s)} badge={Math.round(96 * s)} />
          <Fit k="intro" text={intro} max={Math.round(30 * s)} min={Math.round(21 * s)} x={M} y={Math.round(1128 * s)} w={W - 2 * M} h={Math.round(220 * s)} report={report} style={{ fontFamily: BRAND, fontWeight: 400, color: INK, lineHeight: 1.45 }} />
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
            <Abs key={m.id} x={M + i * (gw + 18 * s)} y={Math.round(690 * s)} w={gw} h={gw * 1.15} style={{ borderRadius: 14 * s, overflow: 'hidden', background: SOFT }}>
              <MediaFill m={m} urlFor={urlFor} onError={onError} w={gw} h={gw * 1.15} />
            </Abs>
          ))}
          <Question p={p} x={M} y={Math.round(gallery.length ? 1010 : 720) * s} w={W - 2 * M} h={Math.round(120 * s)} s={s} report={report} maxPx={Math.round(36 * s)} minPx={Math.round(24 * s)} />
          <Label x={M} y={Math.round((gallery.length ? 1170 : 880) * s)} w={W} size={Math.round(19 * s)}>CONTACT</Label>
          <Contacts p={p} x={M} y={Math.round((gallery.length ? 1212 : 922) * s)} w={W - 2 * M} size={Math.round(24 * s)} limit={7} h={Math.round(170 * s)} />
          <Footer p={p} x={0} y={H - Math.round(150 * s)} w={W} h={Math.round(150 * s)} s={s} qr={qr} claimed={claimed} hints={hints} link={profileUrl} />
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
