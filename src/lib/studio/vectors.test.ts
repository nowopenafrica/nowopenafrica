import { describe, expect, it } from 'vitest';
import type { DesignPage } from './designDocument';
import { gradientLine, paintCss, parsePaint, toHex } from './paint';
import { breakApart, newVectorShape, readParts, recolourVector, VECTOR_SHAPES, vectorColours, vectorFrom } from './vectors';
import { parsePath, parseTransform, pathBox, pathData, simplify, transformPath } from './vectorPath';

const near = (b: ReturnType<typeof pathBox>, x: number, y: number, w: number, h: number) => {
  expect(b!.x).toBeCloseTo(x, 3); expect(b!.y).toBeCloseTo(y, 3); expect(b!.w).toBeCloseTo(w, 3); expect(b!.h).toBeCloseTo(h, 3);
};

describe('path data', () => {
  it('measures a curve at its real edge, not at its handles', () => {
    near(pathBox(parsePath('M0 0C0 100 100 100 100 0')), 0, 0, 100, 75);
  });
  it('reads relative, shorthand and arc commands with packed numbers', () => {
    near(pathBox(parsePath('m10 10h20v20h-20z')), 10, 10, 20, 20);
    near(pathBox(parsePath('M0,50a50,50 0 1 1 100,0a50,50 0 1 1-100,0')), 0, 0, 100, 100);
    near(pathBox(parsePath('M0 0l10-10 1.5.5')), 0, -10, 11.5, 10);
    near(pathBox(parsePath('M0 50a50 50 0 01100 0')), 0, 0, 100, 50);
  });
  it('keeps what it read before something damaged', () => {
    expect(parsePath('M0 0L10 10L20 x')).toHaveLength(2);
    expect(parsePath('nonsense')).toEqual([]);
  });
  it('folds transforms in, outermost last', () => {
    near(pathBox(transformPath(parsePath('M0 0h10v10z'), parseTransform('translate(5 5) scale(2)'))), 5, 5, 20, 20);
    near(pathBox(transformPath(parsePath('M0 0h10v5z'), parseTransform('rotate(90)'))), -5, 0, 5, 10);
  });
  it('survives a round trip', () => {
    const d = pathData(parsePath('M1 2Q3 4 5 6T7 8Z'));
    expect(pathData(parsePath(d))).toBe(d);
  });
  it('simplifies a drawn line without losing its corners', () => {
    expect(simplify([[0, 0], [1, 0.01], [2, 0], [2, 2]], 0.1)).toEqual([[0, 0], [2, 0], [2, 2]]);
  });
});

describe('paint', () => {
  it('reads and writes gradients without changing them', () => {
    for (const css of ['linear-gradient(135deg, #ff0000 0%, #0000ff 100%)', 'radial-gradient(circle at 50% 50%, #ffffff 0%, #00000080 60%)']) expect(paintCss(parsePaint(css)!)).toBe(css);
    expect(parsePaint('linear-gradient(to right, rgb(255, 0, 0), blue)')).toMatchObject({ angle: 90, stops: [{ colour: '#ff0000', at: 0 }, { colour: '#0000ff', at: 1 }] });
  });
  it('refuses anything that is not a colour', () => {
    for (const bad of ['url(https://x.test/a.png)', 'linear-gradient(90deg, url(x), red)', 'expression(1)', '', undefined]) expect(parsePaint(bad)).toBeNull();
    expect(toHex('rgba(0, 0, 0, 0.5)')).toBe('#00000080');
  });
  it('draws the same line in SVG as CSS does', () => {
    const l = gradientLine(90);
    expect([l.x1, l.x2].map((n) => Math.round(n * 100) / 100)).toEqual([0, 1]);
  });
});

describe('vector objects', () => {
  const sheet = { width: 200, height: 100 };
  const two = vectorFrom([
    { path: parsePath('M20 20h40v40h-40z'), part: { fill: '#ff0000' } },
    { path: parsePath('M100 20h40v40h-40z'), part: { fill: '#00ff00' } },
  ], sheet, 'Logo')!;
  const page = { id: 'p', name: 'P', ...sheet, objects: [two] } as DesignPage;

  it('takes the box of what is drawn', () => expect(two).toMatchObject({ x: 0.1, y: 0.2, w: 0.6, h: 0.4, box: [120, 40] }));
  it('recolours one colour throughout', () => {
    expect(vectorColours(recolourVector(two, '#ff0000', '#123456'))).toEqual(['#123456', '#00ff00']);
  });
  it('breaks into separate objects that have not moved', () => {
    const { page: out, ids } = breakApart(page, two.id);
    expect(ids).toHaveLength(2);
    expect(out.objects[1]).toMatchObject({ x: 0.5, y: 0.2, w: 0.2, h: 0.4 });
  });
  it('drops anything unsafe in a stored part', () => {
    expect(readParts([{ d: 'M0 0"/><script>' }, { d: 'M0 0L1 1', fill: 'url(#x)' }, null])).toEqual([{ d: 'M0 0L1 1' }]);
  });
  it('every ready-made shape draws and has unique keys', () => {
    for (const s of VECTOR_SHAPES) expect(newVectorShape(s.key, { width: 1080, height: 1350 }, '#112233')?.parts.length, s.key).toBe(1);
    expect(new Set(VECTOR_SHAPES.map((s) => s.key)).size).toBe(VECTOR_SHAPES.length);
  });
});
