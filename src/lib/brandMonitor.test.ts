import { describe, expect, it } from 'vitest';
import { alertsFor, isSummaryTime, shouldSend, type MonitorSnapshot } from './brandMonitor';

const now = new Date('2026-12-13T12:00:00Z');
const ch = (over: Partial<MonitorSnapshot['channels'][number]> = {}): MonitorSnapshot['channels'][number] => ({
  id: 'facebook', label: 'Facebook', active: true, reconnect: null, failuresLastHour: 0, coverageDays: 30, tokenExpiresAt: null, ...over,
});
const snap = (over: Partial<MonitorSnapshot> = {}): MonitorSnapshot => ({
  now, channels: [ch()], lastTickAt: '2026-12-13T11:55:00Z', stopped: false, reserveAlertDays: 14, ...over,
});
const keys = (s: MonitorSnapshot) => alertsFor(s).map((a) => `${a.severity}:${a.key}`);

describe('alertsFor', () => {
  it('is quiet when everything is healthy', () => {
    expect(alertsFor(snap())).toEqual([]);
  });
  it('raises an urgent reconnect alert', () => {
    expect(keys(snap({ channels: [ch({ reconnect: 'RECONNECT: token expired' })] }))).toEqual(['urgent:reconnect:facebook']);
  });
  it('raises an urgent alert at 3 failures in an hour, not at 2', () => {
    expect(keys(snap({ channels: [ch({ failuresLastHour: 3 })] }))).toEqual(['urgent:failures:facebook']);
    expect(keys(snap({ channels: [ch({ failuresLastHour: 2 })] }))).toEqual([]);
  });
  it('warns when coverage is under the reserve', () => {
    expect(keys(snap({ channels: [ch({ coverageDays: 13 })] }))).toEqual(['warn:coverage:facebook']);
    expect(keys(snap({ channels: [ch({ coverageDays: 14 })] }))).toEqual([]);
  });
  it('says nothing about coverage before the planner reports it', () => {
    expect(keys(snap({ channels: [ch({ coverageDays: null })] }))).toEqual([]);
  });
  it('warns 7 days before a token expires', () => {
    expect(keys(snap({ channels: [ch({ tokenExpiresAt: '2026-12-19T12:00:00Z' })] }))).toEqual(['warn:token:facebook']);
    expect(keys(snap({ channels: [ch({ tokenExpiresAt: '2026-12-25T12:00:00Z' })] }))).toEqual([]);
  });
  it('ignores paused channels', () => {
    expect(keys(snap({ channels: [ch({ active: false, reconnect: 'RECONNECT: x', failuresLastHour: 9, coverageDays: 0 })] }))).toEqual([]);
  });
  it('raises tick-late when the publisher has not run for 20 minutes', () => {
    expect(keys(snap({ lastTickAt: '2026-12-13T11:39:00Z' }))).toEqual(['urgent:tick-late']);
    expect(keys(snap({ lastTickAt: null }))).toEqual(['urgent:tick-late']);
  });
  it('does not raise tick-late while publishing is stopped on purpose', () => {
    expect(keys(snap({ lastTickAt: '2026-12-13T09:00:00Z', stopped: true }))).toEqual([]);
  });
});

describe('shouldSend', () => {
  it('sends a new alert', () => {
    expect(shouldSend('x', null, now)).toBe(true);
  });
  it('waits a day before repeating', () => {
    expect(shouldSend('x', '2026-12-12T13:00:00Z', now)).toBe(false);
    expect(shouldSend('x', '2026-12-12T11:00:00Z', now)).toBe(true);
  });
});

describe('isSummaryTime', () => {
  it('is not time before 07:00 Lagos', () => {
    expect(isSummaryTime(new Date('2026-12-13T05:59:00Z'), null)).toBe(false);
  });
  it('is time at 07:00 Lagos', () => {
    expect(isSummaryTime(new Date('2026-12-13T06:00:00Z'), null)).toBe(true);
  });
  it('sends once per Lagos day', () => {
    expect(isSummaryTime(new Date('2026-12-13T09:00:00Z'), '2026-12-13T06:05:00Z')).toBe(false);
    expect(isSummaryTime(new Date('2026-12-14T06:01:00Z'), '2026-12-13T06:05:00Z')).toBe(true);
  });
});
