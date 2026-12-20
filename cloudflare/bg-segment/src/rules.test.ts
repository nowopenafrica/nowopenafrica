import { describe, expect, it } from 'vitest';
import { allowedHosts, checkUrl, DEFAULT_HOSTS, keyMatches } from './rules';

describe('bg-segment worker rules', () => {
  const hosts = DEFAULT_HOSTS;
  it('accepts our storage and Pexels over https', () => {
    expect(checkUrl('https://wvayqqfqqocwjripugnb.supabase.co/storage/v1/object/sign/x.png?token=a', hosts).ok).toBe(true);
    expect(checkUrl('https://images.pexels.com/photos/1/a.jpeg', hosts).ok).toBe(true);
  });
  it('refuses anything that would make it an open proxy', () => {
    for (const bad of [
      'http://images.pexels.com/a.jpg', 'https://example.com/a.png', 'https://evil.com@images.pexels.com/a',
      'https://images.pexels.com:8443/a', 'https://user:pw@images.pexels.com/a', 'file:///etc/passwd', 42, '',
    ]) expect(checkUrl(bad, hosts).ok, String(bad)).toBe(false);
  });
  it('uses the env list when given', () => {
    expect(allowedHosts(' a.com , B.com ')).toEqual(['a.com', 'b.com']);
    expect(allowedHosts('')).toEqual(DEFAULT_HOSTS);
  });
  it('matches the key exactly and never a short one', () => {
    const k = 'k'.repeat(40);
    expect(keyMatches(k, k)).toBe(true);
    expect(keyMatches(k.slice(1) + 'x', k)).toBe(false);
    expect(keyMatches(null, k)).toBe(false);
    expect(keyMatches('short', 'short')).toBe(false);
    expect(keyMatches('', undefined)).toBe(false);
  });
});
