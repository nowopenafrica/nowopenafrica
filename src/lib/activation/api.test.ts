import { describe, expect, it, vi } from 'vitest';

vi.mock('../supabase', () => ({ supabase: {} }));
import { socialProfileLinks } from './api';

describe('socialProfileLinks', () => {
  it('turns handles and URLs into profile links, and drops anything else', () => {
    expect(socialProfileLinks({
      instagram: '@mamaput', facebook: 'https://facebook.com/mamaput', twitter: 'kiutanzania',
      linkedin: 'not a handle!', website: 'example.com', tiktok: 42,
    })).toEqual([
      { network: 'instagram', label: 'Instagram', url: 'https://www.instagram.com/mamaput' },
      { network: 'facebook', label: 'Facebook', url: 'https://facebook.com/mamaput' },
      { network: 'twitter', label: 'X', url: 'https://x.com/kiutanzania' },
    ]);
    expect(socialProfileLinks(null)).toEqual([]);
    expect(socialProfileLinks(['x'])).toEqual([]);
  });
});
