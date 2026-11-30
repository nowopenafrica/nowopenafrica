import { describe, it, expect } from 'vitest';
import { toStudioModels, noteForModel, generateMessage } from './studioModels';

describe('toStudioModels', () => {
  it('keeps images only, free first, then by sort', () => {
    const list = toStudioModels([
      { id: 'fal:b', label: 'B', developer: null, modality: 'image', access_tier: 'standard', daily_limit_per_user: 10, classification: 'PAID_HOSTED', sort: 1 },
      { id: 'cf:a', label: 'A', developer: null, modality: 'image', access_tier: 'free', daily_limit_per_user: 20, classification: 'FREE_HOSTED', sort: 50 },
      { id: 'fal:v', label: 'V', developer: null, modality: 'video', access_tier: 'standard', daily_limit_per_user: 2, classification: 'PAID_HOSTED', sort: 0 },
    ]);
    expect(list.map((m) => m.id)).toEqual(['cf:a', 'fal:b']);
  });
});

describe('copy', () => {
  it('calls only a provider allowance free', () => {
    expect(noteForModel({ developer: null, access_tier: 'free', daily_limit_per_user: 20 })).toMatch(/free daily allowance/);
    expect(noteForModel({ developer: null, access_tier: 'standard', daily_limit_per_user: 10 })).not.toMatch(/free/i);
  });
  it('explains the new refusals', () => {
    expect(generateMessage('daily_limit', null, false)).toMatch(/allowance/);
    expect(generateMessage('no_provider', null, false)).toMatch(/switched on/);
    expect(generateMessage('out_of_credit', null, false)).toMatch(/out of credit/);
  });
});
