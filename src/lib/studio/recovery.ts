import type { DesignDocument } from './designDocument';
import { readDocument } from './designDocument';

/**
 * Crash recovery: a copy of the design in THIS browser, so a refresh, a
 * crashed tab or a dead battery does not cost the work.
 *
 * ── WHY LOCAL, AND NOT AUTOSAVE ──────────────────────────────────────────
 *
 * Autosave deliberately never creates a project row (see autosave.ts):
 * otherwise every template anybody clicked about in becomes a saved design
 * nobody wanted. That left a new, never-saved design with no safety net at
 * all. This is that net, and it never touches the database.
 *
 * ── RULES ────────────────────────────────────────────────────────────────
 *
 * - One slot per project id, and one for "new design from <source>", so two
 *   tabs on two designs do not overwrite each other's copy.
 * - OFFERED, never applied silently: the saved version may be newer (saved
 *   from another device), and only the person knows which they want.
 * - Offered only when it differs from what loaded and is newer than the last
 *   save; otherwise it is stale and is thrown away.
 * - Cleared after a successful save.
 * - Every storage call is guarded: private mode, a full quota or a disabled
 *   store must never break editing.
 */

const PREFIX = 'nowopen.studio.recovery.v1:';
/** Older than this, a copy is clutter, not rescue. */
export const MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;
/** A copy bigger than this would crowd out the rest of the site's storage. */
export const MAX_BYTES = 1_500_000;

export interface RecoveryCopy {
  savedAt: number;
  /** The project's version when the copy was taken; null for a new design. */
  baseVersion: number | null;
  doc: DesignDocument;
}

export interface StorageLike {
  getItem(k: string): string | null;
  setItem(k: string, v: string): void;
  removeItem(k: string): void;
}

/** The slot key: a project id, or the source a new design started from. */
export const recoveryKey = (projectId: string | null, source: string | null): string =>
  PREFIX + (projectId ? `project:${projectId}` : `new:${source || 'blank'}`);

const store = (): StorageLike | null => {
  try {
    return typeof window !== 'undefined' && window.localStorage ? window.localStorage : null;
  } catch {
    return null;
  }
};

export function writeRecovery(
  key: string, doc: DesignDocument, baseVersion: number | null, now = Date.now(), s: StorageLike | null = store(),
): 'written' | 'too-large' | 'unavailable' {
  if (!s) return 'unavailable';
  let json: string;
  try {
    json = JSON.stringify({ savedAt: now, baseVersion, doc } satisfies RecoveryCopy);
  } catch {
    return 'unavailable';
  }
  if (json.length > MAX_BYTES) return 'too-large';
  try {
    s.setItem(key, json);
    return 'written';
  } catch {
    return 'unavailable';
  }
}

export function readRecovery(key: string, now = Date.now(), s: StorageLike | null = store()): RecoveryCopy | null {
  if (!s) return null;
  let raw: string | null = null;
  try {
    raw = s.getItem(key);
  } catch {
    return null;
  }
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<RecoveryCopy>;
    if (typeof parsed.savedAt !== 'number' || now - parsed.savedAt > MAX_AGE_MS) {
      clearRecovery(key, s);
      return null;
    }
    const read = readDocument(parsed.doc);
    if (!read.ok) {
      clearRecovery(key, s);
      return null;
    }
    return { savedAt: parsed.savedAt, baseVersion: parsed.baseVersion ?? null, doc: read.doc };
  } catch {
    clearRecovery(key, s);
    return null;
  }
}

export function clearRecovery(key: string, s: StorageLike | null = store()): void {
  try {
    s?.removeItem(key);
  } catch {
    /* nothing to do: a store that cannot delete cannot have stale copies either */
  }
}

/**
 * Should the copy be offered over what just loaded?
 *
 * `loadedUpdatedAt` is the project's last save time (null for a new design).
 * A copy that is identical, or older than the saved project, is stale.
 */
export function shouldOffer(copy: RecoveryCopy | null, loaded: DesignDocument, loadedUpdatedAt: number | null): boolean {
  if (!copy) return false;
  if (loadedUpdatedAt !== null && copy.savedAt <= loadedUpdatedAt) return false;
  return JSON.stringify(copy.doc) !== JSON.stringify(loaded);
}
