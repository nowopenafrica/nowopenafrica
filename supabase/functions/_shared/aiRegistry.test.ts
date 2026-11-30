import { describe, it, expect } from 'vitest';
import { pickDefaultModel, decideModel, clampSize, estimateCostUsd, type ModelRow } from './aiRegistry';

const row = (over: Partial<ModelRow>): ModelRow => ({
  id: 'fal:fal-ai/flux/schnell', provider_id: 'fal', endpoint: 'fal-ai/flux/schnell', label: 'FLUX schnell',
  modality: 'image', params: { sizes: 'free', min_side: 256, max_side: 1536 }, classification: 'PAID_HOSTED',
  access_tier: 'standard', price_unit: 'per_megapixel', price_usd: 0.003, daily_limit_per_user: 10,
  lifecycle: 'active', version: null, sort: 20, ...over,
}) as ModelRow;

describe('pickDefaultModel', () => {
  it('prefers an active free model over a paid one', () => {
    const rows = [row({}), row({ id: 'cf:x', access_tier: 'free', sort: 99 })];
    expect(pickDefaultModel(rows)?.id).toBe('cf:x');
  });
  it('never picks a model that is not active', () => {
    expect(pickDefaultModel([row({ lifecycle: 'testing' }), row({ id: 'b', lifecycle: 'approved' })])).toBeNull();
  });
});

describe('decideModel', () => {
  it('serves an active model by name', () => {
    expect(decideModel([row({})], 'fal:fal-ai/flux/schnell')).toMatchObject({ ok: true });
  });
  it('refuses a named model that is not active instead of swapping it', () => {
    const d = decideModel([row({ lifecycle: 'testing' }), row({ id: 'cf:x', access_tier: 'free' })], 'fal:fal-ai/flux/schnell');
    expect(d).toMatchObject({ ok: false, reason: 'model_unavailable' });
  });
  it('lets an admin test a model that is not active yet, but not a deprecated one', () => {
    expect(decideModel([row({ lifecycle: 'testing' })], 'fal:fal-ai/flux/schnell', { test: true, admin: true })).toMatchObject({ ok: true });
    expect(decideModel([row({ lifecycle: 'deprecated' })], 'fal:fal-ai/flux/schnell', { test: true, admin: true })).toMatchObject({ ok: false });
  });
  it('a test flag without admin grants nothing', () => {
    expect(decideModel([row({ lifecycle: 'testing' })], 'fal:fal-ai/flux/schnell', { test: true, admin: false })).toMatchObject({ ok: false });
  });
  it('says no_provider when nothing is active and no model was named', () => {
    expect(decideModel([row({ lifecycle: 'testing' })], undefined)).toMatchObject({ ok: false, reason: 'no_provider' });
  });
  it('refuses an image model for a video request', () => {
    expect(decideModel([row({})], 'fal:fal-ai/flux/schnell', { modality: 'video' })).toMatchObject({ ok: false });
  });
});

describe('clampSize / estimateCostUsd', () => {
  it('clamps to the model bounds on multiples of 8', () => {
    expect(clampSize(row({}), 4000, 100)).toEqual({ width: 1536, height: 256 });
    expect(clampSize(row({}), 1081, 1081)).toEqual({ width: 1080, height: 1080 });
  });
  it('bills partial megapixels as whole ones', () => {
    expect(estimateCostUsd(row({}), 512, 512)).toBe(0.003);
    expect(estimateCostUsd(row({}), 1536, 1024)).toBe(0.006);
  });
  it('records an unknown price as unknown, never zero', () => {
    expect(estimateCostUsd(row({ price_usd: null }), 512, 512)).toBeNull();
    expect(estimateCostUsd(row({ price_unit: 'neurons', price_usd: null }), 512, 512)).toBeNull();
  });
});
