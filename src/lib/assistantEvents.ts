// Open the chat assistant from anywhere (the Help page, for one) without
// importing it. ChatBot listens for this event once DeferredOverlays loads it,
// which happens on the first tap, so it is always there by the time a button
// that sends this can be pressed.

export const OPEN_ASSISTANT_EVENT = 'nowopen:open-assistant';

export function openAssistant(): void {
  try { window.dispatchEvent(new CustomEvent(OPEN_ASSISTANT_EVENT)); } catch { /* no window */ }
}
