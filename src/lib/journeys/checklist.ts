// The dashboard checklist: which steps of someone's journey are proven done.
//
// Pure. The component gathers Facts from rows the person can read under RLS
// and Milestones from their saved journey; this decides what to show. A step
// with no proof is left out of the checklist entirely (it stays on the Help
// page as guidance), so the percentage only ever counts things we can verify.

import type { Fact, Journey, JourneyRole, JourneyStep, Milestone } from './config';
import { JOURNEYS, journeyById } from './config';
import type { JourneyState } from './state';

export interface ChecklistTask {
  label: string;
  to: string;
  done: boolean;
}

export interface Checklist {
  title: string;
  tasks: ChecklistTask[];
  percent: number;
  /** The first task not done, if any. */
  next: ChecklistTask | null;
}

export type Facts = Partial<Record<Fact, boolean>>;

export function stepDone(step: JourneyStep, facts: Facts, milestones: JourneyState['milestones']): boolean | null {
  if (!step.proof) return null;
  if ('fact' in step.proof) return facts[step.proof.fact] === true;
  return Boolean(milestones[step.proof.milestone as Milestone]);
}

/**
 * Which journey a signed-in person's checklist follows.
 *
 * What they have actually done outranks what they said: someone who owns a
 * business gets the owner list even if they picked "Just exploring". Then the
 * intent they chose, then the account kind they registered as.
 */
export function roleFor(state: Pick<JourneyState, 'intent'>, facts: Facts, signupRole?: string | null): JourneyRole {
  if (facts.owns_business) return 'owner';
  if (facts.has_media_service) return 'creative_pro';
  const chosen = journeyById(state.intent);
  if (chosen) return chosen.role;
  if (signupRole === 'business') return 'owner';
  if (signupRole === 'media_service') return 'creative_pro';
  return 'customer';
}

const TITLES: Record<JourneyRole, string> = {
  customer: 'Your NowOpen journey',
  owner: 'Get your business ready',
  advertiser: 'Your advertising journey',
  creative_client: 'Your creative request',
  creative_pro: 'Set up as a creative professional',
};

export function journeyForRole(role: JourneyRole, intent: string | null): Journey {
  const chosen = journeyById(intent);
  if (chosen && chosen.role === role) return chosen;
  return JOURNEYS.find((j) => j.role === role) ?? JOURNEYS[0];
}

export function buildChecklist(
  state: Pick<JourneyState, 'intent' | 'milestones'>,
  facts: Facts,
  signupRole?: string | null,
): Checklist {
  const role = roleFor(state, facts, signupRole);
  const journey = journeyForRole(role, state.intent);
  const tasks: ChecklistTask[] = [];
  for (const step of journey.steps) {
    const done = stepDone(step, facts, state.milestones);
    if (done === null) continue;
    tasks.push({ label: step.label, to: step.to, done });
  }
  const doneCount = tasks.filter((t) => t.done).length;
  return {
    title: TITLES[role],
    tasks,
    // Floored, like profileCompleteness: 99% must not read as finished.
    percent: tasks.length === 0 ? 100 : Math.floor((doneCount / tasks.length) * 100),
    next: tasks.find((t) => !t.done) ?? null,
  };
}

/** The next step of a chosen journey for the "continue" strip, proof or not. */
export function nextJourneyStep(
  journey: Journey,
  facts: Facts,
  milestones: JourneyState['milestones'],
): { step: JourneyStep; index: number } | null {
  // A guidance step has no proof, so it can never be "done". Resume after the
  // furthest step that IS proven, otherwise someone who already sent an
  // enquiry would be told, forever, to start by searching.
  let lastDone = -1;
  journey.steps.forEach((s, i) => { if (stepDone(s, facts, milestones) === true) lastDone = i; });
  for (let i = lastDone + 1; i < journey.steps.length; i += 1) {
    if (stepDone(journey.steps[i], facts, milestones) !== true) return { step: journey.steps[i], index: i };
  }
  return null;
}
