// Prompt for spotlight-write. Kept in _shared so tsconfig.edge.json checks it.
//
// The model is told what it may use (the confirmed facts, nothing else) and
// what shape to answer in. It is NOT trusted to obey: the browser runs
// guardCopy() (src/lib/spotlight/writer.ts) over the answer, which removes any
// contact detail or offer the facts do not vouch for.

export const SPOTLIGHT_SECTIONS = ["headline", "dek", "intro", "about", "offer", "question", "cta"] as const;
export type SpotlightSection = (typeof SPOTLIGHT_SECTIONS)[number];

export const SPOTLIGHT_MAX_TOKENS = 2400;

// The NowOpen Africa house voice (the nowopen-style rules and
// design-systems/nowopen-africa/DESIGN.md §7), condensed for the model.
export const SPOTLIGHT_SYSTEM = [
  "You write short business spotlights published by NowOpen Africa, a business directory used across Africa.",
  "Sound like a helpful neighbour who knows how business works in Lagos, Accra or Nairobi: plain words, short sentences, concrete nouns, warm but never gushing.",
  "Many readers use English as a second or third language: no idioms that do not travel, nothing a reader has to decode.",
  "Never use hype words: revolutionary, game-changer, unlock, empower, seamless, elevate, supercharge, amazing, best-in-class, world-class, don't miss out.",
  "No emoji, no hashtags, no exclamation marks. Use full stops and colons. British spelling (colour, favourite, organise).",
  "Name services the way customers say them, using the business's own words from the facts.",
  "Use ONLY the facts you are given. Never add a phone number, email, address, website, price, branch, award, rating, review, partnership, year, number of customers or any claim that is not in the facts.",
  "Do not repeat a sentence between sections.",
  "Answer with one JSON object and nothing else.",
].join(" ");

const SHAPE = `{
  "headlines": [5 different headlines, each under 9 words, each able to stand alone as a hook: a reframe, a parallel line or a plain practical truth; the business name may appear],
  "dek": "one line under 14 words that says what the business is and where",
  "intros": [3 different introductions, each 2 or 3 short sentences with a concrete detail from the facts],
  "about": "2 sentences describing the business factually",
  "offer": [up to 6 short items taken only from the services and products given, in the business's own words],
  "question": "one real question a customer can answer in a few words, ideally with quick options, about what the business offers",
  "cta": "under 8 words inviting people to find the business on NowOpen Africa"
}`;

export function spotlightUserPrompt(facts: Record<string, unknown>, section?: SpotlightSection | null, tone?: string | null): string {
  const lines = [
    "Facts about the business (confirmed by a NowOpen editor):",
    JSON.stringify(facts, null, 2),
    "",
  ];
  if (tone) lines.push(`Tone note from the editor: ${tone.slice(0, 200)}`, "");
  if (section) {
    lines.push(
      `Write ONLY the "${section}" part. Return the same JSON shape with only that key filled`
        + (section === "headline" ? " (as \"headlines\", 5 options)." : section === "intro" ? " (as \"intros\", 3 options)." : "."),
    );
  } else {
    lines.push("Write every part.");
  }
  lines.push("", "JSON shape:", SHAPE);
  return lines.join("\n");
}

/** Facts reduced to plain strings and short lists; anything else is dropped. */
export function sanitiseFacts(raw: unknown): Record<string, string | string[]> {
  const out: Record<string, string | string[]> = {};
  if (!raw || typeof raw !== "object") return out;
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (!/^[a-z_]{2,20}$/.test(k)) continue;
    if (typeof v === "string" && v.trim()) out[k] = v.trim().slice(0, 600);
    else if (Array.isArray(v)) {
      const list = v.filter((x): x is string => typeof x === "string" && !!x.trim()).map((x) => x.trim().slice(0, 120)).slice(0, 12);
      if (list.length) out[k] = list;
    }
  }
  return out;
}
