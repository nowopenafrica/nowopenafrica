import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { EXPORT_FILES, atlasJson, seedSql, typesCsv } from './exportData';
import { TYPES } from './atlas';

const ROOT = join(__dirname, '..', '..', '..');
const read = (rel: string) => readFileSync(join(ROOT, rel), 'utf8').replace(/\r\n/g, '\n');

describe('Atlas exports', () => {
  it('committed export files match the master data (run scripts/atlas/export-atlas.ts)', () => {
    expect(read(EXPORT_FILES.json)).toBe(atlasJson());
    expect(read(EXPORT_FILES.csv)).toBe(typesCsv());
    expect(read(EXPORT_FILES.sql)).toBe(seedSql());
  });

  it('seed only inserts missing rows and is one transaction', () => {
    const sql = seedSql();
    const inserts = sql.split('\n').filter((l) => l.startsWith('INSERT'));
    expect(inserts.length).toBeGreaterThan(TYPES.length);
    for (const l of inserts) expect(l).toMatch(/ON CONFLICT .*DO NOTHING;$/);
    expect(sql).not.toMatch(/\b(UPDATE|DELETE|TRUNCATE|DROP)\b/);
    expect(sql.trim().startsWith('--')).toBe(true);
    expect(sql).toContain('BEGIN;');
    expect(sql.trim().endsWith('COMMIT;')).toBe(true);
  });

  it('csv has one row per type', () => {
    expect(typesCsv().trim().split('\n').length).toBe(TYPES.length + 1);
  });
});
