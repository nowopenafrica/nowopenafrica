// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { mkdtempSync, writeFileSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomBytes } from 'node:crypto';
import { encryptFile, decryptFile, runName, parseRunName, selectForDeletion } from '../../scripts/backup/lib.mjs';

describe('backup encryption', () => {
  it('round-trips and rejects a tampered file', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'nob-test-'));
    try {
      const key = randomBytes(32);
      const plain = join(dir, 'a.sql');
      const text = 'COPY public.businesses (id) FROM stdin;\n1\n\\.\n'.repeat(500);
      writeFileSync(plain, text);
      await encryptFile(plain, join(dir, 'a.enc'), key);
      expect(readFileSync(join(dir, 'a.enc')).includes(Buffer.from('COPY public'))).toBe(false);
      await decryptFile(join(dir, 'a.enc'), join(dir, 'b.sql'), key);
      expect(readFileSync(join(dir, 'b.sql'), 'utf8')).toBe(text);

      const bytes = readFileSync(join(dir, 'a.enc'));
      bytes[40] ^= 0xff;
      writeFileSync(join(dir, 'bad.enc'), bytes);
      await expect(decryptFile(join(dir, 'bad.enc'), join(dir, 'c.sql'), key)).rejects.toThrow();
      await expect(decryptFile(join(dir, 'a.enc'), join(dir, 'd.sql'), randomBytes(32))).rejects.toThrow();
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe('backup retention', () => {
  it('names runs sortably and parses them back', () => {
    const name = runName(new Date('2026-11-29T06:40:12Z'));
    expect(name).toBe('2026-11-29T0640Z');
    expect(parseRunName(name)?.toISOString()).toBe('2026-11-29T06:40:00.000Z');
    expect(parseRunName('last-run.json')).toBeNull();
  });

  it('keeps 14 daily, 8 weekly, 12 monthly and never touches other files', () => {
    const names: string[] = ['last-run.json', 'notes'];
    const start = Date.UTC(2025, 0, 1);
    for (let d = 0; d < 700; d += 1) names.push(runName(new Date(start + d * 86_400_000)));
    const doomed = new Set(selectForDeletion(names));
    const kept = names.filter((n) => parseRunName(n) && !doomed.has(n));
    expect(doomed.has('last-run.json')).toBe(false);
    expect(doomed.has('notes')).toBe(false);
    expect(kept.length).toBeLessThanOrEqual(14 + 8 + 12);
    expect(kept.length).toBeGreaterThanOrEqual(20);
    expect(kept).toContain(names[names.length - 1]);
  });
});

describe('supabase CLI output', () => {
  it('finds the rows whether the CLI prints one pretty object or several compact ones', async () => {
    const { queryRows } = await import('../../scripts/backup/cliJson.mjs');
    const pretty = 'Initialising login role...\n{\n  "boundary": "x",\n  "rows": [\n    { "payload": "[{\\"a\\":\\"}{\\"}]" }\n  ]\n}\n';
    const compact = '{"boundary":"x","warning":"untrusted { data"}{"rows":[{"payload":"[]"}]}{"done":true}';
    expect(queryRows(pretty)).toEqual([{ payload: '[{"a":"}{"}]' }]);
    expect(queryRows(compact)).toEqual([{ payload: '[]' }]);
    expect(() => queryRows('{"_tag":"Error","error":{"code":"X"}}')).toThrow('supabase db query failed');
  });
});
