// Extends Vitest's `expect` with jest-dom matchers (toBeInTheDocument, etc.)
// for every test file.
import '@testing-library/jest-dom/vitest';

// Node 25+ ships its own Web Storage: `globalThis.localStorage` is a getter that
// returns undefined unless Node was started with --localstorage-file (it only
// prints an ExperimentalWarning). Vitest's jsdom environment copies the DOM
// window's globals but leaves keys that already exist on globalThis alone, so
// jsdom's real localStorage/sessionStorage never arrived and 278 tests failed
// on `window.localStorage.clear()` (Node v26.13.1, 2026-11-29).
//
// Put jsdom's own storage back. It is the real thing — same Storage prototype
// the tests spy on, same origin, same `storage` events — not a hand-written
// mock that could disagree with a browser. A no-op on Node versions without
// the clash, and under the node environment (no jsdom).
const dom = (globalThis as { jsdom?: { window: Window } }).jsdom;
for (const key of ['localStorage', 'sessionStorage'] as const) {
  const fromDom = dom?.window[key];
  if (fromDom && (globalThis as unknown as Window)[key] !== fromDom) {
    Object.defineProperty(globalThis, key, { value: fromDom, configurable: true, writable: true });
  }
}

// jsdom never shipped createObjectURL/revokeObjectURL, but the review stages
// (photo AND reel) turn their blobs into object URLs before they hit the DOM.
// A dummy blob: URL is enough for the testbed — nothing fetches it.
if (typeof URL.createObjectURL !== 'function') {
  URL.createObjectURL = () => `blob:mock-${Math.random().toString(36).slice(2)}`;
  URL.revokeObjectURL = () => {};
}
