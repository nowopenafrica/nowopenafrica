import { describe, it, expect } from 'vitest';

import { fitImport, importSummary, importSvg, svgSize, type SvgImport } from './importSvg';

const parse = (text: string) => new DOMParser().parseFromString(text, 'image/svg+xml');
const run = (svg: string) => importSvg(svg, parse) as SvgImport;

const wrap = (inner: string, attrs = 'viewBox="0 0 400 200"') =>
  `<svg xmlns="http://www.w3.org/2000/svg" ${attrs}>${inner}</svg>`;

describe('the artboard', () => {
  it('comes from the viewBox', () => {
    expect(svgSize(parse(wrap('')).documentElement)).toEqual({ width: 400, height: 200 });
  });

  it('falls back to width and height', () => {
    expect(svgSize(parse(wrap('', 'width="300" height="150"')).documentElement))
      .toEqual({ width: 300, height: 150 });
  });

  /* A file with no stated size still has to land on a canvas. */
  it('never returns nothing', () => {
    const size = svgSize(parse(wrap('', '')).documentElement);
    expect(size.width).toBeGreaterThan(0);
    expect(size.height).toBeGreaterThan(0);
  });
});

describe('what becomes editable', () => {
  it('turns text into a real text object with its words', () => {
    const r = run(wrap('<text x="40" y="100" font-size="20" fill="#0a7d4b">Opening Saturday</text>'));
    const text = r.objects.find((o) => o.type === 'text');
    expect(text).toBeTruthy();
    expect((text as { text: string }).text).toBe('Opening Saturday');
    expect(r.editable).toBe(1);
  });

  it('places text by its box, not its baseline', () => {
    /* SVG text sits ON y; the box starts a line-height above it. */
    const r = run(wrap('<text x="0" y="100" font-size="20">Hello</text>'));
    const text = r.objects[0];
    expect(text.y).toBeCloseTo((100 - 20) / 200, 3);
  });

  it('turns rectangles, circles, ellipses and lines into shapes', () => {
    const r = run(wrap(`
      <rect x="20" y="20" width="100" height="50" fill="#fff"/>
      <circle cx="200" cy="100" r="40"/>
      <ellipse cx="300" cy="100" rx="30" ry="20"/>
      <line x1="0" y1="190" x2="400" y2="190" stroke="#000"/>
    `));
    expect(r.editable).toBe(4);
    expect(r.objects.map((o) => (o as { shape?: string }).shape).sort())
      .toEqual(['ellipse', 'ellipse', 'line', 'rect']);
  });

  it('converts coordinates into the document space', () => {
    const r = run(wrap('<rect x="40" y="20" width="200" height="100"/>'));
    expect(r.objects[0]).toMatchObject({ x: 0.1, y: 0.1, w: 0.5, h: 0.5 });
  });

  it('keeps the colours', () => {
    const r = run(wrap('<rect x="0" y="0" width="10" height="10" fill="#0a7d4b" stroke="#111"/>'));
    expect(r.objects[0]).toMatchObject({ fill: '#0a7d4b', stroke: '#111111' });
  });
});

describe('what honestly cannot', () => {
  it('brings paths and polygons in as vector objects with their colours', () => {
    const r = run(wrap('<path d="M10 20 L110 20 L110 70 Z" fill="#c00"/><polygon points="0,0 50,50 100,0"/>'));
    expect(r.editable).toBe(2);
    expect(r.objects.map((o) => o.type)).toEqual(['vector', 'vector']);
    expect(r.objects[0]).toMatchObject({ x: 0.025, y: 0.1, w: 0.25, h: 0.25, parts: [{ fill: '#cc0000' }] });
  });

  it('counts what has no equivalent instead of dropping it silently', () => {
    const r = run(wrap('<image href="data:image/png;base64,AA" width="10" height="10"/><rect width="10" height="10"/>'));
    expect(r.editable).toBe(1);
    expect(r.skipped).toBe(1);
  });

  it('places shapes inside transformed groups where they are drawn, and keeps the group', () => {
    const r = run(wrap('<g id="logo" transform="translate(100,50) scale(2)"><rect width="10" height="10"/><circle cx="20" cy="5" r="5"/></g>'));
    const group = r.objects.find((o) => o.type === 'group');
    expect(group?.name).toBe('logo');
    expect(r.objects.filter((o) => o.parentId === group?.id)).toHaveLength(2);
    expect(r.objects.find((o) => o.name === 'Rectangle')).toMatchObject({ x: 0.25, y: 0.25, w: 0.05, h: 0.1 });
  });

  it('reads colours from style, class and gradients', () => {
    const r = run(wrap('<style>.a{fill:#123456}</style><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#f00"/><stop offset="1" stop-color="#00f"/></linearGradient></defs><rect class="a" width="10" height="10"/><rect style="fill:#abcdef" width="10" height="10"/><rect fill="url(#g)" width="10" height="10"/><rect fill="none" stroke="#111" width="10" height="10"/>'));
    expect(r.objects.map((o) => (o as { fill?: string }).fill)).toEqual(['#123456', '#abcdef', 'linear-gradient(90deg, #ff0000 0%, #0000ff 100%)', 'transparent']);
  });

  it('brings a big drawing in as one object that still lists its colours', () => {
    const r = run(wrap(Array.from({ length: 80 }, (_, i) => `<path d="M${i} 0h2v2z" fill="${i % 2 ? '#ff0000' : '#00ff00'}"/>`).join('')));
    expect(r.objects).toHaveLength(1);
    expect(r.editable).toBe(80);
  });

  it('keeps its proportions on a page of another shape', () => {
    const r = run(wrap('<rect width="100" height="100"/>'));
    const [o] = fitImport(r, { width: 1000, height: 2000 });
    expect(o.w * 1000).toBeCloseTo(o.h * 2000, 6);
  });

  it('still returns the artwork so nothing is lost', () => {
    const r = run(wrap('<path d="M0 0 L10 10"/>'));
    expect(r.artwork).toContain('<path');
  });
});

describe('the file is made safe before anything renders it', () => {
  /*
   * An SVG is a document, not an image. Rendered in this app, a script in it
   * runs with the app's origin and the signed-in user's session.
   */
  it('removes scripts', () => {
    const r = run(wrap('<script>alert(1)</script><rect x="0" y="0" width="10" height="10"/>'));
    expect(r.artwork).not.toContain('<script');
    expect(r.removed).toContain('script');
  });

  it('removes event handlers', () => {
    const r = run(wrap('<rect x="0" y="0" width="10" height="10" onload="alert(1)" onclick="alert(2)"/>'));
    expect(r.artwork).not.toMatch(/onload|onclick/);
    expect(r.removed.some((x) => x.startsWith('on'))).toBe(true);
  });

  it('removes foreignObject, which can carry arbitrary HTML', () => {
    const r = run(wrap('<foreignObject><div>hi</div></foreignObject>'));
    expect(r.artwork.toLowerCase()).not.toContain('foreignobject');
  });

  /*
   * ── THE ONE THAT ALMOST SHIPPED ──────────────────────────────────────
   *
   * SVG is parsed as XML, where selectors are CASE-SENSITIVE. The sanitiser
   * removed tags with querySelectorAll('foreignobject') and the element is
   * spelled foreignObject — so it matched nothing, reported success, and
   * left the element in the file.
   */
  it('removes dangerous elements whatever their capitalisation', () => {
    for (const tag of ['foreignObject', 'FOREIGNOBJECT', 'ForeignObject', 'Script', 'SCRIPT']) {
      const r = run(wrap(`<${tag}>x</${tag}>`));
      expect(r.artwork.toLowerCase(), tag).not.toContain(tag.toLowerCase());
    }
  });

  it('removes references that would fetch from elsewhere', () => {
    const r = run(wrap('<image href="https://evil.test/x.png" x="0" y="0" width="10" height="10"/>'));
    expect(r.artwork).not.toContain('evil.test');
  });

  it('keeps internal references, which are how gradients work', () => {
    const r = run(wrap('<defs><linearGradient id="g"/></defs><rect x="0" y="0" width="10" height="10" fill="url(#g)"/>'));
    expect(r.artwork).toContain('url(#g)');
  });
});

describe('refusals', () => {
  it('refuses a file that is not an SVG', () => {
    const r = importSvg('{"not":"svg"}', parse);
    expect('error' in r).toBe(true);
  });

  it('refuses an empty file', () => {
    expect('error' in importSvg('', parse)).toBe(true);
  });
});

describe('what the user is told', () => {
  it('says how much is editable and how much is not', () => {
    const r = run(wrap('<text x="0" y="20">Hi</text><image width="1" height="1"/>'));
    const summary = importSummary(r);
    expect(summary).toMatch(/1 element is editable/);
    expect(summary).toMatch(/1 could not be brought in/);
  });

  it('mentions anything that was stripped', () => {
    const r = run(wrap('<script>x</script><text x="0" y="20">Hi</text>'));
    expect(importSummary(r)).toMatch(/removed/);
  });
});
