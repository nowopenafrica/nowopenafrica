// NowOpen Motion Graphics Bible — the independent dimensions.
//
// A deliverable (what is being made) lives in taxonomy.ts. Everything here can
// be combined with any compatible deliverable:
//   Layer 2 — how it should look and move: STYLES, TECHNIQUES
//   Layer 3 — how it must be produced and delivered: SPEC_PRESETS, OUTPUT_FORMATS
//   plus where it runs (APPLICATIONS), who it serves (INDUSTRIES) and how the
//   brief is collected (FORM_FIELDS, REQUEST_FORMS).
//
// This file is plain data with type annotations only, so it can be imported
// by the Vite app and run directly by Node (scripts/motion/*.mjs).

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export type Orientation = 'vertical' | 'portrait' | 'square' | 'landscape' | 'widescreen' | 'ultra-wide' | 'custom';

/** Where a specification comes from. Only `industry_standard` sizes are fixed;
 *  everything else must be confirmed with the platform or media owner. */
export type SpecSource =
  | 'industry_standard'      // e.g. IAB display sizes, DCI cinema containers
  | 'platform_guideline'     // published by the platform; changes over time
  | 'typical_starting_point' // a sensible default, not a requirement
  | 'media_owner_defined';   // set by the screen owner, broadcaster or venue

export type AudioPolicy = 'required' | 'optional' | 'usually_muted' | 'not_allowed';

export interface SpecPreset {
  id: string;
  name: string;
  orientation: Orientation;
  aspect: string;            // '9:16', '16:9', 'custom' …
  width: number | null;      // null = set per job (media-owner screens)
  height: number | null;
  fps: number[];             // acceptable project frame rates, first = default
  durationSec: [number, number] | null; // typical min/max; null = set per job
  loop: 'required' | 'optional' | 'no';
  audio: AudioPolicy;
  formats: string[];         // OUTPUT_FORMATS ids, preferred first
  source: SpecSource;
  safeZone?: string;
  notes: string;
}

export interface OutputFormat {
  id: string;
  name: string;
  kind: 'video' | 'animation' | 'web' | 'image-sequence' | 'image' | 'audio' | 'project';
  /** True only when NowOpen Create can actually render/export it today. */
  supportedNow: boolean;
  notes: string;
}

export interface Named { id: string; name: string; description: string }
export interface Technique extends Named { group: 'text' | 'object' | 'visual-effect' | 'transition' | 'behaviour' }

export type FieldType = 'text' | 'textarea' | 'select' | 'multiselect' | 'number' | 'date' | 'file' | 'colours' | 'boolean' | 'url';
export interface FormField {
  id: string;
  label: string;
  type: FieldType;
  help?: string;
  options?: string[];
}
export interface RequestForm {
  id: string;
  name: string;
  required: string[];   // FORM_FIELDS ids
  optional: string[];
}

// ---------------------------------------------------------------------------
// Layer 3 — production and delivery
// ---------------------------------------------------------------------------

export const OUTPUT_FORMATS: OutputFormat[] = [
  { id: 'mp4', name: 'MP4 (H.264)', kind: 'video', supportedNow: true, notes: 'Universal delivery for social, web and most digital screens. Template Studio (/motion/templates) records MP4 in the browser where the browser can (recent Chrome, Edge, Safari); real-time export. Video templates keep the sound of the customer’s clip (H.264 with AAC or Opus, depending on the browser); other templates are silent.' },
  { id: 'mov', name: 'MOV (ProRes)', kind: 'video', supportedNow: false, notes: 'Mezzanine master for broadcast and post-production.' },
  { id: 'mov-alpha', name: 'MOV with alpha (ProRes 4444)', kind: 'video', supportedNow: false, notes: 'Lower thirds, overlays and graphics keyed over other footage.' },
  { id: 'webm', name: 'WebM (VP9)', kind: 'video', supportedNow: true, notes: 'Lightweight web backgrounds and hero loops. Template Studio falls back to WebM where the browser cannot record MP4 (e.g. Firefox). Transparent (alpha) export is not supported yet.' },
  { id: 'png-still', name: 'PNG still', kind: 'image', supportedNow: true, notes: 'A single frame from a template, exported in the browser from Template Studio.' },
  { id: 'gif', name: 'GIF', kind: 'animation', supportedNow: false, notes: 'Email, signatures and legacy ad servers. Limited colours.' },
  { id: 'webp', name: 'Animated WebP', kind: 'animation', supportedNow: false, notes: 'Smaller than GIF; stickers and web.' },
  { id: 'lottie', name: 'Lottie JSON', kind: 'web', supportedNow: false, notes: 'Vector UI animation for apps and websites.' },
  { id: 'html5', name: 'HTML5 ad package (zip)', kind: 'web', supportedNow: false, notes: 'Display ads; ad-server weight and click-tag rules apply. Separate workflow from video export.' },
  { id: 'png-seq', name: 'PNG sequence', kind: 'image-sequence', supportedNow: false, notes: 'Frame-accurate hand-off to LED/AV operators and VFX.' },
  { id: 'svg', name: 'Animated SVG', kind: 'web', supportedNow: false, notes: 'Simple vector loops for the web.' },
  { id: 'audio', name: 'WAV / MP3', kind: 'audio', supportedNow: false, notes: 'Audio-first deliverables (radio, podcast stings).' },
  { id: 'native', name: 'NowOpen Create editor project', kind: 'project', supportedNow: false, notes: 'Editable source. Requires the NowOpen Create Video Editor, which is not in this codebase yet.' },
];

const SOCIAL = ['mp4', 'native'];
const DOOH = ['mp4', 'png-seq', 'native'];
const BROADCAST = ['mov', 'mp4', 'native'];

export const SPEC_PRESETS: SpecPreset[] = [
  // Social and content platforms --------------------------------------------
  { id: 'ig-story', name: 'Instagram Story', orientation: 'vertical', aspect: '9:16', width: 1080, height: 1920, fps: [30, 25, 24], durationSec: [5, 60], loop: 'optional', audio: 'optional', formats: SOCIAL, source: 'platform_guideline', safeZone: 'Keep text and logos clear of the top ~250 px and bottom ~340 px.', notes: 'Each story card plays up to the platform limit; longer pieces split into cards.' },
  { id: 'ig-reel', name: 'Instagram Reel', orientation: 'vertical', aspect: '9:16', width: 1080, height: 1920, fps: [30, 25, 24, 60], durationSec: [5, 90], loop: 'optional', audio: 'optional', formats: SOCIAL, source: 'platform_guideline', safeZone: 'Keep clear of the top ~250 px, bottom ~420 px and right ~120 px (app controls).', notes: 'Design sound-off first; most viewers start muted.' },
  { id: 'social-feed-4x5', name: 'Social feed portrait', orientation: 'portrait', aspect: '4:5', width: 1080, height: 1350, fps: [30, 25, 24], durationSec: [3, 60], loop: 'optional', audio: 'optional', formats: SOCIAL, source: 'platform_guideline', notes: 'Instagram and Facebook feed; most screen space in the feed.' },
  { id: 'social-feed-1x1', name: 'Social feed square', orientation: 'square', aspect: '1:1', width: 1080, height: 1080, fps: [30, 25, 24], durationSec: [3, 60], loop: 'optional', audio: 'optional', formats: SOCIAL, source: 'platform_guideline', notes: 'Works on every feed; LinkedIn, X, Facebook, Instagram.' },
  { id: 'social-story-9x16', name: 'Vertical story (generic)', orientation: 'vertical', aspect: '9:16', width: 1080, height: 1920, fps: [30, 25, 24], durationSec: [5, 60], loop: 'optional', audio: 'optional', formats: SOCIAL, source: 'platform_guideline', safeZone: 'Keep clear of the top and bottom ~15%.', notes: 'Facebook Stories, LinkedIn vertical video and similar placements.' },
  { id: 'social-landscape-16x9', name: 'Social landscape', orientation: 'landscape', aspect: '16:9', width: 1920, height: 1080, fps: [30, 25, 24], durationSec: [3, 120], loop: 'optional', audio: 'optional', formats: SOCIAL, source: 'platform_guideline', notes: 'Feed video on X, LinkedIn and Facebook where vertical is not wanted.' },
  { id: 'tiktok-video', name: 'TikTok video', orientation: 'vertical', aspect: '9:16', width: 1080, height: 1920, fps: [30, 25, 24, 60], durationSec: [5, 60], loop: 'optional', audio: 'optional', formats: SOCIAL, source: 'platform_guideline', safeZone: 'Keep clear of the bottom ~420 px and right ~120 px.', notes: 'Shorter cuts (9–21 s) usually perform best for ads.' },
  { id: 'yt-landscape', name: 'YouTube video (HD)', orientation: 'landscape', aspect: '16:9', width: 1920, height: 1080, fps: [30, 25, 24, 60], durationSec: [3, 120], loop: 'no', audio: 'optional', formats: SOCIAL, source: 'platform_guideline', notes: 'Intros, outros and title cards. End screens need the last 5–20 s.' },
  { id: 'yt-4k', name: 'YouTube video (4K)', orientation: 'landscape', aspect: '16:9', width: 3840, height: 2160, fps: [30, 25, 24, 60], durationSec: [3, 120], loop: 'no', audio: 'optional', formats: SOCIAL, source: 'platform_guideline', notes: 'For channels publishing in 4K.' },
  { id: 'yt-shorts', name: 'YouTube Shorts', orientation: 'vertical', aspect: '9:16', width: 1080, height: 1920, fps: [30, 25, 24, 60], durationSec: [3, 60], loop: 'optional', audio: 'optional', formats: SOCIAL, source: 'platform_guideline', safeZone: 'Keep clear of the bottom ~670 px.', notes: 'Check the current Shorts length limit before delivery.' },
  { id: 'whatsapp-status', name: 'WhatsApp Status', orientation: 'vertical', aspect: '9:16', width: 1080, height: 1920, fps: [30, 25], durationSec: [3, 60], loop: 'optional', audio: 'optional', formats: ['mp4', 'gif', 'native'], source: 'platform_guideline', notes: 'Keep files small for mobile data; confirm the current per-status length limit.' },
  { id: 'messaging-sticker', name: 'Animated sticker', orientation: 'square', aspect: '1:1', width: 512, height: 512, fps: [30, 24], durationSec: [1, 3], loop: 'required', audio: 'not_allowed', formats: ['webp', 'gif'], source: 'platform_guideline', notes: 'Transparent background; strict file-size caps per platform.' },

  // Web and email -----------------------------------------------------------
  { id: 'iab-leaderboard', name: 'Leaderboard 728×90', orientation: 'ultra-wide', aspect: 'custom', width: 728, height: 90, fps: [30, 24], durationSec: [5, 15], loop: 'optional', audio: 'not_allowed', formats: ['html5', 'gif', 'mp4'], source: 'industry_standard', notes: 'IAB size. Animation length, loop count and file weight are set by the ad server or publisher.' },
  { id: 'iab-billboard', name: 'Billboard 970×250', orientation: 'ultra-wide', aspect: 'custom', width: 970, height: 250, fps: [30, 24], durationSec: [5, 15], loop: 'optional', audio: 'not_allowed', formats: ['html5', 'gif', 'mp4'], source: 'industry_standard', notes: 'IAB size for top-of-page placements.' },
  { id: 'iab-mrec', name: 'Medium rectangle 300×250', orientation: 'landscape', aspect: 'custom', width: 300, height: 250, fps: [30, 24], durationSec: [5, 15], loop: 'optional', audio: 'not_allowed', formats: ['html5', 'gif', 'mp4'], source: 'industry_standard', notes: 'The most widely sold display size.' },
  { id: 'iab-large-rect', name: 'Large rectangle 336×280', orientation: 'landscape', aspect: 'custom', width: 336, height: 280, fps: [30, 24], durationSec: [5, 15], loop: 'optional', audio: 'not_allowed', formats: ['html5', 'gif', 'mp4'], source: 'industry_standard', notes: 'IAB size.' },
  { id: 'iab-half-page', name: 'Half page 300×600', orientation: 'portrait', aspect: '1:2', width: 300, height: 600, fps: [30, 24], durationSec: [5, 15], loop: 'optional', audio: 'not_allowed', formats: ['html5', 'gif', 'mp4'], source: 'industry_standard', notes: 'IAB size.' },
  { id: 'iab-skyscraper', name: 'Skyscraper 120×600', orientation: 'portrait', aspect: '1:5', width: 120, height: 600, fps: [30, 24], durationSec: [5, 15], loop: 'optional', audio: 'not_allowed', formats: ['html5', 'gif', 'mp4'], source: 'industry_standard', notes: 'IAB size.' },
  { id: 'iab-wide-skyscraper', name: 'Wide skyscraper 160×600', orientation: 'portrait', aspect: 'custom', width: 160, height: 600, fps: [30, 24], durationSec: [5, 15], loop: 'optional', audio: 'not_allowed', formats: ['html5', 'gif', 'mp4'], source: 'industry_standard', notes: 'IAB size.' },
  { id: 'iab-mobile-banner', name: 'Mobile banner 320×50', orientation: 'ultra-wide', aspect: 'custom', width: 320, height: 50, fps: [30, 24], durationSec: [5, 15], loop: 'optional', audio: 'not_allowed', formats: ['html5', 'gif'], source: 'industry_standard', notes: 'IAB mobile size.' },
  { id: 'iab-mobile-interstitial', name: 'Mobile interstitial 320×480', orientation: 'portrait', aspect: '2:3', width: 320, height: 480, fps: [30, 24], durationSec: [5, 15], loop: 'optional', audio: 'usually_muted', formats: ['html5', 'mp4'], source: 'industry_standard', notes: 'Full-screen mobile placement; larger device variants are set by the ad network.' },
  { id: 'web-hero-16x9', name: 'Website hero / background loop', orientation: 'landscape', aspect: '16:9', width: 1920, height: 1080, fps: [30, 25, 24], durationSec: [6, 20], loop: 'required', audio: 'not_allowed', formats: ['webm', 'mp4', 'lottie', 'native'], source: 'typical_starting_point', notes: 'Muted, seamless and light enough to load fast; supply a still poster frame.' },
  { id: 'web-ui-lottie', name: 'Web/app UI animation', orientation: 'custom', aspect: 'custom', width: null, height: null, fps: [30, 60], durationSec: [1, 10], loop: 'optional', audio: 'not_allowed', formats: ['lottie', 'svg', 'webm'], source: 'typical_starting_point', notes: 'Sized to the component it sits in.' },
  { id: 'email-header-gif', name: 'Email header / banner', orientation: 'landscape', aspect: 'custom', width: 600, height: null, fps: [15, 24], durationSec: [2, 10], loop: 'optional', audio: 'not_allowed', formats: ['gif', 'webp'], source: 'typical_starting_point', notes: '600 px wide is the common email body width; first frame must work alone (some clients show only it).' },
  { id: 'email-signature', name: 'Email signature animation', orientation: 'ultra-wide', aspect: 'custom', width: 400, height: 100, fps: [15], durationSec: [2, 5], loop: 'optional', audio: 'not_allowed', formats: ['gif'], source: 'typical_starting_point', notes: 'Keep very small; many clients block images by default.' },

  // Out-of-home and digital screens -----------------------------------------
  { id: 'dooh-landscape', name: 'Digital screen landscape', orientation: 'landscape', aspect: '16:9', width: 1920, height: 1080, fps: [25, 30], durationSec: [6, 15], loop: 'required', audio: 'not_allowed', formats: DOOH, source: 'media_owner_defined', notes: 'Starting point only. Resolution, slot length, loop rules and file limits come from the screen owner.' },
  { id: 'dooh-portrait', name: 'Digital screen portrait', orientation: 'portrait', aspect: '9:16', width: 1080, height: 1920, fps: [25, 30], durationSec: [6, 15], loop: 'required', audio: 'not_allowed', formats: DOOH, source: 'media_owner_defined', notes: 'Bus shelters, lamppost screens, mall totems. Confirm with the media owner.' },
  { id: 'dooh-led-custom', name: 'LED billboard (custom resolution)', orientation: 'custom', aspect: 'custom', width: null, height: null, fps: [25, 30], durationSec: [6, 15], loop: 'required', audio: 'not_allowed', formats: DOOH, source: 'media_owner_defined', notes: 'LED faces have native pixel grids (e.g. set by panel count and pixel pitch). Design at the exact native resolution; large type, high contrast, no fine lines.' },
  { id: 'dooh-spectacular', name: 'Spectacular / facade (ultra-wide)', orientation: 'ultra-wide', aspect: 'custom', width: null, height: null, fps: [25, 30], durationSec: [10, 30], loop: 'required', audio: 'not_allowed', formats: ['png-seq', 'mov', 'mp4'], source: 'media_owner_defined', notes: 'Building wraps and facades; often multiple synchronised outputs.' },
  { id: 'dooh-anamorphic', name: 'Anamorphic 3D (corner screen)', orientation: 'custom', aspect: 'custom', width: null, height: null, fps: [25, 30], durationSec: [10, 30], loop: 'required', audio: 'not_allowed', formats: ['png-seq', 'mov'], source: 'media_owner_defined', notes: 'Rendered for one viewing point and the exact screen geometry. Pre-rendered 3D, not a native editor template.' },
  { id: 'projection-map', name: 'Projection mapping content', orientation: 'custom', aspect: 'custom', width: null, height: null, fps: [25, 30], durationSec: [30, 600], loop: 'optional', audio: 'optional', formats: ['png-seq', 'mov'], source: 'media_owner_defined', notes: 'Built against a survey of the surface and projector layout from the AV supplier.' },
  { id: 'menu-board', name: 'Digital menu / retail screen', orientation: 'landscape', aspect: '16:9', width: 1920, height: 1080, fps: [25, 30], durationSec: [10, 60], loop: 'required', audio: 'not_allowed', formats: DOOH, source: 'media_owner_defined', notes: 'Often shown portrait; prices must stay legible for the whole loop.' },
  { id: 'info-screen', name: 'Information / waiting-room screen', orientation: 'landscape', aspect: '16:9', width: 1920, height: 1080, fps: [25, 30], durationSec: [10, 60], loop: 'required', audio: 'not_allowed', formats: DOOH, source: 'media_owner_defined', notes: 'Readable from a distance and without sound.' },

  // Broadcast, film and live ------------------------------------------------
  { id: 'tv-hd-25', name: 'Broadcast HD 25 fps', orientation: 'landscape', aspect: '16:9', width: 1920, height: 1080, fps: [25, 50], durationSec: [5, 60], loop: 'no', audio: 'required', formats: BROADCAST, source: 'media_owner_defined', safeZone: 'Title-safe inner 90%.', notes: 'Common in 25 fps regions, including much of Africa. Loudness, slate, clock and file spec are set by each broadcaster.' },
  { id: 'tv-hd-2997', name: 'Broadcast HD 29.97 fps', orientation: 'landscape', aspect: '16:9', width: 1920, height: 1080, fps: [29.97, 59.94], durationSec: [5, 60], loop: 'no', audio: 'required', formats: BROADCAST, source: 'media_owner_defined', safeZone: 'Title-safe inner 90%.', notes: 'For broadcasters on 29.97/59.94 systems.' },
  { id: 'tv-uhd', name: 'Broadcast UHD', orientation: 'landscape', aspect: '16:9', width: 3840, height: 2160, fps: [25, 50, 29.97], durationSec: [5, 60], loop: 'no', audio: 'required', formats: BROADCAST, source: 'media_owner_defined', notes: 'Only where the broadcaster accepts UHD.' },
  { id: 'broadcast-graphics-alpha', name: 'Broadcast graphics with alpha', orientation: 'landscape', aspect: '16:9', width: 1920, height: 1080, fps: [25, 50, 29.97], durationSec: [2, 15], loop: 'optional', audio: 'optional', formats: ['mov-alpha', 'png-seq', 'native'], source: 'industry_standard', safeZone: 'Title-safe inner 90%.', notes: 'Lower thirds, tickers, bugs. In/hold/out structure so operators can trigger them live.' },
  { id: 'film-hd-24', name: 'Film / online HD 24 fps', orientation: 'landscape', aspect: '16:9', width: 1920, height: 1080, fps: [24, 23.976, 25], durationSec: [5, 300], loop: 'no', audio: 'optional', formats: ['mov', 'mp4', 'native'], source: 'typical_starting_point', notes: 'Titles and trailers for online, festival screeners and streaming.' },
  { id: 'cinema-flat', name: 'Cinema 2K flat (1.85:1)', orientation: 'widescreen', aspect: '1.85:1', width: 1998, height: 1080, fps: [24], durationSec: [5, 300], loop: 'no', audio: 'required', formats: ['mov', 'png-seq'], source: 'industry_standard', notes: 'DCI container. Final DCP packaging is done by the finishing house.' },
  { id: 'cinema-scope', name: 'Cinema 2K scope (2.39:1)', orientation: 'ultra-wide', aspect: '2.39:1', width: 2048, height: 858, fps: [24], durationSec: [5, 300], loop: 'no', audio: 'required', formats: ['mov', 'png-seq'], source: 'industry_standard', notes: 'DCI container. Final DCP packaging is done by the finishing house.' },
  { id: 'stage-led-16x9', name: 'Stage screen 16:9', orientation: 'landscape', aspect: '16:9', width: 1920, height: 1080, fps: [25, 30, 50], durationSec: [5, 600], loop: 'optional', audio: 'optional', formats: ['mp4', 'mov', 'png-seq', 'native'], source: 'typical_starting_point', notes: 'Projector or LED with a standard input. Confirm with the AV supplier.' },
  { id: 'stage-led-custom', name: 'LED wall (custom canvas)', orientation: 'custom', aspect: 'custom', width: null, height: null, fps: [25, 30, 50], durationSec: [5, 600], loop: 'optional', audio: 'optional', formats: ['mov', 'mp4', 'png-seq'], source: 'media_owner_defined', notes: 'Canvas set by the LED processor (wall size × panels). Get the pixel map from the AV supplier.' },
  { id: 'presentation-16x9', name: 'Presentation 16:9', orientation: 'landscape', aspect: '16:9', width: 1920, height: 1080, fps: [30, 25], durationSec: [3, 120], loop: 'optional', audio: 'optional', formats: ['mp4', 'native'], source: 'typical_starting_point', notes: 'Openers and animated slides for decks, town halls and pitches.' },
  { id: 'audiogram-square', name: 'Audiogram / visualiser square', orientation: 'square', aspect: '1:1', width: 1080, height: 1080, fps: [30, 25], durationSec: [15, 90], loop: 'no', audio: 'required', formats: ['mp4', 'native'], source: 'typical_starting_point', notes: 'Captions burned in; most viewers start muted.' },
  { id: 'audiogram-vertical', name: 'Audiogram / visualiser vertical', orientation: 'vertical', aspect: '9:16', width: 1080, height: 1920, fps: [30, 25], durationSec: [15, 90], loop: 'no', audio: 'required', formats: ['mp4', 'native'], source: 'typical_starting_point', notes: 'For Reels, Shorts, TikTok and Status.' },
  { id: 'audio-only', name: 'Audio deliverable', orientation: 'custom', aspect: 'custom', width: null, height: null, fps: [], durationSec: [3, 120], loop: 'no', audio: 'required', formats: ['audio'], source: 'media_owner_defined', notes: 'Radio spots and stings; loudness and length set by the station.' },

  // Reusable assets ---------------------------------------------------------
  { id: 'asset-overlay-hd', name: 'Overlay / transition asset HD', orientation: 'landscape', aspect: '16:9', width: 1920, height: 1080, fps: [30, 25, 24], durationSec: [0.5, 10], loop: 'optional', audio: 'optional', formats: ['mov-alpha', 'webm', 'native'], source: 'typical_starting_point', notes: 'Transparent or screen-blend ready; conform to project fps on import.' },
  { id: 'asset-background-4k', name: 'Background loop 4K', orientation: 'landscape', aspect: '16:9', width: 3840, height: 2160, fps: [30, 25, 24], durationSec: [5, 30], loop: 'required', audio: 'not_allowed', formats: ['mp4', 'webm', 'native'], source: 'typical_starting_point', notes: 'Seamless loop; also supply vertical crops for 9:16 projects.' },
];

// ---------------------------------------------------------------------------
// Layer 2 — design direction and motion technique
// ---------------------------------------------------------------------------

const named = (rows: [string, string][]): Named[] =>
  rows.map(([name, description]) => ({ id: slugify(name), name, description }));

export const STYLES: Named[] = named([
  ['Minimalist', 'Few elements, generous space, restrained motion.'],
  ['Luxury', 'Slow reveals, fine type, metallic or deep tones, light sweeps.'],
  ['Premium Corporate', 'Clean grids, measured easing, brand-led colour.'],
  ['Cinematic', 'Film-like framing, depth, atmosphere and dramatic timing.'],
  ['Editorial', 'Magazine layouts, strong type hierarchy, image-led.'],
  ['Modern Typography', 'Type is the hero; kinetic, bold, tightly timed.'],
  ['Bold Advertising', 'High contrast, big offers, fast punchy cuts.'],
  ['Futuristic', 'Glows, HUD elements, precise geometric motion.'],
  ['Technology', 'UI, data and interface-led visuals.'],
  ['Abstract', 'Non-literal shapes, colour and form.'],
  ['Geometric', 'Shapes, grids and lines assembling and transforming.'],
  ['3D Realistic', 'Lit, shaded, photoreal objects and environments.'],
  ['Experimental', 'Unconventional techniques and art-led choices.'],
  ['Retro', 'Period colour, type and texture from recent decades.'],
  ['Vintage', 'Aged paper, film and print textures.'],
  ['Documentary', 'Restrained, factual, archival-friendly.'],
  ['Broadcast', 'Clear, operator-friendly, built for live television.'],
  ['Fashion Editorial', 'Runway pacing, model-led framing, refined type.'],
  ['Elegant', 'Soft motion, serif type, light palettes.'],
  ['Playful', 'Bouncy timing, bright colour, friendly shapes.'],
  ['Energetic', 'Rapid rhythm, beat-cut, high movement.'],
  ['Organic', 'Natural textures, hand-made and flowing motion.'],
  ['African Contemporary', 'Contemporary African design language: pattern, colour and type from today\'s African creative scene.'],
  ['Cultural', 'Grounded in a specific community\'s visual heritage, made with its input.'],
  ['Industrial', 'Materials, machinery, utilitarian type.'],
  ['Scientific', 'Diagrams, precision and clarity of data.'],
  ['Luxury Product', 'Hero product lighting, macro detail, slow turns.'],
  ['Architectural', 'Space, light and structure; calm camera moves.'],
  ['Digital Glitch', 'Data corruption, RGB split, scanlines.'],
  ['Motion Collage', 'Cut-out photography, paper and mixed media.'],
]);

const tech = (group: Technique['group'], rows: string[]): Technique[] =>
  rows.map((name) => ({ id: `${group}-${slugify(name)}`, name, group, description: '' }));

export const TECHNIQUES: Technique[] = [
  ...tech('text', ['Typewriter', 'Character Reveal', 'Word Reveal', 'Line Reveal', 'Text Mask', 'Text Morph', 'Tracking Animation', '3D Text', 'Rotating Text', 'Kinetic Text']),
  ...tech('object', ['Position', 'Scale', 'Rotation', 'Opacity', 'Anchor Movement', 'Path Animation', 'Morphing', 'Shape Assembly', 'Object Tracking', 'Parallax']),
  ...tech('visual-effect', ['Blur', 'Glow', 'Distortion', 'Glitch', 'Particle Systems', 'Light Sweep', 'Lens Flare', 'Motion Blur', 'Displacement', 'Masking', 'Chroma Effects']),
  ...tech('transition', ['Fade', 'Wipe', 'Zoom', 'Whip Pan', 'Slide', 'Push', 'Reveal', 'Dissolve', 'Morph', 'Match Cut']),
  ...tech('behaviour', ['Linear', 'Ease In', 'Ease Out', 'Ease In Out', 'Spring', 'Bounce', 'Elastic', 'Loop', 'Ping-Pong', 'Stagger', 'Sequential Reveal']),
];

// ---------------------------------------------------------------------------
// Where it runs, and who it is for
// ---------------------------------------------------------------------------

export const APPLICATIONS: Named[] = named([
  ['Social feed', 'Scrolling feeds on Instagram, Facebook, LinkedIn, X.'],
  ['Social story / status', 'Full-screen vertical, tap-through placements.'],
  ['Short-form vertical video', 'Reels, TikTok, Shorts.'],
  ['Long-form online video', 'YouTube and website video.'],
  ['Paid social advertising', 'Boosted posts and ad placements on social platforms.'],
  ['Website', 'Hero sections, landing pages, product pages.'],
  ['Programmatic display', 'Banner inventory sold through ad networks.'],
  ['Email', 'Newsletters, promotional emails, signatures.'],
  ['Messaging apps', 'WhatsApp, Telegram and similar.'],
  ['Roadside & highway', 'Digital billboards along roads.'],
  ['Urban street furniture', 'Bus shelters, kiosks, lamppost and smart-pole screens.'],
  ['Transit', 'Buses, trains, taxis, ride-hailing and terminals.'],
  ['Airport', 'Arrivals, departures, baggage halls and lounges.'],
  ['Mall & retail', 'Atriums, entrances, storefronts, in-store screens.'],
  ['Architectural & landmark', 'Facades, building wraps, projection.'],
  ['Television broadcast', 'Terrestrial, satellite and cable channels.'],
  ['Radio & podcast', 'Audio-first media with visual promotion.'],
  ['Cinema', 'Theatrical exhibition and pre-show.'],
  ['Streaming & festivals', 'Online release, screeners, festival submission.'],
  ['Live event stage', 'Main stage LED, projection and confidence screens.'],
  ['Conference & exhibition', 'Halls, booths, breakout rooms.'],
  ['Worship service', 'Church and ministry screens and livestreams.'],
  ['Livestream', 'Live online broadcasts.'],
  ['Presentation', 'Pitches, town halls, board and investor meetings.'],
  ['Internal communications', 'Staff screens, intranet and all-hands.'],
  ['Classroom & e-learning', 'Courses, training platforms, lecture halls.'],
  ['Public information', 'Government, health and civic screens.'],
  ['Production asset', 'Used inside other projects rather than published alone.'],
]);

/** Group names reuse src/data/categories.ts so business and motion data line up. */
export const INDUSTRIES: Named[] = named([
  ['Food & Hospitality', 'Restaurants, hotels, catering, events.'],
  ['Retail & Commerce', 'Shops, fashion, electronics, e-commerce.'],
  ['Technology & Media', 'Software, telecoms, digital agencies, publishers.'],
  ['Health & Wellness', 'Hospitals, pharmacies, fitness, beauty.'],
  ['Professional Services', 'Legal, finance, consulting, real estate, HR.'],
  ['Trades & Industry', 'Construction, manufacturing, automotive, logistics, agriculture, energy.'],
  ['Education & Community', 'Schools, training, NGOs, religious organisations.'],
  ['Arts & Entertainment', 'Music, film, sport, travel and tourism.'],
  ['Government & Public Sector', 'Ministries, agencies, public health and civic bodies.'],
  ['Media & Broadcasting', 'TV and radio stations, production companies, channels.'],
]);

// ---------------------------------------------------------------------------
// Briefing — field library and conditional request forms
// ---------------------------------------------------------------------------

export const FORM_FIELDS: FormField[] = [
  { id: 'brand_name', label: 'Business or brand name', type: 'text' },
  { id: 'advertiser', label: 'Advertiser', type: 'text', help: 'The company paying for the advert, if different from the brand.' },
  { id: 'objective', label: 'What should it achieve?', type: 'select', options: ['Awareness', 'Launch something new', 'Drive sales or bookings', 'Announce news', 'Get sign-ups or downloads', 'Inform or educate', 'Celebrate'] },
  { id: 'product_or_service', label: 'Product or service', type: 'text' },
  { id: 'main_message', label: 'Main message', type: 'textarea', help: 'The one thing people should remember.' },
  { id: 'headline', label: 'Headline', type: 'text' },
  { id: 'supporting_copy', label: 'Supporting copy', type: 'textarea' },
  { id: 'cta', label: 'Call to action', type: 'text', help: 'e.g. Shop now, Call 0800…, Visit our website.' },
  { id: 'audience', label: 'Who is it for?', type: 'text' },
  { id: 'platform', label: 'Where will it be posted?', type: 'multiselect', options: ['Instagram', 'TikTok', 'YouTube', 'Facebook', 'LinkedIn', 'WhatsApp', 'X', 'Website', 'Email', 'Not sure yet'] },
  { id: 'story_format', label: 'Story format', type: 'select', options: ['Single card', 'Sequence of cards'] },
  { id: 'scene_count', label: 'Number of scenes or cards', type: 'number' },
  { id: 'duration', label: 'Length', type: 'select', options: ['Under 6 s', '6–10 s', '10–15 s', '15–30 s', '30–60 s', '60–90 s', 'Longer', 'Not sure — recommend one'] },
  { id: 'exact_duration', label: 'Exact length (seconds)', type: 'number', help: 'Broadcast and screen slots are sold in exact lengths.' },
  { id: 'loop', label: 'Should it loop seamlessly?', type: 'boolean' },
  { id: 'logo', label: 'Logo', type: 'file', help: 'Vector (SVG, AI, EPS, PDF) or a large transparent PNG.' },
  { id: 'brand_colours', label: 'Brand colours', type: 'colours' },
  { id: 'brand_fonts', label: 'Brand fonts', type: 'file', help: 'Font files or names; we can suggest alternatives.' },
  { id: 'brand_guidelines', label: 'Brand guidelines', type: 'file' },
  { id: 'media_files', label: 'Images or footage', type: 'file' },
  { id: 'preferred_style', label: 'Preferred style', type: 'select', options: [...STYLES.map((s) => s.name), 'Not sure — recommend one'] },
  { id: 'reference_links', label: 'Examples you like', type: 'url' },
  { id: 'audio', label: 'Sound', type: 'select', options: ['Music', 'Music and sound effects', 'Voice-over', 'Silent', 'Not sure'] },
  { id: 'voice_over', label: 'Voice-over', type: 'select', options: ['None', 'Script provided', 'Write the script for me', 'Languages needed (specify)'] },
  { id: 'languages', label: 'Languages', type: 'text', help: 'e.g. English, French, Swahili, Yoruba, Pidgin.' },
  { id: 'script', label: 'Script or concept', type: 'textarea' },
  { id: 'location', label: 'Location (city / site)', type: 'text' },
  { id: 'screen_provider', label: 'Screen owner or media provider', type: 'text', help: 'If you have booked the screen, who owns it?' },
  { id: 'screen_resolution', label: 'Screen resolution or dimensions', type: 'text', help: 'From the media owner\'s spec sheet. Leave blank if unknown.' },
  { id: 'pixel_pitch', label: 'Pixel pitch', type: 'text', help: 'LED screens only, if known.' },
  { id: 'aspect_ratio', label: 'Aspect ratio', type: 'select', options: ['9:16', '16:9', '1:1', '4:5', '3:4', '4:3', '21:9', 'Custom', 'Not sure'] },
  { id: 'banner_sizes', label: 'Banner sizes', type: 'multiselect', options: ['728×90', '970×250', '300×250', '336×280', '300×600', '160×600', '120×600', '320×50', '320×480', 'Other'] },
  { id: 'ad_network', label: 'Ad network or publisher', type: 'text', help: 'Their file-weight and click-tag rules apply.' },
  { id: 'click_url', label: 'Landing page URL', type: 'url' },
  { id: 'broadcaster', label: 'Broadcaster and delivery spec', type: 'text', help: 'Station name; attach their technical spec if you have it.' },
  { id: 'event_name', label: 'Event name', type: 'text' },
  { id: 'event_date', label: 'Event date', type: 'date' },
  { id: 'venue', label: 'Venue', type: 'text' },
  { id: 'av_supplier', label: 'AV / LED supplier', type: 'text' },
  { id: 'speakers', label: 'Speakers or names to show', type: 'textarea' },
  { id: 'sponsors', label: 'Sponsor logos', type: 'file' },
  { id: 'programme_name', label: 'Programme or channel name', type: 'text' },
  { id: 'film_title', label: 'Film title', type: 'text' },
  { id: 'credits_list', label: 'Credits list', type: 'file' },
  { id: 'data_source', label: 'Data to visualise', type: 'file', help: 'Spreadsheet or figures with their source.' },
  { id: 'photos', label: 'Photos', type: 'file' },
  { id: 'captions', label: 'Captions or names', type: 'textarea' },
  { id: 'music_choice', label: 'Music', type: 'select', options: ['Choose licensed music for me', 'I will supply licensed music', 'No music'] },
  { id: 'deliverables_list', label: 'Pieces needed', type: 'multiselect', options: [] /* filled per package */ },
  { id: 'app_or_site', label: 'App or website to show', type: 'url' },
  { id: 'screen_recordings', label: 'Screenshots or screen recordings', type: 'file' },
  { id: 'output_format', label: 'Final file format', type: 'select', options: ['MP4', 'MOV', 'MOV with transparency', 'GIF', 'WebM', 'Lottie', 'HTML5', 'Not sure — recommend one'] },
  { id: 'deadline', label: 'Deadline', type: 'date' },
  { id: 'budget', label: 'Budget', type: 'text' },
  { id: 'notes', label: 'Anything else', type: 'textarea' },
];

const form = (id: string, name: string, required: string[], optional: string[]): RequestForm => ({ id, name, required, optional });
const BRAND = ['logo', 'brand_colours', 'brand_fonts', 'brand_guidelines'];

export const REQUEST_FORMS: RequestForm[] = [
  form('social-story', 'Animated story / status', ['brand_name', 'objective', 'headline', 'cta', 'deadline'], ['story_format', 'scene_count', 'duration', 'supporting_copy', ...BRAND, 'media_files', 'preferred_style', 'audio', 'reference_links', 'notes']),
  form('social-video', 'Social video (Reels, TikTok, Shorts, feed)', ['brand_name', 'objective', 'main_message', 'platform', 'deadline'], ['duration', 'headline', 'cta', 'script', ...BRAND, 'media_files', 'preferred_style', 'audio', 'voice_over', 'languages', 'reference_links', 'notes']),
  form('social-post', 'Animated post or carousel', ['brand_name', 'objective', 'headline', 'platform', 'deadline'], ['scene_count', 'supporting_copy', 'cta', ...BRAND, 'media_files', 'preferred_style', 'reference_links', 'notes']),
  form('channel-branding', 'Channel intro, outro and branding', ['brand_name', 'platform', 'logo', 'deadline'], ['duration', 'brand_colours', 'brand_fonts', 'preferred_style', 'audio', 'reference_links', 'notes']),
  form('logo-animation', 'Logo animation / ident', ['brand_name', 'logo', 'preferred_style', 'deadline'], ['duration', 'brand_colours', 'headline', 'audio', 'output_format', 'reference_links', 'notes']),
  form('display-ad', 'Animated web banner / display ad', ['brand_name', 'main_message', 'cta', 'banner_sizes', 'deadline'], ['ad_network', 'click_url', 'headline', 'supporting_copy', ...BRAND, 'media_files', 'output_format', 'preferred_style', 'notes']),
  form('web-motion', 'Website and landing-page motion', ['brand_name', 'app_or_site', 'main_message', 'deadline'], ['loop', 'aspect_ratio', ...BRAND, 'media_files', 'output_format', 'preferred_style', 'reference_links', 'notes']),
  form('email-motion', 'Email and newsletter animation', ['brand_name', 'headline', 'deadline'], ['cta', 'click_url', ...BRAND, 'media_files', 'preferred_style', 'notes']),
  form('dooh', 'Digital out-of-home / screen advert', ['brand_name', 'product_or_service', 'main_message', 'location', 'deadline'], ['screen_provider', 'screen_resolution', 'pixel_pitch', 'aspect_ratio', 'exact_duration', 'loop', 'cta', ...BRAND, 'media_files', 'preferred_style', 'output_format', 'notes']),
  form('in-store-screen', 'In-store, menu and information screens', ['brand_name', 'main_message', 'location', 'deadline'], ['screen_resolution', 'aspect_ratio', 'duration', 'loop', 'supporting_copy', ...BRAND, 'media_files', 'preferred_style', 'notes']),
  form('tv-commercial', 'Television commercial', ['advertiser', 'product_or_service', 'objective', 'exact_duration', 'deadline'], ['audience', 'broadcaster', 'script', 'voice_over', 'languages', 'media_files', 'audio', ...BRAND, 'budget', 'notes']),
  form('broadcast-graphics', 'Broadcast and programme graphics', ['programme_name', 'deadline'], ['broadcaster', 'speakers', 'logo', 'brand_colours', 'brand_fonts', 'preferred_style', 'output_format', 'reference_links', 'notes']),
  form('audio-visual', 'Podcast, radio and audio visuals', ['brand_name', 'programme_name', 'deadline'], ['platform', 'duration', 'script', 'captions', 'logo', 'brand_colours', 'preferred_style', 'notes']),
  form('film-titles', 'Film titles and promotion', ['film_title', 'deadline'], ['duration', 'credits_list', 'media_files', 'preferred_style', 'audio', 'output_format', 'reference_links', 'notes']),
  form('event-promo', 'Event promotion', ['event_name', 'event_date', 'main_message', 'deadline'], ['venue', 'speakers', 'sponsors', 'platform', 'duration', 'cta', ...BRAND, 'media_files', 'preferred_style', 'audio', 'notes']),
  form('stage-screens', 'Stage, LED wall and live screens', ['event_name', 'event_date', 'venue', 'deadline'], ['av_supplier', 'screen_resolution', 'aspect_ratio', 'speakers', 'sponsors', 'loop', ...BRAND, 'preferred_style', 'audio', 'output_format', 'notes']),
  form('worship', 'Church and ministry motion', ['brand_name', 'headline', 'deadline'], ['event_name', 'event_date', 'supporting_copy', 'speakers', 'loop', 'duration', ...BRAND, 'media_files', 'preferred_style', 'audio', 'notes']),
  form('corporate', 'Corporate and business motion', ['brand_name', 'objective', 'main_message', 'deadline'], ['audience', 'duration', 'script', 'data_source', ...BRAND, 'media_files', 'preferred_style', 'voice_over', 'audio', 'output_format', 'notes']),
  form('presentation', 'Animated presentation', ['brand_name', 'main_message', 'deadline'], ['scene_count', 'data_source', 'script', ...BRAND, 'preferred_style', 'output_format', 'notes']),
  form('product-video', 'Product video and commercial', ['brand_name', 'product_or_service', 'main_message', 'deadline'], ['platform', 'duration', 'cta', 'media_files', ...BRAND, 'preferred_style', 'audio', 'voice_over', 'output_format', 'notes']),
  form('explainer', 'Explainer, education and training', ['brand_name', 'main_message', 'audience', 'deadline'], ['duration', 'script', 'voice_over', 'languages', ...BRAND, 'media_files', 'preferred_style', 'notes']),
  form('data-viz', 'Infographics and data animation', ['brand_name', 'data_source', 'main_message', 'deadline'], ['duration', 'aspect_ratio', ...BRAND, 'preferred_style', 'output_format', 'notes']),
  form('typography', 'Typography and text animation', ['headline', 'deadline'], ['supporting_copy', 'duration', 'aspect_ratio', 'brand_fonts', 'brand_colours', 'preferred_style', 'audio', 'notes']),
  form('slideshow', 'Photo slideshow and montage', ['photos', 'deadline'], ['event_name', 'captions', 'duration', 'aspect_ratio', 'music_choice', 'logo', 'preferred_style', 'notes']),
  form('property', 'Real estate and architecture', ['brand_name', 'product_or_service', 'location', 'deadline'], ['photos', 'media_files', 'main_message', 'cta', 'duration', 'aspect_ratio', ...BRAND, 'preferred_style', 'audio', 'notes']),
  form('app-demo', 'App, software and UI demonstration', ['brand_name', 'app_or_site', 'main_message', 'deadline'], ['screen_recordings', 'duration', 'script', 'voice_over', ...BRAND, 'preferred_style', 'output_format', 'notes']),
  form('animation-special', '2D, 3D and specialised animation', ['brand_name', 'main_message', 'deadline'], ['script', 'duration', 'media_files', ...BRAND, 'preferred_style', 'audio', 'output_format', 'budget', 'notes']),
  form('public-info', 'Public information and social impact', ['advertiser', 'main_message', 'audience', 'deadline'], ['languages', 'platform', 'duration', 'cta', ...BRAND, 'media_files', 'preferred_style', 'voice_over', 'notes']),
  form('campaign-package', 'Motion branding / campaign package', ['brand_name', 'objective', 'deliverables_list', 'deadline'], ['main_message', 'platform', ...BRAND, 'media_files', 'preferred_style', 'audio', 'budget', 'notes']),
  form('asset', 'Production asset (internal)', ['notes'], ['aspect_ratio', 'duration', 'loop', 'output_format']),
];

// ---------------------------------------------------------------------------

export function slugify(s: string): string {
  return s
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[×x](?=\d)/g, 'x')
    .normalize('NFKD').replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}
