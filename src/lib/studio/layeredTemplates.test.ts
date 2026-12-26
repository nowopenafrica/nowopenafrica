/** What a layered template needs from the editor: glows, dashes, cuts, picture places. */
import { describe, expect, it } from 'vitest';
import type { DesignObject, DesignPage, ShapeObject, VectorObject } from './designDocument';
import { cutCss, depthCss, effectsCss, readCut, transformCss } from './appearance';
import { replaceTargetId } from './dropImage';
import { pageToSvg } from './exportSvg';
import { glowAttributes, paintCss, parsePaint } from './paint';
import { backgroundToLayer, putPicture, recolourPattern } from './pictureFrame';
import { breakApart, readParts } from './vectors';

const base = { rotation: 0, opacity: 1, visible: true, locked: false, z: 1 };
const page = (objects: DesignObject[]): DesignPage => ({ id: 'p', name: 'P', width: 1000, height: 1000, objects });

describe('off-centre glows', () => {
  it('keeps where a glow sits and how far it reaches, and leaves centred ones as they were', () => {
    const css = 'radial-gradient(60% 40% at 80% 10%, #ff0000 0%, #0000ff00 100%)';
    expect(paintCss(parsePaint(css)!)).toBe(css);
    expect(parsePaint('radial-gradient(circle at 50% 50%, #ff0000 0%, #0000ff 100%)')).toEqual({ kind: 'radial', stops: [{ colour: '#ff0000', at: 0 }, { colour: '#0000ff', at: 1 }] });
    const p = parsePaint(css)!;
    expect(p.kind === 'radial' && glowAttributes(p).gradientTransform).toBe('translate(0.8 0.1) scale(0.6 0.4)');
  });
});

describe('artwork lines and cuts', () => {
  const v: VectorObject = {
    ...base, id: 'v', type: 'vector', name: 'Stripes', x: 0.1, y: 0.1, w: 0.4, h: 0.4, box: [100, 100], cut: [[0, 0], [0.5, 0], [0.5, 0.5], [0, 0.5]],
    parts: [{ d: 'M0 0H100', stroke: '#111111', strokeWidth: 4, dash: [6, 4], cap: 'butt', join: 'miter' }, { d: 'M0 50H100V60H0Z', fill: '#ff0000' }],
  };
  it('reads dashes, ends and cuts, and drops anything unsafe', () => {
    expect(readParts(v.parts)[0]).toMatchObject({ dash: [6, 4], cap: 'butt', join: 'miter' });
    expect(readParts([{ d: 'M0 0L1 1', stroke: '#000000', dash: ['url(x)'], cap: 'x' }] as never)[0]).toEqual({ d: 'M0 0L1 1', stroke: '#000000', strokeWidth: 1 });
    expect(readCut([[0, 0], ['url(#x)', 1], [1, 1]])).toBeNull();
    expect(cutCss(v.cut)).toBe('polygon(0% 0%, 50% 0%, 50% 50%, 0% 50%)');
    expect(transformCss(10, false, false, -8)).toBe('rotate(10deg) skewX(-8deg)');
  });
  it('breaks cut artwork into pieces that are still cut in the same place', () => {
    const out = breakApart(page([v]), 'v');
    expect(out.ids).toHaveLength(2);
    const second = out.page.objects[1] as VectorObject;
    expect(second.y).toBeCloseTo(0.3);
    expect(second.y + second.cut![0][1] * second.h).toBeCloseTo(0.1);
    expect(second.x + second.cut![2][0] * second.w).toBeCloseTo(0.3);
    expect(second.y + second.cut![2][1] * second.h).toBeCloseTo(0.3);
  });
  it('writes them to an SVG file', () => {
    const svg = pageToSvg(page([v]), () => [], () => undefined, '#000000');
    expect(svg).toContain('stroke-dasharray="6 4"');
    expect(svg).toMatch(/<clipPath id="(\w+)"><polygon points="100,100 300,100 300,300 100,300"\/><\/clipPath>[\s\S]*clip-path="url\(#\1\)"/);
  });
});

describe('soft and solid', () => {
  it('blurs only when asked, and stacks the sides of solid letters', () => {
    expect(effectsCss({})).toBeUndefined();
    expect(effectsCss({ blur: 0.01 })).toMatch(/^blur\(1/);
    expect(depthCss({ x: 0.01, y: 0.02, colour: '#123456' })!.split(', ').length).toBeGreaterThan(10);
    expect(depthCss({ x: 0, y: 0, colour: '#123456' })).toBeUndefined();
  });
});

describe('places for a picture', () => {
  const place: ShapeObject = { ...base, id: 's', type: 'shape', shape: 'rect', name: 'Photo', slotRole: 'picture', parentId: 'g', x: 0.1, y: 0.2, w: 0.5, h: 0.4, cornerRadius: 0.02, fill: '#eeeeee' };
  const note = { ...base, id: 'n', type: 'text', name: 'Note', slotRole: 'picture-note', parentId: 'g', x: 0.2, y: 0.3, w: 0.3, h: 0.1, z: 2, text: 'COVER PHOTO', size: 0.02 } as DesignObject;
  const group = { ...base, id: 'g', type: 'group', name: 'Photo', x: 0.1, y: 0.2, w: 0.5, h: 0.4, childIds: ['s', 'n'] } as DesignObject;
  const p = page([group, place, note]);

  it('takes a picture dropped on the place or on its note', () => {
    expect(replaceTargetId(p, 0.12, 0.22)).toBe('s');
    expect(replaceTargetId(p, 0.3, 0.35)).toBe('s');
    expect(replaceTargetId(page([{ ...place, slotRole: undefined }]), 0.12, 0.22)).toBeNull();
  });
  it('turns a background photo into a layer under everything, darkening and all', () => {
    const out = backgroundToLayer({ ...p, backgroundMedia: { assetId: 'u/2.webp', kind: 'image', fit: 'cover', dim: 0.35 } });
    expect(out.backgroundMedia).toBeUndefined();
    const order = [...out.objects].sort((a, b) => a.z - b.z);
    expect(order[0]).toMatchObject({ type: 'image', assetId: 'u/2.webp', w: 1, h: 1, locked: false });
    expect(order[1]).toMatchObject({ type: 'shape', fill: '#000000', opacity: 0.35 });
    expect(order.slice(2).map((o) => o.id).sort()).toEqual(['g', 'n', 's']);
    expect(backgroundToLayer(p)).toBe(p);
  });
  it('recolours the page pattern in place', () => {
    const svg = '<svg><path fill="#aa0000"/><circle stroke="#aa0000"/></svg>';
    expect(recolourPattern({ ...p, pattern: { svg, opacity: 0.2 } }, '#00bb00').pattern).toEqual({ svg: svg.replace(/#aa0000/g, '#00bb00'), opacity: 0.2 });
  });
  it('keeps the place, corners and group, and puts the note away', () => {
    const out = putPicture(p, 's', 'u/1.webp').objects;
    expect(out[1]).toMatchObject({ id: 's', type: 'image', assetId: 'u/1.webp', x: 0.1, w: 0.5, cornerRadius: 0.02, parentId: 'g', z: 1 });
    expect(out[1]).not.toHaveProperty('fill');
    expect(out[2].visible).toBe(false);
  });
});
