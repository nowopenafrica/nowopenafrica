import { describe, it, expect, vi } from 'vitest';

vi.mock('./supabase', () => ({ supabase: {} }));

import { buildOutreachRows } from './shareKitOutreach';

const URL_OK = 'https://abc.supabase.co/storage/v1/object/public/social-media/brand/spotlight-reels/p.mp4';
const biz = (id: string, extra: Record<string, unknown> = {}) => ({
  id, name: `Biz ${id}`, username: null, phone: null, whatsapp: null, email: null, location: null, ...extra,
});

describe('buildOutreachRows', () => {
  it('keeps only businesses whose spotlight has safe media', () => {
    const rows = buildOutreachRows(
      [
        { id: 'p1', business_id: 'b1', instagram_handle: '@one', approved_at: '2026-12-01', businesses: biz('b1') },
        { id: 'p2', business_id: 'b2', instagram_handle: null, approved_at: '2026-12-02', businesses: biz('b2') },
        { id: 'p3', business_id: 'b3', instagram_handle: null, approved_at: '2026-12-03', businesses: biz('b3') },
      ],
      [
        { project_id: 'p1', asset: 'reel', storage_url: URL_OK },
        { project_id: 'p3', asset: 'still', storage_url: 'https://evil.example.com/x.jpg' },
      ],
      [],
    );
    expect(rows.map((r) => r.businessId)).toEqual(['b1']);
    expect(rows[0]).toMatchObject({ hasReel: true, hasStill: false, instagramHandle: 'one', instagramUrl: 'https://www.instagram.com/one/' });
  });

  it('uses the newest approved spotlight per business and the latest send', () => {
    const rows = buildOutreachRows(
      [
        { id: 'old', business_id: 'b1', instagram_handle: null, approved_at: '2026-11-01', businesses: biz('b1') },
        { id: 'new', business_id: 'b1', instagram_handle: null, approved_at: '2026-12-01', businesses: biz('b1') },
      ],
      [
        { project_id: 'old', asset: 'reel', storage_url: URL_OK },
        { project_id: 'new', asset: 'still', storage_url: URL_OK },
      ],
      [
        { business_id: 'b1', channel: 'email', sent_at: '2026-12-02T10:00:00Z' },
        { business_id: 'b1', channel: 'whatsapp', sent_at: '2026-12-03T10:00:00Z' },
      ],
    );
    expect(rows).toHaveLength(1);
    expect(rows[0].projectId).toBe('new');
    expect(rows[0].lastSent).toEqual({ channel: 'whatsapp', at: '2026-12-03T10:00:00Z' });
  });

  it('builds drafts from the contact details it has', () => {
    const [row] = buildOutreachRows(
      [{ id: 'p1', business_id: 'b1', instagram_handle: null, approved_at: '2026-12-01', businesses: biz('b1', { phone: '0803 111 2222', location: 'Ikeja, Lagos', email: 'a@b.co' }) }],
      [{ project_id: 'p1', asset: 'reel', storage_url: URL_OK }],
      [],
    );
    expect(row.whatsappHref).toMatch(/^https:\/\/wa\.me\/2348031112222/);
    expect(row.mailtoHref).toMatch(/^mailto:a@b\.co/);
    expect(row.instagramUrl).toBeNull();
  });

  it('skips spotlights with no business attached', () => {
    expect(
      buildOutreachRows(
        [{ id: 'p1', business_id: null, instagram_handle: null, approved_at: null, businesses: null }],
        [{ project_id: 'p1', asset: 'reel', storage_url: URL_OK }],
        [],
      ),
    ).toEqual([]);
  });
});
