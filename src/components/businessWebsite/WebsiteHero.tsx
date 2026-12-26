import { useEffect, useRef, useState, type ReactNode } from 'react';

import SmartImg from '../SmartImg';
import VideoEmbedFrame from '../VideoEmbedFrame';
import ImageCredit, { requiresCredit } from '../business/ImageCredit';
import { heroKind, shortIntro } from '../../lib/businessPage/pageRules';
import { mediaKindOf } from '../../lib/galleryMedia';
import { focalToCss } from '../../lib/coverPosition';
import { muted, pad } from './parts';
import DayBar from './DayBar';

function CoverVideo({ src, poster, position }: { src: string; poster?: string; position: string }) {
  const ref = useRef<HTMLVideoElement | null>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.muted = true;
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) { el.pause?.(); return; }
    try { void el.play()?.catch(() => {}); } catch { /* the poster stays up */ }
  }, [src]);
  return (
    <video
      ref={ref} src={src} poster={poster} autoPlay muted loop playsInline preload="metadata"
      disablePictureInPicture disableRemotePlayback aria-hidden="true"
      className="absolute inset-0 h-full w-full object-cover pointer-events-none"
      style={{ objectPosition: position }}
    />
  );
}

/**
 * The first screen. Words go over the owner's video, which is darkened for
 * them, but never over a photo: many covers already carry lettering.
 */
export default function WebsiteHero({ business, cover, actions, managed }: {
  business: any; cover: string | null; actions: (dark: boolean) => ReactNode; managed: boolean;
}) {
  const video: string | null = business.cover_video_url || null;
  const videoKind = mediaKindOf(video);
  const kind = heroKind({ hasVideo: Boolean(video) && videoKind !== 'photo', photo: cover });
  // A wide banner is usually a designed one with a name on it: shown whole, not cut in half.
  const [wide, setWide] = useState(false);
  const beside = kind === 'photo' && !wide;
  const position = focalToCss(business.cover_focal_x, business.cover_focal_y);

  const tagline = String(business.tagline ?? '').trim();
  const where = [business.category, business.location].filter(Boolean).join(' in ');
  const intro = shortIntro(business.description);
  // A long name in poster type breaks mid-word on a phone, so it steps down.
  const headline = tagline || business.name;
  const size = headline.length > 34 ? 'text-[clamp(34px,5.4vw,84px)]' : 'text-[clamp(42px,7.2vw,116px)]';

  const words = (dark: boolean) => (
    <>
      {tagline && <p className={`mb-3 text-base sm:text-lg font-bold ${dark ? 'text-white/85' : 'text-[color:var(--bp-text)] dark:text-[color:var(--bp-light)]'}`}>{business.name}</p>}
      <h1 className={`${size} leading-[0.98] font-bold text-balance break-words ${dark ? 'text-white' : 'text-[color:var(--bp-text)] dark:text-white'}`}>
        {headline}
      </h1>
      {where && <p className={`mt-4 text-base sm:text-lg ${dark ? 'text-white/85' : muted}`}>{where}</p>}
      {intro && <p className={`mt-3 max-w-[58ch] text-base sm:text-xl leading-relaxed ${dark ? 'text-white/90' : muted}`}>{intro}</p>}
      <div className="mt-7 hidden sm:flex flex-wrap gap-3">{actions(dark)}</div>
    </>
  );

  if (kind === 'video') {
    return (
      <div id="top" className="relative isolate overflow-hidden bg-[var(--bp-deep)] min-h-[560px] sm:min-h-[min(820px,calc(100vh-104px))] flex flex-col justify-end">
        {videoKind === 'video'
          ? <CoverVideo src={video!} poster={cover || undefined} position={position} />
          : <VideoEmbedFrame url={video!} fill ambient title={`${business.name} video banner`} showAttribution={false} className="absolute inset-0 pointer-events-none" />}
        <div aria-hidden="true" className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/60 to-black/30" />
        <div className={`relative ${pad} pt-24 pb-9`}>{words(true)}</div>
        <div className="relative"><DayBar business={business} dark /></div>
      </div>
    );
  }

  return (
    <div id="top">
      <div className={`bg-[var(--bp-tint)] dark:bg-[var(--bp-deep)] ${beside ? 'lg:grid lg:grid-cols-2' : ''}`}>
        {kind === 'photo' && (
          <div className={`relative bg-gray-200 dark:bg-gray-800 ${wide ? 'aspect-[21/9] max-h-[62vh] w-full' : 'h-[240px] sm:h-[380px] lg:h-auto lg:min-h-[600px] lg:order-2'}`}>
            <SmartImg src={cover} alt={business.name} loading="eager" onLoad={(e) => setWide(e.currentTarget.naturalWidth / e.currentTarget.naturalHeight > 1.7)} className="absolute inset-0 h-full w-full object-cover" style={{ objectPosition: position }} />
            {(business.image_attribution || requiresCredit(business.image_licence)) && (
              <div className="absolute bottom-0 inset-x-0 bg-black/60 px-3 py-1">
                <ImageCredit
                  source={business.image_source ?? 'unknown'} attribution={business.image_attribution}
                  licence={business.image_licence} sourceUrl={business.image_source_url} className="!text-white/85"
                />
              </div>
            )}
          </div>
        )}
        <div className={`${pad} ${kind === 'photo' ? `py-10 sm:py-16 ${beside ? 'lg:self-center' : ''}` : 'pt-16 pb-12 sm:pt-28 sm:pb-16'}`}>
          {words(false)}
          {!managed && <p className={`mt-6 text-sm ${muted}`}>Listed from public sources. Not yet managed by the owner.</p>}
        </div>
      </div>
      <DayBar business={business} dark={false} />
    </div>
  );
}
