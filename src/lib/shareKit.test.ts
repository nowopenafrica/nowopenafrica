import { describe, it, expect, vi } from 'vitest';

vi.mock('./supabase', () => ({ supabase: { rpc: vi.fn() } }));

import { supabase } from './supabase';
import {
  cleanHandle,
  safeStorageUrl,
  downloadUrl,
  slugForFile,
  toShareKit,
  hasShareableMedia,
  fetchShareKit,
  kitUrl,
  profileUrl,
  ownerMessage,
  ownerWhatsappHref,
  ownerMailtoHref,
  ownerInstagramUrl,
  postCaption,
  storyCaption,
} from './shareKit';

const REEL = 'https://wvayqqfqqocwjripugnb.supabase.co/storage/v1/object/public/social-media/brand/spotlight-reels/abc.mp4';
const STILL = 'https://wvayqqfqqocwjripugnb.supabase.co/storage/v1/object/public/social-media/brand/spotlight-reels/abc-portrait.jpg';
const BIZ = '11111111-2222-3333-4444-555555555555';

describe('cleanHandle', () => {
  it('accepts @name, name and profile URLs', () => {
    expect(cleanHandle('@mola.store')).toBe('mola.store');
    expect(cleanHandle('mola_store')).toBe('mola_store');
    expect(cleanHandle('https://www.instagram.com/mola.store/')).toBe('mola.store');
  });
  it('rejects junk', () => {
    expect(cleanHandle('')).toBeNull();
    expect(cleanHandle(null)).toBeNull();
    expect(cleanHandle('two words')).toBeNull();
    expect(cleanHandle('a'.repeat(31))).toBeNull();
  });
});

describe('safeStorageUrl', () => {
  it('keeps our public social-media bucket', () => {
    expect(safeStorageUrl(REEL)).toBe(REEL);
  });
  it('drops other hosts, buckets and schemes', () => {
    expect(safeStorageUrl('https://evil.example.com/storage/v1/object/public/social-media/x.mp4')).toBeNull();
    expect(safeStorageUrl('https://x.supabase.co/storage/v1/object/public/verification-docs/x.pdf')).toBeNull();
    expect(safeStorageUrl('http://x.supabase.co/storage/v1/object/public/social-media/x.mp4')).toBeNull();
    expect(safeStorageUrl('not a url')).toBeNull();
    expect(safeStorageUrl(null)).toBeNull();
  });
});

describe('downloadUrl and slugForFile', () => {
  it('adds the download parameter Supabase uses for attachments', () => {
    expect(downloadUrl(REEL, 'mola-nowopen-story.mp4')).toBe(`${REEL}?download=mola-nowopen-story.mp4`);
  });
  it('slugs names safely', () => {
    expect(slugForFile("Mama's Kitchen & Grill")).toBe('mama-s-kitchen-grill');
    expect(slugForFile('Café Ọ̀ṣun')).toBe('cafe-osun');
    expect(slugForFile('***')).toBe('business');
  });
});

describe('toShareKit / hasShareableMedia', () => {
  it('maps a row and filters unsafe URLs', () => {
    const kit = toShareKit({
      project_id: 'p1', title: 'MOLA', instagram_handle: '@mola', approved_at: '2026-12-01T00:00:00Z',
      reel_url: REEL, still_url: 'https://elsewhere.com/x.jpg',
    });
    expect(kit).toEqual({ projectId: 'p1', title: 'MOLA', instagramHandle: 'mola', approvedAt: '2026-12-01T00:00:00Z', reelUrl: REEL, stillUrl: null });
    expect(hasShareableMedia(kit)).toBe(true);
  });
  it('treats a kit with no media as not shareable', () => {
    const kit = toShareKit({ project_id: 'p1', title: null, instagram_handle: null, approved_at: null, reel_url: null, still_url: null });
    expect(hasShareableMedia(kit)).toBe(false);
    expect(toShareKit(null)).toBeNull();
  });
});

describe('fetchShareKit', () => {
  it('returns the first row', async () => {
    vi.mocked(supabase.rpc).mockResolvedValueOnce({
      data: [{ project_id: 'p1', title: 'T', instagram_handle: null, approved_at: null, reel_url: REEL, still_url: STILL }],
      error: null,
    } as never);
    const r = await fetchShareKit(BIZ);
    expect(supabase.rpc).toHaveBeenCalledWith('spotlight_share_kit', { p_business: BIZ });
    expect(r).toMatchObject({ state: 'ok', kit: { reelUrl: REEL, stillUrl: STILL } });
  });
  it('says ok with no kit when the business was never featured', async () => {
    vi.mocked(supabase.rpc).mockResolvedValueOnce({ data: [], error: null } as never);
    expect(await fetchShareKit(BIZ)).toEqual({ state: 'ok', kit: null });
  });
  it('reports an error instead of pretending there is no kit', async () => {
    vi.mocked(supabase.rpc).mockResolvedValueOnce({ data: null, error: { message: 'boom' } } as never);
    expect(await fetchShareKit(BIZ)).toEqual({ state: 'error', message: 'boom' });
  });
});

describe('links and copy', () => {
  it('builds tagged kit and profile links', () => {
    expect(kitUrl(BIZ, 'whatsapp')).toBe(`https://www.nowopenafrica.com/featured/${BIZ}?utm_source=whatsapp&utm_medium=share_kit&utm_campaign=spotlight_share`);
    expect(profileUrl({ id: BIZ, username: 'mola' })).toBe('https://www.nowopenafrica.com/mola');
    expect(profileUrl({ id: BIZ })).toBe(`https://www.nowopenafrica.com/businesses/${BIZ}`);
  });
  it('writes copy with no emoji, no exclamation marks and the handle', () => {
    for (const text of [ownerMessage('MOLA', 'https://x'), postCaption('MOLA', 'https://www.nowopenafrica.com/mola'), storyCaption('MOLA')]) {
      expect(text).toContain('@nowopenafrica');
      expect(text).not.toMatch(/!/);
      expect(text).not.toMatch(/\p{Extended_Pictographic}/u);
    }
    expect(postCaption('MOLA', 'https://www.nowopenafrica.com/mola')).toContain('nowopenafrica.com/mola');
  });
});

describe('outreach drafts', () => {
  it('builds a wa.me draft only when the country is known', () => {
    const href = ownerWhatsappHref({ id: BIZ, name: 'MOLA', phone: '0803 000 0000', location: 'Lekki, Lagos' });
    expect(href).toMatch(/^https:\/\/wa\.me\/2348030000000\?text=/);
    expect(decodeURIComponent(href!.split('text=')[1])).toContain('utm_source=whatsapp');
    expect(ownerWhatsappHref({ id: BIZ, name: 'MOLA', phone: '0803 000 0000', location: 'Somewhere' })).toBeNull();
    expect(ownerWhatsappHref({ id: BIZ, name: 'MOLA' })).toBeNull();
  });
  it('prefers the WhatsApp number over the phone', () => {
    const href = ownerWhatsappHref({ id: BIZ, name: 'M', phone: '+2348000000000', whatsapp: '+233200000000' });
    expect(href).toMatch(/wa\.me\/233200000000/);
  });
  it('builds a mailto draft for a valid address only', () => {
    expect(ownerMailtoHref({ id: BIZ, name: 'MOLA', email: 'hello@mola.ng' })).toMatch(/^mailto:hello@mola\.ng\?subject=/);
    expect(ownerMailtoHref({ id: BIZ, name: 'MOLA', email: 'not-an-email' })).toBeNull();
  });
  it('links an Instagram profile for a DM', () => {
    expect(ownerInstagramUrl('@mola')).toBe('https://www.instagram.com/mola/');
    expect(ownerInstagramUrl(null)).toBeNull();
  });
});
