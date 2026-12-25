import { describe, expect, it } from 'vitest';
import {
  forOwner, pageText, nextLagosDay, queueOutcome, applyGroups, groupable, nameAcrossFile, parseGroups, repeatedPictures, samePicture, applyWritten, instagramText, withInstagramFacts, withoutBankNumbers, cleanWritten, fieldsToWrite, groundFact, itemKey, groundReading, materialsText, mergeReadings, numbersInText, parseReading, parseWritten,
  type ExistingProfile, type ImageRole, type ReadSource, type Reading,
} from './businessBuilder';

const reading = (p: Partial<Reading> = {}): Reading =>
  ({ text: '', image: null, facts: [], services: [], products: [], projects: [], ...p });
const none: ExistingProfile = { fields: {}, services: [], products: [], projects: [] };
let n = 0;
const src = (r: Partial<Reading>, p: Partial<ReadSource> = {}): ReadSource => ({
  id: `s${++n}`, kind: 'image', width: 1600, height: 900, reading: groundReading(reading(r), 'Mama Put Kitchen'), ...p,
});
const photo = (role: ImageRole, subject: string, confidence = 0.9, p: Partial<ReadSource> = {}) =>
  src({ image: { role, subject, confidence } }, p);

const FLYER = `MAMA PUT KITCHEN
Jollof Rice ₦2,500
Event Catering
Call 0803 123 4567 · @mamaputkitchen
12 Allen Avenue, Ikeja. Est. 2014. Open Mon-Sat 9AM - 8PM`;

describe('parseReading', () => {
  it('reads JSON wrapped in thinking and code fences', () => {
    const r = parseReading('<think>{maybe}</think>```json\n{"text":"Hi","facts":[{"field":"phone","value":"1"},{"field":"password","value":"x"}]}\n```');
    expect(r?.text).toBe('Hi');
    expect(r?.facts.map((f) => f.field)).toEqual(['phone']);
  });
  it('returns null for prose, truncated JSON and unrelated JSON', () => {
    expect(parseReading('I cannot read this.')).toBeNull();
    expect(parseReading('{"text":"Mama Put')).toBeNull();
    expect(parseReading('{"answer":1}')).toBeNull();
  });
});

describe('groundFact', () => {
  it('keeps what the flyer prints', () => {
    expect(groundFact('phone', '+234 803 123 4567', FLYER)).toBe('+234 803 123 4567');
    expect(groundFact('instagram', '@mamaputkitchen', FLYER)).toBe('https://instagram.com/mamaputkitchen');
    expect(groundFact('founded_year', '2014', FLYER)).toBe('2014');
    expect(groundFact('address', '12 Allen Avenue, Ikeja', FLYER)).toBe('12 Allen Avenue, Ikeja');
    expect(groundFact('opening_hours', 'Mon–Sat: 9AM–8PM', FLYER)).toBe('Mon–Sat: 9AM–8PM');
  });
  it('drops what the model made up', () => {
    expect(groundFact('phone', '0809 999 9999', FLYER)).toBeNull();
    expect(groundFact('email', 'info@mamaput.com', FLYER)).toBeNull();
    expect(groundFact('website', 'mamaput.com', FLYER)).toBeNull();
    expect(groundFact('founded_year', '2010', FLYER)).toBeNull();
    expect(groundFact('opening_hours', 'Mon–Sat: 7AM–8PM', FLYER)).toBeNull();
    expect(groundFact('facebook', 'Mama Put Kitchen', FLYER)).toBeNull();
  });
  it('does not make one phone number out of two', () => {
    expect(groundFact('phone', '4567080212', 'Call 0803 123 4567, 0802 111 2222')).toBeNull();
  });
});

describe('numbersInText', () => {
  it('ignores separators and kobo, not amounts', () => {
    expect(numbersInText('₦2500', 'only ₦2,500.00')).toBe(true);
    expect(numbersInText('₦500', 'only ₦2,500')).toBe(false);
  });
});

describe('groundReading', () => {
  it('drops an invented price but keeps the product', () => {
    const g = groundReading(reading({ text: FLYER, products: [{ name: 'Jollof Rice', description: '', price: '₦3,000' }] }), 'Mama Put Kitchen');
    expect(g.products).toEqual([{ name: 'Jollof Rice', description: '', price: '' }]);
    expect(g.dropped).toContain('price for Jollof Rice: ₦3,000');
  });
  it('notices a flyer for a different business, and does not judge a wordless photo', () => {
    expect(groundReading(reading({ text: FLYER }), 'Mama Put Kitchen').namesBusiness).toBe(true);
    expect(groundReading(reading({ text: FLYER }), 'Zanzibar Coffee').namesBusiness).toBe(false);
    expect(groundReading(reading(), 'Zanzibar Coffee').namesBusiness).toBeNull();
  });
});

describe('mergeReadings', () => {
  it('makes one service from two flyers and keeps both sources', () => {
    const svc = (name: string) => ({ text: FLYER, services: [{ name, description: '', price: '' }] });
    const a = src(svc('Event Catering')); const b = src(svc('event catering'));
    const items = mergeReadings([a, b], none).filter((i) => i.kind === 'service');
    expect(items).toHaveLength(1);
    expect(items[0].source_ids).toEqual([a.id, b.id]);
  });
  it('skips what the page already has, and offers disagreement as a choice', () => {
    const a = src({ text: FLYER, facts: [{ field: 'phone', value: '0803 123 4567', quote: '' }] });
    expect(mergeReadings([a], { ...none, fields: { phone: '+2348031234567' } })).toEqual([]);
    const b = src({ text: 'Mama Put Kitchen 0802 111 2222', facts: [{ field: 'phone', value: '0802 111 2222', quote: '' }] });
    const [phone] = mergeReadings([a, b], none);
    expect(phone.needs_choice).toBe(true);
    expect(phone.alternatives).toEqual([{ value: '0802 111 2222', source_id: b.id }]);
  });
  it('trusts a flyer that names someone else less', () => {
    const other = src({ text: 'Zanzibar Coffee 0802 111 2222', facts: [{ field: 'phone', value: '0802 111 2222', quote: '' }] });
    expect(mergeReadings([other], none)[0].confidence).toBe(35);
  });
  it('never uses a flyer as cover or logo', () => {
    expect(mergeReadings([photo('flyer', 'promo')], none)).toEqual([]);
  });
  it('places each picture once: cover, product, and unsure ones for the admin', () => {
    const shop = photo('premises', 'shop front');
    const rice = photo('product', 'jollof rice plate');
    const blur = photo('product', 'something', 0.4);
    const f = src({ text: FLYER, products: [{ name: 'Jollof Rice', description: '', price: '₦2,500' }] });
    const items = mergeReadings([shop, rice, blur, f], none);
    expect(items.find((i) => i.kind === 'cover')?.value.image_source).toBe(shop.id);
    expect(items.find((i) => i.kind === 'product')?.value.image_source).toBe(rice.id);
    expect(items.find((i) => i.kind === 'gallery')).toMatchObject({ needs_choice: true, value: { image_source: blur.id } });
    expect(items).toHaveLength(3);
  });
  it('asks which logo when there are two', () => {
    const a = photo('logo', 'logo', 0.95); const b = photo('logo', 'old logo', 0.8);
    const [logo] = mergeReadings([b, a], none);
    expect(logo).toMatchObject({ kind: 'logo', needs_choice: true, value: { image_source: a.id } });
  });
});

describe('written copy', () => {
  it('removes sentences with claims or numbers the materials lack', () => {
    const c = cleanWritten('They cook jollof rice in Ikeja. They are the best caterers in Lagos. They have served 500 events.', FLYER);
    expect(c).toEqual({ text: 'They cook jollof rice in Ikeja.', removed: 2 });
  });
  it('keeps a claim the business makes itself', () => {
    expect(cleanWritten('A certified caterer.', 'We are certified').removed).toBe(0);
  });
  it('drops a question that makes the claim itself', () => {
    const w = parseWritten('{"faqs":[{"q":"Do you offer free delivery?","a":"Yes, they do."},{"q":"Where are they in Ikeja?","a":"12 Allen Avenue."}]}',
      { businessName: 'M', category: '', location: '', materials: FLYER, want: ['faqs'], offers: [] });
    expect(w?.faqs).toEqual([{ q: 'Where are they in Ikeja?', a: '12 Allen Avenue.' }]);
  });
  it('returns only what was asked for', () => {
    const w = parseWritten('{"tagline":"Jollof in Ikeja","about":"Hello there.","offers":[{"name":"event catering","description":"Catering for events."},{"name":"Fishing","description":"x"}]}',
      { businessName: 'M', category: '', location: '', materials: FLYER, want: ['tagline'], offers: ['Event Catering'] });
    expect(w).toMatchObject({ tagline: 'Jollof in Ikeja', about: '', offers: { 'Event Catering': 'Catering for events.' } });
  });
});

describe('drafting', () => {
  it('writes only what is thin, not found and not already decided', () => {
    const want = fieldsToWrite({ tagline: '', description: 'A stub.', about: 'x'.repeat(200), why_us: [], faqs: [] },
      [{ kind: 'field', field: 'tagline' }], new Set(['field:faqs']));
    expect(want).toEqual(['description', 'why_us']);
  });
  it('keeps another business out of the writer\'s facts', () => {
    const other = src({ text: 'Zanzibar Coffee serves espresso' });
    expect(materialsText([src({ text: FLYER }), other], [], none)).not.toContain('espresso');
  });
  it('marks a written description on a found service', () => {
    const items = mergeReadings([src({ text: FLYER, services: [{ name: 'Event Catering', description: '', price: '' }] })], none);
    const out = applyWritten({ tagline: 'T', description: '', about: '', why_us: [], faqs: [], offers: { 'Event Catering': 'Food for events.' }, removed: 0 }, items, ['s']);
    expect(out[0]).toMatchObject({ origin: 'found', value: { description: 'Food for events.', description_written: true } });
    expect(out[1]).toMatchObject({ field: 'tagline', origin: 'written' });
    expect(out.map(itemKey)).toEqual([expect.stringMatching(/^service:/), 'field:tagline']);
  });
});

describe('an owner improving their own page', () => {
  const existing = { fields: { name: 'M', about: 'We cook 40 plates a day in Ikeja.', faqs: [{ q: 'Do you deliver?', a: 'Yes, in Lagos.' }], phone: '08030000000', tagline: '' }, services: [], products: [], projects: [] };
  it('gives the writer the words on the page, but not contact details', () => {
    const t = materialsText([], [], existing, true);
    expect(t).toContain('about (on the page now): We cook 40 plates a day in Ikeja.');
    expect(t).toContain('Do you deliver? Yes, in Lagos.');
    expect(t).not.toContain('0803');
    expect(pageText({})).toBe('');
  });
  it('never uses an unclaimed page as proof of itself', () => {
    expect(materialsText([], [], existing)).toBe('');
  });
  it('does not send an owner to an admin screen', () => {
    expect(forOwner('stopped: No AI model that can do this is switched on. Check the builder tasks in the AI Command Centre.')).not.toMatch(/Command Centre/);
    expect(forOwner('busy: The AI is busy.')).toBe('busy: The AI is busy.');
  });
});

describe('instagram', () => {
  const now = Date.parse('2026-12-25');
  const p = {
    username: 'mamaput_ikeja', name: 'Mama Put Kitchen', biography: 'Nigerian food in Ikeja. Call 0803 111 2222', website: 'https://mamaput.example/menu?x=1',
    media: [
      { caption: 'Jollof rice now N2,500', timestamp: '2026-11-02T10:00:00+0000' },
      { caption: 'Jollof rice N900', timestamp: '2023-01-02T10:00:00+0000' },
    ],
  };
  const read = (facts: { field: string; value: string; quote: string }[], who = p, products: { name: string; description: string; price: string }[] = []) => {
    const r = parseReading(JSON.stringify({ facts, products }))!;
    r.text = instagramText(who, now);
    return groundReading(withInstagramFacts(r, who), 'Mama Put Kitchen');
  };
  it('leaves out old captions and post dates, which could pass as facts', () => {
    const t = instagramText(p, now);
    expect(t).toContain('2,500');
    expect(t).not.toMatch(/N900|2026|2023/);
  });
  it('takes the handle and website from Meta, not from the model', () => {
    const r = read([{ field: 'website', value: 'https://wrong.example', quote: '' }, { field: 'instagram', value: 'someoneelse', quote: '' }]);
    expect(r.facts.map((f) => [f.field, f.value])).toEqual([
      ['instagram', 'https://instagram.com/mamaput_ikeja'], ['website', 'https://mamaput.example/menu'],
    ]);
    expect(r.namesBusiness).toBe(true);
  });
  it('drops a phone and a price the account never posted', () => {
    const r = read([{ field: 'phone', value: '0803 111 2222', quote: '' }, { field: 'whatsapp', value: '0809 999 9999', quote: '' }], p,
      [{ name: 'Jollof rice', description: '', price: 'N900' }]);
    expect(r.facts.map((f) => f.field)).toEqual(['phone', 'instagram', 'website']);
    expect(r.products[0].price).toBe('');
  });
  it('reads a WhatsApp link as a number, and a link-list page as no website', () => {
    expect(read([], { ...p, website: 'https://wa.me/2348031112222' }).facts).toContainEqual({ field: 'whatsapp', value: '+2348031112222', quote: 'https://wa.me/2348031112222' });
    expect(read([], { ...p, website: 'https://linktr.ee/mamaput' }).facts.map((f) => f.field)).toEqual(['instagram']);
  });
  it('flags an account that does not name the business', () => {
    expect(read([], { ...p, username: 'zanzibar', name: 'Zanzibar Coffee', biography: 'Espresso bar in Lekki', media: [] }).namesBusiness).toBe(false);
  });
});

// Each of these was a fault in the first real reading (a cake-tools shop, 2026-12-25).
describe('first real reading', () => {
  const POST = `Mama Put Kitchen supplies
Grazing Box 45 × 31 × 8cm — ₦3,000
Grazing Box 30 × 20 × 8cm — ₦2,200
5 in 1 spatula set ₦3,500
call/Whatsapp 08030001111 or 08070002222
Pay only to
5012345678 Fcmb mama put n more`;
  const ground = (o: object) => groundReading({ ...parseReading(JSON.stringify({ facts: [], ...o }))!, text: POST }, 'Mama Put Kitchen');

  it('never lets a bank account number through, and keeps the phones', () => {
    const r = ground({ facts: [
      { field: 'payment_methods', value: 'FCMB account 5012345678 (Mama Put N More)', quote: 'Pay only to 5012345678' },
      { field: 'whatsapp', value: '08030001111', quote: 'call/Whatsapp 08030001111' },
    ] });
    expect(JSON.stringify(r)).not.toContain('5012345678');
    expect(r.facts.map((f) => [f.field, f.value])).toEqual([['whatsapp', '08030001111'], ['payment_methods', 'Bank transfer']]);
    expect(r.text).toContain('08070002222');
  });
  it('knows accounts from phones in other layouts', () => {
    expect(withoutBankNumbers('GTBank 0123456789').text).not.toMatch(/\d/);
    expect(withoutBankNumbers('Acct: 5012 345 678').text).not.toMatch(/\d/);
    expect(withoutBankNumbers('Call 0241234567 to pay on delivery').found).toBe(false);
    expect(withoutBankNumbers('Payment on delivery. +233 24 123 4567').found).toBe(false);
    expect(withoutBankNumbers('Order no 5012345678').found).toBe(false);
  });
  it('keeps sizes apart and reads "5-in-1" as "5 in 1"', () => {
    const r = ground({ products: [
      { name: 'Grazing Box – 45×31×8 cm', price: '₦3,000' }, { name: 'Grazing Box – 30×20×8 cm', price: '₦2,200' }, { name: '5\u2011in\u20111 Spatula Set', price: '₦3,500' },
    ] });
    const items = mergeReadings([{ id: 's', kind: 'instagram', width: null, height: null, reading: r }], none).filter((i) => i.kind === 'product');
    expect(items.map((i) => [i.value.price, i.needs_choice])).toEqual([['₦3,000', false], ['₦2,200', false], ['₦3,500', false]]);
  });
  it('does not offer a shorter line the page already contains', () => {
    const r = groundReading({ ...parseReading(JSON.stringify({ facts: [{ field: 'description', value: 'Durable supplies', quote: '' }] }))!, text: 'Durable supplies' }, 'M');
    const at = (description: string) => mergeReadings([{ id: 's', kind: 'instagram', width: null, height: null, reading: r }], { ...none, fields: { description } });
    expect(at('Durable supplies for bakers across Lagos')).toEqual([]);
    expect(at('Shop.')).toHaveLength(1);
  });
  it('drops written sentences that repeat a phone number', () => {
    expect(cleanWritten('They sell cake tools. Call 08030001111 to order.', POST + ' cake tools sell').text).toBe('They sell cake tools.');
  });
  it('splits two numbers given as one', () => {
    const r = ground({ facts: [{ field: 'whatsapp', value: '08030001111, 08070002222', quote: '' }] });
    expect(r.facts.filter((f) => f.field === 'whatsapp').map((f) => f.value)).toEqual(['08030001111', '08070002222']);
  });
  it('keeps prices out of written descriptions', () => {
    const w = parseWritten(JSON.stringify({ offers: [{ name: 'Grazing Box', description: 'A box priced at ₦3,000. For grazing platters.' }] }),
      { businessName: 'M', category: '', location: '', materials: POST, want: [], offers: ['Grazing Box'] });
    expect(w?.offers['Grazing Box']).toBe('For grazing platters.');
  });
});

describe('the same picture twice', () => {
  const hex = (f: (i: number) => number) => Array.from({ length: 768 }, (_, i) => f(i).toString(16).padStart(2, '0')).join('');
  const A = hex((i) => (i * 7) % 200);
  const p = (id: string, thumb: string, width = 1000, height = 500, more = {}) => ({ id, thumb, width, height, ...more });
  it('knows a smaller, recompressed copy, and keeps the larger', () => {
    const copy = hex((i) => ((i * 7) % 200) + (i % 3));
    expect([...repeatedPictures([p('small', copy, 500, 250), p('big', A)])]).toEqual([['small', 'big']]);
    // Unless the smaller one is already on the page.
    expect([...repeatedPictures([p('small', copy, 500, 250), p('big', A)], new Set(['small']))]).toEqual([['big', 'small']]);
  });
  it('does not merge another colour, another shape, or a flyer with another price', () => {
    expect(samePicture(p('a', A), p('b', hex((i) => (i % 3 === 0 ? 220 : (i * 7) % 200))))).toBe(false);
    expect(samePicture(p('a', A), p('b', A, 500, 500))).toBe(false);
    expect(samePicture(p('a', A, 1000, 500, { text: 'Cake N5,000' }), p('b', A, 1000, 500, { text: 'Cake N6,000' }))).toBe(false);
    expect(samePicture(p('a', A), { ...p('b', A), thumb: null })).toBe(false);
  });
  it('uses one copy on the page, still reads both, and respects "use both"', () => {
    const one = photo('portfolio', 'gold cake', 0.9, { thumb: A, width: 900, height: 900 });
    const two = photo('portfolio', 'white cake', 0.9, { thumb: A, width: 500, height: 500 });
    expect(mergeReadings([one, two], none)).toHaveLength(1);
    expect(mergeReadings([one, { ...two, keep_both: true }], none)).toHaveLength(2);
  });
  it('never offers a picture that already has a place', () => {
    const one = photo('portfolio', 'gold cake', 0.9, { width: 900, height: 900 });
    expect(mergeReadings([one], none, { keys: new Set(), pictures: new Set([one.id]) })).toEqual([]);
  });
});

describe('collections', () => {
  const pics = ['white wedding cake', 'gold wedding cake', 'office signboard'].map((subject, i) => ({ id: `p${i}`, subject }));
  it('accepts only real pictures, each once, under a title they support', () => {
    const raw = JSON.stringify({ collections: [
      { title: 'wedding cakes', pictures: [1, 2, 9] }, { title: 'Signs', pictures: [3, 1] }, { title: 'Best cakes', pictures: [2, 3] },
    ] });
    expect(parseGroups(raw, pics)).toEqual([{ title: 'Wedding cakes', ids: ['p0', 'p1'] }]);
    expect(parseGroups('{"collections":[{"title":"Award-winning cakes","pictures":[1,2]}]}', pics)).toEqual([]);
    expect(parseGroups('sorry', pics)).toEqual([]);
  });
  it('replaces the single photos with one entry, largest as cover, marked as AI', () => {
    const s = [photo('portfolio', 'white wedding cake', 0.9, { width: 800, height: 800 }), photo('portfolio', 'gold wedding cake', 0.9, { width: 900, height: 900 }), photo('premises', 'shop front', 0.9, { width: 600, height: 900 })];
    const items = mergeReadings(s, none);
    expect(groupable(items, s)).toHaveLength(2);
    const out = applyGroups([{ title: 'Wedding cakes', ids: [s[0].id, s[1].id] }], items, s);
    expect(out.map((i) => i.kind).sort()).toEqual(['gallery', 'project']);
    expect(out.find((i) => i.kind === 'project')).toMatchObject({ origin: 'written', value: { image_source: s[1].id, images: [s[0].id] } });
  });
});

it('a page that does not repeat the business name is not about someone else', () => {
  const row = (label: string, namesBusiness: boolean | null) => ({ kind: 'document', label, reading: { namesBusiness } });
  const got = nameAcrossFile([row('Profile.docx, part 1', true), row('Profile.docx, part 2', false), row('Other.docx', false)]);
  expect(got.map((r) => r.reading!.namesBusiness)).toEqual([true, null, false]);
});

describe('the queue', () => {
  const now = new Date('2026-12-25T14:00:00Z');
  const read = [{ status: 'read', error: null }];
  it('carries on, waits or stops as the reader said', () => {
    expect(queueOutcome('more: Still reading.', read, now)).toMatchObject({ state: 'queued', at: null, all: false });
    expect(queueOutcome('busy: The AI is busy.', read, now)).toMatchObject({ state: 'queued', all: true, at: new Date('2026-12-25T14:10:00Z') });
    expect(queueOutcome('daily: Used up.', read, now)).toMatchObject({ state: 'queued', all: true, at: new Date('2026-12-25T23:10:00Z') });
    expect(queueOutcome('stopped: Something broke.', read, now)).toMatchObject({ state: 'failed', note: 'Something broke.' });
  });
  it('is done only when something was read, and says why when nothing was', () => {
    expect(queueOutcome(null, [...read, { status: 'failed', error: 'x' }], now)).toMatchObject({ state: 'done', note: null });
    expect(queueOutcome(null, [{ status: 'failed', error: 'The site asks automatic readers to stay away.' }], now)).toMatchObject({ state: 'failed', note: 'The site asks automatic readers to stay away.' });
    expect(queueOutcome('note: Not written.', read, now).note).toMatch(/not written/);
  });
  it('a new day starts at midnight in Lagos, not in London', () => {
    expect(nextLagosDay(new Date('2026-12-25T23:30:00Z')).toISOString()).toBe('2026-12-26T23:10:00.000Z');
    expect(nextLagosDay(new Date('2026-12-31T12:00:00Z')).toISOString()).toBe('2026-12-31T23:10:00.000Z');
  });
});
