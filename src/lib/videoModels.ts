// NowOpen Studio — AI Video Model router.
//
// The AI Creative Director hands its finished brief to the top-ranked
// OPEN-WEIGHT text-to-video model. Open weights are free to download; they are
// not free to run. Every hosted route to these models is billed per clip, so
// nothing here may be described to a business owner as "free" (corrected
// 2026-11-30, Stage 0 of the AI generation engine).
//
// `closeness` is an editorial ranking against Seedance 2.5, taken from public
// benchmarks (VBench, arena Elo). It has never been measured on this platform,
// so it orders the list but is not shown to people as a score. Measured
// benchmarks arrive with the model registry (Stage 8).

export type VideoModelRes = '480p' | '720p' | '1080p';

export interface VideoModelMeta {
  key: string;
  name: string;
  maker: string;
  release: string;
  license: string;
  maxRes: VideoModelRes;
  maxSeconds: number;
  fps: number;
  /** Editorial ranking vs Seedance 2.5, 0–100. Orders the list; not shown as a score. */
  closeness: number;
  notes: string;
}

/** The closed-source quality bar every open-weight model is ranked against. */
export const SEEDANCE_REFERENCE: VideoModelMeta = {
  key: 'seedance-2.5',
  name: 'Seedance 2.5',
  maker: 'ByteDance (Doubao)',
  release: '2025',
  license: 'Closed-source — paid',
  maxRes: '1080p',
  maxSeconds: 30,
  fps: 30,
  closeness: 100,
  notes: 'The bar. Native audio and scene control. Closed-source and paid, so Auto never picks it.',
};

/**
 * Open-weight video models, best-ranked first. Auto selection always lands on
 * the top entry — today Wan 2.2, the open-source VBench leader.
 */
export const VIDEO_MODELS: VideoModelMeta[] = [
  {
    key: 'wan-2.2',
    name: 'Wan 2.2',
    maker: 'Alibaba Cloud',
    release: '2025',
    license: 'Apache 2.0',
    maxRes: '720p',
    maxSeconds: 12,
    fps: 24,
    closeness: 86,
    notes: 'Open-source VBench leader (~84.7%). Apache-licensed, so it is safe for commercial ad use. 720p@24fps, fast on consumer GPUs.',
  },
  {
    key: 'hunyuanvideo-1.5',
    name: 'HunyuanVideo 1.5',
    maker: 'Tencent',
    release: '2025',
    license: 'Community (custom)',
    maxRes: '1080p',
    maxSeconds: 15,
    fps: 24,
    closeness: 82,
    notes: '8.3B DiT with a 1080p super-resolution stage. Step-distilled checkpoints run in ~75s on a single RTX 4090.',
  },
  {
    key: 'wan-2.1',
    name: 'Wan 2.1',
    maker: 'Alibaba Cloud',
    release: '2025',
    license: 'Apache 2.0',
    maxRes: '720p',
    maxSeconds: 12,
    fps: 24,
    closeness: 80,
    notes: 'Previous open-source leader (VBench ~83.1%). Very reliable in ComfyUI, 1.3B tier runs on almost any GPU.',
  },
  {
    key: 'ltx-video-2',
    name: 'LTX-Video 2.x',
    maker: 'Lightricks',
    release: '2025',
    license: 'Community (custom)',
    maxRes: '720p',
    maxSeconds: 10,
    fps: 24,
    closeness: 74,
    notes: 'Fastest open-weight model — great for iterating on hooks. Runs on 8–12GB GPUs, so it is the budget pick.',
  },
  {
    key: 'mochi-1',
    name: 'Mochi 1',
    maker: 'Genmo',
    release: '2025',
    license: 'Apache 2.0',
    maxRes: '480p',
    maxSeconds: 5,
    fps: 30,
    closeness: 70,
    notes: 'Apache 2.0 and easy to fine-tune, but 480p / ~5s clips — best for quick tests, not finals.',
  },
];

const RES_ORDER: VideoModelRes[] = ['480p', '720p', '1080p'];

export const modelMeta = (key: string): VideoModelMeta | undefined =>
  VIDEO_MODELS.find((m) => m.key === key);

export const modelLabel = (key: string): string =>
  modelMeta(key) ? `${modelMeta(key)!.name} (${modelMeta(key)!.maker})` : key || 'Auto';

export interface ModelSelection {
  /** The open-weight model Auto chose. */
  pick: VideoModelMeta;
  /** Every open-weight model, best first. */
  ranked: VideoModelMeta[];
  /** True when the pick does not reach the requested resolution natively, so clips are upscaled. */
  upscaled: boolean;
  /** Human-readable why, for the director pack and UI. */
  reason: string;
}

function resIndex(m: VideoModelMeta): number {
  return RES_ORDER.indexOf(m.maxRes);
}

/**
 * Auto-select the top-ranked open-weight video model for the current render settings.
 * Deterministic: the pick is ALWAYS the highest-ranked entry
 * (highest closeness — today Wan 2.2, the open-source VBench leader). The
 * requested resolution/length become part of the why, not a disqualifier:
 * open-weight models cap at 1080p, so higher targets are upscaled on render and long
 * reels are stitched from the model's per-clip limit.
 */
export function autoSelectVideoModel(opts: { quality?: string; length?: number } = {}): ModelSelection {
  const wanted: VideoModelRes = opts.quality === '4K' ? '1080p' : opts.quality === '720p' ? '720p' : '1080p';
  const wantedIdx = RES_ORDER.indexOf(wanted);

  const ranked = [...VIDEO_MODELS].sort((a, b) =>
    b.closeness - a.closeness || resIndex(b) - resIndex(a),
  );
  const pick = ranked[0];

  const upscaled = resIndex(pick) < wantedIdx;
  const hdAlt = ranked.find((m) => resIndex(m) >= wantedIdx);
  const altNote = hdAlt && hdAlt.key !== pick.key
    ? ` Need native ${wanted}? Switch to ${hdAlt.name} (${hdAlt.maker}), which renders ${wanted} out of the box.`
    : '';
  const clipNote = opts.length && opts.length > pick.maxSeconds
    ? ` (${pick.maxSeconds}s clips stitched into the ${opts.length}s reel; no open-weight model generates long single takes)`
    : '';
  const resNote = upscaled
    ? `; ${pick.name} does not reach ${opts.quality ?? '4K'} natively, so ${pick.maxRes} clips are upscaled on render`
    : '';

  const reason = `Auto chose ${pick.name} by ${pick.maker}, the top-ranked open-weight video model. ` +
    `${pick.license}, ${pick.maxRes}@${pick.fps}fps, up to ${pick.maxSeconds}s per clip${clipNote}${resNote}. ` +
    `Open weights are free to download; generating through a hosted provider is billed per clip.${altNote}`;

  return { pick, ranked, upscaled, reason };
}
