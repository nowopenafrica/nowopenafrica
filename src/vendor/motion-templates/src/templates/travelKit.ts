// Shared drawings for the hotel, travel and logistics templates: a plane, a
// delivery truck, a parcel and a reception bell. Plain shapes in one or two
// colours, so they sit on any brand colour and never look like a real
// airline, courier or hotel chain.
import { mix, roundRect } from '../engine.ts';

/** A plane seen from above, nose pointing along `angle` (radians), s pixels long. */
export function plane(ctx: CanvasRenderingContext2D, x: number, y: number, s: number, angle: number, color: string) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.fillStyle = color;
  const L = s / 2;
  // Fuselage.
  ctx.beginPath();
  ctx.ellipse(0, 0, L, s * 0.07, 0, 0, Math.PI * 2);
  ctx.fill();
  // Wings.
  ctx.beginPath();
  ctx.moveTo(s * 0.12, 0);
  ctx.lineTo(-s * 0.12, -s * 0.46);
  ctx.lineTo(-s * 0.24, -s * 0.46);
  ctx.lineTo(-s * 0.1, 0);
  ctx.lineTo(-s * 0.24, s * 0.46);
  ctx.lineTo(-s * 0.12, s * 0.46);
  ctx.closePath();
  ctx.fill();
  // Tail.
  ctx.beginPath();
  ctx.moveTo(-L * 0.72, 0);
  ctx.lineTo(-L * 0.98, -s * 0.18);
  ctx.lineTo(-L * 1.06, -s * 0.18);
  ctx.lineTo(-L * 0.92, 0);
  ctx.lineTo(-L * 1.06, s * 0.18);
  ctx.lineTo(-L * 0.98, s * 0.18);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

/**
 * A box truck in side view facing right, s pixels long, wheels on y. The
 * wheels turn with `roll` (radians). Returns the cargo box, so a template can
 * put a label or a picture on it.
 */
export function truck(ctx: CanvasRenderingContext2D, x: number, y: number, s: number, body: string, cab: string, roll = 0) {
  const u = s / 100;
  const wheelR = 7 * u;
  const base = y - wheelR;
  const box = { x: x, y: base - 44 * u, w: 66 * u, h: 40 * u };
  ctx.save();
  // Cargo box.
  roundRect(ctx, box.x, box.y, box.w, box.h, 3 * u);
  ctx.fillStyle = body;
  ctx.fill();
  // Chassis.
  ctx.fillStyle = mix(cab, '#000000', 0.45);
  ctx.fillRect(x, base - 5 * u, 96 * u, 4 * u);
  // Cab.
  ctx.beginPath();
  ctx.moveTo(x + 68 * u, base - 4 * u);
  ctx.lineTo(x + 68 * u, base - 32 * u);
  ctx.lineTo(x + 84 * u, base - 32 * u);
  ctx.lineTo(x + 96 * u, base - 18 * u);
  ctx.lineTo(x + 98 * u, base - 4 * u);
  ctx.closePath();
  ctx.fillStyle = cab;
  ctx.fill();
  // Window.
  ctx.beginPath();
  ctx.moveTo(x + 73 * u, base - 28 * u);
  ctx.lineTo(x + 83 * u, base - 28 * u);
  ctx.lineTo(x + 91 * u, base - 19 * u);
  ctx.lineTo(x + 73 * u, base - 19 * u);
  ctx.closePath();
  ctx.fillStyle = 'rgba(255,255,255,0.75)';
  ctx.fill();
  // Wheels.
  for (const wx of [x + 16 * u, x + 50 * u, x + 84 * u]) {
    ctx.beginPath();
    ctx.arc(wx, base, wheelR, 0, Math.PI * 2);
    ctx.fillStyle = '#1b1b1f';
    ctx.fill();
    ctx.beginPath();
    ctx.arc(wx, base, wheelR * 0.45, 0, Math.PI * 2);
    ctx.fillStyle = '#c9c9cf';
    ctx.fill();
    ctx.strokeStyle = '#1b1b1f';
    ctx.lineWidth = Math.max(1, u * 1.2);
    ctx.beginPath();
    ctx.moveTo(wx + Math.cos(roll) * wheelR * 0.45, base + Math.sin(roll) * wheelR * 0.45);
    ctx.lineTo(wx - Math.cos(roll) * wheelR * 0.45, base - Math.sin(roll) * wheelR * 0.45);
    ctx.stroke();
  }
  ctx.restore();
  return box;
}

/** A cardboard parcel with tape, centred at (x, y), s pixels across. */
export function parcel(ctx: CanvasRenderingContext2D, x: number, y: number, s: number, color: string, tape: string) {
  const h = s * 0.8;
  ctx.save();
  roundRect(ctx, x - s / 2, y - h / 2, s, h, s * 0.06);
  ctx.fillStyle = color;
  ctx.fill();
  // Lid line and tape.
  ctx.fillStyle = mix(color, '#000000', 0.18);
  ctx.fillRect(x - s / 2, y - h / 2 + h * 0.26, s, Math.max(1, s * 0.03));
  ctx.fillStyle = tape;
  ctx.fillRect(x - s * 0.08, y - h / 2, s * 0.16, h);
  // Label.
  roundRect(ctx, x + s * 0.14, y + h * 0.08, s * 0.26, s * 0.18, s * 0.02);
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  ctx.fill();
  ctx.restore();
}

/** A reception bell centred at (x, y), s pixels wide; `ring` 0..1 lifts the button. */
export function bell(ctx: CanvasRenderingContext2D, x: number, y: number, s: number, color: string, ring = 0) {
  ctx.save();
  ctx.translate(x, y);
  // Base.
  roundRect(ctx, -s / 2, s * 0.18, s, s * 0.1, s * 0.03);
  ctx.fillStyle = mix(color, '#000000', 0.35);
  ctx.fill();
  // Dome.
  ctx.beginPath();
  ctx.arc(0, s * 0.18, s * 0.4, Math.PI, 0);
  ctx.closePath();
  const g = ctx.createLinearGradient(-s * 0.4, 0, s * 0.4, 0);
  g.addColorStop(0, mix(color, '#ffffff', 0.45));
  g.addColorStop(0.5, color);
  g.addColorStop(1, mix(color, '#000000', 0.25));
  ctx.fillStyle = g;
  ctx.fill();
  // Button.
  const by = -s * 0.24 - ring * s * 0.04;
  ctx.fillStyle = mix(color, '#000000', 0.3);
  ctx.fillRect(-s * 0.025, by, s * 0.05, s * 0.06);
  ctx.beginPath();
  ctx.ellipse(0, by, s * 0.09, s * 0.035, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

/** Point and tangent angle on a quadratic curve a → c (control) → b at p. */
export function onCurve(a: [number, number], c: [number, number], b: [number, number], p: number): [number, number, number] {
  const q = 1 - p;
  const x = q * q * a[0] + 2 * q * p * c[0] + p * p * b[0];
  const y = q * q * a[1] + 2 * q * p * c[1] + p * p * b[1];
  const dx = 2 * q * (c[0] - a[0]) + 2 * p * (b[0] - c[0]);
  const dy = 2 * q * (c[1] - a[1]) + 2 * p * (b[1] - c[1]);
  return [x, y, Math.atan2(dy, dx)];
}

/** Draw a quadratic curve a → c → b from 0 to `upto` (0..1), as a polyline. */
export function curveTo(ctx: CanvasRenderingContext2D, a: [number, number], c: [number, number], b: [number, number], upto: number, steps = 40) {
  const [x0, y0] = onCurve(a, c, b, 0);
  ctx.moveTo(x0, y0);
  const n = Math.max(1, Math.ceil(steps * upto));
  for (let i = 1; i <= n; i++) {
    const [x, y] = onCurve(a, c, b, (upto * i) / n);
    ctx.lineTo(x, y);
  }
}
