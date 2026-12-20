import { describe, expect, it, vi } from 'vitest';

vi.mock('../supabase', () => ({ supabase: {} }));
import catalogueJson from '../../vendor/motion-templates/manifest/catalogue.json';
import versionJson from '../../vendor/motion-templates/VERSION.json';
import { sizeNearest,
  familiesOf, filterMotion, lengthLabel, NO_FILTER, shownMotionTemplates, sizeFor, splitGroup,
  type MotionCatalogue, type MotionStatus,
} from './motionTemplates';

const catalogue = catalogueJson as unknown as MotionCatalogue;
const all = catalogue.templates;

describe('the motion catalogue', () => {
  it('is the kit named in VERSION.json, counted from its entries', () => {
    expect(catalogue.generatedFrom.commit).toBe(versionJson.generatedFrom.commit);
    expect(catalogue.count).toBe(all.length);
    expect(all.length).toBe(versionJson.templates);
  });

  it('has unique ids, at least one size and a default length that is offered', () => {
    expect(new Set(all.map((t) => t.id)).size).toBe(all.length);
    for (const t of all) {
      expect(t.sizes.length, t.id).toBeGreaterThan(0);
      expect(t.durations, t.id).toContain(t.defaultDuration);
    }
  });

  it('counts templates that use the customer video as the kit does', () => {
    expect(all.filter((t) => t.usesVideo).length).toBe(versionJson.video);
  });
});

describe('groups', () => {
  it('splits "Family: Sub" and leaves plain groups whole', () => {
    expect(splitGroup('Launch campaigns: Airlines')).toEqual({ family: 'Launch campaigns', sub: 'Airlines' });
    expect(splitGroup('Church & faith')).toEqual({ family: 'Church & faith', sub: null });
  });

  it('every family count equals the templates in it, and sub-groups add up', () => {
    const fams = familiesOf(all);
    expect(fams.reduce((n, f) => n + f.count, 0)).toBe(all.length);
    for (const f of fams) {
      if (f.subs.length) expect(f.subs.reduce((n, s) => n + s.count, 0)).toBe(f.count);
    }
  });
});

describe('filters', () => {
  it('narrows by family, sub-group, size, footage and words', () => {
    const fam = familiesOf(all).find((f) => f.subs.length)!;
    const byFam = filterMotion(all, { ...NO_FILTER, family: fam.family });
    expect(byFam.length).toBe(fam.count);
    const sub = fam.subs[0];
    expect(filterMotion(all, { ...NO_FILTER, family: fam.family, sub: sub.sub }).length).toBe(sub.count);
    expect(filterMotion(all, { ...NO_FILTER, shape: 'landscape' }).every((t) => t.sizes.some((s) => s.key === 'landscape'))).toBe(true);
    expect(filterMotion(all, { ...NO_FILTER, footage: 'video' }).every((t) => t.usesVideo)).toBe(true);
    expect(filterMotion(all, { ...NO_FILTER, footage: 'animated' }).every((t) => !t.usesVideo)).toBe(true);
    const name = all[0].name;
    expect(filterMotion(all, { ...NO_FILTER, query: name.toUpperCase() }).map((t) => t.id)).toContain(all[0].id);
  });

  it('shows a template in the chosen size when it has one', () => {
    const t = all.find((x) => x.sizes.length > 1)!;
    expect(sizeFor(t, t.sizes[1].key).key).toBe(t.sizes[1].key);
    expect(sizeFor(t, null).key).toBe(t.sizes[0].key);
  });

  it('labels lengths', () => {
    expect(lengthLabel([10])).toBe('10s');
    expect(lengthLabel([30, 15, 60])).toBe('15–60s');
  });
});

describe('who sees what', () => {
  const two = all.slice(0, 3);
  const rows = (pairs: [string, MotionStatus][]) => ({ state: 'ok' as const, statuses: new Map(pairs) });

  it('shows only templates with a readable row, never archived ones', () => {
    const shown = shownMotionTemplates(two, rows([[two[0].id, 'published'], [two[1].id, 'archived']]), false);
    expect(shown.map((t) => t.id)).toEqual([two[0].id]);
    expect(shown[0].status).toBe('published');
  });

  it('carries a template\'s readability warnings, and none for a template without them', () => {
    const note = 'Vertical size: some words sit where TikTok, Reels and Shorts show their buttons.';
    const vis = { ...rows([[two[0].id, 'published'], [two[1].id, 'published']]), notes: new Map([[two[0].id, [note]]]) };
    const shown = shownMotionTemplates(two, vis, false);
    expect(shown[0].notes).toEqual([note]);
    expect(shown[1].notes).toBeUndefined();
  });

  it('shows nothing in production when the table is missing or the read failed', () => {
    expect(shownMotionTemplates(two, { state: 'missing' }, false)).toEqual([]);
    expect(shownMotionTemplates(two, { state: 'error', message: 'x' }, true)).toEqual([]);
  });

  it('a development build without the table shows the catalogue, marked as not in the database', () => {
    const shown = shownMotionTemplates(two, { state: 'missing' }, true);
    expect(shown).toHaveLength(two.length);
    expect(shown.every((t) => t.status === 'not-in-database')).toBe(true);
  });
});

describe('sizeNearest: a template placed in a project takes the size closest to its frame', () => {
  const t = {
    id: 'x', name: 'X', description: '', group: 'G', usesVideo: false, clipSlots: 0, deliverable: null, durations: [10], defaultDuration: 10,
    sizes: [
      { key: 'vertical' as const, label: '', specId: 'a', width: 1080, height: 1920 },
      { key: 'square' as const, label: '', specId: 'b', width: 1080, height: 1080 },
      { key: 'landscape' as const, label: '', specId: 'c', width: 1920, height: 1080 },
    ],
  };
  it('matches exact and near shapes', () => {
    expect(sizeNearest(t, 1080, 1920).key).toBe('vertical');
    expect(sizeNearest(t, 1280, 720).key).toBe('landscape');
    expect(sizeNearest(t, 1080, 1350).key).toBe('square');
    expect(sizeNearest({ ...t, sizes: [t.sizes[2]] }, 1080, 1920).key).toBe('landscape');
  });
});
