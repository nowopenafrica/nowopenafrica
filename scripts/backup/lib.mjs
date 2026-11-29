// Shared pieces of the NowOpen backup scripts. Pure Node, no dependencies.
//
// ENCRYPTION FORMAT ("NOBK1")
//
//   5 bytes  magic "NOBK1"
//  12 bytes  random IV
//   n bytes  AES-256-GCM ciphertext of gzip(plaintext)
//  16 bytes  GCM auth tag
//
// GCM, so a corrupted or tampered file fails to decrypt instead of restoring
// garbage. The key is 32 random bytes, hex, in a file that never sits beside
// the backups (default %USERPROFILE%\.nowopen-backup\backup.key). Without the
// key the backups are unreadable, so a copy of it belongs in the founder's
// password manager. Losing it loses every backup.

import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';
import { createGzip, createGunzip } from 'node:zlib';
import { createReadStream, createWriteStream, existsSync, mkdirSync, readFileSync, writeFileSync, openSync, readSync, closeSync, statSync } from 'node:fs';
import { pipeline } from 'node:stream/promises';
import { Transform } from 'node:stream';
import { homedir } from 'node:os';
import { join, dirname } from 'node:path';

export const MAGIC = Buffer.from('NOBK1');
const IV_BYTES = 12;
const TAG_BYTES = 16;

export const DEFAULT_KEY_FILE = join(homedir(), '.nowopen-backup', 'backup.key');

export function keyFilePath() {
  return process.env.NOWOPEN_BACKUP_KEY_FILE || DEFAULT_KEY_FILE;
}

/** Reads the key, or creates one when `create` is set and none exists. */
export function loadKey({ create = false } = {}) {
  const path = keyFilePath();
  if (!existsSync(path)) {
    if (!create) throw new Error(`backup key not found at ${path} (run with --init-key once to create it)`);
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, randomBytes(32).toString('hex') + '\n', { mode: 0o600 });
  }
  const hex = readFileSync(path, 'utf8').trim();
  if (!/^[0-9a-f]{64}$/i.test(hex)) throw new Error(`backup key at ${path} is not 64 hex characters`);
  return Buffer.from(hex, 'hex');
}

export function sha256File(path) {
  return new Promise((resolve, reject) => {
    const hash = createHash('sha256');
    createReadStream(path)
      .on('data', (chunk) => hash.update(chunk))
      .on('error', reject)
      .on('end', () => resolve(hash.digest('hex')));
  });
}

export async function encryptFile(src, dest, key) {
  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  const out = createWriteStream(dest);
  out.write(Buffer.concat([MAGIC, iv]));
  await pipeline(createReadStream(src), createGzip({ level: 9 }), cipher, out, { end: false });
  await new Promise((resolve, reject) => out.end(cipher.getAuthTag(), (err) => (err ? reject(err) : resolve())));
}

export async function decryptFile(src, dest, key) {
  const size = statSync(src).size;
  const head = MAGIC.length + IV_BYTES;
  if (size < head + TAG_BYTES) throw new Error(`${src} is too short to be a backup`);
  const fd = openSync(src, 'r');
  const header = Buffer.alloc(head);
  const tag = Buffer.alloc(TAG_BYTES);
  readSync(fd, header, 0, head, 0);
  readSync(fd, tag, 0, TAG_BYTES, size - TAG_BYTES);
  closeSync(fd);
  if (!header.subarray(0, MAGIC.length).equals(MAGIC)) throw new Error(`${src} is not a NOBK1 backup`);
  const decipher = createDecipheriv('aes-256-gcm', key, header.subarray(MAGIC.length));
  decipher.setAuthTag(tag);
  await pipeline(
    createReadStream(src, { start: head, end: size - TAG_BYTES - 1 }),
    decipher,
    createGunzip(),
    createWriteStream(dest),
  );
}

/** "2026-11-29T0630Z": sortable, filesystem-safe, UTC. */
export function runName(date = new Date()) {
  const iso = date.toISOString();
  return `${iso.slice(0, 10)}T${iso.slice(11, 13)}${iso.slice(14, 16)}Z`;
}

const RUN_PATTERN = /^(\d{4})-(\d{2})-(\d{2})T(\d{2})(\d{2})Z$/;

export function parseRunName(name) {
  const m = RUN_PATTERN.exec(name);
  if (!m) return null;
  return new Date(Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]));
}

/**
 * Which runs to keep: the newest per day for `daily` days, the newest per ISO
 * week for `weekly` weeks, the newest per month for `monthly` months. Names
 * that are not run names are never returned for deletion.
 */
export function selectForDeletion(names, { daily = 14, weekly = 8, monthly = 12 } = {}) {
  const runs = names
    .map((name) => ({ name, date: parseRunName(name) }))
    .filter((r) => r.date)
    .sort((a, b) => b.date - a.date);
  const keep = new Set();
  const take = (keyOf, limit) => {
    const seen = new Set();
    for (const run of runs) {
      const key = keyOf(run.date);
      if (seen.has(key)) continue;
      if (seen.size >= limit) break;
      seen.add(key);
      keep.add(run.name);
    }
  };
  take((d) => d.toISOString().slice(0, 10), daily);
  take((d) => {
    const monday = new Date(d);
    monday.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
    return monday.toISOString().slice(0, 10);
  }, weekly);
  take((d) => d.toISOString().slice(0, 7), monthly);
  return runs.filter((r) => !keep.has(r.name)).map((r) => r.name);
}

/** Counts bytes through a stream, for "how much egress did this cost". */
export function byteCounter() {
  let bytes = 0;
  const stream = new Transform({
    transform(chunk, _enc, cb) {
      bytes += chunk.length;
      cb(null, chunk);
    },
  });
  return { stream, bytes: () => bytes };
}
