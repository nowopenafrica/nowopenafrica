/**
 * Pure rules for the WhatsApp Command Centre inbox. No I/O, so it is tested
 * directly (whatsappInbox.test.ts) and imported by the `whatsapp-inbox` edge
 * function.
 *
 * ── THE 24-HOUR RULE ─────────────────────────────────────────────────────
 *
 * Meta delivers a free-form (non-template) message only inside the customer
 * service window: 24 hours from the person's LAST message to us. Outside it
 * the Cloud API rejects free text, and a business-initiated message needs an
 * approved template. The inbox therefore refuses a free-text reply once the
 * window has closed, and says so, instead of letting Meta fail it later.
 */

export const SERVICE_WINDOW_MS = 24 * 60 * 60 * 1000;
/** Meta's limit for a text message body. */
export const MAX_TEXT_LENGTH = 4096;

export interface WindowState {
  open: boolean;
  /** When the window closes (or closed). Null when the person never wrote. */
  closesAt: string | null;
}

export function serviceWindow(lastInboundAt: string | null | undefined, now: Date = new Date()): WindowState {
  if (!lastInboundAt) return { open: false, closesAt: null };
  const t = Date.parse(lastInboundAt);
  if (Number.isNaN(t)) return { open: false, closesAt: null };
  const closes = t + SERVICE_WINDOW_MS;
  return { open: now.getTime() < closes, closesAt: new Date(closes).toISOString() };
}

export type ReplyCheck = { ok: true; body: string } | { ok: false; reason: string };

export function checkReplyBody(raw: unknown): ReplyCheck {
  if (typeof raw !== "string") return { ok: false, reason: "The reply is empty." };
  const body = raw.trim();
  if (!body) return { ok: false, reason: "The reply is empty." };
  if (body.length > MAX_TEXT_LENGTH) {
    return { ok: false, reason: `The reply is ${body.length} characters; WhatsApp allows ${MAX_TEXT_LENGTH}.` };
  }
  return { ok: true, body };
}

/** Idempotency keys come from the browser: one per click. Bounded and plain. */
export function checkIdempotencyKey(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  return /^[A-Za-z0-9_-]{8,80}$/.test(raw) ? raw : null;
}

/** WhatsApp ids are digits with the country code first and no plus sign. */
export function isWaId(raw: unknown): raw is string {
  return typeof raw === "string" && /^[1-9][0-9]{7,14}$/.test(raw);
}

// ── AI reply assistant ───────────────────────────────────────────────────

export interface KnowledgeFact { topic: string; answer: string }
export interface ThreadMessage { direction: "in" | "out"; body: string | null; type?: string | null; at: string }

export const INTENTS = [
  "add_business", "claim_business", "listing_update", "advertising", "creative_services",
  "account_support", "complaint", "greeting", "other",
] as const;
export type Intent = typeof INTENTS[number];

export function buildReplySystemPrompt(facts: KnowledgeFact[]): string {
  const list = facts.length
    ? facts.map((f, i) => `${i + 1}. ${f.topic}: ${f.answer}`).join("\n")
    : "(no facts have been approved yet)";
  return `You draft WhatsApp replies for NowOpen Africa's official support number. A staff member reads your draft, edits it, and decides whether to send it. You never send anything.

APPROVED FACTS. These are the only things you may state about NowOpen Africa:
${list}

Rules:
- Use only the approved facts. Never state a price, plan, feature, date, policy or business detail that is not in the list. Never invent a link.
- If the message needs something the facts do not cover, or it is a complaint, a payment or refund question, a legal or safety matter, or anything about someone's account or personal data, set needs_human to true and write a short, warm holding reply that says the team will follow up. Do not guess.
- Reply in the language the person wrote in. Plain, warm, practical. No emoji. No hype. Two to five short sentences.
- Do not greet with a name you were not given.

Answer with ONE JSON object and nothing else:
{"reply": string, "intent": one of ${INTENTS.map((i) => `"${i}"`).join(", ")}, "needs_human": boolean, "reason": string}
"reason" says in one sentence why needs_human is true or false.`;
}

export function buildReplyUserPrompt(messages: ThreadMessage[], displayName: string | null): string {
  const lines = messages.map((m) => {
    const who = m.direction === "in" ? "Customer" : "NowOpen";
    const text = m.body?.trim() ? m.body.trim() : `[${m.type ?? "message"} with no text]`;
    return `${who}: ${text.slice(0, 1500)}`;
  });
  return `${displayName ? `The customer's WhatsApp name is "${displayName}".\n` : ""}Conversation, oldest first:\n${lines.join("\n")}\n\nDraft the next NowOpen reply.`;
}

export interface Suggestion {
  reply: string;
  intent: Intent;
  needsHuman: boolean;
  reason: string;
}

/**
 * Strict parse. A model that answers prose instead of JSON gets its text used
 * as the draft, but is marked needs_human: we cannot tell what it decided.
 */
export function parseSuggestion(text: string): Suggestion | null {
  const trimmed = text.trim();
  if (!trimmed) return null;
  const start = trimmed.indexOf("{");
  const end = trimmed.lastIndexOf("}");
  if (start >= 0 && end > start) {
    try {
      const o = JSON.parse(trimmed.slice(start, end + 1)) as Record<string, unknown>;
      const reply = typeof o.reply === "string" ? o.reply.trim() : "";
      if (reply) {
        const intent = (INTENTS as readonly string[]).includes(o.intent as string) ? o.intent as Intent : "other";
        return {
          reply: reply.slice(0, MAX_TEXT_LENGTH),
          intent,
          // Anything but an explicit false is treated as "a person must decide".
          needsHuman: o.needs_human !== false,
          reason: typeof o.reason === "string" ? o.reason.slice(0, 300) : "",
        };
      }
    } catch { /* fall through to prose */ }
  }
  if (trimmed.startsWith("{")) return null;
  return {
    reply: trimmed.slice(0, MAX_TEXT_LENGTH),
    intent: "other",
    needsHuman: true,
    reason: "The model did not answer in the expected format, so this draft needs a careful read.",
  };
}
