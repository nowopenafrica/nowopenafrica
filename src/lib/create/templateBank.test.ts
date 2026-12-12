import { describe, expect, it } from 'vitest';

import { typeBySlug } from '../atlas/atlas';
import { readDocument } from '../studio/designDocument';
import { assetUrl } from '../studio/designAssets';
import { groupByType, interleaved } from './templateBankGroups';
import { templateBankUrl } from './templateBank';
import { BANK_DESIGNS } from './templateBankData';
import { openBankDesign } from './templateBankOpen';

describe('Template Bank catalogue', () => {
  it('lists each design once, filed under a real Creative Atlas type', () => {
    expect(BANK_DESIGNS.length).toBeGreaterThan(0);
    const ids = BANK_DESIGNS.flatMap((d) => [d.id, ...(d.sides ?? [])]);
    expect(new Set(ids).size).toBe(ids.length);
    for (const d of BANK_DESIGNS) {
      expect(typeBySlug(d.atlasType), `${d.id}: ${d.atlasType}`).toBeTruthy();
      expect(d.name.trim(), d.id).not.toBe('');
      expect(d.width > 0 && d.height > 0, d.id).toBe(true);
      expect(d.title, d.id).not.toMatch(/ · (front|back)$/);
      expect(() => templateBankUrl(`preview/${d.id}.webp`)).not.toThrow();
    }
  });

  it('groups the designs by Atlas type, every design in exactly one group', () => {
    const groups = groupByType(BANK_DESIGNS);
    expect(groups.reduce((n, g) => n + g.designs.length, 0)).toBe(BANK_DESIGNS.length);
    expect(new Set(groups.map((g) => g.slug)).size).toBe(groups.length);
    const mixed = interleaved(BANK_DESIGNS);
    expect(new Set(mixed.map((d) => d.id))).toEqual(new Set(BANK_DESIGNS.map((d) => d.id)));
    expect(new Set(mixed.slice(0, groups.length).map((d) => d.atlasType)).size).toBe(groups.length);
  });
});

describe('Template Bank files', () => {
  it('only ever names a preview, artwork or document in the bank', () => {
    expect(templateBankUrl('art/ig-mamapot.webp')).toMatch(/art\/ig-mamapot\.webp$/);
    for (const bad of ['../secrets.json', 'doc/../x.json', 'preview/a b.webp', 'other/x.webp', 'doc/x.html']) {
      expect(() => templateBankUrl(bad), bad).toThrow();
    }
  });

  it('resolves a bank artwork layer in the editor without touching user storage', () => {
    const url = assetUrl('bank:art/ig-mamapot.webp', () => { throw new Error('not a storage path'); });
    expect(url).toMatch(/art\/ig-mamapot\.webp$/);
  });
});

describe('opening a bank design', () => {
  const page = (id: string) => ({
    schemaVersion: 2, title: id,
    pages: [{ id: 'p1', name: 'Page 1', width: 1050, height: 600, objects: [
      { id: 'art', type: 'image', name: 'Artwork (locked)', x: 0, y: 0, w: 1, h: 1, z: 0, rotation: 0, opacity: 1, visible: true, locked: true, assetId: `bank:art/${id}.webp`, fit: 'cover' },
      { id: 't0', type: 'text', name: 'Name', x: 0.1, y: 0.1, w: 0.5, h: 0.1, z: 1, rotation: 0, opacity: 1, visible: true, locked: false, text: '[Full Name]', font: 'oldstyle', size: 0.04, weight: 500, italic: true },
    ] }],
  });

  it('refuses an id the catalogue does not list, without fetching anything', async () => {
    let fetched = 0;
    const out = await openBankDesign('../../etc/passwd', async () => { fetched++; return {}; });
    expect(out.ok).toBe(false);
    expect(fetched).toBe(0);
  });

  it('opens a card with its back as the second page, ids kept apart', async () => {
    const card = BANK_DESIGNS.find((d) => d.sides?.length);
    if (!card) return;
    const out = await openBankDesign(card.id, async (url) => page(url.split('/').pop()!.replace('.json', '')));
    expect(out.ok).toBe(true);
    if (!out.ok) return;
    expect(out.doc.pages.map((p) => p.name)).toEqual(['Front', 'Back']);
    const ids = out.doc.pages.flatMap((p) => p.objects.map((o) => o.id));
    expect(new Set(ids).size).toBe(ids.length);
    /* What opens is still a valid design document, italic and all. */
    const again = readDocument(out.doc);
    expect(again.ok).toBe(true);
    expect(out.doc.pages[1].objects[1]).toMatchObject({ italic: true, text: '[Full Name]' });
  });

  it('says so plainly when a file cannot be loaded', async () => {
    const out = await openBankDesign(BANK_DESIGNS[0].id, async () => { throw new Error('offline'); });
    expect(out).toEqual({ ok: false, reason: 'Could not load that design. Check your connection and try again.' });
  });
});
