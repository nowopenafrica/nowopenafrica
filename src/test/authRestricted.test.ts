import { describe, it, expect, vi } from 'vitest';
import { authErrorText } from '../lib/authErrors';

// Supabase's exact text, as shown to visitors in the sign-in pop-up on 2026-11-29.
const SUPABASE_RESTRICTED =
  'Service for this project is restricted due to the following violations: exceed_cached_egress_quota. The project owner must upgrade their plan or remove spend caps to restore service.';

describe('a restricted Supabase project, at sign-in', () => {
  it('never shows the billing text to a visitor', () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const shown = authErrorText({ message: SUPABASE_RESTRICTED });
    expect(shown).toBe('Signing in is unavailable right now while we restore full service. Please try again later.');
    expect(shown).not.toMatch(/egress|plan|spend|owner/i);
  });

  it('maps a bare 402 the same way', () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    expect(authErrorText({ status: 402, message: 'Payment Required' })).toMatch(/restore full service/);
  });
});

describe('the sign-in pop-up', () => {
  it('routes the restriction text to the visitor-facing sentence', async () => {
    const { readFileSync } = await import('node:fs');
    const src = readFileSync('src/components/auth/AuthModal.tsx', 'utf8');
    expect(src).toMatch(/service for this project is restricted/);
    expect(src).toMatch(/authErrorText\(\{ message \}, 'auth-modal'\)/);
    expect(src).toMatch(/<LimitedModeNotice/);
  });
});
