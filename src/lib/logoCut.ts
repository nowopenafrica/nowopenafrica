/**
 * Taking a flat background off a logo, on raw RGBA pixels.
 *
 * It only ever removes background colour. Nothing is redrawn, recoloured or
 * filled in, so the mark that comes out is the mark that went in. A picture
 * whose edges are not one flat colour is refused rather than guessed at.
 */

export interface Pixels { data: Uint8ClampedArray; width: number; height: number }
export interface Rect { x: number; y: number; width: number; height: number }
export type Background = { kind: 'flat'; color: [number, number, number] } | { kind: 'transparent' } | { kind: 'busy' };

/** Colour distance that still counts as background: JPEG speckle is about 10 to 25. */
const NEAR = 36;
const dist = (d: Uint8ClampedArray, i: number, c: readonly number[]) => Math.max(Math.abs(d[i] - c[0]), Math.abs(d[i + 1] - c[1]), Math.abs(d[i + 2] - c[2]));

function border({ width: w, height: h }: Pixels): number[] {
  const out: number[] = [];
  for (let x = 0; x < w; x++) out.push(x, (h - 1) * w + x);
  for (let y = 1; y < h - 1; y++) out.push(y * w, y * w + w - 1);
  return out;
}

export function findBackground(p: Pixels): Background {
  const edge = border(p);
  const clear = edge.filter((i) => p.data[i * 4 + 3] < 16).length;
  if (clear / edge.length > 0.5) return { kind: 'transparent' };
  const mid = (o: number) => edge.map((i) => p.data[i * 4 + o]).sort((a, b) => a - b)[edge.length >> 1];
  const color: [number, number, number] = [mid(0), mid(1), mid(2)];
  const same = edge.filter((i) => dist(p.data, i * 4, color) <= NEAR).length;
  return same / edge.length >= 0.9 ? { kind: 'flat', color } : { kind: 'busy' };
}

/** A copy with the background gone. `inside` also clears it where letters enclose it. */
export function cutBackground(p: Pixels, color: readonly [number, number, number], inside: boolean): Pixels {
  const { width: w, height: h } = p;
  const src = p.data;
  const gone = new Uint8Array(w * h);
  if (inside) {
    for (let i = 0; i < gone.length; i++) if (dist(src, i * 4, color) <= NEAR) gone[i] = 1;
  } else {
    const stack = border(p).filter((i) => dist(src, i * 4, color) <= NEAR);
    for (const i of stack) gone[i] = 1;
    while (stack.length) {
      const i = stack.pop()!;
      const x = i % w;
      for (const j of [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i - w, i + w]) {
        if (j >= 0 && j < gone.length && !gone[j] && dist(src, j * 4, color) <= NEAR) { gone[j] = 1; stack.push(j); }
      }
    }
  }
  const data = new Uint8ClampedArray(src);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x;
    if (gone[i]) { data[i * 4 + 3] = 0; continue; }
    // A pixel on the rim is part mark, part background. Take the background out
    // of it, or the logo wears a pale outline on a dark page.
    let rim = false;
    let best = i;
    let far = dist(src, i * 4, color);
    for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
      const nx = x + dx, ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
      const j = ny * w + nx;
      if (gone[j]) rim = rim || Math.abs(dx) + Math.abs(dy) <= 2;
      else { const f = dist(src, j * 4, color); if (f > far) { far = f; best = j; } }
    }
    if (!rim || best === i) continue;
    let up = 0, down = 0;
    for (let c = 0; c < 3; c++) {
      const full = src[best * 4 + c] - color[c];
      up += (src[i * 4 + c] - color[c]) * full;
      down += full * full;
    }
    const a = Math.min(1, Math.max(0, up / down));
    if (a >= 0.98 || a <= 0) continue;
    for (let c = 0; c < 3; c++) data[i * 4 + c] = (src[i * 4 + c] - (1 - a) * color[c]) / a;
    data[i * 4 + 3] = Math.round(src[i * 4 + 3] * a);
  }
  return { data, width: w, height: h };
}

/** The box around everything visible, or null when nothing is. */
export function visibleBox(p: Pixels): Rect | null {
  let x0 = p.width, y0 = p.height, x1 = -1, y1 = -1;
  for (let i = 0; i < p.width * p.height; i++) {
    if (p.data[i * 4 + 3] < 24) continue;
    const x = i % p.width, y = (i - x) / p.width;
    if (x < x0) x0 = x; if (x > x1) x1 = x;
    if (y < y0) y0 = y; if (y > y1) y1 = y;
  }
  return x1 < 0 ? null : { x: x0, y: y0, width: x1 - x0 + 1, height: y1 - y0 + 1 };
}

/** What the admin should know before saving, in words. */
export function logoWarnings(p: Pixels, box: Rect): string[] {
  const out: string[] = [];
  if (Math.max(box.width, box.height) < 300) out.push('This logo is small and may look soft. Ask the business for a larger one.');
  let light = 0, dark = 0, seen = 0, clear = 0;
  for (let i = 0; i < p.data.length; i += 4) {
    if (p.data[i + 3] < 128) { clear++; continue; }
    seen++;
    const l = 0.299 * p.data[i] + 0.587 * p.data[i + 1] + 0.114 * p.data[i + 2];
    if (l > 215) light++;
    if (l < 45) dark++;
  }
  if (clear > seen * 0.05) {
    if (light > seen * 0.85) out.push('This logo is very light and will be hard to see on a white page. Keep its background.');
    if (dark > seen * 0.1) out.push('The dark parts of this logo will be hard to see in dark mode. Keeping its background may be better.');
  }
  return out;
}
