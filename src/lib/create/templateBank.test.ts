import { describe, expect, it } from 'vitest';

import { typeBySlug } from '../atlas/atlas';
import { readDocument } from '../studio/designDocument';
import { assetUrl } from '../studio/designAssets';
import { FAMILY_ORDER, groupByFamily, groupByType, interleaved, placeOf } from './templateBankGroups';
import { brandIndustry, searchBank } from './templateBankSearch';
import { bankTileDesigns, shownBankTiles } from './templateBankTiles';
import { premiumPrice } from './premiumLibrary';
import { parseTierRows } from './tiers';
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
    /* The first row shows the range: one design from each family in turn. */
    const fams = groupByFamily(BANK_DESIGNS);
    expect(new Set(mixed.slice(0, fams.length).map((d) => placeOf(d.atlasType).familyId)).size).toBe(fams.length);
    expect(mixed[0].atlasType).toBe('instagram-post');
  });
});

describe('Template Bank files', () => {
  it('only ever names a preview, artwork or document in the bank', () => {
    expect(templateBankUrl('art/ig-mamapot.webp')).toMatch(/art\/ig-mamapot\.webp$/);
    for (const bad of ['../secrets.json', 'doc/../x.json', 'preview/a b.webp', 'other/x.webp', 'layers/x.html', 'layers/../doc/x.json']) {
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
      { id: 'o1', type: 'shape', shape: 'rect', name: 'Box', x: 0, y: 0, w: 1, h: 1, z: 0, rotation: 0, opacity: 1, visible: true, locked: false, fill: '#0f5c57' },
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

describe('searching the bank', () => {
  const first = (q: string) => searchBank(q).designs[0]?.atlasType;

  it('answers real requests with the right kind of design first', () => {
    expect(first('menu for my restaurant')).toBe('restaurant-menu');
    expect(first('business card')).toBe('business-card');
    expect(first('flyer for a sale')).toBe('promotional-flyer');
    expect(first('sign for the front of my shop')).toBe('shopfront-sign');
    expect(first('podcast cover')).toBe('podcast-cover-art');
    expect(first('billboard')).toBe('static-billboard');
  });

  it('matches whole words only: "sign" is not "signature"', () => {
    const r = searchBank('sign for the front of my shop');
    expect(r.types).not.toContain('email-signature');
  });

  it('puts the demo brand in the line of business asked about first', () => {
    const r = searchBank('real estate listing post');
    expect(r.industry).toBe('real-estate');
    expect(brandIndustry(r.designs[0].brand)).toBe('real-estate');
  });

  it('finds nothing for nothing, and never returns a design twice', () => {
    expect(searchBank(' ').designs).toEqual([]);
    const ids = searchBank('instagram post').designs.map((d) => d.id);
    expect(new Set(ids).size).toBe(ids.length);
  });
});

describe('the library by family', () => {
  it('shows families in the order small businesses ask for them, every design once', () => {
    const fams = groupByFamily(BANK_DESIGNS);
    const order = fams.map((f) => FAMILY_ORDER.indexOf(f.id));
    expect(order.every((i) => i >= 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
    expect(fams.reduce((n, f) => n + f.designs.length, 0)).toBe(BANK_DESIGNS.length);
    expect(fams[0].id).toBe('digital');
  });
});

describe('the Premium library price', () => {
  const table = (cost: number, tier: 'free' | 'premium' = 'premium') => ({
    byItem: parseTierRows([{ slug: 'create.template.premium-library', credit_cost: cost, enabled: false, metadata: { tier, engine_item: 'premium-library' } }]),
    minorPerNoc: 5000,
    currency: 'NGN',
  });

  it('reads the price from the database row, never a typed number', () => {
    const p = premiumPrice(table(25));
    expect(p.short).toBe('25 NOC');
    expect(p.long).toMatch(/^25 NOC \(.*1,250/);
    expect(p.onSale).toBe(false);
  });

  it('shows no price when the row cannot be read', () => {
    expect(premiumPrice(null)).toEqual({ short: null, long: null, onSale: false });
    expect(premiumPrice({ byItem: new Map(), minorPerNoc: 5000, currency: 'NGN' }).short).toBeNull();
  });
});

describe('the ready-made tiles under "What do you need?"', () => {
  it('offers only tiles the bank can fill, each opening designs of its own kinds', () => {
    const shown = shownBankTiles();
    expect(shown.map((t) => t.key)).toEqual(['web', 'motion', 'merch']);
    for (const t of shown) {
      const list = bankTileDesigns(t.key);
      expect(list.length, t.key).toBeGreaterThanOrEqual(6);
      for (const d of list) expect(t.families.includes(placeOf(d.atlasType).familyId) || t.types.includes(d.atlasType), `${t.key}: ${d.id}`).toBe(true);
    }
    expect(bankTileDesigns('nope')).toEqual([]);
  });
});
