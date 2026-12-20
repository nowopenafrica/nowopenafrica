import { describe, expect, it } from 'vitest';
import { blankDocument } from './designDocument';
import {
  clearRecovery, MAX_AGE_MS, readRecovery, recoveryKey, shouldOffer, writeRecovery, type StorageLike,
} from './recovery';

/* Our own map, never the global: Node 26 ships a localStorage that is not jsdom's. */
const memory = (): StorageLike & { map: Map<string, string> } => {
  const map = new Map<string, string>();
  return { map, getItem: (k) => map.get(k) ?? null, setItem: (k, v) => void map.set(k, v), removeItem: (k) => void map.delete(k) };
};

const doc = () => blankDocument(1080, 1080);

describe('recovery', () => {
  it('keys a saved project and a new design apart', () => {
    expect(recoveryKey('abc', 'template-x')).toContain('project:abc');
    expect(recoveryKey(null, 'template-x')).toContain('new:template-x');
    expect(recoveryKey(null, null)).toContain('new:blank');
  });

  it('round-trips a document', () => {
    const s = memory();
    const d = doc();
    expect(writeRecovery('k', d, 3, 1000, s)).toBe('written');
    const back = readRecovery('k', 2000, s);
    expect(back?.baseVersion).toBe(3);
    expect(back?.doc.pages.length).toBe(d.pages.length);
  });

  it('throws away a copy older than a week', () => {
    const s = memory();
    writeRecovery('k', doc(), null, 0, s);
    expect(readRecovery('k', MAX_AGE_MS + 1, s)).toBeNull();
    expect(s.map.size).toBe(0);
  });

  it('throws away a copy that is not a valid document', () => {
    const s = memory();
    s.setItem('k', JSON.stringify({ savedAt: 1, doc: { nope: true } }));
    expect(readRecovery('k', 2, s)).toBeNull();
    s.setItem('k', '{not json');
    expect(readRecovery('k', 2, s)).toBeNull();
  });

  it('never throws when storage is unavailable or full', () => {
    const broken: StorageLike = {
      getItem: () => { throw new Error('denied'); },
      setItem: () => { throw new Error('quota'); },
      removeItem: () => { throw new Error('denied'); },
    };
    expect(writeRecovery('k', doc(), null, 1, broken)).toBe('unavailable');
    expect(readRecovery('k', 1, broken)).toBeNull();
    expect(() => clearRecovery('k', broken)).not.toThrow();
    expect(writeRecovery('k', doc(), null, 1, null)).toBe('unavailable');
  });

  it('offers only a copy that is newer and different', () => {
    const loaded = doc();
    const changed = { ...loaded, title: 'Edited after the save' };
    expect(shouldOffer(null, loaded, null)).toBe(false);
    expect(shouldOffer({ savedAt: 10, baseVersion: 1, doc: loaded }, loaded, null)).toBe(false);
    expect(shouldOffer({ savedAt: 10, baseVersion: 1, doc: changed }, loaded, 20)).toBe(false);
    expect(shouldOffer({ savedAt: 30, baseVersion: 1, doc: changed }, loaded, 20)).toBe(true);
    expect(shouldOffer({ savedAt: 30, baseVersion: null, doc: changed }, loaded, null)).toBe(true);
  });
});
