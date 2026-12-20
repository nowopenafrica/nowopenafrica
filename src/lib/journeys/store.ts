// Saving the journey: device always, account too when signed in.
//
// Kept apart from state.ts so the pure logic there is testable without a
// Supabase client. Every function here swallows its errors: forgetting a
// journey step is far better than breaking an enquiry or a sign-in.

import { supabase } from '../supabase';
import type { Milestone } from './config';
import {
  JOURNEY_META_KEY, mergeJourney, parseJourney, readDeviceJourney, sameJourney,
  writeDeviceJourney, type JourneyState,
} from './state';

async function signedInMeta(): Promise<{ id: string; meta: Record<string, unknown> } | null> {
  try {
    // No session we can read means: treat as signed out. The device copy
    // still holds the journey, so nothing is lost.
    const { data, error } = await supabase.auth.getSession();
    if (error) return null;
    const user = data.session?.user;
    if (!user) return null;
    return { id: user.id, meta: (user.user_metadata ?? {}) as Record<string, unknown> };
  } catch {
    return null;
  }
}

async function pushToAccount(next: JourneyState, accountCopy: JourneyState): Promise<void> {
  if (sameJourney(next, accountCopy)) return;
  try {
    // On error the device copy still holds it; the next sync tries again.
    const { error } = await supabase.auth.updateUser({ data: { [JOURNEY_META_KEY]: next } });
    if (error) return;
  } catch {
    /* The device copy still holds it; the next sync will try again. */
  }
}

/** Apply a change, save it on this device, and on the account if signed in. */
export async function updateJourney(change: (s: JourneyState) => JourneyState): Promise<JourneyState> {
  const next = change(readDeviceJourney());
  writeDeviceJourney(next);
  const me = await signedInMeta();
  if (me) {
    const account = parseJourney(me.meta[JOURNEY_META_KEY]);
    const merged = mergeJourney(next, account);
    // The change just made must win over the account's older choice of intent.
    const final = { ...merged, intent: next.intent ?? merged.intent };
    if (!sameJourney(final, next)) writeDeviceJourney(final);
    await pushToAccount(final, account);
    return final;
  }
  return next;
}

/**
 * Record an action that succeeded. Call it AFTER the insert or the function
 * call has returned ok, never before and never on a page view.
 */
export function recordMilestone(m: Milestone): void {
  void updateJourney((s) => (s.milestones[m] ? s : { ...s, milestones: { ...s.milestones, [m]: new Date().toISOString() } }));
}

/** On sign-in: fold the device copy and the account copy together. */
export async function syncJourneyWithAccount(meta: Record<string, unknown> | undefined): Promise<JourneyState> {
  const device = readDeviceJourney();
  const account = parseJourney(meta?.[JOURNEY_META_KEY]);
  const merged = mergeJourney(device, account);
  if (!sameJourney(merged, device)) writeDeviceJourney(merged);
  await pushToAccount(merged, account);
  return merged;
}
