/**
 * Search the open web for a business by name, brand, website or handle.
 *
 * Instagram cannot be searched by name, and NowOpen's own table only knows the
 * businesses it already holds. This asks a model with a live web-search tool
 * which real businesses match what a person typed, and returns only what the
 * search results themselves show: the business's own website, its Instagram
 * handle, phone and address as published.
 *
 * TRUST: the model's answer is a proposal, never a record.
 *   - A website is kept only if its host appears in the search results the
 *     tool actually returned (a URL the model made up is dropped).
 *   - Social and directory hosts are never taken as a business's website.
 *   - An Instagram handle is kept as a lead only; callers confirm it through
 *     the official API before it means anything.
 *   - Websites are read afterwards with robots.txt honoured (readWebsite), and
 *     anything filed goes to the Review queue as pending. Nothing is published.
 *
 * Providers, in order: Groq's gpt-oss-120b with its built-in browser_search
 * tool (the free key the platform already runs on; verified live 2026-12-06),
 * then Claude with the web search tool (used when the Anthropic account has
 * credit; on 2026-12-06 it had none). Each failure is logged, not hidden.
 */
import { normalizeHandle } from "./discovery/instagram.ts";

export interface WebFind {
  name: string;
  website: string | null;
  instagram: string | null;
  phone: string | null;
  address: string | null;
  city: string | null;
  country: string | null;
  summary: string | null;
  sources: string[];
}

export interface WebSearchOutcome {
  ok: boolean;
  provider: string | null;
  finds: WebFind[];
  /** Why nothing came back, when nothing did. Safe to show. */
  problem: string | null;
  /** Provider errors, for logs and staff only. */
  errors: string[];
}

/** Hosts that are never a business's own website. */
const NOT_OWN_SITE = /(^|\.)(instagram\.com|facebook\.com|fb\.com|tiktok\.com|twitter\.com|x\.com|linkedin\.com|youtube\.com|youtu\.be|threads\.net|pinterest\.com|wa\.me|whatsapp\.com|linktr\.ee|google\.[a-z.]+|goo\.gl|bing\.com|yelp\.[a-z.]+|tripadvisor\.[a-z.]+|wikipedia\.org|wikidata\.org|nowopenafrica\.com|jiji\.[a-z.]+|vconnect\.com|businesslist\.[a-z.]+|finelib\.com|yellowpages[a-z.]*|bloomberg\.com|crunchbase\.com|glassdoor\.[a-z.]+|indeed\.[a-z.]+|amazon\.[a-z.]+|jumia\.[a-z.]+)$/i;

const str = (v: unknown, max = 200) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "");

export function hostOf(raw: string): string | null {
  const t = raw.trim();
  if (!t) return null;
  try {
    const u = new URL(/^https?:\/\//i.test(t) ? t : `https://${t}`);
    if (!/^[a-z0-9.-]+\.[a-z]{2,}$/i.test(u.hostname)) return null;
    return u.hostname.toLowerCase().replace(/^www\./, "");
  } catch {
    return null;
  }
}

/** Does the query look like a website rather than a name? */
export function websiteInQuery(q: string): string | null {
  const t = q.trim();
  if (/\s/.test(t) || t.startsWith("@")) return null;
  const host = hostOf(t);
  if (!host || NOT_OWN_SITE.test(host)) return null;
  // "mega.chicken" is not a site; a real one ends in a known-looking TLD of 2+ letters after a dot.
  return /\.[a-z]{2,}$/i.test(host) ? `https://${host}/` : null;
}

/** Every URL a piece of tool output mentions. */
export function urlsIn(text: string): string[] {
  return [...new Set([...String(text ?? "").matchAll(/https?:\/\/[^\s"'<>\\)\]【】]+/gi)].map((m) => m[0].replace(/[.,;:]+$/, "")))];
}

function instagramFrom(v: unknown): string | null {
  const s = str(v, 120);
  if (!s) return null;
  const m = s.match(/instagram\.com\/([A-Za-z0-9._]{1,30})/i);
  const h = normalizeHandle(m ? m[1] : s);
  if (!h || ["p", "reel", "reels", "explore", "stories", "accounts"].includes(h)) return null;
  return h;
}

/**
 * Pure: keep what the search results support, drop the rest.
 * `seen` is every URL the search tool returned.
 */
export function cleanWebFinds(raw: unknown, seen: string[], toolText = "", limit = 6): WebFind[] {
  const list = Array.isArray(raw) ? raw : Array.isArray((raw as { businesses?: unknown })?.businesses) ? (raw as { businesses: unknown[] }).businesses : [];
  const seenHosts = new Set(seen.map(hostOf).filter(Boolean) as string[]);
  const seenText = `${seen.join(" ")} ${toolText}`.toLowerCase();
  const out: WebFind[] = [];
  const keys = new Set<string>();
  for (const item of list) {
    if (!item || typeof item !== "object") continue;
    const r = item as Record<string, unknown>;
    const name = str(r.name, 120);
    if (!name || !/[\p{L}\p{N}]/u.test(name)) continue;

    let website: string | null = null;
    const host = hostOf(str(r.website, 300));
    if (host && !NOT_OWN_SITE.test(host) && seenHosts.has(host)) website = `https://${host}/`;

    let instagram = instagramFrom(r.instagram);
    // A handle the results never mention is a guess; keep it only if the results show it.
    if (instagram && !seenText.includes(instagram)) instagram = null;

    const sources = (Array.isArray(r.sources) ? r.sources : []).map((s) => str(s, 400).replace(/【[^】]*】/g, "").replace(/[.,;:]+$/, ""))
      .filter((s) => seen.includes(s)).slice(0, 4);
    if (!website && !instagram && !sources.length) continue; // nothing the results back up

    const key = website ?? (instagram ? `ig:${instagram}` : `n:${name.toLowerCase()}`);
    if (keys.has(key) || keys.has(`n:${name.toLowerCase()}`)) continue;
    keys.add(key);
    keys.add(`n:${name.toLowerCase()}`);
    out.push({
      name, website, instagram,
      phone: str(r.phone, 40) || null,
      address: str(r.address, 200) || null,
      city: str(r.city, 80) || null,
      country: str(r.country, 60) || null,
      summary: str(r.summary, 200) || null,
      sources,
    });
    if (out.length >= limit) break;
  }
  return out;
}

/** The model's JSON, wherever it put it. */
export function parseJsonAnswer(text: string): unknown {
  const t = String(text ?? "");
  const fenced = t.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const body = fenced ? fenced[1] : t;
  const start = body.search(/[\[{]/);
  if (start < 0) return null;
  for (let end = body.length; end > start; end--) {
    const ch = body[end - 1];
    if (ch !== "}" && ch !== "]") continue;
    try { return JSON.parse(body.slice(start, end)); } catch { /* shorter */ }
  }
  return null;
}

export function searchPrompt(q: string, region: string): string {
  return [
    `Search the web for the business a person on NowOpen Africa is looking for: "${q}".`,
    `Most NowOpen businesses are in ${region}; prefer matches there, but include a clear match elsewhere.`,
    "Find up to 6 real businesses that match. For each, give only what the search results show:",
    "its own website (not a directory or social page), its Instagram handle, phone, street address, city, country,",
    "one short factual line on what it does, and the result URLs you took this from.",
    "Never guess a website or handle. Leave a field empty if the results do not show it.",
    'Answer with JSON only: {"businesses":[{"name":"","website":"","instagram":"","phone":"","address":"","city":"","country":"","summary":"","sources":[""]}]}',
  ].join("\n");
}

const TIMEOUT_MS = 45_000;

async function post(url: string, headers: Record<string, string>, body: unknown) {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), TIMEOUT_MS);
  try {
    return await fetch(url, { method: "POST", signal: ctl.signal, headers: { "Content-Type": "application/json", ...headers }, body: JSON.stringify(body) });
  } finally {
    clearTimeout(timer);
  }
}

type Raw = { text: string; seen: string[]; toolText: string } | { error: string };

/** Groq gpt-oss with browser_search. Returns the answer text and every URL its tools saw. */
async function viaGroq(prompt: string): Promise<Raw> {
  const key = Deno.env.get("GROQ_API_KEY");
  if (!key) return { error: "no Groq key" };
  const res = await post("https://api.groq.com/openai/v1/chat/completions", { Authorization: `Bearer ${key}` }, {
    model: Deno.env.get("WEB_SEARCH_GROQ_MODEL") || "openai/gpt-oss-20b",
    tools: [{ type: "browser_search" }],
    tool_choice: "required",
    messages: [{ role: "user", content: prompt }],
    max_completion_tokens: 4096,
  });
  if (!res.ok) return { error: `Groq ${res.status}: ${(await res.text()).slice(0, 200)}` };
  const data = await res.json();
  const msg = data?.choices?.[0]?.message ?? {};
  const toolText = JSON.stringify(msg.executed_tools ?? []);
  return { text: String(msg.content ?? ""), seen: urlsIn(toolText), toolText };
}

/** Claude with the web search tool. */
async function viaClaude(prompt: string): Promise<Raw> {
  const key = Deno.env.get("ANTHROPIC_API_KEY");
  if (!key) return { error: "no Anthropic key" };
  const res = await post("https://api.anthropic.com/v1/messages", { "x-api-key": key, "anthropic-version": "2023-06-01" }, {
    model: Deno.env.get("WEB_SEARCH_CLAUDE_MODEL") || "claude-opus-5-5",
    max_tokens: 4096,
    output_config: { effort: "low" },
    tools: [{ type: "web_search_20260209", name: "web_search", max_uses: 3 }],
    messages: [{ role: "user", content: prompt }],
  });
  if (!res.ok) return { error: `Anthropic ${res.status}: ${(await res.text()).slice(0, 200)}` };
  const data = await res.json();
  if (data?.stop_reason === "refusal") return { error: "Anthropic declined the search" };
  const blocks: Array<Record<string, unknown>> = Array.isArray(data?.content) ? data.content : [];
  const seen: string[] = [];
  for (const b of blocks) {
    if (b.type === "web_search_tool_result" && Array.isArray(b.content)) {
      for (const r of b.content as Array<{ url?: string }>) if (r?.url) seen.push(r.url);
    }
  }
  const text = blocks.filter((b) => b.type === "text").map((b) => String(b.text ?? "")).join("\n");
  return { text, seen, toolText: JSON.stringify(blocks.filter((b) => b.type !== "text")) };
}

export async function searchWebForBusinesses(q: string, region = "Nigeria and the rest of Africa"): Promise<WebSearchOutcome> {
  const query = str(q, 120);
  if (query.length < 2) return { ok: false, provider: null, finds: [], problem: "Type a little more.", errors: [] };
  const prompt = searchPrompt(query, region);
  const problems: string[] = [];
  for (const [name, run] of [["groq", viaGroq], ["anthropic", viaClaude]] as const) {
    let r: Raw;
    try { r = await run(prompt); } catch (e) { r = { error: `${name}: ${(e as Error)?.name === "AbortError" ? "timed out" : String(e).slice(0, 120)}` }; }
    if ("error" in r) { problems.push(r.error); continue; }
    const finds = cleanWebFinds(parseJsonAnswer(r.text), r.seen, r.toolText);
    return { ok: true, provider: name, finds, problem: finds.length ? null : "The web search found nothing it could back up.", errors: problems };
  }
  console.error("web business search failed:", problems.join(" | "));
  return { ok: false, provider: null, finds: [], problem: "The web search is not available just now.", errors: problems };
}
