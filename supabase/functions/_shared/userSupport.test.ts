import { describe, it, expect } from 'vitest';
import { buildDetailsPatch, makeTempPassword, supportRefusal } from './userSupport';

const current = { name: 'Ada Obi', email: 'ada@example.com', phone: '+2348012345678' };

describe('buildDetailsPatch', () => {
  it('returns only the fields that changed', () => {
    expect(buildDetailsPatch({ name: 'Ada Obi', email: 'ADA@example.com ', phone: '+234 801 234 5678' }, current)).toEqual({});
    expect(buildDetailsPatch({ name: 'Ada N. Obi' }, current)).toEqual({ name: 'Ada N. Obi' });
    expect(buildDetailsPatch({ email: 'new@example.com' }, current)).toEqual({ email: 'new@example.com' });
  });

  it('clears a name but never clears email or phone', () => {
    expect(buildDetailsPatch({ name: '  ', email: '', phone: '' }, current)).toEqual({ name: null });
  });

  it('refuses a bad email', () => {
    expect(() => buildDetailsPatch({ email: 'not-an-email' }, current)).toThrow(/email/);
  });

  it('refuses a local number instead of guessing the country code', () => {
    expect(() => buildDetailsPatch({ phone: '08012345678' }, current)).toThrow(/country code/);
    expect(buildDetailsPatch({ phone: '+254 712 345678' }, current)).toEqual({ phone: '+254712345678' });
  });
});

describe('makeTempPassword', () => {
  it('is 14 characters, has a digit, and avoids look-alikes', () => {
    const rnd = (n: number) => crypto.getRandomValues(new Uint8Array(n));
    for (let i = 0; i < 200; i++) {
      const p = makeTempPassword(rnd);
      expect(p).toHaveLength(14);
      expect(p).toMatch(/[2-9]/);
      expect(p).not.toMatch(/[0O1lI]/);
    }
  });
});

describe('supportRefusal', () => {
  it('refuses self and other admins, allows everyone else', () => {
    expect(supportRefusal('a', { id: 'a', role: 'admin' })).toMatch(/Security page/);
    expect(supportRefusal('a', { id: 'b', role: 'admin' })).toMatch(/Admin accounts/);
    expect(supportRefusal('a', { id: 'b', role: 'editor' })).toBeNull();
    expect(supportRefusal('a', { id: 'b', role: 'business' })).toBeNull();
  });
});
