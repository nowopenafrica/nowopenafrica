import { describe, expect, it } from 'vitest';

import { claimLinkTarget } from './claimLink';
import { readDraft } from './mcp/draftLink';

describe('claimLinkTarget', () => {
  it('opens a profile by username with the claim form ready', () => {
    const t = claimLinkTarget('/business/adas-kitchen');
    expect(t).toBe('/business/adas-kitchen#draft=claim');
    // The profile page must read the fragment as a claim draft.
    expect(readDraft(t!.slice(t!.indexOf('#')))).toEqual({ kind: 'claim' });
  });

  it('opens a profile by id when the business has no username', () => {
    const id = '3f1ed84b-d1f5-35f3-43ea-bd3d66d8df12';
    expect(claimLinkTarget(`/businesses/${id}`)).toBe(`/businesses/${id}#draft=claim`);
  });

  it('accepts the longest usernames in the directory', () => {
    const long = 'savealife-mission-hospital-hip-knee-replacement-surgery-spine-surgery-kidney-transplant-ivf-center-heart-surgery';
    expect(claimLinkTarget(`/business/${long}`)).toBe(`/business/${long}#draft=claim`);
  });

  it('refuses anything that is not a business profile on this site', () => {
    for (const bad of [
      null, undefined, 42, '', '/', '/claim', '/admin',
      'https://evil.example/business/x', '//evil.example/business/x',
      '/business/', '/business/a/b', '/business/x?y=1', '/business/x#draft=enquiry',
      '/businesses/not-a-uuid', '/business/<script>',
    ]) {
      expect(claimLinkTarget(bad)).toBeNull();
    }
  });
});
