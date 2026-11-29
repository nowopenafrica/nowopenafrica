import { describe, it, expect } from 'vitest';
import { classifyProbe, overallStatus, httpStatusFor, type ProbeResult, type ServiceName } from './classify';

const all = (state: ProbeResult['state']): Record<ServiceName, ProbeResult> => ({
  database: { state, ms: 10 },
  auth: { state, ms: 10 },
  storage: { state, ms: 10 },
  functions: { state, ms: 10 },
});

describe('health classification', () => {
  it('reads probe statuses', () => {
    expect(classifyProbe(200)).toBe('up');
    expect(classifyProbe(404)).toBe('up');
    expect(classifyProbe(400)).toBe('up');
    expect(classifyProbe(402)).toBe('restricted');
    expect(classifyProbe(503)).toBe('down');
    expect(classifyProbe(null)).toBe('down');
  });

  it('names the 2026-11-28 outage for what it was', () => {
    expect(overallStatus(all('restricted'))).toBe('SUPABASE_RESTRICTED');
  });

  it('separates partial failures', () => {
    expect(overallStatus(all('up'))).toBe('HEALTHY');
    expect(overallStatus({ ...all('up'), database: { state: 'down', ms: null } })).toBe('DATABASE_UNAVAILABLE');
    expect(overallStatus({ ...all('up'), storage: { state: 'down', ms: null } })).toBe('STORAGE_UNAVAILABLE');
    expect(overallStatus({ ...all('up'), functions: { state: 'down', ms: null } })).toBe('DEGRADED');
  });

  it('answers 200 only when healthy', () => {
    expect(httpStatusFor('HEALTHY')).toBe(200);
    expect(httpStatusFor('DEGRADED')).toBe(503);
  });
});
