import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, ChevronLeft, ChevronRight, MapPin, Pause, Play, Volume2, VolumeX } from 'lucide-react';
import type { HomepageSlide } from '../../lib/homepageEngine';
import {
  slideDurationMs, wrapIndex, swipeDirection, resolveMedia, FAMILY_EYEBROW, type ResolvedMedia,
} from '../../lib/homepageRotation';
import { NOWOPEN_GRADIENT } from '../../lib/brand';
import { VIEW_AFTER_MS, recordSlideClick, recordSlideView } from '../../lib/homepageStats';

// The engine's slides, layered over the existing hero (NIDE Phase 6).
//
// Position 0 is NowOpen's own brand slide, which this component does not draw:
// Home keeps rendering it underneath, and this layer fades out while it is up.
// With no engine slides Home never mounts this at all, so the homepage is
// exactly what it was before the engine existed.
//
// Autoplay stops on hover, while anything inside has keyboard focus, while the
// tab is hidden, when the visitor presses pause, and for anyone who asked for
// reduced motion. Only the active slide's media is mounted (plus the next
// slide's image, so it is ready); an off-screen video or iframe would be paid
// for in mobile data by somebody who never sees it.

interface Props {
  slides: HomepageSlide[];
  /** Tells Home whether its brand slide is the one showing. */
  onBrandActiveChange: (active: boolean) => void;
}

const FADE_MS = 700;

// React 18 does not know the camelCase prop and warns; the lowercase HTML
// attribute passes through as-is. The brand slide is the first paint, so
// engine images never compete with it.
const LOW_PRIORITY = { fetchpriority: 'low' } as Record<string, string>;

function usePrefersReducedMotion(): boolean {
  const [reduced, setReduced] = useState(
    () => typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches,
  );
  useEffect(() => {
    const mq = window.matchMedia?.('(prefers-reduced-motion: reduce)');
    if (!mq) return;
    const on = () => setReduced(mq.matches);
    mq.addEventListener?.('change', on);
    return () => mq.removeEventListener?.('change', on);
  }, []);
  return reduced;
}

function usePageHidden(): boolean {
  const [hidden, setHidden] = useState(() => typeof document !== 'undefined' && document.hidden);
  useEffect(() => {
    const on = () => setHidden(document.hidden);
    document.addEventListener('visibilitychange', on);
    return () => document.removeEventListener('visibilitychange', on);
  }, []);
  return hidden;
}

export default function DiscoverySlides({ slides, onBrandActiveChange }: Props) {
  const total = slides.length + 1;
  const [index, setIndex] = useState(0);
  const [userPaused, setUserPaused] = useState(false);
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const [muted, setMuted] = useState(true);
  const [videoSecs, setVideoSecs] = useState<Record<string, number>>({});
  const reducedMotion = usePrefersReducedMotion();
  const pageHidden = usePageHidden();
  const touch = useRef<{ x: number; y: number } | null>(null);
  const elapsed = useRef<{ index: number; ms: number }>({ index: 0, ms: 0 });
  const videoRef = useRef<HTMLVideoElement | null>(null);
  // Slides whose images have been mounted stay mounted, so going back to one,
  // or jumping to it from a dot, never shows an empty frame while it reloads.
  const [warm, setWarm] = useState<ReadonlySet<number>>(() => new Set([1]));

  // Reduced motion: nothing moves until the visitor presses play themselves.
  const [startedByUser, setStartedByUser] = useState(false);
  const paused = userPaused || hovered || focused || pageHidden || (reducedMotion && !startedByUser);

  const active = index === 0 ? null : slides[index - 1] ?? null;
  const activeKind = active ? resolveMedia(active).kind : null;
  const duration = slideDurationMs(
    active && activeKind === 'video' ? { ...active, mediaKind: 'video' } : active,
    active ? videoSecs[active.id] : undefined,
  );

  useEffect(() => { onBrandActiveChange(index === 0); }, [index, onBrandActiveChange]);

  // A view is a slide on screen for 1.5s with the tab visible (Phase 8 stats).
  const activeId = active?.id ?? null;
  useEffect(() => {
    if (!activeId || pageHidden) return;
    const t = window.setTimeout(() => recordSlideView(activeId), VIEW_AFTER_MS);
    return () => window.clearTimeout(t);
  }, [activeId, pageHidden]);

  // The playlist can shrink under us (a refetch); never point past its end.
  useEffect(() => { if (index >= total) setIndex(0); }, [index, total]);

  useEffect(() => {
    const next = wrapIndex(index + 1, total);
    setWarm((w) => (w.has(index) && w.has(next) ? w : new Set([...w, index, next])));
  }, [index, total]);

  const go = useCallback((i: number) => setIndex(wrapIndex(i, total)), [total]);

  // One timer for the active slide, keeping time already served across pauses,
  // so hovering for a second does not restart the slide's whole turn.
  useEffect(() => {
    if (elapsed.current.index !== index) elapsed.current = { index, ms: 0 };
    if (paused || total <= 1) return;
    const started = performance.now();
    const t = setTimeout(() => go(index + 1), Math.max(0, duration - elapsed.current.ms));
    return () => {
      clearTimeout(t);
      if (elapsed.current.index === index) elapsed.current.ms += performance.now() - started;
    };
  }, [index, paused, duration, total, go]);

  // Keep the active video in step with the pause state.
  useEffect(() => {
    const v = videoRef.current;
    if (!v) return;
    if (paused) v.pause();
    else v.play().catch(() => {});
  }, [paused, index]);

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowRight') { e.preventDefault(); go(index + 1); }
    if (e.key === 'ArrowLeft') { e.preventDefault(); go(index - 1); }
  };

  const togglePlay = () => {
    if (paused && reducedMotion && !startedByUser) { setStartedByUser(true); setUserPaused(false); return; }
    setUserPaused((p) => !p);
  };

  const engineActive = index !== 0;
  const showingAutoplay = !paused;
  const progressDelay = elapsed.current.index === index ? elapsed.current.ms : 0;

  return (
    <div
      className="absolute inset-0 z-[15] pointer-events-none"
      role="region"
      aria-roledescription="carousel"
      aria-label="Featured on NowOpen"
      onKeyDown={onKeyDown}
      onFocus={() => setFocused(true)}
      onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setFocused(false); }}
    >
      {/* The slides. pointer-events only while one is showing, so the brand
          slide's own buttons underneath stay clickable. */}
      <div
        className="absolute inset-0"
        style={{
          opacity: engineActive ? 1 : 0,
          visibility: engineActive ? 'visible' : 'hidden',
          pointerEvents: engineActive ? 'auto' : 'none',
          transition: `opacity ${FADE_MS}ms ease-in-out, visibility 0s linear ${engineActive ? '0s' : `${FADE_MS}ms`}`,
        }}
        onMouseEnter={() => setHovered(true)}
        onMouseLeave={() => setHovered(false)}
        onTouchStart={(e) => { touch.current = { x: e.touches[0].clientX, y: e.touches[0].clientY }; }}
        onTouchEnd={(e) => {
          const s = touch.current; touch.current = null;
          if (!s) return;
          const t = e.changedTouches[0];
          const d = swipeDirection(t.clientX - s.x, t.clientY - s.y);
          if (d) go(index + d);
        }}
      >
        {slides.map((s, i) => {
          const pos = i + 1;
          const isActive = index === pos;
          return (
            <SlideView
              key={s.id}
              slide={s}
              active={isActive}
              mountMedia={isActive || warm.has(pos)}
              position={pos}
              total={total}
              muted={muted}
              videoRef={isActive ? videoRef : undefined}
              onVideoDuration={(secs) => setVideoSecs((m) => (m[s.id] === secs ? m : { ...m, [s.id]: secs }))}
              onVideoEnded={() => { if (!paused) go(index + 1); }}
              onCta={() => recordSlideClick(s.id)}
            />
          );
        })}
      </div>

      {/* Controls. z above Home's text layer; 44px targets throughout. */}
      <div className="absolute inset-x-0 bottom-12 sm:bottom-14 z-30 flex items-center justify-center gap-1 pointer-events-auto">
        <button
          type="button"
          onClick={() => go(index - 1)}
          aria-label="Previous slide"
          className="hidden sm:flex items-center justify-center w-[44px] h-[44px] rounded-full text-white/90 hover:text-white hover:bg-black/30 transition focus:outline-none focus-visible:ring-2 focus-visible:ring-white"
        >
          <ChevronLeft size={20} />
        </button>

        {total <= 7 ? (
          <div className="flex items-center">
            {Array.from({ length: total }, (_, i) => (
              <button
                key={i}
                type="button"
                onClick={() => go(i)}
                aria-label={i === 0 ? `Slide 1 of ${total}: NowOpen` : `Slide ${i + 1} of ${total}: ${slides[i - 1]?.headline ?? ''}`}
                aria-current={i === index ? 'true' : undefined}
                className="min-w-[32px] sm:min-w-[36px] min-h-[44px] flex items-center justify-center rounded-full focus:outline-none focus-visible:ring-2 focus-visible:ring-white/80"
              >
                {i === index ? (
                  <span aria-hidden="true" className="relative block w-6 h-[6px] rounded-full bg-white/35 overflow-hidden">
                    <span
                      key={`${index}-${duration}`}
                      className="absolute inset-y-0 left-0 bg-white rounded-full nide-progress"
                      style={{
                        animationDuration: `${duration}ms`,
                        animationDelay: `-${progressDelay}ms`,
                        animationPlayState: showingAutoplay ? 'running' : 'paused',
                        width: reducedMotion && !startedByUser ? '100%' : undefined,
                      }}
                    />
                  </span>
                ) : (
                  <span aria-hidden="true" className="block w-[6px] h-[6px] rounded-full bg-white/45 hover:bg-white/70 transition" />
                )}
              </button>
            ))}
          </div>
        ) : (
          <span className="px-2 text-sm font-medium text-white tabular-nums" style={{ textShadow: '0 1px 4px rgba(0,0,0,0.6)' }}>
            {index + 1} / {total}
          </span>
        )}

        <button
          type="button"
          onClick={() => go(index + 1)}
          aria-label="Next slide"
          className="flex items-center justify-center w-[44px] h-[44px] rounded-full text-white/90 hover:text-white hover:bg-black/30 transition focus:outline-none focus-visible:ring-2 focus-visible:ring-white"
        >
          <ChevronRight size={20} />
        </button>

        <button
          type="button"
          onClick={togglePlay}
          aria-label={paused && (userPaused || (reducedMotion && !startedByUser)) ? 'Play slideshow' : 'Pause slideshow'}
          className="flex items-center justify-center w-[44px] h-[44px] rounded-full text-white/90 hover:text-white hover:bg-black/30 transition focus:outline-none focus-visible:ring-2 focus-visible:ring-white"
        >
          {userPaused || (reducedMotion && !startedByUser) ? <Play size={18} /> : <Pause size={18} />}
        </button>

        {activeKind === 'video' && (
          <button
            type="button"
            onClick={() => setMuted((m) => !m)}
            aria-label={muted ? 'Turn sound on' : 'Turn sound off'}
            aria-pressed={!muted}
            className="flex items-center justify-center w-[44px] h-[44px] rounded-full text-white/90 hover:text-white hover:bg-black/30 transition focus:outline-none focus-visible:ring-2 focus-visible:ring-white"
          >
            {muted ? <VolumeX size={18} /> : <Volume2 size={18} />}
          </button>
        )}
      </div>

      {/* Announced only when the visitor is in control; a carousel that talks
          every seven seconds on its own is noise to a screen reader. */}
      <p className="sr-only" aria-live={paused ? 'polite' : 'off'} aria-atomic="true">
        {`Slide ${index + 1} of ${total}: ${active ? active.headline : 'NowOpen'}`}
      </p>
    </div>
  );
}

interface SlideViewProps {
  slide: HomepageSlide;
  active: boolean;
  mountMedia: boolean;
  position: number;
  total: number;
  muted: boolean;
  videoRef?: React.MutableRefObject<HTMLVideoElement | null>;
  onVideoDuration: (secs: number) => void;
  onVideoEnded: () => void;
  /** Called when the slide's button is pressed. The admin preview leaves it out, so previews count nothing. */
  onCta?: () => void;
}

export function SlideView({ slide, active, mountMedia, position, total, muted, videoRef, onVideoDuration, onVideoEnded, onCta }: SlideViewProps) {
  const media = resolveMedia(slide);
  const split = slide.template === 'split_discovery' || slide.template === 'product_showcase';
  const announcement = slide.template === 'announcement' || media.kind === 'none';
  const centred = announcement;

  return (
    <div
      // Navy base: while a picture loads, the slide is the brand colour, never
      // a see-through window onto the brand video underneath.
      className="absolute inset-0 overflow-hidden bg-[#010033]"
      role="group"
      aria-roledescription="slide"
      // The brand slide is slide 1, so engine slide `position` is slide position + 1.
      aria-label={`${position + 1} of ${total}`}
      aria-hidden={!active}
      style={{ opacity: active ? 1 : 0, transition: `opacity ${FADE_MS}ms ease-in-out` }}
    >
      {/* Background */}
      {announcement ? (
        <div className="absolute inset-0" style={{ background: NOWOPEN_GRADIENT }} />
      ) : mountMedia ? (
        <Background media={media} split={split} active={active} muted={muted} videoRef={videoRef}
          onVideoDuration={onVideoDuration} onVideoEnded={onVideoEnded} />
      ) : (
        <div className="absolute inset-0 bg-[#010033]" />
      )}

      {/* Legibility: dark on the text side, and from the bottom on phones
          where the text sits over the middle of the picture. */}
      {!announcement && (
        <>
          <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/65 to-black/50 sm:hidden" aria-hidden="true" />
          <div className="absolute inset-0 hidden sm:block bg-gradient-to-r from-black/80 via-black/45 to-transparent" aria-hidden="true" />
        </>
      )}

      {/* Framed picture on the right for the split templates (sm and up). */}
      {split && mountMedia && media.kind === 'image' && (
        <div className="absolute inset-y-0 right-0 hidden sm:flex items-center pr-[6vw] pb-10" aria-hidden="true">
          <div className="relative w-[34vw] max-w-[440px] aspect-[16/10] rounded-2xl overflow-hidden shadow-2xl ring-1 ring-white/20">
            <img src={media.src} alt="" className="w-full h-full object-cover" decoding="async" />
          </div>
        </div>
      )}

      <div className={`relative h-full site-container flex ${centred ? 'items-center justify-center text-center' : 'items-end sm:items-center'} pb-[104px] sm:pb-16`}>
        <div className={`${centred ? 'max-w-2xl' : 'max-w-xl'} text-white`}>
          <div className={`flex flex-wrap items-center gap-2 mb-2 sm:mb-3 ${centred ? 'justify-center' : ''}`}>
            {slide.logoUrl && (
              <span className="inline-flex items-center justify-center w-[34px] h-[34px] sm:w-[40px] sm:h-[40px] rounded-lg bg-white p-1 shadow">
                <img src={slide.logoUrl} alt="" className="max-w-full max-h-full object-contain" decoding="async" />
              </span>
            )}
            <span className="text-[11px] sm:text-xs font-semibold uppercase tracking-[0.14em] text-amber-300">
              {FAMILY_EYEBROW[slide.family]}
            </span>
            {slide.sponsored && slide.sponsorLabel && (
              <span className="text-[11px] font-semibold rounded-full px-2 py-0.5 bg-white/15 border border-white/25">
                Sponsored · {slide.sponsorLabel}
              </span>
            )}
          </div>

          {/* Business names in capitals on the homepage (founder, 2026-12-12). */}
          <h2 className={`text-[clamp(24px,3.2vw_+_10px,48px)] font-bold leading-[1.06] text-balance ${slide.family === 'business' ? 'uppercase tracking-[0.005em]' : 'tracking-[-0.02em]'}`}
              style={{ textShadow: '0 2px 12px rgba(0,0,0,0.5)' }}>
            {slide.headline}
          </h2>

          {slide.body && (
            // On a product slide the body is the brand's name, so it is capitals too.
            <p className={`mt-2 sm:mt-3 text-sm sm:text-lg text-white/90 line-clamp-2 ${slide.family === 'product' ? 'uppercase tracking-[0.04em] font-semibold' : ''}`} style={{ textShadow: '0 1px 6px rgba(0,0,0,0.5)' }}>
              {slide.body}
            </p>
          )}

          <div className={`mt-3 sm:mt-5 flex flex-wrap items-center gap-x-4 gap-y-2 ${centred ? 'justify-center' : ''}`}>
            {slide.ctaUrl && slide.ctaLabel && (
              <SlideLink href={slide.ctaUrl} sponsored={slide.sponsored} tabbable={active} onClick={onCta}
                className="inline-flex items-center gap-2 px-5 min-h-[44px] bg-white text-gray-900 font-semibold rounded-lg hover:bg-gray-100 transition shadow-lg">
                {slide.ctaLabel} <ArrowRight size={18} />
              </SlideLink>
            )}
            {slide.location && (
              <span className="inline-flex items-center gap-1 text-sm text-white/85">
                <MapPin size={15} /> {slide.location}
              </span>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

function SlideLink({ href, sponsored, tabbable, className, children, onClick }: {
  href: string; sponsored: boolean; tabbable: boolean; className: string; children: React.ReactNode; onClick?: () => void;
}) {
  const tabIndex = tabbable ? undefined : -1;
  if (href.startsWith('/')) return <Link to={href} className={className} tabIndex={tabIndex} onClick={onClick}>{children}</Link>;
  return (
    <a href={href} className={className} tabIndex={tabIndex} target="_blank" onClick={onClick}
       rel={`noopener noreferrer${sponsored ? ' sponsored' : ''}`}>
      {children}
    </a>
  );
}

function Background({ media, split, active, muted, videoRef, onVideoDuration, onVideoEnded }: {
  media: ResolvedMedia; split: boolean; active: boolean; muted: boolean;
  videoRef?: React.MutableRefObject<HTMLVideoElement | null>;
  onVideoDuration: (secs: number) => void; onVideoEnded: () => void;
}) {
  if (media.kind === 'image') {
    return (
      <img
        src={media.src}
        alt=""
        decoding="async"
        {...LOW_PRIORITY}
        className={`absolute inset-0 w-full h-full object-cover ${split ? 'sm:scale-110 sm:blur-2xl sm:brightness-[0.55]' : ''}`}
      />
    );
  }
  if (media.kind === 'video') {
    if (!active) {
      return media.poster
        ? <img src={media.poster} alt="" decoding="async" {...LOW_PRIORITY} className="absolute inset-0 w-full h-full object-cover" />
        : <div className="absolute inset-0 bg-[#010033]" />;
    }
    return (
      <video
        ref={(el) => { if (videoRef) videoRef.current = el; }}
        className="absolute inset-0 w-full h-full object-cover"
        src={media.src}
        poster={media.poster ?? undefined}
        muted={muted}
        autoPlay
        playsInline
        preload="metadata"
        onLoadedMetadata={(e) => onVideoDuration(e.currentTarget.duration)}
        onEnded={onVideoEnded}
      />
    );
  }
  if (media.kind === 'embed') {
    return (
      <div className="absolute inset-0 bg-[#010033]">
        {media.poster && <img src={media.poster} alt="" decoding="async" className="absolute inset-0 w-full h-full object-cover" />}
        {active && (
          <iframe
            src={media.src}
            title="Promotional video"
            allow="autoplay; encrypted-media; picture-in-picture"
            referrerPolicy="strict-origin-when-cross-origin"
            className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 pointer-events-none border-0"
            style={{ width: 'auto', height: 'auto', aspectRatio: '16 / 9', minWidth: '100%', minHeight: '100%' }}
          />
        )}
      </div>
    );
  }
  return <div className="absolute inset-0" style={{ background: NOWOPEN_GRADIENT }} />;
}
