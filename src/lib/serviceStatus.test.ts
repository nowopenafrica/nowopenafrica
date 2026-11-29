import { describe, it, expect, beforeEach, vi, afterEach } from 'vitest';
import {
  classifyBackendResponse,
  recordBackendSignal,
  getServiceStatus,
  observingFetch,
  isTrackedBackendUrl,
  resetServiceStatusForTests,
  OUTAGE_WINDOW_MS,
} from './serviceStatus';

const REST = 'https://wvayqqfqqocwjripugnb.supabase.co/rest/v1/businesses?select=id';

describe('serviceStatus', () => {
  beforeEach(() => resetServiceStatusForTests());
  afterEach(() => vi.unstubAllGlobals());

  it('classifies responses', () => {
    expect(classifyBackendResponse(402)).toBe('restricted');
    expect(classifyBackendResponse(503)).toBe('gateway');
    expect(classifyBackendResponse(522)).toBe('gateway');
    expect(classifyBackendResponse(500)).toBe('ignore');
    expect(classifyBackendResponse(200)).toBe('ok');
    expect(classifyBackendResponse(404)).toBe('ok');
  });

  it('tracks REST and Auth only', () => {
    expect(isTrackedBackendUrl(REST)).toBe(true);
    expect(isTrackedBackendUrl('https://x.supabase.co/auth/v1/token')).toBe(true);
    expect(isTrackedBackendUrl('https://x.supabase.co/functions/v1/thing')).toBe(false);
  });

  it('enters limited mode on one 402', () => {
    recordBackendSignal('restricted');
    expect(getServiceStatus()).toMatchObject({ mode: 'limited', reason: 'restricted' });
  });

  it('needs two gateway failures inside the window', () => {
    recordBackendSignal('gateway', 1000);
    expect(getServiceStatus().mode).toBe('normal');
    recordBackendSignal('gateway', 1000 + OUTAGE_WINDOW_MS + 1);
    expect(getServiceStatus().mode).toBe('normal');
    recordBackendSignal('gateway', 1000 + OUTAGE_WINDOW_MS + 500);
    expect(getServiceStatus()).toMatchObject({ mode: 'limited', reason: 'unreachable' });
  });

  it('ignores network errors while the browser is offline', () => {
    vi.stubGlobal('navigator', { onLine: false });
    recordBackendSignal('network', 1);
    recordBackendSignal('network', 2);
    expect(getServiceStatus().mode).toBe('normal');
  });

  it('recovers on the next good answer', () => {
    recordBackendSignal('restricted');
    recordBackendSignal('ok');
    expect(getServiceStatus().mode).toBe('normal');
  });

  it('observes fetch without changing the response', async () => {
    const response = new Response('{"message":"restricted"}', { status: 402 });
    const wrapped = observingFetch(async () => response);
    expect(await wrapped(REST)).toBe(response);
    expect(getServiceStatus().mode).toBe('limited');
  });

  it('rethrows network errors', async () => {
    const wrapped = observingFetch(async () => { throw new TypeError('Failed to fetch'); });
    await expect(wrapped(REST)).rejects.toThrow('Failed to fetch');
  });
});
