import type { DesignObject, GroupObject, ShapeObject, TextObject } from './designDocument';
import { objectId } from './designDocument';
import { paintCss, toHex, type Paint, type Stop } from './paint';
import { vectorFrom, type VectorPart } from './vectors';
import {
  applyMatrix, ellipsePath, IDENTITY, multiply, parsePath, parseTransform, pathBox, rectPath, transformPath, type Matrix, type Segment,
} from './vectorPath';

/**
 * Walking an SVG's tree into objects: transforms folded in, inherited paint
 * worked out, `<g>` kept as real groups. importSvg.ts makes the file safe
 * first and says what could not come.
 */

const STYLE = ['fill', 'stroke', 'stroke-width', 'fill-rule', 'opacity', 'fill-opacity', 'stroke-opacity', 'font-size', 'font-weight', 'font-style', 'text-anchor', 'letter-spacing', 'display', 'visibility', 'color'];
type Style = Record<string, string>;
const PER_ELEMENT = ['opacity'];
const NOT_DRAWN = new Set(['defs', 'clippath', 'mask', 'symbol', 'pattern', 'lineargradient', 'radialgradient', 'filter', 'marker', 'style', 'title', 'desc', 'metadata', 'tspan', 'textpath']);
/** More separate pieces than this is an illustration, better handled as one object. */
export const MAX_PIECES = 60;

const n = (v: string | null | undefined, whole = 0, fallback = 0): number => {
  const x = Number.parseFloat(v ?? '');
  return Number.isFinite(x) ? (v!.trim().endsWith('%') ? (x / 100) * whole : x) : fallback;
};

function classRules(root: Element): Map<string, Style> {
  const out = new Map<string, Style>();
  for (const el of root.querySelectorAll('style')) {
    for (const [, sel, body] of (el.textContent ?? '').replace(/\/\*.*?\*\//gs, '').matchAll(/([^{}]+)\{([^}]*)\}/g)) {
      for (const s of sel.split(',')) out.set(s.trim(), { ...out.get(s.trim()), ...declarations(body) });
    }
  }
  return out;
}
const declarations = (css: string): Style => Object.fromEntries(css.split(';').map((d) => d.split(':').map((x) => x.trim())).filter((d) => d.length === 2 && STYLE.includes(d[0].toLowerCase())).map(([k, v]) => [k.toLowerCase(), v.replace(/\s*!important$/, '')]));

export interface Walked { objects: DesignObject[]; editable: number; skipped: number }

export function walkSvg(root: Element, size: { width: number; height: number }): Walked {
  const { width, height } = size;
  const rules = classRules(root);
  const byId = new Map([...root.querySelectorAll('[id]')].map((e) => [e.id, e]));
  const href = (el: Element) => byId.get((el.getAttribute('href') ?? el.getAttribute('xlink:href') ?? '').replace(/^#/, ''));
  const box = (root.getAttribute('viewBox') ?? '').trim().split(/[\s,]+/).map(Number);
  const start: Matrix = box.length === 4 && box.every(Number.isFinite) ? [1, 0, 0, 1, -box[0], -box[1]] : IDENTITY;
  let skipped = 0; let editable = 0; let z = 0;
  const objects: DesignObject[] = [];
  const pieces: { path: Segment[]; part: Omit<VectorPart, 'd'>; id: string }[] = [];

  const styleOf = (el: Element, from: Style): Style => {
    const own: Style = {};
    for (const k of STYLE) { const v = el.getAttribute(k); if (v !== null) own[k] = v.trim(); }
    for (const s of [el.nodeName.toLowerCase(), ...[...el.classList].map((c) => `.${c}`), `#${el.id}`]) Object.assign(own, rules.get(s));
    Object.assign(own, declarations(el.getAttribute('style') ?? ''));
    const inherit = Object.fromEntries(Object.entries(from).filter(([k]) => !PER_ELEMENT.includes(k)));
    return { ...inherit, ...Object.fromEntries(Object.entries(own).filter(([, v]) => v !== 'inherit')) };
  };

  const gradient = (el: Element | undefined, seen = 0): Paint | null => {
    if (!el || seen > 5) return null;
    const kind = el.nodeName.toLowerCase();
    if (kind !== 'lineargradient' && kind !== 'radialgradient') return null;
    const stops: Stop[] = [...el.querySelectorAll('stop')].map((s) => {
      const st = declarations((s.getAttribute('style') ?? '').replace(/stop-color/g, 'fill').replace(/stop-opacity/g, 'opacity'));
      const alpha = n(st.opacity ?? s.getAttribute('stop-opacity'), 1, 1);
      const hex = (toHex(st.fill ?? s.getAttribute('stop-color')) ?? '#000000').slice(0, 7);
      return { colour: alpha < 1 ? hex + Math.round(alpha * 255).toString(16).padStart(2, '0') : hex, at: n(s.getAttribute('offset'), 1, 0) };
    });
    const linked = href(el);
    if (stops.length < 2 && linked) { const p = gradient(linked, seen + 1); if (!p || p.kind === 'solid') return p; stops.splice(0, stops.length, ...p.stops); }
    if (stops.length < 2) return stops[0] ? { kind: 'solid', colour: stops[0].colour } : null;
    if (kind === 'radialgradient') return { kind: 'radial', stops };
    const m = parseTransform(el.getAttribute('gradientTransform'));
    const [x1, y1] = applyMatrix(m, n(el.getAttribute('x1'), 1, 0), n(el.getAttribute('y1'), 1, 0));
    const [x2, y2] = applyMatrix(m, n(el.getAttribute('x2'), 1, el.getAttribute('gradientUnits') === 'userSpaceOnUse' ? width : 1), n(el.getAttribute('y2'), 1, 0));
    return { kind: 'linear', angle: (Math.atan2(x2 - x1, -(y2 - y1)) * 180 / Math.PI + 360) % 360, stops };
  };
  const paint = (value: string | undefined, s: Style, alpha: number): string | null => {
    const v = value === 'currentColor' ? s.color ?? '#000000' : value;
    if (!v || v === 'none' || v === 'transparent') return null;
    const ref = /^url\(\s*["']?#([^"')]+)["']?\s*\)/.exec(v);
    const p = ref ? gradient(byId.get(ref[1])) : null;
    if (p) return paintCss(p);
    const hex = toHex(v);
    if (!hex) return null;
    return alpha < 1 ? hex.slice(0, 7) + Math.round(alpha * 255).toString(16).padStart(2, '0') : hex;
  };

  const base = (name: string, parentId: string | null, opacity: number) => { z += 1; return { name, rotation: 0, opacity, visible: true, locked: false, z, ...(parentId ? { parentId } : {}) }; };

  const draw = (el: Element, tag: string, m: Matrix, s: Style, parentId: string | null) => {
    const a = (k: string, whole = width) => n(el.getAttribute(k), whole);
    const opacity = n(s.opacity, 1, 1);
    const name = (el.getAttribute('data-name') || el.id || '').replace(/[_-]+/g, ' ').trim().slice(0, 40);
    const upright = Math.abs(m[1]) < 1e-6 && Math.abs(m[2]) < 1e-6 && m[0] > 0 && m[3] > 0;
    const scale = Math.sqrt(Math.abs(m[0] * m[3] - m[1] * m[2]));

    if (tag === 'text') {
      const words = [...el.childNodes].map((c) => (c.nodeName.toLowerCase() === 'tspan' && (c as Element).getAttribute('y') !== null && c !== el.firstElementChild ? `\n${c.textContent}` : c.textContent)).join('').replace(/[ \t\r]+/g, ' ').trim();
      if (!words) return;
      const first = el.querySelector('tspan');
      const own = first && el.getAttribute('font-size') === null ? styleOf(first, s) : s;
      const px = n(own['font-size'], 16, height * 0.05) * scale;
      const lines = words.split('\n');
      const w = Math.max(px, Math.max(...lines.map((l) => l.length)) * px * 0.62);
      const [x, y] = applyMatrix(m, a('x') || n(first?.getAttribute('x')), a('y', height) || n(first?.getAttribute('y')));
      const anchor = own['text-anchor'];
      const left = anchor === 'middle' ? x - w / 2 : anchor === 'end' ? x - w : x;
      const weight = own['font-weight'] === 'bold' ? 700 : n(own['font-weight'], 1, 400);
      objects.push({
        ...base(words.slice(0, 40), parentId, opacity), id: objectId('t'), type: 'text', text: words,
        x: left / width, y: Math.max(0, (y - px) / height), w: w / width, h: (px * 1.4 * lines.length) / height,
        rotation: ((Math.atan2(m[1], m[0]) * 180) / Math.PI + 360) % 360,
        size: px / width, weight, italic: own['font-style'] === 'italic' || undefined,
        align: anchor === 'middle' ? 'center' : anchor === 'end' ? 'right' : 'left',
        colour: paint(own.fill ?? '#000000', own, n(own['fill-opacity'], 1, 1)) ?? undefined,
      } as TextObject);
      editable += 1;
      return;
    }

    let path: Segment[];
    if (tag === 'path') path = parsePath(el.getAttribute('d') ?? '');
    else if (tag === 'rect') { const rx = a('rx') || a('ry', height); path = rectPath(a('x'), a('y', height), a('width'), a('height', height), Math.min(rx, a('width') / 2), Math.min(a('ry', height) || rx, a('height', height) / 2)); }
    else if (tag === 'circle' || tag === 'ellipse') path = ellipsePath(a('cx'), a('cy', height), tag === 'circle' ? a('r') : a('rx'), tag === 'circle' ? a('r') : a('ry', height));
    else if (tag === 'line') path = parsePath(`M${a('x1')} ${a('y1', height)}L${a('x2')} ${a('y2', height)}`);
    else path = parsePath(`M${el.getAttribute('points') ?? ''}${tag === 'polygon' ? 'Z' : ''}`);

    path = transformPath(path, m);
    const b = pathBox(path);
    if (!b || (tag !== 'line' && b.w === 0 && b.h === 0)) { skipped += 1; return; }
    const fill = tag === 'line' ? null : paint(s.fill ?? '#000000', s, n(s['fill-opacity'], 1, 1));
    const stroke = paint(s.stroke, s, n(s['stroke-opacity'], 1, 1));
    const strokeWidth = n(s['stroke-width'], 1, 1) * scale;
    if (!fill && !stroke) { if (/^url/.test(s.fill ?? '')) skipped += 1; return; }

    const plain = upright && (tag === 'rect' || tag === 'circle' || tag === 'ellipse' || (tag === 'line' && b.h < strokeWidth));
    const label = name || ({ rect: 'Rectangle', line: 'Line', circle: 'Ellipse', ellipse: 'Ellipse', polygon: 'Polygon', polyline: 'Line' } as Record<string, string>)[tag] || 'Shape';
    const id = objectId(plain ? 's' : 'v');
    const flatStroke = stroke && (toHex(stroke) ?? stroke.match(/#[0-9a-f]{6}/i)?.[0]);
    pieces.push({ path, id, part: { ...(fill ? { fill } : {}), ...(flatStroke ? { stroke: flatStroke, strokeWidth } : {}), ...(s['fill-rule'] === 'evenodd' ? { evenOdd: true } : {}), ...(opacity < 1 ? { opacity } : {}) } });
    if (plain) {
      const isLine = tag === 'line';
      const h = isLine ? Math.max(1, strokeWidth) : b.h;
      const r = a('rx') || a('ry', height);
      objects.push({
        ...base(label, parentId, opacity), id, type: 'shape', shape: tag === 'rect' ? 'rect' : isLine ? 'line' : 'ellipse',
        x: b.x / width, y: (isLine ? b.y - h / 2 : b.y) / height, w: b.w / width, h: h / height,
        fill: (isLine ? stroke : fill) ?? 'transparent',
        ...(tag === 'rect' && r ? { cornerRadius: (r * m[0]) / width } : {}),
        ...(!isLine && flatStroke ? { stroke: flatStroke, strokeWidth: strokeWidth / width } : {}),
      } as ShapeObject);
    } else {
      const v = vectorFrom([{ path, part: { ...pieces[pieces.length - 1].part, opacity: undefined } }], size, label);
      if (!v) { skipped += 1; pieces.pop(); return; }
      objects.push({ ...v, ...base(label, parentId, opacity), id });
    }
    editable += 1;
  };

  const walk = (el: Element, m: Matrix, from: Style, parentId: string | null, depth: number) => {
    const tag = el.nodeName.toLowerCase();
    if (NOT_DRAWN.has(tag) || depth > 40) return;
    const s = styleOf(el, from);
    if (s.display === 'none' || s.visibility === 'hidden') return;
    const now = multiply(m, parseTransform(el.getAttribute('transform')));
    if (tag === 'use') {
      const to = href(el);
      if (!to || to.contains(el)) { skipped += 1; return; }
      const at = multiply(now, [1, 0, 0, 1, n(el.getAttribute('x'), width), n(el.getAttribute('y'), height)]);
      if (to.nodeName.toLowerCase() === 'symbol') [...to.children].forEach((c) => walk(c, at, s, parentId, depth + 1)); else walk(to, at, s, parentId, depth + 1);
      return;
    }
    if (tag === 'g' || tag === 'svg' || tag === 'a' || tag === 'switch') {
      const g = tag === 'g' && el.children.length > 1 ? objectId('g') : parentId;
      const slot = objects.length;
      const opacity = n(s.opacity, 1, 1);
      if (g !== parentId) objects.push({ ...base((el.getAttribute('data-name') || el.id || 'Group').slice(0, 40), parentId, opacity), id: g!, type: 'group', x: 0, y: 0, w: 1, h: 1, childIds: [] } as GroupObject);
      [...el.children].forEach((c) => walk(c, now, s, g, depth + 1));
      /* A single child keeps its group's fade; there is no group to hold it. */
      if (g === parentId && opacity < 1) for (let i = slot; i < objects.length; i += 1) objects[i] = { ...objects[i], opacity: objects[i].opacity * opacity };
      return;
    }
    if (['path', 'rect', 'circle', 'ellipse', 'line', 'polygon', 'polyline', 'text'].includes(tag)) draw(el, tag, now, s, parentId);
    else skipped += 1;
  };
  walk(root, start, {}, null, 0);

  if (pieces.length > MAX_PIECES) {
    const whole = vectorFrom(pieces, size, 'Artwork');
    if (whole) return { objects: [whole, ...objects.filter((o) => o.type === 'text').map((o) => ({ ...o, parentId: null }))], editable, skipped };
  }
  return { objects, editable, skipped };
}
