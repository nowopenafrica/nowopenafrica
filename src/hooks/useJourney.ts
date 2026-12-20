import { useCallback, useEffect, useState } from 'react';

import { supabase } from '../lib/supabase';
import {
  JOURNEY_CHANGED_EVENT, JOURNEY_STORAGE_KEY, readDeviceJourney, type JourneyState,
} from '../lib/journeys/state';
import { syncJourneyWithAccount, updateJourney } from '../lib/journeys/store';

/**
 * The visitor's journey, live: re-reads when any component changes it, when
 * another tab does, and folds in the account copy when someone signs in.
 */
export function useJourney(): {
  journey: JourneyState;
  update: (change: (s: JourneyState) => JourneyState) => void;
} {
  const [journey, setJourney] = useState<JourneyState>(readDeviceJourney);

  useEffect(() => {
    const reread = () => setJourney(readDeviceJourney());
    const onStorage = (e: StorageEvent) => { if (e.key === JOURNEY_STORAGE_KEY) reread(); };
    window.addEventListener(JOURNEY_CHANGED_EVENT, reread);
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener(JOURNEY_CHANGED_EVENT, reread);
      window.removeEventListener('storage', onStorage);
    };
  }, []);

  // First sight of this device, stamped once.
  useEffect(() => {
    if (!readDeviceJourney().firstSeenAt) {
      void updateJourney((s) => (s.firstSeenAt ? s : { ...s, firstSeenAt: new Date().toISOString() }));
    }
  }, []);

  // Fold in the account copy on sign-in. Read from the auth client itself,
  // not AuthContext, so this hook works on any page and in any test harness.
  useEffect(() => {
    let lastUser: string | null = null;
    const { data } = supabase.auth.onAuthStateChange((_event, session) => {
      const user = session?.user ?? null;
      if (!user || user.id === lastUser) { lastUser = user?.id ?? null; return; }
      lastUser = user.id;
      // Deferred: calling supabase.auth inside this callback can deadlock the
      // client's auth lock (a documented supabase-js trap).
      const meta = user.user_metadata as Record<string, unknown> | undefined;
      setTimeout(() => { void syncJourneyWithAccount(meta); }, 0);
    });
    return () => { data?.subscription?.unsubscribe(); };
  }, []);

  const update = useCallback((change: (s: JourneyState) => JourneyState) => {
    void updateJourney(change);
  }, []);

  return { journey, update };
}
