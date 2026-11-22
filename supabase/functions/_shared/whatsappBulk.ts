/**
 * Pure rules for starting chats, importing contacts and bulk (broadcast)
 * sends. No imports, no I/O: the browser imports this file for previews and
 * the `whatsapp-inbox` edge function imports it to enforce the same rules, so
 * what the admin is shown is exactly what the server will do.
 *
 * ── WHY TEMPLATES ────────────────────────────────────────────────────────
 * WhatsApp only lets a business START a conversation (or message anyone
 * whose 24-hour window is closed) with a template Meta has approved. Free
 * text to a new number is rejected. So a new chat and every bulk message
 * here is a template send.
 *
 * ── WHY CONSENT IS CHECKED PER TEMPLATE CATEGORY ─────────────────────────
 * MARKETING templates may only go to people who opted in to marketing from
 * NowOpen. UTILITY templates are for service messages about something the
 * person already has with us. Anyone who opted out is never messaged in
 * bulk, whatever the template.
 */

export type Consent = "unknown" | "opted_in" | "opted_out";
export type TemplateCategory = "MARKETING" | "UTILITY" | "AUTHENTICATION" | string;

// ── phone numbers ────────────────────────────────────────────────────────

export type PhoneResult = { ok: true; waId: string } | { ok: false; reason: string };

/**
 * Turn what a person typed or a spreadsheet held into a WhatsApp id (digits,
 * country code first, no plus).
 *
 * A leading single 0 means a local number with the country code left off.
 * This never guesses the country (a Kenyan 07… sent as Nigerian reaches a
 * stranger). It only uses `defaultCountryCode` when the admin chose one for
 * this import, which is a human decision about these specific numbers.
 */
export function normalizePhone(raw: unknown, defaultCountryCode?: string | null): PhoneResult {
  if (typeof raw !== "string" && typeof raw !== "number") return { ok: false, reason: "No number" };
  let s = String(raw).trim();
  if (!s) return { ok: false, reason: "No number" };
  // Spreadsheets turn long numbers into 2.34803E+12; that precision is lost.
  if (/e\+?\d+$/i.test(s)) return { ok: false, reason: "Number was turned into scientific notation by the spreadsheet" };
  s = s.replace(/[\s\-(). ]/g, "");
  if (s.startsWith("+")) s = s.slice(1);
  else if (s.startsWith("00")) s = s.slice(2);
  else if (/^0[1-9]/.test(s)) {
    const cc = (defaultCountryCode ?? "").replace(/\D/g, "");
    if (!cc) return { ok: false, reason: "Starts with 0 and has no country code" };
    s = cc + s.slice(1);
  }
  if (!/^\d+$/.test(s)) return { ok: false, reason: "Contains letters or symbols" };
  /*
   * "+234 0803…" and "+234 (0) 803…" keep the local trunk 0 after the
   * country code. In these countries a number never continues with 0 after
   * the code, so the 0 is dropped. MEASURED 2026-11-22: a New chat saved
   * "23408…" (14 digits, a number that does not exist) and the message
   * could never arrive; 216 listings store their phone this way.
   */
  const cc = TRUNK_ZERO_CODES.find((c) => s.startsWith(c));
  if (cc && s[cc.length] === "0") s = cc + s.slice(cc.length + 1);
  if (!/^[1-9]\d{7,14}$/.test(s)) return { ok: false, reason: "Wrong length for an international number" };
  const len = cc ? MOBILE_LENGTH[cc] : undefined;
  if (cc && len && s.length !== len) {
    return { ok: false, reason: `A +${cc} mobile number has ${len - cc.length} digits after the country code; this one has ${s.length - cc.length}` };
  }
  return { ok: true, waId: s };
}

/**
 * Country codes whose numbers never continue with 0 (the 0 is only the
 * domestic trunk prefix). Côte d'Ivoire (+225), Senegal (+221) and Cameroon
 * (+237) are deliberately absent: their national numbers can begin with 0.
 * Longest codes first so +234 is not read as +23.
 */
const TRUNK_ZERO_CODES = ["234", "233", "254", "255", "256", "250", "251", "260", "263", "212", "27", "20", "44"];

/** Full WhatsApp id length for mobile numbers, where the length is fixed. */
const MOBILE_LENGTH: Record<string, number> = {
  "234": 13, "233": 12, "254": 12, "255": 12, "256": 12, "250": 12, "27": 11,
};

// ── CSV → contacts ───────────────────────────────────────────────────────

export interface ImportContact { waId: string; name: string | null; tags: string[] }
export interface ImportRejected { row: number; value: string; reason: string }
export interface ImportPlan {
  contacts: ImportContact[];
  rejected: ImportRejected[];
  duplicates: number;
  phoneColumn: string | null;
  nameColumn: string | null;
}

const PHONE_HEADERS = ["whatsapp", "whatsapp number", "phone", "phone number", "mobile", "number", "tel", "telephone", "msisdn", "contact"];
const NAME_HEADERS = ["name", "full name", "contact name", "first name", "business", "business name"];
const TAG_HEADERS = ["tags", "tag", "group", "groups", "label", "labels"];

export function cleanTag(raw: string): string {
  return raw.trim().toLowerCase().replace(/^#/, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40);
}

function findColumn(header: string[], names: string[]): number {
  const h = header.map((c) => c.trim().toLowerCase());
  for (const n of names) {
    const i = h.indexOf(n);
    if (i >= 0) return i;
  }
  return -1;
}

/**
 * Rows from a parsed CSV (first row may be a header) or pasted lines.
 * Without a recognisable header, the first column holding a number-like
 * value is the phone and the next text column is the name.
 */
export function planImport(rows: string[][], opts: { defaultCountryCode?: string | null; extraTags?: string[] } = {}): ImportPlan {
  const extra = (opts.extraTags ?? []).map(cleanTag).filter(Boolean);
  const nonEmpty = rows.filter((r) => r.some((c) => c.trim()));
  if (!nonEmpty.length) return { contacts: [], rejected: [], duplicates: 0, phoneColumn: null, nameColumn: null };

  const header = nonEmpty[0];
  let phoneIdx = findColumn(header, PHONE_HEADERS);
  let nameIdx = findColumn(header, NAME_HEADERS);
  const tagIdx = findColumn(header, TAG_HEADERS);
  const hasHeader = phoneIdx >= 0;
  const body = hasHeader ? nonEmpty.slice(1) : nonEmpty;

  if (!hasHeader) {
    const first = nonEmpty[0];
    phoneIdx = first.findIndex((c) => /^[+\d][\d\s\-().]{6,}$/.test(c.trim()));
    if (phoneIdx < 0) phoneIdx = 0;
    nameIdx = first.findIndex((c, i) => i !== phoneIdx && /[a-z]/i.test(c));
  }

  const seen = new Set<string>();
  const contacts: ImportContact[] = [];
  const rejected: ImportRejected[] = [];
  let duplicates = 0;

  body.forEach((r, i) => {
    const rowNo = i + (hasHeader ? 2 : 1);
    const value = (r[phoneIdx] ?? "").trim();
    const p = normalizePhone(value, opts.defaultCountryCode);
    if (!p.ok) { rejected.push({ row: rowNo, value, reason: p.reason }); return; }
    if (seen.has(p.waId)) { duplicates += 1; return; }
    seen.add(p.waId);
    const name = nameIdx >= 0 ? (r[nameIdx] ?? "").trim().slice(0, 120) || null : null;
    const own = tagIdx >= 0 ? (r[tagIdx] ?? "").split(/[;,|]/).map(cleanTag).filter(Boolean) : [];
    contacts.push({ waId: p.waId, name, tags: [...new Set([...own, ...extra])] });
  });

  return {
    contacts, rejected, duplicates,
    phoneColumn: hasHeader ? header[phoneIdx] : `column ${phoneIdx + 1}`,
    nameColumn: nameIdx >= 0 ? (hasHeader ? header[nameIdx] : `column ${nameIdx + 1}`) : null,
  };
}

// ── consent ──────────────────────────────────────────────────────────────

export type Eligibility = { ok: true } | { ok: false; reason: "opted_out" | "no_marketing_consent" | "category_not_allowed" };

export function eligibleFor(category: TemplateCategory, consent: Consent): Eligibility {
  if (consent === "opted_out") return { ok: false, reason: "opted_out" };
  if (category === "MARKETING") return consent === "opted_in" ? { ok: true } : { ok: false, reason: "no_marketing_consent" };
  if (category === "UTILITY") return { ok: true };
  // Authentication templates carry one-time codes; never a bulk or chat message.
  return { ok: false, reason: "category_not_allowed" };
}

/**
 * How an import may change an existing contact's consent. An opt-out always
 * stands: a spreadsheet can never undo a person saying STOP.
 */
export function mergeConsent(existing: Consent | null, imported: Consent): Consent {
  if (existing === "opted_out") return "opted_out";
  if (imported === "opted_in") return "opted_in";
  return existing ?? "unknown";
}

// ── templates ────────────────────────────────────────────────────────────

export interface TemplateComponent {
  type: string; format?: string; text?: string;
  /** Meta keeps the sample values the template was approved with. */
  example?: { body_text?: string[][] };
  buttons?: Array<{ type?: string; url?: string; example?: unknown }>;
}
export interface TemplateInfo { name: string; language: string; status: string; category: string; components?: TemplateComponent[] }

export const SAMPLE_TEMPLATE = /^(hello_world|jaspers_market_)/;

/** Highest {{n}} in the body; templates use 1..n with no gaps. */
export function bodyParamCount(t: TemplateInfo): number {
  const body = t.components?.find((c) => c.type === "BODY")?.text ?? "";
  let max = 0;
  for (const m of body.matchAll(/\{\{\s*(\d+)\s*\}\}/g)) max = Math.max(max, Number(m[1]));
  return max;
}

/**
 * Whether this sender can fill the template. Only body text parameters are
 * supported; a header image/video/document or a header or button parameter
 * needs inputs this screen does not collect, and Meta rejects the send
 * without them.
 */
export function templateUsable(t: TemplateInfo): { ok: true } | { ok: false; reason: string } {
  if (t.status !== "APPROVED") return { ok: false, reason: `Meta status is ${t.status}` };
  if (SAMPLE_TEMPLATE.test(t.name)) return { ok: false, reason: "Meta sample template" };
  if (t.category === "AUTHENTICATION") return { ok: false, reason: "Authentication templates are for one-time codes" };
  for (const c of t.components ?? []) {
    if (c.type === "HEADER" && c.format && c.format !== "TEXT") return { ok: false, reason: `Header ${c.format.toLowerCase()} is not supported yet` };
    if (c.type === "HEADER" && /\{\{/.test(c.text ?? "")) return { ok: false, reason: "Header parameters are not supported yet" };
    if (c.type === "BUTTONS" && (c.buttons ?? []).some((b) => /\{\{/.test(b.url ?? ""))) {
      return { ok: false, reason: "Button link parameters are not supported yet" };
    }
  }
  return { ok: true };
}

/** One template parameter: fixed text, or a field taken from each contact. */
export type ParamSpec = { kind: "text"; value: string } | { kind: "field"; field: "name" | "phone"; fallback: string };

export interface ContactFields { name: string | null; phone: string }

export function renderParams(spec: ParamSpec[], contact: ContactFields): string[] {
  return spec.map((p) => {
    if (p.kind === "text") return p.value.trim();
    const v = p.field === "name" ? contact.name?.trim() : `+${contact.phone}`;
    return (v || p.fallback).trim();
  });
}

export function checkParams(t: TemplateInfo, spec: unknown): { ok: true; spec: ParamSpec[] } | { ok: false; reason: string } {
  const need = bodyParamCount(t);
  if (!Array.isArray(spec) || spec.length !== need) return { ok: false, reason: `This template needs ${need} value${need === 1 ? "" : "s"}.` };
  const out: ParamSpec[] = [];
  for (let i = 0; i < spec.length; i++) {
    const p = spec[i] as Record<string, unknown>;
    if (p?.kind === "text" && typeof p.value === "string" && p.value.trim() && p.value.length <= 1000) {
      out.push({ kind: "text", value: p.value });
    } else if (p?.kind === "field" && (p.field === "name" || p.field === "phone") && typeof p.fallback === "string" && p.fallback.trim()) {
      out.push({ kind: "field", field: p.field, fallback: p.fallback.slice(0, 200) });
    } else {
      return { ok: false, reason: `Value {{${i + 1}}} is empty. A contact field also needs a fallback for contacts without one.` };
    }
  }
  return { ok: true, spec: out };
}

/** The body as the recipient will read it, for previews and the outbound record. */
export function renderBody(t: TemplateInfo, values: string[]): string {
  const body = t.components?.find((c) => c.type === "BODY")?.text ?? "";
  return body.replace(/\{\{\s*(\d+)\s*\}\}/g, (_, n) => values[Number(n) - 1] ?? `{{${n}}}`);
}

// ── what each {{n}} is for ───────────────────────────────────────────────

function bodyText(t: TemplateInfo): string {
  return t.components?.find((c) => c.type === "BODY")?.text ?? "";
}

/**
 * The words around {{n}}, so the admin sees "your listing for [ {{2}} ] is now
 * live" instead of a bare "{{2}}". MEASURED 2026-11-22: with only the number
 * shown, a name went into the business slot and a phone into the link slot.
 */
export function slotContext(t: TemplateInfo, n: number): { before: string; after: string } {
  const body = bodyText(t);
  const m = body.match(new RegExp("([^\\n]*?)\\{\\{\\s*" + n + "\\s*\\}\\}([^\\n]*)"));
  if (!m) return { before: "", after: "" };
  const clean = (x: string) => x.replace(/\{\{\s*\d+\s*\}\}/g, "…").replace(/\s+/g, " ");
  const before = clean(m[1]).split(" ").slice(-6).join(" ").trim();
  const after = clean(m[2]).split(/(?<=[.!?:,])\s/)[0].split(" ").slice(0, 6).join(" ").trim();
  return { before, after };
}

/** The value Meta approved the template with, for slot n (1-based). */
export function slotExample(t: TemplateInfo, n: number): string | null {
  const body = t.components?.find((c) => c.type === "BODY");
  const v = body?.example?.body_text?.[0]?.[n - 1];
  return typeof v === "string" && v.trim() ? v.trim() : null;
}

const LOOKS_URL = /^(https?:\/\/|www\.)\S+$|^[a-z0-9-]+(\.[a-z0-9-]+)+(\/\S*)?$/i;
const LOOKS_PHONE = /^\+?[\d\s().-]{8,}$/;

/**
 * A value that plainly does not fit its slot: a phone number where the
 * template expects a link, or plain words where it expects a link. Advice,
 * not a block; the admin confirms before sending anyway.
 */
export function paramWarnings(t: TemplateInfo, spec: ParamSpec[]): Array<{ slot: number; message: string }> {
  const out: Array<{ slot: number; message: string }> = [];
  spec.forEach((p, i) => {
    const n = i + 1;
    const ex = slotExample(t, n) ?? "";
    const { before } = slotContext(t, n);
    const wantsLink = LOOKS_URL.test(ex) || /(here|link|visit|view)\s*:?\s*$/i.test(before);
    const wantsPhone = LOOKS_PHONE.test(ex) || /(call|phone|number|whatsapp)\s*:?\s*$/i.test(before);
    const isPhone = p.kind === "field" ? p.field === "phone" : LOOKS_PHONE.test(p.value.trim());
    const isUrl = p.kind === "text" && LOOKS_URL.test(p.value.trim());
    if (wantsLink && !isUrl) {
      out.push({ slot: n, message: `{{${n}}} should be a web link${ex ? ` (Meta's example: ${ex})` : ""}.` });
    } else if (isPhone && !wantsPhone) {
      out.push({ slot: n, message: `{{${n}}} is a phone number, but the template does not expect one here${ex ? ` (Meta's example: ${ex})` : ""}.` });
    }
  });
  return out;
}
