import type { DesignPage } from './designDocument';
import { inPaintOrder } from './designDocument';
import { fontStack, nearestWeight } from '../design/typefaces';
import { isNeutralAdjustments, readCut, readMask } from './appearance';
import { inherited } from './hierarchy';
import { sanitiseIconElements } from './icons';
import { glowAttributes, gradientLine, parsePaint } from './paint';
import { readParts } from './vectors';

/**
 * A page as a real SVG: shapes as shapes, words as words. Pictures go in as
 * pictures.
 *
 * Some effects have no faithful SVG form here. Rather than hand over a file
 * that looks different, `svgBlockers` names them and the export is refused.
 */
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
const r = (n: number) => String(Math.round(n * 100) / 100);

export function svgBlockers(page: DesignPage): string[] {
  const why = new Set<string>();
  if (page.backgroundMedia?.kind === 'video') why.add('a video background');
  if (page.duotone) why.add('a two-colour background picture');
  for (const o of inherited(page).objects) {
    if (!o.visible) continue;
    if (o.shadow) why.add('shadows');
    if (o.blur) why.add('soft blurred objects');
    if (o.type === 'text' && o.depth) why.add('solid letters');
    if (o.blend && o.blend !== 'normal') why.add('blending');
    if (o.type === 'image') { if (!isNeutralAdjustments(o.adjust) || o.duotone) why.add('picture effects'); if (readMask(o.mask).shape !== 'none') why.add('picture masks'); if (o.crop && o.crop.zoom !== 1) why.add('zoomed pictures'); }
    if (o.type === 'text') { if (o.shadows?.length) why.add('shadows'); if (o.ring || o.curve || o.highlight) why.add('curved or highlighted words'); if (o.stretch) why.add('stretched words'); if (o.justify) why.add('justified words'); if (o.strike) why.add('struck-through words'); }
  }
  return [...why];
}

export interface MeasuredLine { text: string; x: number; y: number }
/** `lines` are the wrapped lines as drawn, in page pixels; `picture` gives each image as a data URL. */
export function pageToSvg(page: DesignPage, lines: (id: string) => MeasuredLine[], picture: (assetId: string) => string | undefined, accent: string): string {
  const { width: W, height: H } = page;
  const defs: string[] = [];
  const paint = (css: string | undefined, fallback = 'none') => {
    const p = parsePaint(css);
    if (!p) return `fill="${fallback}"`;
    if (p.kind === 'solid') return `fill="${p.colour.slice(0, 7)}"${p.colour.length > 7 ? ` fill-opacity="${r(parseInt(p.colour.slice(7), 16) / 255)}"` : ''}`;
    const id = `g${defs.length}`;
    const stops = p.stops.map((s) => `<stop offset="${s.at}" stop-color="${s.colour.slice(0, 7)}"${s.colour.length > 7 ? ` stop-opacity="${r(parseInt(s.colour.slice(7), 16) / 255)}"` : ''}/>`).join('');
    const l = p.kind === 'linear' ? gradientLine(p.angle) : null;
    defs.push(l ? `<linearGradient id="${id}" x1="${l.x1}" y1="${l.y1}" x2="${l.x2}" y2="${l.y2}">${stops}</linearGradient>` : `<radialGradient id="${id}"${Object.entries(p.kind === 'radial' ? glowAttributes(p) : {}).map(([k, v]) => ` ${k}="${v}"`).join('')}>${stops}</radialGradient>`);
    return `fill="url(#${id})"`;
  };
  const line = (colour: string | undefined, width: number) => (colour && width ? ` stroke="${colour.slice(0, 7)}" stroke-width="${r(width)}"` : '');

  const body = inPaintOrder(inherited(page)).filter((o) => o.visible && o.type !== 'group').map((o) => {
    const [x, y, w, h] = [o.x * W, o.y * H, o.w * W, o.h * H];
    const turn = [o.rotation ? `rotate(${r(o.rotation)} ${r(x + w / 2)} ${r(y + h / 2)})` : '', o.skew ? `translate(${r(x + w / 2)} ${r(y + h / 2)}) skewX(${r(o.skew)}) translate(${r(-x - w / 2)} ${r(-y - h / 2)})` : '', o.type !== 'text' && (o.flipX || o.flipY) ? `translate(${o.flipX ? r(2 * x + w) : 0} ${o.flipY ? r(2 * y + h) : 0}) scale(${o.flipX ? -1 : 1} ${o.flipY ? -1 : 1})` : ''].filter(Boolean).join(' ');
    const outline = readCut(o.cut);
    const cutId = `c${defs.length}`;
    if (outline) defs.push(`<clipPath id="${cutId}"><polygon points="${outline.map(([px, py]) => `${r(x + px * w)},${r(y + py * h)}`).join(' ')}"/></clipPath>`);
    const wrap = (inner: string) => `<g id="${esc(o.name.replace(/[^\w -]/g, '').trim().replace(/\s+/g, '-') || o.type)}-${esc(o.id)}"${turn ? ` transform="${turn}"` : ''}${outline ? ` clip-path="url(#${cutId})"` : ''}${o.opacity < 1 ? ` opacity="${r(o.opacity)}"` : ''}>${inner}</g>`;
    if (o.type === 'text') {
      const style = `font-family="${esc(fontStack(o.font))}" font-size="${r(o.size * W)}" font-weight="${nearestWeight(o.font, o.weight ?? 600)}"${o.italic ? ' font-style="italic"' : ''}${o.tracking ? ` letter-spacing="${r(o.tracking * o.size * W)}"` : ''}${o.underline ? ' text-decoration="underline"' : ''}`;
      const ink = o.gradient ? paint(o.gradient) : paint(o.colour ?? '#111827', '#111827');
      return wrap(`<text ${style} ${ink}${line(o.outline?.colour, (o.outline?.width ?? 0) * W)} paint-order="stroke" xml:space="preserve">${lines(o.id).map((l) => `<tspan x="${r(l.x)}" y="${r(l.y)}">${esc(o.upper ? l.text.toUpperCase() : l.text)}</tspan>`).join('')}</text>`);
    }
    if (o.type === 'shape') {
      const look = `${paint(o.fill ?? accent)}${line(o.stroke, (o.strokeWidth ?? 0) * W)}`;
      const inset = ((o.stroke && o.strokeWidth) || 0) * W / 2;
      if (o.shape === 'ellipse') return wrap(`<ellipse cx="${r(x + w / 2)}" cy="${r(y + h / 2)}" rx="${r(w / 2 - inset)}" ry="${r(h / 2 - inset)}" ${look}/>`);
      if (o.shape === 'polygon' && o.points) return wrap(`<polygon points="${o.points.map(([px, py]) => `${r(x + px * w)},${r(y + py * h)}`).join(' ')}" ${look} stroke-linejoin="round"/>`);
      const [rx, ry] = o.cornerRadius ? [o.cornerRadius * W, o.cornerRadius * W] : [(o.radius ?? 0) * w, (o.radius ?? 0) * h];
      return wrap(`<rect x="${r(x + inset)}" y="${r(y + inset)}" width="${r(w - 2 * inset)}" height="${r(h - 2 * inset)}"${rx ? ` rx="${r(rx)}" ry="${r(ry)}"` : ''} ${look}/>`);
    }
    if (o.type === 'vector') return wrap(`<svg x="${r(x)}" y="${r(y)}" width="${r(w)}" height="${r(h)}" viewBox="0 0 ${o.box.map(r).join(' ')}" preserveAspectRatio="none" overflow="visible">${readParts(o.parts).map((p) => `<path d="${p.d}" ${paint(p.fill)}${line(p.stroke, p.strokeWidth ?? 0)} stroke-linecap="${p.cap ?? 'round'}" stroke-linejoin="${p.join ?? 'round'}"${p.dash ? ` stroke-dasharray="${p.dash.join(' ')}"` : ''}${p.evenOdd ? ' fill-rule="evenodd"' : ''}${p.opacity !== undefined ? ` opacity="${p.opacity}"` : ''}/>`).join('')}</svg>`);
    if (o.type === 'icon') {
      const c = parsePaint(o.colour ?? '#111827');
      const ink = c?.kind === 'solid' ? c.colour.slice(0, 7) : '#111827';
      return wrap(`<svg x="${r(x)}" y="${r(y)}" width="${r(w)}" height="${r(h)}" viewBox="0 0 24 24" overflow="visible" fill="${o.filled ? ink : 'none'}" stroke="${ink}" stroke-width="${o.strokeWidth ?? 2}" stroke-linecap="round" stroke-linejoin="round">${sanitiseIconElements(o.elements).map(([t, a]) => `<${t} ${Object.entries(a).map(([k, v]) => `${k}="${esc(v)}"`).join(' ')}/>`).join('')}</svg>`);
    }
    if (o.type !== 'image') return '';
    const data = picture(o.assetId);
    if (!data) return '';
    const id = `c${defs.length}`;
    defs.push(`<clipPath id="${id}"><rect x="${r(x)}" y="${r(y)}" width="${r(w)}" height="${r(h)}" rx="${r(o.cornerRadius ? o.cornerRadius * W : (o.radius ?? 0) * w)}" ry="${r(o.cornerRadius ? o.cornerRadius * W : (o.radius ?? 0) * h)}"/></clipPath>`);
    return wrap(`<image clip-path="url(#${id})" x="${r(x)}" y="${r(y)}" width="${r(w)}" height="${r(h)}" preserveAspectRatio="xMidYMid ${o.fit === 'contain' ? 'meet' : 'slice'}" href="${data}"/>`);
  }).join('');

  const media = page.backgroundMedia?.assetId ? picture(page.backgroundMedia.assetId) : undefined;
  const ground = `<rect width="${W}" height="${H}" ${paint(page.background ?? '#ffffff', '#ffffff')}/>`
    + (media ? `<image width="${W}" height="${H}" preserveAspectRatio="xMidYMid ${page.backgroundMedia?.fit === 'contain' ? 'meet' : 'slice'}" href="${media}"/>` : '')
    + (media && page.backgroundMedia?.dim ? `<rect width="${W}" height="${H}" fill="#000" fill-opacity="${page.backgroundMedia.dim}"/>` : '')
    + (page.pattern ? `<g opacity="${page.pattern.opacity}">${page.pattern.svg}</g>` : '');
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}"><defs>${defs.join('')}</defs>${ground}${body}</svg>`;
}
