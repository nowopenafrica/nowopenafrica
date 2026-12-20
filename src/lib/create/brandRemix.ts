/*
 * "Remix for my business": fill a motion template's words, accent colour and
 * logo from the visitor's own business, so they start from a version that is
 * already theirs.
 *
 * The same honesty rules as src/lib/studio/brandKit.ts:
 *   - the logo is used only when the business supplied it (provenance
 *     'business'); otherwise it is withheld and the reason is said;
 *   - the only colour is the accent the owner saved in their card settings,
 *     never an invented "brand colour"; the background is left alone;
 *   - a value longer than the field allows is skipped, never cut mid-word.
 * Every field it fills or skips is reported, so the button says what it did.
 */
import { resolveBrandKit } from '../studio/brandKit';

export interface RemixField {
  key: string;
  label: string;
  type: string;
  maxLength?: number;
}

export interface RemixSlot {
  key: string;
  label: string;
  kind: 'image' | 'video';
}

/** The businesses row this needs (businesses.user_id = the visitor). */
export interface RemixBusinessRow {
  id: string;
  name: string;
  phone?: string | null;
  whatsapp?: string | null;
  website?: string | null;
  address?: string | null;
  location?: string | null;
  tagline?: string | null;
  logo_url?: string | null;
  logo_source?: string | null;
}

export interface RemixBrand {
  id: string;
  name: string;
  contact: string | null;
  address: string | null;
  tagline: string | null;
  accent: string | null;
  logoUrl: string | null;
  logoWithheld: string | null;
}

export interface RemixResult {
  values: Record<string, string>;
  /** Image slot key -> logo URL to load. */
  logo: { slot: string; url: string } | null;
  filled: string[];
  skipped: { label: string; why: string }[];
}

/** "https://www.mamaput.ng/menu" -> "mamaput.ng/menu"; keeps it short enough for a frame. */
export function shortWebsite(url: string | null | undefined): string | null {
  const raw = (url ?? '').trim();
  if (!raw) return null;
  try {
    const u = new URL(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`);
    const path = u.pathname.replace(/\/+$/, '');
    return u.hostname.replace(/^www\./i, '') + path;
  } catch {
    return raw.replace(/^https?:\/\//i, '').replace(/^www\./i, '').replace(/\/+$/, '') || null;
  }
}

export function toRemixBrand(row: RemixBusinessRow, savedAccent: string | null | undefined): RemixBrand {
  const kit = resolveBrandKit(
    { name: row.name, logoUrl: row.logo_url, logoSource: row.logo_source ?? null, tagline: row.tagline },
    savedAccent || null,
  );
  const phone = (row.phone ?? '').trim() || (row.whatsapp ?? '').trim();
  const contact = [phone, shortWebsite(row.website)].filter(Boolean).join(' · ') || null;
  return {
    id: row.id,
    name: kit.name,
    contact,
    address: (row.address ?? '').trim() || (row.location ?? '').trim() || null,
    tagline: kit.tagline,
    accent: kit.accent,
    logoUrl: kit.logoUrl,
    logoWithheld: row.logo_url ? kit.logoWithheld : null,
  };
}

const ORG = '(business|brand|shop|store|company|restaurant|salon|church|school|hotel|agency|clinic|firm)';
/** The whole label is the organisation ("Agency", "Shop name (optional)"), or it says "<org> name". */
const NAME_LABEL = new RegExp(`^${ORG}(\\s+name)?(\\s*\\(optional\\))?$|\\b${ORG}\\s+name\\b`, 'i');

const isNameField = (f: RemixField) =>
  f.key === 'brand' || f.key === 'business' || f.key === 'company' || NAME_LABEL.test(f.label.trim());

const isContactField = (f: RemixField) =>
  f.key === 'contact' || f.key === 'phone' || /\b(phone|contact|whatsapp)\b/i.test(f.label);

const isTaglineField = (f: RemixField) => f.key === 'tagline' || /\b(tagline|slogan)\b/i.test(f.label);

const isAddressField = (f: RemixField) =>
  ['address', 'location', 'venue', 'where', 'place'].includes(f.key) || /\b(address|location)\b/i.test(f.label);

const isAccentField = (f: RemixField) => f.type === 'color' && (f.key === 'accent' || /\baccent\b/i.test(f.label));

/** What remixing these fields with this brand would change. Pure: the caller applies it. */
export function remixTemplate(fields: readonly RemixField[], slots: readonly RemixSlot[], brand: RemixBrand): RemixResult {
  const values: Record<string, string> = {};
  const filled: string[] = [];
  const skipped: { label: string; why: string }[] = [];

  const put = (f: RemixField, value: string | null, missing: string) => {
    if (!value) { skipped.push({ label: f.label, why: missing }); return; }
    if (f.maxLength && value.length > f.maxLength) {
      skipped.push({ label: f.label, why: `yours is ${value.length} characters; this space takes ${f.maxLength}` });
      return;
    }
    values[f.key] = value;
    filled.push(f.label);
  };

  for (const f of fields) {
    if (f.type === 'color') {
      if (isAccentField(f)) put(f, brand.accent, 'no accent colour saved in your card settings');
      continue;
    }
    if (f.type === 'select' || f.type === 'image') continue;
    const addressOnly = /\baddress\b/i.test(f.label) && !/\b(phone|website|link|handle|number)\b/i.test(f.label);
    if (addressOnly) put(f, brand.address, 'no address on your business profile');
    else if (isContactField(f)) put(f, brand.contact, 'no phone or website on your business profile');
    else if (isTaglineField(f)) put(f, brand.tagline, 'no tagline on your business profile');
    else if (isAddressField(f)) put(f, brand.address, 'no address on your business profile');
    else if (isNameField(f)) put(f, brand.name || null, 'your business has no name');
  }

  let logo: RemixResult['logo'] = null;
  const logoSlot = slots.find((s) => s.kind === 'image' && (s.key === 'logo' || /\blogo|icon\b/i.test(s.label)));
  if (logoSlot) {
    if (brand.logoUrl) { logo = { slot: logoSlot.key, url: brand.logoUrl }; filled.push(logoSlot.label); }
    else skipped.push({ label: logoSlot.label, why: brand.logoWithheld ?? 'no logo on your business profile' });
  }

  return { values, logo, filled, skipped };
}
