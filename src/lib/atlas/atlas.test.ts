import { describe, expect, it } from 'vitest';
import { FAMILIES, TYPES, counts, typeBySlug, breadcrumb } from './atlas';
import { completeness, healthReport, integrityErrors } from './validate';
import { FORMATS } from '../design/formats';
import { PRESETS } from '../studio/formats';
import { SUBCATEGORIES } from '../create/catalogueTaxonomy';
import { CREATE_CATEGORIES } from '../create/createCategories';

describe('Creative Atlas master data', () => {
  it('has no integrity errors', () => {
    expect(integrityErrors()).toEqual([]);
  });

  it('covers the fifteen families of the brief (A–O) with real depth', () => {
    expect(FAMILIES.map((f) => f.letter).join('')).toBe('ABCDEFGHIJKLMNO');
    const c = counts();
    expect(c.types).toBeGreaterThanOrEqual(300);
    expect(c.categories).toBeGreaterThanOrEqual(50);
    for (const f of FAMILIES) expect(f.categories.length, f.name).toBeGreaterThanOrEqual(2);
  });

  it('every published type meets the founder minimum standard', () => {
    const gaps = TYPES.filter((t) => t.status === 'published').map(completeness).filter((r) => r.missing.length);
    expect(gaps).toEqual([]);
    expect(healthReport().incomplete).toBe(0);
  });

  it('links to the existing registries only by keys that exist', () => {
    const subKeys = new Set(SUBCATEGORIES.map((s) => s.key));
    const createSlugs = new Set(CREATE_CATEGORIES.map((c) => c.slug));
    const presetIds = new Set(PRESETS.map((p) => p.id));
    for (const t of TYPES) {
      for (const k of [t.legacy?.catalogueSubcategory ?? []].flat()) expect(subKeys.has(k), `${t.id} → ${k}`).toBe(true);
      if (t.legacy?.createCategory) expect(createSlugs.has(t.legacy.createCategory as never), `${t.id} → ${t.legacy.createCategory}`).toBe(true);
      for (const s of t.specs) {
        if (s.designFormat) expect(FORMATS[s.designFormat], `${t.id} spec ${s.key} → FORMATS.${s.designFormat}`).toBeTruthy();
        if (s.studioPreset) expect(presetIds.has(s.studioPreset), `${t.id} spec ${s.key} → preset ${s.studioPreset}`).toBe(true);
      }
    }
  });

  it('maps every existing catalogue subcategory onto an Atlas type (backward compatibility)', () => {
    const mapped = new Set(TYPES.flatMap((t) => [t.legacy?.catalogueSubcategory ?? []].flat()));
    const unmapped = SUBCATEGORIES.map((s) => s.key).filter((k) => !mapped.has(k));
    expect(unmapped).toEqual([]);
  });

  it('keeps distinctions the brief calls non-negotiable', () => {
    const thumb = typeBySlug('youtube-thumbnail')!;
    const art = typeBySlug('youtube-channel-art')!;
    expect(thumb.id).not.toBe(art.id);
    expect(thumb.specs[0].w).toBe(1280);
    expect(art.specs[0].w).toBe(2560);
    // Static vs animated advertising.
    expect(typeBySlug('digital-billboard-artwork')!.medium).toBe('screen');
    expect(typeBySlug('digital-billboard-animation')!.medium).toBe('motion');
    // Banners are not one product.
    const banners = TYPES.filter((t) => /banner/i.test(t.name));
    expect(new Set(banners.map((t) => t.familyId)).size).toBeGreaterThanOrEqual(2);
    // Outdoor sizes are never presented as definitive.
    for (const s of typeBySlug('lamppost-banner')!.specs) expect(s.confirmWithSupplier).toBe(true);
    // Deliverable vs production: a business card can be bought as artwork alone.
    expect(typeBySlug('business-card')!.modes).toEqual(expect.arrayContaining(['template', 'production']));
  });

  it('gives the breadcrumbs from the brief', () => {
    expect(breadcrumb(typeBySlug('lamppost-banner')!)).toBe('Print design & production → Outdoor advertising (OOH) → Lamppost and street advertising → Lamppost banner');
    expect(breadcrumb(typeBySlug('youtube-thumbnail')!)).toMatch(/^Digital .* → Social media graphics → YouTube → YouTube thumbnail$/);
    expect(typeBySlug('shopfront-sign')!.familyId).toBe('environmental');
  });

  it('resolves inheritance: category notes accumulate, nearest scalar wins', () => {
    const b = typeBySlug('static-billboard')!;
    expect(b.medium).toBe('large-format');
    expect(b.notes.some((n) => /three seconds/.test(n))).toBe(true);
    expect(b.required).toContain('site_dimensions');
  });
});
