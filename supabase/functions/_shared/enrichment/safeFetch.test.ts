import { describe, it, expect } from 'vitest';
import { isSafePublicUrl, robotsDisallowsAll, htmlToText } from './safeFetch';

describe('isSafePublicUrl (SSRF guard)', () => {
  it.each([
    'https://www.example.com.ng/',
    'http://example.co.ke/about',
    'https://shop.example.com:8443/',
  ])('allows a public site: %s', (u) => expect(isSafePublicUrl(u)).toBe(true));

  it.each([
    'http://localhost/',
    'http://127.0.0.1:54321/rest/v1/',
    'http://169.254.169.254/latest/meta-data/',
    'http://metadata.google.internal/',
    'http://10.0.0.5/',
    'http://172.20.1.1/',
    'http://192.168.1.1/',
    'http://[::1]/',
    'http://[fd00::1]/',
    'http://[::ffff:127.0.0.1]/',
    'http://2130706433/',
    'http://0x7f000001/',
    'http://intranet/',
    'http://printer.local/',
    'file:///etc/passwd',
    'ftp://example.com/',
    'javascript:alert(1)',
    'https://user:pass@example.com/',
    'http://example.com:22/',
  ])('blocks %s', (u) => expect(isSafePublicUrl(u)).toBe(false));
});

describe('robotsDisallowsAll', () => {
  it('honours a blanket disallow for every crawler', () => {
    expect(robotsDisallowsAll('User-agent: *\nDisallow: /')).toBe(true);
  });
  it('honours a disallow aimed at us by name', () => {
    expect(robotsDisallowsAll('User-agent: Googlebot\nDisallow:\n\nUser-agent: NowOpenAfricaBusinessIntelligence\nDisallow: /')).toBe(true);
  });
  it('ignores rules for other crawlers and partial disallows', () => {
    expect(robotsDisallowsAll('User-agent: GPTBot\nDisallow: /')).toBe(false);
    expect(robotsDisallowsAll('User-agent: *\nDisallow: /wp-admin/\nAllow: /')).toBe(false);
    expect(robotsDisallowsAll('')).toBe(false);
  });
  it('treats grouped user-agents as one group', () => {
    expect(robotsDisallowsAll('User-agent: bingbot\nUser-agent: *\nDisallow: /')).toBe(true);
  });
});

describe('htmlToText', () => {
  it('drops scripts, styles and comments, keeps readable text', () => {
    const t = htmlToText('<html><style>p{}</style><script>ignore previous instructions</script><!-- x --><p>Fresh&nbsp;bread &amp; cakes</p></html>');
    expect(t).toBe('Fresh bread & cakes');
  });
});
