import { describe, expect, it, vi } from 'vitest';

vi.mock('../supabase', () => ({ supabase: {} }));

import { TYPES, typeBySlug } from './atlas';
import { classify } from './classify';
import { groupMisses, health, inheritedRules, typeGaps, type NodeRow } from './health';
import { nodesToCsv, parseCsv, planImport } from './admin';
import { typesForFormat, view, visibleClassification, visibleTypes, type Live, type LiveType } from './live';

const node = (over: Partial<NodeRow> = {}): NodeRow => ({
  id: over.key ?? 'n1', key: 'print.cards.x', slug: 'x', level: 4, parent_id: 'p',
  name: 'Business card', description: 'A card with your name and how to reach you.',
  aka: ['visiting card'], status: 'published', spec_rule: null, updated_at: '2026-12-11T00:00:00Z', ...over,
});

describe('health from live rows', () => {
  it('names exactly what a type lacks', () => {
    expect(typeGaps(node(), 1, 1)).toEqual([]);
    expect(typeGaps(node({ description: 'short', aka: [] }), 0, 0)).toEqual(['description', 'synonyms', 'request examples', 'specifications']);
    expect(typeGaps(node({ spec_rule: 'per-brief' }), 0, 1)).toEqual([]);
  });

  it('inherits a sizing rule from the family, as the bundle does', () => {
    const nodes = [
      node({ id: 'f', key: 'illustration', level: 1, parent_id: null, spec_rule: 'per-brief' }),
      node({ id: 'c', key: 'illustration.c', level: 2, parent_id: 'f' }),
      node({ id: 's', key: 'illustration.c.s', level: 3, parent_id: 'c' }),
      node({ id: 't', key: 'illustration.c.s.t', level: 4, parent_id: 's' }),
      node({ id: 'u', key: 'print.u', level: 4, parent_id: 'nowhere' }),
    ];
    const rules = inheritedRules(nodes);
    expect(rules.get('t')).toBe('per-brief');
    expect(rules.get('u')).toBeNull();
    const h = health({ nodes, specNodeIds: [], exampleNodeIds: ['t', 'u'], templates: [], misses: [], pendingSuggestions: 0 });
    expect(h.gaps.map((g) => g.key)).toEqual(['print.u']);
  });

  it('counts levels, statuses, gaps, duplicates and unlinked templates', () => {
    const nodes = [
      node({ id: 'f', key: 'print', level: 1, parent_id: null, name: 'Print' }),
      node({ id: 'a', key: 'print.a', name: 'Business card' }),
      node({ id: 'b', key: 'print.b', name: 'business  card', status: 'draft', aka: [] }),
      node({ id: 'c', key: 'print.c', name: 'Old', status: 'deprecated', description: '' }),
    ];
    const h = health({
      nodes, specNodeIds: ['a', 'b'], exampleNodeIds: ['a'],
      templates: [
        { key: 't1', label: 'T1', status: 'published', format: 'a4', atlas_type_key: 'print.a' },
        { key: 't2', label: 'T2', status: 'published', format: 'a4', atlas_type_key: null },
        { key: 't3', label: 'T3', status: 'draft', format: 'a4', atlas_type_key: 'print.gone' },
      ],
      misses: [], pendingSuggestions: 2,
    });
    expect(h.levels).toEqual({ 1: 1, 2: 0, 3: 0, 4: 3, 5: 0 });
    expect(h.types).toEqual({ published: 1, draft: 1, deprecated: 1 });
    // deprecated types are not held to the standard
    expect(h.gaps.map((g) => g.key)).toEqual(['print.b']);
    expect(h.duplicates).toEqual([{ name: 'business card', keys: ['print.a', 'print.b'] }]);
    expect(h.templates).toEqual({ uploaded: 3, published: 2, unmapped: 2, unmappedPublished: 1 });
    expect(h.mostRequestedTypes).toBeNull();
    expect(h.pendingSuggestions).toBe(2);
  });

  it('groups unplaced searches by their normalised words', () => {
    const top = groupMisses([
      { query: 'Wedding Cake Topper', created_at: '2026-12-01' },
      { query: 'wedding cake topper ', created_at: '2026-12-03' },
      { query: 'drone show', created_at: '2026-12-02' },
    ]);
    expect(top[0]).toEqual({ query: 'Wedding Cake Topper', count: 2, last: '2026-12-03' });
    expect(top[1].query).toBe('drone show');
  });
});

describe('every type says how it is sized', () => {
  it('has sizes, or a rule saying they come per piece or per brief', () => {
    expect(TYPES.filter((t) => t.specs.length === 0 && !t.specRule).map((t) => t.slug)).toEqual([]);
  });

  it('only calls a type a set when it names the pieces', () => {
    expect(TYPES.filter((t) => t.specRule === 'per-component' && t.related.length === 0).map((t) => t.slug)).toEqual([]);
  });
});

describe('bulk edit by CSV', () => {
  const nodes = [node({ id: 'a', key: 'print.a', name: 'Flyer, A5', description: 'Says "hello"\nover two lines' })];

  it('round-trips quotes, commas and newlines', () => {
    const rows = parseCsv(nodesToCsv(nodes));
    expect(rows[0]).toEqual(['key', 'level', 'name', 'description', 'synonyms', 'status']);
    expect(rows[1]).toEqual(['print.a', '4', 'Flyer, A5', 'Says "hello"\nover two lines', 'visiting card', 'published']);
    expect(planImport(nodesToCsv(nodes), nodes)).toEqual({ changes: [], problems: [] });
  });

  it('plans only real changes to existing rows', () => {
    const csv = 'key,name,status,synonyms\nprint.a,Flyer,draft,leaflet; handbill\nprint.zz,New,published,\n';
    const plan = planImport(csv, nodes);
    expect(plan.changes).toEqual([{
      id: 'a', key: 'print.a',
      patch: { name: 'Flyer', status: 'draft', aka: ['leaflet', 'handbill'] },
      before: { name: 'Flyer, A5', status: 'published', aka: ['visiting card'] },
    }]);
    expect(plan.problems).toEqual(['Line 3: no node with key "print.zz". Import only edits existing rows.']);
  });

  it('refuses bad statuses, empty names, repeats and a missing key column', () => {
    expect(planImport('key,status\nprint.a,live\n', nodes).problems[0]).toMatch(/must be draft, published or deprecated/);
    expect(planImport('key,name\nprint.a,\n', nodes).problems[0]).toMatch(/empty name/);
    expect(planImport('key,name\nprint.a,X\nprint.a,Y\n', nodes).problems[0]).toMatch(/appears twice/);
    expect(planImport('name\nX\n', nodes).problems[0]).toMatch(/"key" column/);
    expect(planImport('', nodes).problems[0]).toMatch(/empty/);
  });
});

describe('the live layer over the bundle', () => {
  const card = typeBySlug('business-card')!;
  const liveOf = (rows: LiveType[]): Live => new Map(rows.map((r) => [r.slug, r]));
  const all = (): LiveType[] => TYPES.map((t) => ({ slug: t.slug, name: t.name, description: t.description, aka: t.aka }));

  it('shows the bundle unchanged when the live read failed', () => {
    expect(view(card, null)).toBe(card);
    expect(visibleTypes(null)).toHaveLength(TYPES.length);
  });

  it('hides a type that is not published and applies edited wording', () => {
    const rows = all().filter((r) => r.slug !== 'business-card');
    expect(view(card, liveOf(rows))).toBeNull();
    expect(visibleTypes(liveOf(rows))).toHaveLength(TYPES.length - 1);

    const edited = all().map((r) => (r.slug === 'business-card' ? { ...r, name: 'Business card (edited)' } : r));
    expect(view(card, liveOf(edited))!.name).toBe('Business card (edited)');
  });

  it('drops hidden types from a reading of a request', () => {
    const c = classify('business card for my salon');
    expect(c.best!.type.slug).toBe('business-card');
    const hidden = visibleClassification(c, liveOf(all().filter((r) => r.slug !== 'business-card')));
    expect(hidden.candidates.some((x) => x.type.slug === 'business-card')).toBe(false);
    if (hidden.best) expect(hidden.best.type.slug).not.toBe('business-card');

    const amb = classify('banner');
    const fewer = visibleClassification(amb, liveOf(all().filter((r) => !amb.options!.slice(1).some((o) => o.slug === r.slug))));
    expect(fewer.status).not.toBe('ambiguous');
  });

  it('suggests types for a template by its canvas', () => {
    expect(typesForFormat('business-card').map((t) => t.slug)).toContain('business-card');
    expect(typesForFormat(null)).toEqual([]);
  });
});
