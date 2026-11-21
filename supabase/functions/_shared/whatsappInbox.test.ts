import { describe, it, expect } from "vitest";

import {
  buildReplySystemPrompt, buildReplyUserPrompt, checkIdempotencyKey, checkReplyBody, isWaId,
  MAX_TEXT_LENGTH, parseSuggestion, serviceWindow,
} from "./whatsappInbox.ts";
import { parseInboundMessages } from "./whatsappStatus.ts";

describe("the 24-hour service window", () => {
  const now = new Date("2026-11-22T12:00:00Z");

  it("is open within 24 hours of the person's last message", () => {
    const w = serviceWindow("2026-11-21T13:00:00Z", now);
    expect(w.open).toBe(true);
    expect(w.closesAt).toBe("2026-11-22T13:00:00.000Z");
  });

  it("is closed at exactly 24 hours and after", () => {
    expect(serviceWindow("2026-11-21T12:00:00Z", now).open).toBe(false);
    expect(serviceWindow("2026-11-01T12:00:00Z", now).open).toBe(false);
  });

  it("is closed when the person never wrote, or the time is unreadable", () => {
    expect(serviceWindow(null, now)).toEqual({ open: false, closesAt: null });
    expect(serviceWindow("not a date", now)).toEqual({ open: false, closesAt: null });
  });
});

describe("reply checks", () => {
  it("trims and accepts a normal reply", () => {
    expect(checkReplyBody("  Hello  ")).toEqual({ ok: true, body: "Hello" });
  });
  it("refuses empty and over-long replies", () => {
    expect(checkReplyBody("   ").ok).toBe(false);
    expect(checkReplyBody(undefined).ok).toBe(false);
    expect(checkReplyBody("x".repeat(MAX_TEXT_LENGTH + 1)).ok).toBe(false);
  });
  it("accepts only plain bounded idempotency keys", () => {
    expect(checkIdempotencyKey("abcd1234-XY_z")).toBe("abcd1234-XY_z");
    expect(checkIdempotencyKey("short")).toBeNull();
    expect(checkIdempotencyKey("has space 12345")).toBeNull();
    expect(checkIdempotencyKey(42)).toBeNull();
  });
  it("accepts only WhatsApp ids (country code, no plus, no leading zero)", () => {
    expect(isWaId("2347046764907")).toBe(true);
    expect(isWaId("+2347046764907")).toBe(false);
    expect(isWaId("07046764907")).toBe(false);
    expect(isWaId("123")).toBe(false);
  });
});

describe("AI reply prompt", () => {
  it("lists only the approved facts and forbids prices", () => {
    const p = buildReplySystemPrompt([{ topic: "Add a business", answer: "Go to /add-business." }]);
    expect(p).toContain("1. Add a business: Go to /add-business.");
    expect(p).toMatch(/Never state a price/);
    expect(p).toMatch(/You never send anything/);
  });
  it("says so when no facts are approved", () => {
    expect(buildReplySystemPrompt([])).toContain("(no facts have been approved yet)");
  });
  it("labels media without text instead of dropping it", () => {
    const u = buildReplyUserPrompt([
      { direction: "in", body: null, type: "image", at: "2026-11-22T10:00:00Z" },
      { direction: "out", body: "Thanks", at: "2026-11-22T10:01:00Z" },
    ], "Ada");
    expect(u).toContain("Customer: [image with no text]");
    expect(u).toContain("NowOpen: Thanks");
    expect(u).toContain('"Ada"');
  });
});

describe("parsing the AI's answer", () => {
  it("reads a JSON answer, even wrapped in prose or fences", () => {
    const s = parseSuggestion('```json\n{"reply":"Hi there.","intent":"add_business","needs_human":false,"reason":"Covered."}\n```');
    expect(s).toEqual({ reply: "Hi there.", intent: "add_business", needsHuman: false, reason: "Covered." });
  });
  it("treats anything but an explicit false as needing a person", () => {
    expect(parseSuggestion('{"reply":"Hi","intent":"other"}')?.needsHuman).toBe(true);
    expect(parseSuggestion('{"reply":"Hi","needs_human":"no"}')?.needsHuman).toBe(true);
  });
  it("maps an unknown intent to other", () => {
    expect(parseSuggestion('{"reply":"Hi","intent":"refund","needs_human":true}')?.intent).toBe("other");
  });
  it("uses prose as a draft but flags it for a careful read", () => {
    const s = parseSuggestion("Hello, thanks for writing.");
    expect(s?.reply).toBe("Hello, thanks for writing.");
    expect(s?.needsHuman).toBe(true);
  });
  it("returns null for empty or broken JSON with no reply", () => {
    expect(parseSuggestion("")).toBeNull();
    expect(parseSuggestion('{"reply": ')).toBeNull();
    expect(parseSuggestion('{"intent":"other"}')).toBeNull();
  });
});

describe("inbound parser keeps media and button replies", () => {
  const body = (messages: unknown[]) => ({
    entry: [{ changes: [{ value: { contacts: [{ wa_id: "2348000000001", profile: { name: "Ada" } }], messages } }] }],
  });

  it("records an image's id, mime and caption", () => {
    const [m] = parseInboundMessages(body([{
      id: "wamid.1", from: "2348000000001", timestamp: "1760000000", type: "image",
      image: { id: "MEDIA1", mime_type: "image/jpeg", caption: "Our shop front" },
    }]));
    expect(m).toMatchObject({ type: "image", mediaId: "MEDIA1", mediaMime: "image/jpeg", body: "Our shop front", name: "Ada" });
  });

  it("records a voice note with no body", () => {
    const [m] = parseInboundMessages(body([{
      id: "wamid.2", from: "2348000000001", type: "audio", audio: { id: "MEDIA2", mime_type: "audio/ogg" },
    }]));
    expect(m).toMatchObject({ type: "audio", mediaId: "MEDIA2", body: null });
  });

  it("uses a button reply's visible title as body", () => {
    const [m] = parseInboundMessages(body([{
      id: "wamid.3", from: "2348000000001", type: "interactive",
      interactive: { type: "button_reply", button_reply: { id: "b1", title: "Yes, claim it" } },
    }]));
    expect(m.body).toBe("Yes, claim it");
    expect(m.mediaId).toBeNull();
  });
});
