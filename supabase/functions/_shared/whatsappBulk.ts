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
  if (!/^[1-9]\d{7,14}$/.test(s)) return { ok: false, reason: "Wrong length for an international number" };
  return { ok: true, waId: s };
}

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
