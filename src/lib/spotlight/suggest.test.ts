import { describe, expect, it, vi } from 'vitest';

vi.mock('../supabase', () => ({ supabase: { rpc: vi.fn(async () => ({ data: [{ id: '1', name: 'Meatclub', matched: 'name' }], error: null })) } }));

describe('business suggestions', () => {
  it('says what a suggestion matched on', async () => {
    const { matchLabel } = await import('./suggest');
    expect(matchLabel({ matched: 'phone', matched_text: '+2348182144952' })).toBe('Phone +2348182144952');
    expect(matchLabel({ matched: 'rc', matched_text: 'RC123456' })).toBe('RC RC123456');
    expect(matchLabel({ matched: 'name', matched_text: 'Meatclub' })).toBe('');
  });

  it('tells numbers from names', async () => {
    const { looksLikeNumber } = await import('./suggest');
    expect(looksLikeNumber('0803 702 3785')).toBe(true);
    expect(looksLikeNumber('+234-803-702-3785')).toBe(true);
    expect(looksLikeNumber('RC 123456')).toBe(true);
    expect(looksLikeNumber('Meat Club')).toBe(false);
    expect(looksLikeNumber('7up')).toBe(false);
  });

  it('asks for nothing under two characters, and passes the query through', async () => {
    const { suggestBusinesses } = await import('./suggest');
    const { supabase } = await import('../supabase');
    expect((await suggestBusinesses('m')).rows).toEqual([]);
    const r = await suggestBusinesses('  meat ');
    expect(r.rows[0].name).toBe('Meatclub');
    expect(supabase.rpc).toHaveBeenCalledWith('search_business_suggestions', { p_q: 'meat', p_limit: 8 });
  });
});
