/**
 * Turn what a business publishes about itself into a list of contact
 * findings: phone, WhatsApp, email, each with where it was read.
 *
 * Pure (one import, itself pure), so vitest tests it and both the
 * `whatsapp-inbox` "find contacts" action and the scheduled
 * `whatsapp-contact-sweep` use exactly the same rules.
 *
 * Two honesty rules:
 *  - A phone number is NOT a WhatsApp number. Only a number the business
 *    itself marks as WhatsApp (a wa.me link, a "WhatsApp" field) is recorded
 *    as kind 'whatsapp'. Meta offers no way to check a number without
 *    messaging it, so a plain phone stays 'phone'.
 *  - A local number (0…) has no country. `waId` stays null rather than
 *    guessing; the admin supplies the code when messaging.
 */
import { normalizePhone } from "./whatsappBulk.ts";

export type FindingKind = "phone" | "whatsapp" | "email";
export type FindingSource = "listing" | "instagram" | "website";

export interface Finding {
  kind: FindingKind;
  value: string;
  /** WhatsApp id (digits, country code first) when the number is international. */
  waId: string | null;
  source: FindingSource;
  sourceUrl: string | null;
}

export interface RawContact { kind: FindingKind; value: string | null | undefined; source: FindingSource; sourceUrl?: string | null }

const EMAIL = /^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/i;
const PLACEHOLDER = /^(unknown|n\/a|na|none|null|-|0+)$/i;

/** "https://wa.me/2348037023785" or api.whatsapp.com/send?phone=... → "2348037023785". */
export function waIdFromLink(raw: string): string | null {
  const m = raw.trim().match(/^(?:https?:\/\/)?(?:www\.)?(?:wa\.me\/|(?:api\.)?whatsapp\.com\/send\/?\?(?:.*&)?phone=)\+?(\d{8,15})/i);
  return m ? m[1] : null;
}

function cleanValue(kind: FindingKind, raw: string): { value: string; waId: string | null } | null {
  const v = raw.trim();
  if (!v || PLACEHOLDER.test(v)) return null;
  if (kind === "email") {
    const e = v.replace(/^mailto:/i, "").toLowerCase();
    // "logo@2x.png" matches the shape of an address; a filename is not one.
    if (/\.(png|jpe?g|gif|webp|svg|avif|css|js)$/i.test(e)) return null;
    return EMAIL.test(e) ? { value: e, waId: null } : null;
  }
  const fromLink = waIdFromLink(v);
  if (fromLink) return { value: `+${fromLink}`, waId: normalizePhone(fromLink).ok ? fromLink : null };
  const digits = v.replace(/[^\d+]/g, "");
  if (digits.replace(/\D/g, "").length < 7) return null;
  const p = normalizePhone(v);
  return { value: p.ok ? `+${p.waId}` : v.replace(/\s+/g, " ").slice(0, 40), waId: p.ok ? p.waId : null };
}

/**
 * Normalise, drop junk, and dedupe. The same number found in two places is
 * kept once, from the most authoritative source (listing, then website, then
 * Instagram). A number marked WhatsApp anywhere is recorded as WhatsApp.
 */
export function gatherFindings(raw: RawContact[]): Finding[] {
  const rank: Record<FindingSource, number> = { listing: 0, website: 1, instagram: 2 };
  const byKey = new Map<string, Finding>();
  const whatsappIds = new Set<string>();

  for (const r of raw) {
    if (!r.value) continue;
    const c = cleanValue(r.kind, String(r.value));
    if (!c) continue;
    // A wa.me link is a WhatsApp number whatever field it was found in.
    const kind: FindingKind = r.kind === "email" ? "email" : (r.kind === "whatsapp" || waIdFromLink(String(r.value)) ? "whatsapp" : "phone");
    if (kind === "whatsapp" && c.waId) whatsappIds.add(c.waId);
    const key = `${kind}:${c.waId ?? c.value.toLowerCase()}`;
    const prev = byKey.get(key);
    if (!prev || rank[r.source] < rank[prev.source]) {
      byKey.set(key, { kind, value: c.value, waId: c.waId, source: r.source, sourceUrl: r.sourceUrl ?? null });
    }
  }
  // A phone that is also listed as WhatsApp is one finding, not two.
  return [...byKey.values()].filter((f) => !(f.kind === "phone" && f.waId && whatsappIds.has(f.waId)));
}

/** Best number to start a chat with: a confirmed WhatsApp, else an international phone. */
export function bestChatNumber(findings: Array<Pick<Finding, "kind" | "waId">>): { waId: string; confirmedWhatsApp: boolean } | null {
  const wa = findings.find((f) => f.kind === "whatsapp" && f.waId);
  if (wa?.waId) return { waId: wa.waId, confirmedWhatsApp: true };
  const ph = findings.find((f) => f.kind === "phone" && f.waId);
  return ph?.waId ? { waId: ph.waId, confirmedWhatsApp: false } : null;
}
