import { describe, expect, it } from 'vitest';
import {
  allowance, checkSource, falBody, failureForStatus, isPaused, PAUSE_MS, parseRequest, readFalResponse, readFreePerDay, resultPath,
} from './backgroundRemoval';

const USER = '11111111-2222-3333-4444-555555555555';

describe('parseRequest', () => {
  it('needs a source and a well-formed reference', () => {
    expect(parseRequest(null)).toHaveProperty('error');
    expect(parseRequest({ source: 'a.png' })).toHaveProperty('error');
    expect(parseRequest({ source: 'a.png', reference: 'short' })).toHaveProperty('error');
    expect(parseRequest({ source: 'a.png', reference: 'abc/def/../../x' })).toHaveProperty('error');
  });
  it('defaults the subject to general', () => {
    expect(parseRequest({ source: 'a.png', reference: 'ref-12345678' })).toEqual({ source: 'a.png', reference: 'ref-12345678', subject: 'general' });
    expect(parseRequest({ source: 'a.png', reference: 'ref-12345678', subject: 'portrait' })).toMatchObject({ subject: 'portrait' });
  });
});

describe('checkSource', () => {
  it('accepts the caller’s own upload', () => {
    expect(checkSource(`${USER}/studio/photo.JPG`, USER)).toEqual({ ok: true, kind: 'storage', path: `${USER}/studio/photo.JPG` });
  });
  it('refuses someone else’s folder, traversal and odd paths', () => {
    expect(checkSource(`99999999-0000-0000-0000-000000000000/studio/a.png`, USER).ok).toBe(false);
    expect(checkSource(`${USER}/../other/a.png`, USER).ok).toBe(false);
    expect(checkSource(`/${USER}/a.png`, USER).ok).toBe(false);
    expect(checkSource(`${USER}//a.png`, USER).ok).toBe(false);
    expect(checkSource(`${USER}/studio/a.svg`, USER).ok).toBe(false);
  });
  it('accepts Pexels over https and nothing else from the web', () => {
    expect(checkSource('https://images.pexels.com/photos/1/a.jpeg?w=800', USER)).toMatchObject({ ok: true, kind: 'remote' });
    expect(checkSource('http://images.pexels.com/photos/1/a.jpeg', USER).ok).toBe(false);
    expect(checkSource('https://evil.example/a.png', USER).ok).toBe(false);
    expect(checkSource('https://images.pexels.com.evil.example/a.png', USER).ok).toBe(false);
  });
});

describe('fal request and response', () => {
  it('asks for a refined PNG with the right model', () => {
    expect(falBody('https://x/a.png', 'portrait')).toEqual({
      image_url: 'https://x/a.png', model: 'Portrait', operating_resolution: '1024x1024', output_format: 'png', refine_foreground: true,
    });
  });
  it('reads the documented response and refuses anything else', () => {
    expect(readFalResponse({ image: { url: 'https://v3.fal.media/a.png', width: 800, height: 600, content_type: 'image/png' } }))
      .toEqual({ url: 'https://v3.fal.media/a.png', width: 800, height: 600 });
    expect(readFalResponse({ image: { url: 'http://insecure/a.png' } })).toBeNull();
    expect(readFalResponse({})).toBeNull();
    expect(readFalResponse(null)).toBeNull();
  });
});

describe('allowance and config', () => {
  it('counts down the free removals and never goes negative', () => {
    expect(allowance(0, 3)).toEqual({ free: true, freeLeft: 3 });
    expect(allowance(2, 3)).toEqual({ free: true, freeLeft: 1 });
    expect(allowance(3, 3)).toEqual({ free: false, freeLeft: 0 });
    expect(allowance(9, 3)).toEqual({ free: false, freeLeft: 0 });
  });
  it('reads the daily allowance from the environment safely', () => {
    expect(readFreePerDay(undefined)).toBe(3);
    expect(readFreePerDay('10')).toBe(10);
    expect(readFreePerDay('0')).toBe(0);
    expect(readFreePerDay('-1')).toBe(3);
    expect(readFreePerDay('lots')).toBe(3);
  });
  it('stores results in the caller’s own folder', () => {
    expect(resultPath(USER, 'ref-12345678')).toBe(`${USER}/studio/cutouts/ref-12345678.png`);
  });
  it('maps provider statuses to plain failures', () => {
    expect(failureForStatus(401)).toBe('provider_unavailable');
    expect(failureForStatus(403)).toBe('provider_unavailable');
    expect(failureForStatus(402)).toBe('provider_unavailable');
    expect(failureForStatus(429)).toBe('rate_limited');
    expect(failureForStatus(504)).toBe('timeout');
    expect(failureForStatus(500)).toBe('provider_error');
  });
});

describe('isPaused', () => {
  const at = (ms: number) => new Date(ms).toISOString();
  const now = Date.parse('2026-12-20T12:00:00Z');
  it('pauses right after the provider refuses, then lets one try through', () => {
    const refused = { status: 'failed', failure: 'provider_unavailable', created_at: at(now - 60_000) };
    expect(isPaused(refused, now)).toBe(true);
    expect(isPaused({ ...refused, created_at: at(now - PAUSE_MS - 1) }, now)).toBe(false);
  });
  it('is not paused by a success or by an ordinary failure', () => {
    expect(isPaused({ status: 'succeeded', failure: null, created_at: at(now) }, now)).toBe(false);
    expect(isPaused({ status: 'failed', failure: 'timeout', created_at: at(now) }, now)).toBe(false);
    expect(isPaused(null, now)).toBe(false);
  });
});
