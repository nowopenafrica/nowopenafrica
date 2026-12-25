import { describe, expect, it, vi } from 'vitest';
vi.mock('./supabase', () => ({ supabase: {} }));
import { builderScores, instagramHandle, nextSteps, projectPage, readingPhase, sectionState, type BuilderItem, type BuilderSession } from './businessBuilder';

const item = (p: Partial<BuilderItem>): BuilderItem => ({
  id: 'i', kind: 'field', field: 'tagline', value: { value: 'x' }, origin: 'found', source_ids: [], evidence: '', confidence: 75,
  needs_choice: false, note: '', alternatives: [], status: 'pending', edited: false, typed: false, base: null, applied: null, ...p,
});
const none = { services: 0, products: 0, projects: 0, gallery: 0 };
const biz = { name: 'M', social_links: { facebook: 'https://facebook.com/m' } };

describe('builderScores', () => {
  it('gives unapproved AI text no credit now, and shows what approval would add', () => {
    const s = builderScores(biz, none, [item({ origin: 'written' }), item({ kind: 'logo', field: null })]);
    expect(s.now.percent).toBe(0);
    expect(s.ifApproved.done.map((f) => f.key)).toEqual(['logo', 'tagline']);
  });
  it('does not count rejected items or open choices', () => {
    const s = builderScores(biz, none, [item({ status: 'rejected' }), item({ field: 'phone', needs_choice: true })]);
    expect(s.ifApproved.percent).toBe(0);
  });
});

describe('projectPage', () => {
  it('adds a social link beside the ones already there, without touching the original', () => {
    const p = projectPage(biz, [item({ field: 'social_links.instagram', value: { value: 'https://instagram.com/m' } })]);
    expect(p.business.social_links).toEqual({ facebook: 'https://facebook.com/m', instagram: 'https://instagram.com/m' });
    expect(biz.social_links).toEqual({ facebook: 'https://facebook.com/m' });
  });
});

describe('sectionState', () => {
  it('reports the most urgent thing first', () => {
    expect(sectionState('contact', biz, none, [])).toBe('on_page');
    expect(sectionState('identity', biz, none, [])).toBe('empty');
    expect(sectionState('identity', biz, none, [item({})])).toBe('review');
    expect(sectionState('identity', biz, none, [item({}), item({ field: 'description', needs_choice: true })])).toBe('choose');
    expect(sectionState('services', biz, { ...none, services: 2 }, [])).toBe('on_page');
  });
});

describe('nextSteps', () => {
  const now = Date.parse('2026-12-25T12:00:00Z');
  const page = (created_at: string) => ({ services: [{ id: 's', name: 'x', description: null, price: null, image_url: null, created_at }], products: [], projects: [], gallery: [] });
  const gap = (key: string, weight: number) => ({ key, weight, label: key, hint: 'h', done: false });
  it('puts the gap that costs most first, and sends what the assistant cannot do to the page editor', () => {
    const s = nextSteps(biz, [gap('founded', 1), gap('logo', 3), gap('team', 2)], page('2026-12-01T00:00:00Z'), now);
    expect(s.map((x) => [x.key, x.section])).toEqual([['logo', 'brand'], ['team', null], ['founded', 'about']]);
  });
  it('mentions old hours only when a date is on record, and a page gone quiet', () => {
    const old = { opening_hours: 'Mon: 9AM-5PM', hours_last_verified: '2026-03-01T00:00:00Z' };
    expect(nextSteps(old, [], page('2026-06-10T00:00:00Z'), now).map((x) => x.key)).toEqual(['old_hours', 'stale']);
    expect(nextSteps(old, [], page('2026-06-10T00:00:00Z'), now)[1].hint).toContain('June 2026');
    expect(nextSteps({ opening_hours: 'Mon: 9AM-5PM' }, [], { services: [], products: [], projects: [], gallery: [] }, now)).toEqual([]);
  });
});

describe('readingPhase', () => {
  const s = (p: Partial<BuilderSession>) => ({ id: 's', business_id: 'b', owner_id: null, supplied_by_business: false, message: null, reading_until: null, drafted_at: null, ...p });
  it('knows when to carry on, wait, or stop', () => {
    const later = new Date(Date.now() + 60_000).toISOString(); const past = new Date(Date.now() - 1000).toISOString();
    expect(readingPhase(s({ reading_until: later })).phase).toBe('reading');
    expect(readingPhase(s({ reading_until: past })).phase).toBe('continue'); // the reader died
    expect(readingPhase(s({ message: 'busy: Hold on.' }))).toEqual({ phase: 'wait', words: 'Hold on.' });
    expect(readingPhase(s({ message: 'daily: Tomorrow.' })).phase).toBe('blocked');
    expect(readingPhase(s({})).phase).toBe('idle');
  });
});

describe('instagramHandle', () => {
  it('reads a profile from a link or @name, and leaves other links alone', () => {
    expect(instagramHandle('https://www.instagram.com/MamaPut_Ikeja/?igsh=abc')).toBe('mamaput_ikeja');
    expect(instagramHandle('instagram.com/mamaput')).toBe('mamaput');
    expect(instagramHandle('@mama.put')).toBe('mama.put');
    expect(instagramHandle('https://mamaput.example')).toBeNull();
    expect(instagramHandle('https://notinstagram.com/x')).toBeNull();
  });
  it('asks for the profile when given a post', () => {
    expect(() => instagramHandle('https://instagram.com/p/ABC123/')).toThrow(/profile/);
    expect(() => instagramHandle('https://instagram.com/')).toThrow(/profile/);
  });
});
