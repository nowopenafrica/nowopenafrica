import { describe, expect, it } from 'vitest';
import { classify, detectIndustry, searchAtlas } from './classify';
import { typeBySlug } from './atlas';
import { buildForm, validateAnswers } from './form';
import { SERVICE_PAIRS } from './services';
import { SERVICE_CATEGORIES } from './validate';

const top = (q: string) => classify(q).best?.type.slug;

describe('classify: the brief’s own requests (§6)', () => {
  it.each([
    ['I need a banner for my YouTube channel.', 'youtube-channel-art'],
    ['Can you design a YouTube cover image?', 'youtube-channel-art'],
    ['I need artwork for my channel header.', 'youtube-channel-art'],
    ['I need a banner for my shop entrance.', 'shopfront-sign'],
    ['I want to advertise my business on streetlight poles.', 'lamppost-banner'],
    ['I need a card to share my business details.', 'business-card'],
    ['I need an advert for a billboard.', 'static-billboard'],
    ['I want an animated version of my logo.', 'logo-reveal'],
    ['I need a short video to promote my new product.', 'product-commercial'],
  ])('%s → %s', (q, slug) => {
    expect(top(q)).toBe(slug);
  });
});

describe('classify: phrasings that are not in the examples', () => {
  it.each([
    ['thumbnail for my cooking video on youtube', 'youtube-thumbnail'],
    ['pull up stand for our conference', 'roll-up-banner'],
    ['complimentary card for my boutique', 'business-card'],
    ['label for my zobo drink', 'bottle-label'],
    ['we need IV for our traditional wedding', 'wedding-invitation'],
    ['keke napep branding for our campaign', 'keke-branding'],
    ['burial programme for my late father', 'funeral-programme'],
    ['pitch deck for our seed round', 'pitch-deck'],
    ['radio jingle advert in pidgin', 'radio-commercial'],
    ['3d render of the estate for our billboard', 'architectural-visualisation'],
  ])('%s → %s', (q, slug) => {
    expect(top(q)).toBe(slug);
  });
});

describe('classify: context and honesty', () => {
  it('reads the industry as context, not as a new type', () => {
    const r = classify('flyer for my restaurant');
    expect(r.best?.type.slug).toBe('promotional-flyer');
    expect(r.industry).toBe('hospitality');
  });

  it('asks a question when a word means several products', () => {
    const r = classify('banner');
    expect(r.status).toBe('ambiguous');
    expect(r.options!.length).toBeGreaterThan(2);
    expect(r.question).toBeTruthy();
  });

  it('suggests a package (never an order) for a request across channels', () => {
    const r = classify('I need something to promote my restaurant opening on the streets and online');
    expect(r.status).toBe('package');
    expect(r.package!.campaign?.slug).toBe('business-opening-campaign');
    const slugs = r.package!.items.map((t) => t.slug);
    expect(slugs).toEqual(expect.arrayContaining(['instagram-post', 'promotional-flyer']));
  });

  it('returns unmatched instead of inventing a category', () => {
    expect(classify('fix my car gearbox').status).toBe('unmatched');
    expect(classify('').status).toBe('unmatched');
  });

  it('detects industry by the longest phrase', () => {
    expect(detectIndustry('poster for our church crusade')).toBe('religious');
    expect(detectIndustry('house for sale sign')).toBe('real-estate');
  });
});

describe('search (§14)', () => {
  it('"billboard" returns the billboard family of products', () => {
    const slugs = searchAtlas('billboard').map((t) => t.slug);
    expect(slugs).toEqual(expect.arrayContaining(['static-billboard', 'digital-billboard-artwork', 'unipole-billboard', 'gantry-billboard', 'rooftop-billboard']));
  });
  it('"youtube" returns the YouTube graphics and video', () => {
    const slugs = searchAtlas('youtube').map((t) => t.slug);
    expect(slugs).toEqual(expect.arrayContaining(['youtube-thumbnail', 'youtube-channel-art', 'youtube-short', 'youtube-pre-roll']));
  });
  it('"business card" puts the business card first', () => {
    expect(searchAtlas('business card')[0].slug).toBe('business-card');
  });
});

describe('dynamic request form (§9)', () => {
  it('business card asks for the person and contact, and quantity only when printing', () => {
    const form = buildForm(typeBySlug('business-card')!);
    const keys = form.flatMap((s) => s.fields.map((f) => f.key));
    expect(keys).toEqual(expect.arrayContaining(['business_name', 'person_name', 'job_title', 'phone', 'email', 'logo', 'sides', 'quantity']));
    const errs = validateAnswers(form, { business_name: 'Ada Foods', person_name: 'Ada', phone: '+234 803 000 0000' });
    expect(errs).toEqual({});
    expect(validateAnswers(form, { business_name: 'Ada Foods', person_name: 'Ada', phone: '+234 803', print_needed: true, quantity: 0 }).quantity).toBeTruthy();
  });

  it('billboard requires the site dimensions; youtube thumbnail requires the text', () => {
    const bb = buildForm(typeBySlug('static-billboard')!);
    expect(validateAnswers(bb, { business_name: 'X', headline: 'Y' }).site_dimensions).toBeTruthy();
    const yt = buildForm(typeBySlug('youtube-thumbnail')!);
    expect(yt.flatMap((s) => s.fields).find((f) => f.key === 'size_preset')!.options).toContain('Thumbnail 1280 × 720 (16:9)');
  });

  it('packaging asks for regulatory labelling and the dieline file only if there is one', () => {
    const form = buildForm(typeBySlug('food-label')!);
    const fields = form.flatMap((s) => s.fields);
    expect(fields.map((f) => f.key)).toEqual(expect.arrayContaining(['regulatory', 'dieline_available', 'dieline_file']));
    expect(fields.find((f) => f.key === 'dieline_file')!.showIf).toEqual({ field: 'dieline_available', equals: [true] });
  });

  it('never lists a field twice', () => {
    for (const slug of ['business-card', 'static-billboard', 'conference-branding', 'tv-commercial']) {
      const keys = buildForm(typeBySlug(slug)!).flatMap((s) => s.fields.map((f) => f.key));
      expect(new Set(keys).size, slug).toBe(keys.length);
    }
  });
});

describe('deliverable vs service pairs', () => {
  it('every pair points at a real type and service category', () => {
    for (const p of SERVICE_PAIRS) {
      expect(typeBySlug(p.type), p.type).toBeTruthy();
      expect(SERVICE_CATEGORIES.has(p.serviceCategory), p.serviceCategory).toBe(true);
    }
  });
});
