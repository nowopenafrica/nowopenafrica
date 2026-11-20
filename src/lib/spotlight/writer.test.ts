import { describe, expect, it } from 'vitest';
import { copyText, type SpotlightFacts } from './types';
import { guardCopy, mergeSection, parseWriterOutput, rulesCopy, writerBrief } from './writer';

const facts: SpotlightFacts = {
  name: { value: 'MeatClub NG', source: 'instagram', confirmed: true },
  category: { value: 'Butcher', source: 'admin', confirmed: true },
  city: { value: 'Lagos', source: 'admin', confirmed: true },
  phone: { value: '+234 803 000 0000', source: 'admin', confirmed: true },
  services: { value: ['Beef', 'Goat meat'], source: 'admin', confirmed: true },
  email: { value: 'hi@other.com', source: 'caption', confirmed: false },
};

describe('rulesCopy', () => {
  it('writes every section from a name alone, with no undefined text', () => {
    const c = rulesCopy({ name: { value: 'Ada Bakes', source: 'admin', confirmed: true } });
    expect(copyText(c, 'headline')).toBe('Meet Ada Bakes');
    expect(JSON.stringify(c)).not.toMatch(/undefined|null/);
    expect(c.offer).toBeUndefined();
  });
  it('lists the confirmed offers', () => {
    expect(copyText(rulesCopy(facts), 'offer')).toBe('Beef\nGoat meat');
  });
});

describe('parseWriterOutput', () => {
  it('reads fenced JSON', () => {
    const r = parseWriterOutput('Here:\n```json\n{"headlines":["A","B"],"intros":["I"],"offer":["Beef"]}\n```');
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.copy.headline?.options).toEqual(['A', 'B']);
      expect(r.copy.offer?.options).toEqual(['Beef']);
      expect(r.copy.headline?.generatedBy).toBe('ai');
    }
  });
  it('refuses prose with a reason', () => {
    const r = parseWriterOutput('MeatClub is a great butcher.');
    expect(r.ok).toBe(false);
  });
  it('refuses JSON with none of the sections', () => {
    expect(parseWriterOutput('{"foo":1}').ok).toBe(false);
  });
});

describe('guardCopy', () => {
  it('removes an invented phone number and says so', () => {
    const { copy, removed } = guardCopy({
      intro: { options: ['Great cuts. Call 0803 111 2222 today.'], chosen: 0, generatedBy: 'ai' },
    }, facts);
    expect(copyText(copy, 'intro')).toBe('Great cuts.');
    expect(removed.join(' ')).toContain('0803 111 2222');
  });
  it('keeps a confirmed number written another way', () => {
    const { copy, removed } = guardCopy({
      intro: { options: ['Call 0803 000 0000 to order.'], chosen: 0, generatedBy: 'ai' },
    }, facts);
    expect(copyText(copy, 'intro')).toBe('Call 0803 000 0000 to order.');
    expect(removed).toEqual([]);
  });
  it('removes an unconfirmed email and a stranger’s website', () => {
    const { removed } = guardCopy({
      about: { options: ['Email hi@other.com. Visit meatclub-abuja.com.'], chosen: 0, generatedBy: 'ai' },
    }, facts);
    expect(removed.length).toBe(2);
  });
  it('drops an offer the business never listed', () => {
    const { copy, removed } = guardCopy({
      offer: { options: ['Beef\nAirline tickets\nGoat'], chosen: 0, generatedBy: 'ai' },
    }, facts);
    expect(copyText(copy, 'offer')).toBe('Beef\nGoat');
    expect(removed[0]).toContain('Airline tickets');
  });
  it('refuses an offer that adds claims to a confirmed word', () => {
    const f: SpotlightFacts = { ...facts, services: { value: ['Delivery', 'Art'], source: 'admin', confirmed: true } };
    const { copy } = guardCopy({ offer: { options: ['Delivery\nFree delivery to Abuja\nSmart pricing'], chosen: 0, generatedBy: 'ai' } }, f);
    expect(copyText(copy, 'offer')).toBe('Delivery');
  });
  it('removes a sentence repeated across sections', () => {
    const line = 'MeatClub NG brings premium cuts to Lagos homes.';
    const { copy } = guardCopy({
      intro: { options: [line], chosen: 0, generatedBy: 'ai' },
      about: { options: [`${line} Fresh every day.`], chosen: 0, generatedBy: 'ai' },
    }, facts);
    expect(copyText(copy, 'about')).toBe('Fresh every day.');
  });
  it('allows @nowopenafrica and the confirmed handle only', () => {
    const f: SpotlightFacts = { ...facts, instagram: { value: '@meatclubng', source: 'instagram', confirmed: true } };
    const { removed } = guardCopy({
      cta: { options: ['Follow @meatclubng and @nowopenafrica. Also @randomshop.'], chosen: 0, generatedBy: 'ai' },
    }, f);
    expect(removed).toHaveLength(1);
    expect(removed[0]).toContain('@randomshop');
  });
});

describe('mergeSection and writerBrief', () => {
  it('replaces only the asked section', () => {
    const base = rulesCopy(facts);
    const next = mergeSection(base, 'headline', { headline: { options: ['New'], chosen: 0, generatedBy: 'ai' } });
    expect(copyText(next, 'headline')).toBe('New');
    expect(copyText(next, 'intro')).toBe(copyText(base, 'intro'));
  });
  it('sends confirmed facts only', () => {
    const b = writerBrief(facts);
    expect(b.email).toBeUndefined();
    expect(b.services).toEqual(['Beef', 'Goat meat']);
  });
});
