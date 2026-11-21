import { describe, expect, it, vi } from 'vitest';

vi.mock('../supabase', () => ({ supabase: {} }));

import { isConflict, spotlightPath, toRowPatch } from './store';

describe('toRowPatch', () => {
  it('maps every editable field to its column and drops the rest', () => {
    const row = toRowPatch({
      title: 'T', status: 'draft', facts: {}, copy: {}, media: [], design: { headlineFace: 'editorial', showClaimCta: true },
      quality: {}, businessId: 'b', instagramHandle: 'h', websiteUrl: 'w', approvedBy: 'u', approvedAt: 'now', approvalNote: 'n',
      ...({ version: 9, id: 'x' } as object),
    });
    expect(Object.keys(row).sort()).toEqual([
      'approval_note', 'approved_at', 'approved_by', 'business_id', 'copy', 'design', 'facts', 'instagram_handle',
      'media', 'quality', 'status', 'title', 'website_url',
    ]);
  });
  it('skips undefined values so a partial save does not null a column', () => {
    expect(toRowPatch({ title: 'x', businessId: undefined })).toEqual({ title: 'x' });
  });
});

describe('isConflict', () => {
  it('is a conflict when no row matched and nothing failed', () => {
    expect(isConflict({ version: null, error: null })).toBe(true);
    expect(isConflict({ version: 3, error: null })).toBe(false);
    expect(isConflict({ version: null, error: { message: 'x' } })).toBe(false);
  });
});

describe('spotlightPath', () => {
  it('keeps files under the project folder with a safe name', () => {
    expect(spotlightPath('p1', 'My Photo (1).JPG')).toMatch(/^spotlight\/p1\/[a-z0-9]+-my-photo-1-.jpg$/);
  });
});

describe('publicUrl with in-memory pictures', () => {
  it('passes data: and blob: addresses through untouched', async () => {
    const { publicUrl } = await import('./store');
    expect(publicUrl('data:image/jpeg;base64,AAAA')).toBe('data:image/jpeg;base64,AAAA');
    expect(publicUrl('blob:http://localhost/abc')).toBe('blob:http://localhost/abc');
  });
});
