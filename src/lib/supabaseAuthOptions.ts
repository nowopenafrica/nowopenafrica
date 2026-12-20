import { authLock } from './authLock';

/*
 * The auth settings for the one browser Supabase client (src/lib/supabase.ts).
 *
 * Kept in their own module, free of import.meta.env, so a test can build a
 * client with exactly the settings production uses and check how it behaves
 * at start-up (src/lib/authLock.test.ts).
 *
 * `lock` bounds how long this tab queues for the cross-tab auth lock. Without
 * it a valid session took ~75 s to load on production (2026-12-19) whenever
 * another tab of the site was holding the lock. See authLock.ts.
 */
export const supabaseAuthOptions = {
  persistSession: true,
  autoRefreshToken: true,
  lock: authLock,
};
