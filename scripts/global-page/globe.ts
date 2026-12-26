// The turning globe, drawn on a plain canvas. Daylight comes from the clock.
// After dark, the largest cities light up. No library, no tracking.
import { sunPosition } from './sun';

export interface GlobeData { codes: string[]; dots: number[]; cities: number[] }
export interface GlobeOptions { lat?: number; lng: number; spin: boolean; mark?: string | null; onHover?: (code: string | null) => void; onPick?: (code: string) => void; onFrame?: (at: (lat: number, lng: number) => { x: number; y: number; front: boolean }) => void }
const R = Math.PI / 180;
const vec = (lat: number, lng: number) => [Math.cos(lat * R) * Math.cos(lng * R), Math.cos(lat * R) * Math.sin(lng * R), Math.sin(lat * R)] as const;

export function mountGlobe(canvas: HTMLCanvasElement, data: GlobeData, o: GlobeOptions) {
  const c = canvas.getContext('2d')!;
  const n = data.dots.length / 3, V = new Float32Array(n * 3), who = new Uint16Array(n), X = new Float32Array(n), Y = new Float32Array(n), seen = new Uint8Array(n);
  for (let i = 0; i < n; i++) { const v = vec(data.dots[i * 3]! / 10, data.dots[i * 3 + 1]! / 10); V.set(v, i * 3); who[i] = data.dots[i * 3 + 2]!; }
  const m = data.cities.length / 3, C = new Float32Array(m * 3), big = new Float32Array(m);
  for (let i = 0; i < m; i++) { C.set(vec(data.cities[i * 3]! / 10, data.cities[i * 3 + 1]! / 10), i * 3); big[i] = data.cities[i * 3 + 2]!; }
  let lng = o.lng, lat = o.lat ?? 14, size = 0, dpr = 1, hover = -1, held = false, inside = false, live = true, frame = 0, last = 0, push = 0;
  const marked = o.mark ? data.codes.indexOf(o.mark) : -1, still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const DAY = ['#1d4ed8', '#3b82f6', '#93c5fd'];

  function draw() {
    if (!size) return;
    const r = size / 2 - 2, cx = size / 2, s = sunPosition(new Date()), S = vec(s.lat, s.lng);
    const cl = Math.cos(lng * R), sl = Math.sin(lng * R), cp = Math.cos(lat * R), sp = Math.sin(lat * R);
    const turn = (x: number, y: number, z: number) => { const a = x * cl + y * sl; return [y * cl - x * sl, cp * z - sp * a, sp * z + cp * a] as const; };
    c.setTransform(dpr, 0, 0, dpr, 0, 0); c.clearRect(0, 0, size, size);
    c.beginPath(); c.arc(cx, cx, r, 0, 7); c.fillStyle = '#0b1222'; c.fill();
    // The sea, brighter towards the sun.
    const [ux, uy, uz] = turn(S[0], S[1], S[2]), g = c.createRadialGradient(cx + ux * r, cx - uy * r, 0, cx + ux * r, cx - uy * r, r * (1.55 + uz * .5));
    g.addColorStop(0, `rgba(37,99,235,${.34 + .22 * Math.max(0, uz)})`); g.addColorStop(.6, 'rgba(30,64,175,.22)'); g.addColorStop(1, 'rgba(15,23,42,0)'); c.fillStyle = g; c.fill();
    const w = Math.max(1.5, r * .0098), paths = [new Path2D(), new Path2D(), new Path2D(), new Path2D(), new Path2D()];
    for (let i = 0; i < n; i++) {
      const vx = V[i * 3]!, vy = V[i * 3 + 1]!, vz = V[i * 3 + 2]!, a = vx * cl + vy * sl, z = sp * vz + cp * a;
      if (z < .02) { seen[i] = 0; continue; }
      const x = cx + (vy * cl - vx * sl) * r, y = cx - (cp * vz - sp * a) * r, k = w * (.45 + .55 * z), sun = vx * S[0] + vy * S[1] + vz * S[2];
      seen[i] = 1; X[i] = x; Y[i] = y;
      const on = who[i] === hover || who[i] === marked, p = paths[on ? 4 : sun < -.03 ? 3 : sun < .18 ? 0 : sun < .5 ? 1 : 2]!;
      p.moveTo(x + k, y); p.arc(x, y, k, 0, 6.3);
    }
    for (let i = 0; i < 3; i++) { c.fillStyle = DAY[i]!; c.fill(paths[i]!); }
    c.fillStyle = '#4d6899'; c.fill(paths[3]!); c.fillStyle = '#ffffff'; c.fill(paths[4]!);
    for (const [grow, alpha] of [[3.4, .22], [1.15, 1]] as const) {
      const p = new Path2D();
      for (let i = 0; i < m; i++) {
        const x = C[i * 3]!, y = C[i * 3 + 1]!, z = C[i * 3 + 2]!; if (x * S[0] + y * S[1] + z * S[2] > -.05) continue;
        const t = turn(x, y, z); if (t[2] < .04) continue;
        const k = r * .0023 * (1 + big[i]! * .24) * (.5 + .5 * t[2]) * grow, px = cx + t[0] * r, py = cx - t[1] * r; p.moveTo(px + k, py); p.arc(px, py, k, 0, 6.3);
      }
      c.globalAlpha = alpha; c.fillStyle = '#facc15'; c.fill(p); c.globalAlpha = 1;
    }
    o.onFrame?.((la, ln) => { const v = vec(la, ln), t = turn(v[0], v[1], v[2]); return { x: cx + t[0] * r, y: cx - t[1] * r, front: t[2] > .12 }; });
  }
  function tick(t: number) {
    frame = 0; const dt = Math.min(60, t - last); last = t;
    if (!held) { if (o.spin && !still && !inside) lng += dt * .0032; if (Math.abs(push) > .002) { lng -= push * dt; push *= Math.pow(.994, dt); } }
    draw(); if (live && !still && !document.hidden) frame = requestAnimationFrame(tick);
  }
  const wake = () => { if (!frame && live) { last = performance.now(); frame = requestAnimationFrame(tick); } };
  const fit = () => { size = canvas.clientWidth; dpr = Math.min(2, devicePixelRatio || 1); canvas.width = canvas.height = Math.round(size * dpr); draw(); };
  const near = (e: PointerEvent) => { const b = canvas.getBoundingClientRect(), k = size / b.width, x = (e.clientX - b.left) * k, y = (e.clientY - b.top) * k; let best = -1, d = (size * .022) ** 2; for (let i = 0; i < n; i++) if (seen[i]) { const q = (X[i]! - x) ** 2 + (Y[i]! - y) ** 2; if (q < d) { d = q; best = who[i]!; } } return best; };
  let sx = 0, sy = 0, px = 0, pt = 0, moved = false;
  const down = (e: PointerEvent) => { held = true; moved = false; push = 0; sx = px = e.clientX; sy = e.clientY; pt = e.timeStamp; };
  const move = (e: PointerEvent) => {
    if (held) {
      if (Math.abs(e.clientX - sx) + Math.abs(e.clientY - sy) > 6 && !moved) { moved = true; try { canvas.setPointerCapture(e.pointerId); } catch { /* the pointer already left */ } }
      if (moved) { const k = 115 / size, dx = e.clientX - px; lng -= dx * k; if (e.pointerType === 'mouse') lat = Math.max(-55, Math.min(60, lat + (e.clientY - sy) * k)); sy = e.clientY; push = (dx * k) / Math.max(8, e.timeStamp - pt); px = e.clientX; pt = e.timeStamp; if (still) draw(); }
      return;
    }
    if (e.pointerType !== 'mouse') return;
    inside = true; const h = near(e); if (h !== hover) { hover = h; o.onHover?.(h < 0 ? null : data.codes[h] || null); canvas.style.cursor = h < 0 ? 'grab' : 'pointer'; if (still) draw(); }
  };
  const up = (e: PointerEvent) => { if (held && !moved && e.type === 'pointerup') { const h = near(e); if (h >= 0 && data.codes[h]) o.onPick?.(data.codes[h]!); } if (e.timeStamp - pt > 90) push = 0; held = false; };
  const out = () => { inside = false; if (hover >= 0) { hover = -1; o.onHover?.(null); if (still) draw(); } };
  canvas.addEventListener('pointerdown', down); canvas.addEventListener('pointermove', move); canvas.addEventListener('pointerup', up); canvas.addEventListener('pointercancel', up); canvas.addEventListener('pointerleave', out);
  const ro = new ResizeObserver(fit); ro.observe(canvas);
  const io = new IntersectionObserver(([e]) => { live = !!e?.isIntersecting; if (live) wake(); }); io.observe(canvas);
  document.addEventListener('visibilitychange', wake); const slow = still ? setInterval(draw, 60000) : 0;
  fit(); wake();
  return () => { live = false; cancelAnimationFrame(frame); ro.disconnect(); io.disconnect(); clearInterval(slow); document.removeEventListener('visibilitychange', wake); canvas.removeEventListener('pointerdown', down); canvas.removeEventListener('pointermove', move); canvas.removeEventListener('pointerup', up); canvas.removeEventListener('pointercancel', up); canvas.removeEventListener('pointerleave', out); };
}
