// Reporting homepage slide views and clicks (NIDE Phase 8).
//
// The slider calls recordSlideView when a slide has been on screen for 1.5s
// with the tab visible, and recordSlideClick when its button is pressed. Events
// are queued and sent in small batches to homepage_record_stats(), which does
// the counting: once per visitor per slide per day, clicks only after a view,
// crawlers and staff ignored. Sending never throws and never blocks the page;
// a lost batch is a missed count, not an error a visitor should see.
//
// The browser token below only lets the database tell two people behind one
// address apart. It is random, carries nothing about the person, and the
// database hashes it with the address and the day instead of storing it.

import { supabase } from './supabase';

export const VIEW_AFTER_MS = 1500;
const FLUSH_AFTER_MS = 8000;
const MAX_BATCH = 20;
const TOKEN_KEY = 'nowopen.hp.visitor';

type Kind = 'view' | 'click';
interface StatEvent { id: string; kind: Kind }

let queue: StatEvent[] = [];
const sentThisPage = new Set<string>();
let timer: ReturnType<typeof setTimeout> | null = null;
let listening = false;
let token: string | null = null;

function visitorToken(): string {
  if (token) return token;
  const fresh = () => (typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`);
  try {
    const stored = window.localStorage.getItem(TOKEN_KEY);
    if (stored && /^[\w-]{8,64}$/.test(stored)) { token = stored; return token; }
    token = fresh();
    window.localStorage.setItem(TOKEN_KEY, token);
  } catch {
    token = fresh(); // storage blocked: a per-page token still counts this visit once
  }
  return token;
}

export async function flushSlideStats(): Promise<void> {
  if (timer) { clearTimeout(timer); timer = null; }
  while (queue.length > 0) {
    const batch = queue.slice(0, MAX_BATCH);
    queue = queue.slice(MAX_BATCH);
    try {
      await supabase.rpc('homepage_record_stats', { p_events: batch, p_visitor: visitorToken() });
    } catch {
      /* a missed count is not the visitor's problem */
    }
  }
}

function listen() {
  if (listening || typeof document === 'undefined') return;
  listening = true;
  // Send what is queued when the visitor leaves or switches away.
  document.addEventListener('visibilitychange', () => { if (document.hidden) void flushSlideStats(); });
  window.addEventListener('pagehide', () => { void flushSlideStats(); });
}

function enqueue(e: StatEvent, now: boolean) {
  const key = `${e.kind}:${e.id}`;
  if (sentThisPage.has(key)) return; // the database de-duplicates too; this saves the request
  sentThisPage.add(key);
  queue.push(e);
  listen();
  if (now || queue.length >= MAX_BATCH) { void flushSlideStats(); return; }
  if (!timer) timer = setTimeout(() => { void flushSlideStats(); }, FLUSH_AFTER_MS);
}

export function recordSlideView(id: string) { enqueue({ id, kind: 'view' }, false); }

/** A click goes out at once, with any view still queued ahead of it (the database needs the view first). */
export function recordSlideClick(id: string) {
  enqueue({ id, kind: 'view' }, false);
  enqueue({ id, kind: 'click' }, true);
}

/** Tests only. */
export function resetSlideStatsForTest() {
  queue = []; sentThisPage.clear(); token = null;
  if (timer) { clearTimeout(timer); timer = null; }
}
