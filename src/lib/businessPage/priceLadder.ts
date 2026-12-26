/**
 * Reads the price list an owner already typed.
 *
 * Owners write "Brand Film", a blank line, "₦1m – ₦5m+", then what it covers.
 * HTML collapsed that into one paragraph nobody could read. A line followed by
 * a price line is an offer; what comes after belongs to it.
 *
 * Text that does not fit returns null and the caller prints it as written.
 * Every line the owner wrote ends up somewhere in the result.
 */
export interface Offer {
  name: string;
  price: string;
  details: string[];
}

const PRICE = /^(?:from\s+|starting (?:from|at)\s+)?(?:₦|\$|£|€|₵|GH₵|GHS|NGN|USD|KSh|KES|R(?=\s?\d)|CFA|XOF|XAF|UGX|TZS|RWF|ETB|E£|EGP)\s?\d/i;
const TIER = /^([^:]{2,40}):\s*(.+)$/;
const LIST_INTRO = /^(?:potentially )?includes:$/i;

const isPrice = (line: string | undefined) => !!line && PRICE.test(line);

export function parsePriceLadder(text: string | null | undefined): Offer[] | null {
  const lines = String(text ?? '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const offers: Offer[] = [];
  // "Logo Design", then "Starter: ₦250k", "Premium: ₦1m": what follows covers every tier.
  let group: { name: string; details: string[] } | null = null;
  let current: string[] | null = null;

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    const tier = TIER.exec(line);

    if (isPrice(line)) {
      // A price with no name above it: not the shape we understand.
      return null;
    }
    if (tier && isPrice(tier[2])) {
      if (!group) return null;
      offers.push({ name: `${group.name}: ${tier[1]}`, price: tier[2], details: group.details });
      current = group.details;
      continue;
    }
    if (isPrice(lines[i + 1])) {
      group = null;
      current = [];
      offers.push({ name: line, price: lines[i + 1], details: current });
      i += 1;
      continue;
    }
    const next = TIER.exec(lines[i + 1] ?? '');
    if (next && isPrice(next[2]) && !(tier && isPrice(tier[2]))) {
      group = { name: line, details: [] };
      continue;
    }
    if (!current) return null;
    if (!LIST_INTRO.test(line)) current.push(line);
  }
  return offers.length >= 2 ? offers : null;
}

/** "₦250k – ₦450k" → { label: "₦250k", value: 250000 } */
function lowerBound(price: string): { label: string; value: number } | null {
  const m = /([^\d\s]*\s?)([\d,]+(?:\.\d+)?)\s?([km])?\b/i.exec(price);
  if (!m) return null;
  const scale = { k: 1e3, m: 1e6 }[(m[3] ?? '').toLowerCase()] ?? 1;
  return { label: `${m[1]}${m[2]}${m[3] ?? ''}`.trim(), value: parseFloat(m[2].replace(/,/g, '')) * scale };
}

export function lowestPrice(offers: Offer[]): string | null {
  const bounds = offers.map((o) => lowerBound(o.price.replace(/^(?:from|starting (?:from|at))\s+/i, '')));
  if (bounds.some((b) => !b)) return null;
  return (bounds as { label: string; value: number }[]).reduce((a, b) => (b.value < a.value ? b : a)).label;
}

const KEEP_CAPS = /^(?:AI|3D|2D|CGI|UI|UX|UI\/UX|TV|TVC|LED|VFX|POS|VIP|SEO|IT|HR|PR|CCTV|AC|DJ|LPG|\W+)$/;

/** "BRAND STRATEGY" reads as shouting at heading size. Only all-capitals names are touched. */
export function calmCase(name: string): string {
  if (name.length < 5 || name !== name.toUpperCase()) return name;
  return name.split(' ').map((w, i) => {
    if (KEEP_CAPS.test(w)) return w;
    const lower = w.toLowerCase();
    return i === 0 ? lower.replace(/[a-z]/, (c) => c.toUpperCase()) : lower;
  }).join(' ');
}
