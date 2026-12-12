import { describe, expect, it } from 'vitest';
import { OWNER_STATUS_LABEL, STATUS_LABEL, daysBetween, formatMoney, formatRange } from './quotes';

describe('promote quote helpers', () => {
  it('counts campaign days inclusively, across a month end', () => {
    expect(daysBetween('2027-01-01', '2027-01-01')).toBe(1);
    expect(daysBetween('2027-01-30', '2027-02-02')).toBe(4);
    expect(daysBetween('2027-03-27', '2027-03-29')).toBe(3); // a DST change elsewhere does not shift it
  });
  it('shows an unknown amount as a dash, never zero', () => {
    expect(formatMoney('NGN', null)).toBe('—');
    expect(formatMoney('NGN', undefined)).toBe('—');
    expect(formatMoney('NGN', 1065000)).toMatch(/1,065,000/);
  });
  it('writes a date range with the year once', () => {
    expect(formatRange('2027-02-03', '2027-03-02')).toMatch(/Feb.* to .*Mar.*2027/); expect(formatRange('2027-02-03', '2027-03-02').match(/2027/g)).toHaveLength(1);
  });
  it('labels every status for both sides', () => {
    const all = ['requested', 'confirmed', 'declined', 'quoted', 'accepted', 'paid', 'live', 'completed', 'cancelled', 'expired'] as const;
    for (const s of all) {
      expect(STATUS_LABEL[s]).toBeTruthy();
      expect(OWNER_STATUS_LABEL[s]).toBeTruthy();
    }
  });
});
