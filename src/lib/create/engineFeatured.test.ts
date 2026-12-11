import { describe, expect, it } from 'vitest';

import { FEATURED_ROWS, STRIP_ITEMS } from './engineFeatured';
import { hasEngineGallery } from './engineItems';
import { NEEDS, deliverableSlugFor, isListed } from './needs';
import { typeBySlug } from '../atlas/atlas';
import { templatesFor } from '../atlas/routes';

describe('the featured rows: real-life categories with real requests', () => {
  it('draws every row and strip item from an engine gallery inside a need', () => {
    for (const item of [...STRIP_ITEMS, ...FEATURED_ROWS.map((r) => r.item)]) {
      expect(hasEngineGallery(item), item).toBe(true);
      expect(NEEDS.some((n) => n.deliverables.some((d) => d.slug === item)), item).toBe(true);
    }
    expect(new Set(FEATURED_ROWS.map((r) => r.item)).size).toBe(FEATURED_ROWS.length);
  });

  it('quotes only requests from the row’s Creative Atlas types, and those types lead to the row’s item', () => {
    for (const r of FEATURED_ROWS) {
      const types = r.atlas.map((slug) => typeBySlug(slug));
      for (const [i, t] of types.entries()) {
        expect(t, r.atlas[i]).toBeTruthy();
        expect(templatesFor(t!).filter(isListed).map(deliverableSlugFor), `${r.title}: ${t!.slug}`).toContain(r.item);
      }
      const examples = types.flatMap((t) => t!.examples.map((e) => e.toLowerCase()));
      expect(r.asks.length, r.title).toBeGreaterThan(0);
      for (const a of r.asks) expect(examples, `${r.title}: ${a}`).toContain(a.toLowerCase());
    }
  });

  it('claims no ranking it cannot back', () => {
    for (const r of FEATURED_ROWS) expect(r.title).not.toMatch(/popular|best|trending|top/i);
  });
});
