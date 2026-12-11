import { describe, expect, it } from 'vitest';

import { TYPES, typeBySlug } from './atlas';
import { buildForm } from './form';
import { briefText, canvasFor, routesFor, templatesFor } from './routes';
import { STATUS_LABEL, sizeText, specFacts } from './labels';
import { deliverableFor, formatForTemplate } from '../design/deliverables';
import { isListed } from '../create/needs';

const type = (slug: string) => {
  const t = typeBySlug(slug);
  if (!t) throw new Error(`no type ${slug}`);
  return t;
};

describe('templates for a type', () => {
  it('only returns listed templates whose subcategory the type maps to', () => {
    for (const t of TYPES) {
      const legacy = t.legacy?.catalogueSubcategory;
      const keys = new Set(legacy === undefined ? [] : Array.isArray(legacy) ? legacy : [legacy]);
      for (const tpl of templatesFor(t)) {
        expect(keys.has(deliverableFor(tpl)!.subcategory!)).toBe(true);
        expect(isListed(tpl)).toBe(true);
      }
    }
  });

  it('finds the business card designs and none for a type without templates', () => {
    expect(templatesFor(type('business-card')).length).toBeGreaterThan(0);
    expect(templatesFor(type('youtube-thumbnail'))).toEqual([]);
  });

  it('keeps a template off a type whose sizes its canvas does not fit', () => {
    for (const t of TYPES) {
      const formats = new Set(t.specs.map((s) => s.designFormat).filter(Boolean));
      if (formats.size === 0) continue;
      for (const tpl of templatesFor(t)) {
        const canvas = formatForTemplate(tpl);
        if (canvas) expect(formats.has(canvas)).toBe(true);
      }
    }
    const keys = templatesFor(type('static-billboard')).map((t) => t.key);
    expect(keys).not.toContain('led-screen-ad');
    expect(templatesFor(type('digital-billboard-artwork')).map((t) => t.key)).toContain('led-screen-ad');
  });

  it('never offers a template route when there are no templates', () => {
    for (const t of TYPES) {
      const offers = routesFor(t).some((r) => r.kind === 'template');
      expect(offers).toBe(templatesFor(t).length > 0 && t.modes.includes('template'));
    }
  });
});

describe('editor and service routes', () => {
  it('opens the editor at the real canvas of the chosen size', () => {
    const card = type('business-card');
    const editor = routesFor(card).find((r) => r.kind === 'editor')!;
    const canvas = canvasFor(card.specs.find((s) => canvasFor(s))!)!;
    expect(editor.href).toBe(`/media/studio?w=${canvas.w}&h=${canvas.h}`);

    const thumb = type('youtube-thumbnail');
    expect(routesFor(thumb).find((r) => r.kind === 'editor')!.href).toBe('/media/studio?w=1280&h=720');
  });

  it('offers the editor only for types made there, and the video editor only for timelines', () => {
    for (const t of TYPES) {
      const kinds = routesFor(t).map((r) => r.kind);
      if (kinds.includes('editor')) expect(t.modes).toContain('design-editor');
      expect(kinds.includes('video')).toBe(t.modes.includes('video-editor'));
    }
  });

  it('gives every published type at least one way forward', () => {
    for (const t of TYPES.filter((x) => x.status === 'published')) expect(routesFor(t).length).toBeGreaterThan(0);
  });

  it('never puts a physical size on the editor canvas without a pixel format', () => {
    for (const t of TYPES) for (const s of t.specs) {
      const c = canvasFor(s);
      if (c && s.unit !== 'px') expect(s.designFormat).toBeTruthy();
    }
  });

  it('sends custom and production work to services, searched by name', () => {
    const bill = type('static-billboard');
    const svc = routesFor(bill).find((r) => r.kind === 'services')!;
    expect(svc.href).toBe(`/media/services?search=${encodeURIComponent(bill.name)}`);
  });
});

describe('the brief', () => {
  it('lists answers in form order, skipping empty and hidden fields', () => {
    const card = type('business-card');
    const form = buildForm(card);
    const text = briefText(card, form, { business_name: 'Mama Put Kitchen', print_needed: false, quantity: '500' });
    expect(text.split('\n')[0]).toBe('Business card');
    expect(text).toContain('Mama Put Kitchen');
    // quantity only shows when printing is wanted
    expect(text).not.toContain('500');
    const printed = briefText(card, form, { business_name: 'Mama Put Kitchen', print_needed: true, quantity: '500' });
    expect(printed).toContain('500');
    expect(briefText(card, form, {}, '85 × 55 mm')).toContain('Size: 85 × 55 mm');
  });
});

describe('labels', () => {
  it('labels every spec status and formats sizes', () => {
    for (const t of TYPES) for (const s of t.specs) expect(STATUS_LABEL[s.status]).toBeTruthy();
    expect(sizeText({ key: 'x', label: 'x', w: 85, h: 55, unit: 'mm', status: 'industry-common' })).toBe('85 × 55 mm');
    expect(specFacts({ key: 'x', label: 'x', colour: 'CMYK', dpi: 300, bleedMm: 3, status: 'iso-standard' }))
      .toEqual(['CMYK for print', '300 dpi', '3 mm bleed']);
  });
});
