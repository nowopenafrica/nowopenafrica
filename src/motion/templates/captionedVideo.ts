import { type MotionTemplate, type Shape, clamp, ease, fitSize, footage, font, onColor, roundRect, seg, text } from '../engine.ts';
import { FOUR_SIZES, clipFields, scrimBottom, scrimTop } from './videoKit.ts';

// Talking-to-camera video with big, word-by-word captions, a title card and a
// progress bar. Captions come from the text box: one line per caption,
// optionally starting with a time such as 0:04; untimed lines share the length.
interface Cue {
  start: number;
  end: number;
  words: string[];
}

export function parseCues(src: string, d: number): Cue[] {
  const rows = src
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean)
    .map((l) => {
      const m = l.match(/^(\d+):(\d{1,2}(?:\.\d+)?)\s+(.*)$/) || l.match(/^(\d+(?:\.\d+)?)s\s+(.*)$/);
      if (!m) return { at: NaN, text: l };
      return m.length === 4 ? { at: Number(m[1]) * 60 + Number(m[2]), text: m[3] } : { at: Number(m[1]), text: m[2] };
    });
  if (!rows.length) return [];
  const timed = rows.every((r) => Number.isFinite(r.at));
  const span = (d - 0.6) / rows.length;
  return rows.map((r, i) => {
    const start = timed ? r.at : 0.4 + i * span;
    const next = timed ? (rows[i + 1]?.at ?? d) : 0.4 + (i + 1) * span;
    return { start, end: Math.min(d, next), words: r.text.split(/\s+/) };
  });
}

const CAPTION: Record<Shape, { y: number; w: number; size: number; head: { x: number; y: number; w: number } }> = {
  vertical: { y: 0.62, w: 900, size: 76, head: { x: 70, y: 250, w: 940 } },
  portrait: { y: 0.66, w: 920, size: 66, head: { x: 60, y: 70, w: 960 } },
  square: { y: 0.66, w: 920, size: 60, head: { x: 60, y: 60, w: 960 } },
  landscape: { y: 0.78, w: 1500, size: 60, head: { x: 70, y: 60, w: 900 } },
};

export const captionedVideo: MotionTemplate = {
  id: 'captioned-video',
  name: 'Captioned Talking Video',
  description: 'Your talking-to-camera clip with big word-by-word captions, a title card and a progress bar, so it works with the sound off. Four layouts: 9:16, 4:5, 1:1 and 16:9. 15 to 60 seconds.',
  deliverableId: 'type.captions-and-subtitles.animated-captions',
  alsoFits: ['type.captions-and-subtitles.animated-subtitles'],
  specId: 'ig-reel',
  width: 1080,
  height: 1920,
  sizes: FOUR_SIZES('ig-reel', 'yt-landscape'),
  fps: 30,
  duration: 30,
  durations: [15, 30, 45, 60],
  loop: false,
  posterTime: 5.2,
  fields: [
    ...clipFields('Your talking clip'),
    { key: 'title', label: 'Title card', type: 'text', default: '3 ways to grow your small business online', maxLength: 70 },
    { key: 'handle', label: 'Name or handle', type: 'text', default: '@fola.builds', maxLength: 30 },
    {
      key: 'captions',
      label: 'Captions (one per line)',
      type: 'longtext',
      default:
        '0:00 Most small businesses post and hope.\n0:04 Here are three things that actually work.\n0:08 One: answer every comment within an hour.\n0:13 Two: post the same time every week.\n0:18 Three: show your face. People buy from people.\n0:24 Follow for part two.',
      help: 'Start a line with a time (0:08) to place it; without times the lines share the length evenly.',
    },
    { key: 'accent', label: 'Highlight colour', type: 'color', default: '#FFD400' },
    { key: 'background', label: 'Title card colour', type: 'color', default: '#111111' },
  ],
  render({ ctx, w, h, t, d, shape, v, img }) {
    const C = CAPTION[shape];
    const { accent, background: bg } = v;
    footage(ctx, img.clip, 0, 0, w, h, t, accent);
    scrimTop(ctx, w, h, 0.28, 0.5);
    scrimBottom(ctx, w, h, 0.5, 0.55);

    // Title card: in for the first 3.5 s, then shrinks to a small label.
    const big = 1 - ease.inOutCubic(seg(t, 3.2, 0.6));
    const H = C.head;
    const ts = shape === 'landscape' ? 54 : 58;
    ctx.save();
    ctx.globalAlpha = ease.outCubic(seg(t, 0.1, 0.4));
    ctx.font = font(ts, 900);
    const titleLines: string[] = [];
    {
      let line = '';
      for (const word of v.title.split(/\s+/)) {
        const test = line ? `${line} ${word}` : word;
        if (ctx.measureText(test).width > H.w - 64 && line) {
          titleLines.push(line);
          line = word;
        } else line = test;
      }
      if (line) titleLines.push(line);
    }
    const lines = big > 0.02 ? titleLines.slice(0, 3) : [];
    const cardH = 48 + 44 + lines.length * ts * 1.1 * big;
    roundRect(ctx, H.x, H.y, H.w, cardH, 24);
    ctx.fillStyle = bg;
    ctx.fill();
    text(ctx, v.handle, H.x + 32, H.y + 46, { size: 36, weight: 700, color: accent, align: 'left' });
    lines.forEach((ln, i) => text(ctx, ln, H.x + 32, H.y + 92 + ts * 0.55 + i * ts * 1.1, { size: ts, weight: 900, color: onColor(bg), align: 'left', alpha: big }));
    ctx.restore();

    // Captions: current cue, words appear as spoken, current word highlighted.
    const cues = parseCues(v.captions, d);
    const cue = cues.find((c) => t >= c.start && t < c.end);
    if (cue) {
      const n = cue.words.length;
      const dur = Math.max(0.3, cue.end - cue.start - 0.3);
      const k = clamp(Math.floor(((t - cue.start) / dur) * n * 1.15), 0, n - 1);
      const size = fitSize(ctx, cue.words.reduce((a, b) => (a.length > b.length ? a : b), ''), C.w / 2.2, C.size, 900);
      ctx.font = font(size, 900);
      // Lay the words into lines.
      const rows: { word: string; i: number; x: number }[][] = [[]];
      let lineW = 0;
      const space = ctx.measureText(' ').width;
      cue.words.forEach((word, i) => {
        const ww = ctx.measureText(word.toUpperCase()).width;
        if (lineW + ww > C.w && rows[rows.length - 1].length) {
          rows.push([]);
          lineW = 0;
        }
        rows[rows.length - 1].push({ word: word.toUpperCase(), i, x: lineW });
        lineW += ww + space;
      });
      const pop = ease.outBack(seg(t, cue.start, 0.25));
      const cy = h * C.y - ((rows.length - 1) * size * 1.2) / 2;
      ctx.save();
      ctx.translate(w / 2, cy);
      ctx.scale(0.9 + 0.1 * pop, 0.9 + 0.1 * pop);
      rows.forEach((row, ri) => {
        const rw = row.length ? row[row.length - 1].x + ctx.measureText(row[row.length - 1].word).width : 0;
        for (const it of row) {
          if (it.i > k) continue;
          const x = -rw / 2 + it.x;
          const y = ri * size * 1.2;
          const ww = ctx.measureText(it.word).width;
          if (it.i === k) {
            roundRect(ctx, x - 12, y - size * 0.62, ww + 24, size * 1.22, 12);
            ctx.fillStyle = accent;
            ctx.fill();
          }
          ctx.lineJoin = 'round';
          ctx.textAlign = 'left';
          ctx.textBaseline = 'middle';
          if (it.i !== k) {
            ctx.strokeStyle = '#000000';
            ctx.lineWidth = size * 0.16;
            ctx.strokeText(it.word, x, y);
          }
          ctx.fillStyle = it.i === k ? onColor(accent) : '#FFFFFF';
          ctx.fillText(it.word, x, y);
        }
      });
      ctx.restore();
    }

    // Progress bar.
    const py = shape === 'vertical' ? h - 260 : h - 14;
    const px = shape === 'vertical' ? 70 : 0;
    const pw = shape === 'vertical' ? w - 140 : w;
    ctx.fillStyle = 'rgba(255,255,255,0.25)';
    ctx.fillRect(px, py, pw, 8);
    ctx.fillStyle = accent;
    ctx.fillRect(px, py, pw * clamp(t / d), 8);
  },
};
