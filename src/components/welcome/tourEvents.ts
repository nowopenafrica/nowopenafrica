// Window events, so any button anywhere can open the tour or the journey
// selector without importing (and so downloading) either component.

export const START_TOUR_EVENT = 'nowopen:start-tour';
export const OPEN_JOURNEYS_EVENT = 'nowopen:open-journeys';

export function startTour(): void {
  try { window.dispatchEvent(new CustomEvent(START_TOUR_EVENT)); } catch { /* no window */ }
}

export function openJourneySelector(): void {
  try { window.dispatchEvent(new CustomEvent(OPEN_JOURNEYS_EVENT)); } catch { /* no window */ }
}
