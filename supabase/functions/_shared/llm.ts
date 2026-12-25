// Provider-agnostic LLM layer for the NowOpen assistant.
//
// The assistant is one edge function called by three clients — the web chat
// widget, the web Live assistant and the mobile app — so swapping the model here
// changes it everywhere at once. That's why this lives in _shared rather than
// inside the chatbot function.
//
// PROVIDERS, in the order they're picked up:
//
//   GROQ_API_KEY        Groq — free tier, open-weight models (Llama 3.3 70B),
//                       very fast, solid tool calling. The recommended default.
//   OPENROUTER_API_KEY  OpenRouter — free ":free" variants of the same open
//                       models. Slower and rate-limited, but a drop-in second.
//   ANTHROPIC_API_KEY   Anthropic — the original provider, kept working so
//                       nothing regresses for anyone already using it.
//   OPENAI_API_KEY      OpenAI — paid, no free tier; tried last so adding it
//                       never re-points an existing deployment's traffic.
//   OPENCODE_API_KEY    OpenCode Zen — OpenAI-compatible gateway for the open
//                       models (Big Pickle, DeepSeek V4 flash, North Mini…).
//                       The AI Command Center pins it when a model id starts
//                       with "opencode/"; it is never used for other ids.
//
// Groq, OpenRouter and OpenCode Zen all speak the OpenAI chat-completions
// format, so ONE adapter covers them — only the base URL and model id differ.
//
// A NOTE ON "FREE": the models are genuinely open-weight, but a hosted product
// still needs a free API key from the host. There is no reliable keyless option
// — this codebase already learned that when gen.pollinations.ai started
// returning 401 and its "free & keyless" integration silently stopped working.
//
// With NO key set the caller still gets a useful answer: runAgent reports
// `provider: 'none'` and the function falls back to formatting real search
// results directly. Degraded, but never a dead chat box.

export type ProviderName = "groq" | "openrouter" | "anthropic" | "openai" | "zen" | "none";

export interface ProviderConfig {
  name: ProviderName;
  model: string;
  /** Human label for logs and the health endpoint. */
  label: string;
}

/*
  Overridable per deployment, so a model can be changed without a code edit.

  These get retired. On 2026-08-29 Groq's probe returned 404 model_not_found
  for llama-3.3-70b-versatile, which had been the default here — and because the
  health endpoint reports which model is CONFIGURED rather than which one
  answers, the assistant read as healthy while every actual call fell through to
  the degraded search-only reply. Web chat, Live and mobile were all silently
  affected.

  If that happens again, GET the chatbot function with ?probe=1: it lists what
  each provider will actually serve, and the fix is a model id here or the
  ASSISTANT_MODEL env var, not a code change elsewhere.
*/
const DEFAULTS: Record<Exclude<ProviderName, "none">, string> = {
  // Groq's current open-weight workhorse, and the largest it serves with tool
  // calling — the capability the assistant depends on.
  groq: "openai/gpt-oss-120b",
  openrouter: "meta-llama/llama-3.3-70b-instruct:free",
  // Current Opus (2026-12-19). Thinks adaptively by default; see runAnthropic.
  anthropic: "claude-opus-5-5",
  /*
   * OpenAI's cheap tool-calling workhorse, which is the role this router
   * gives a provider. NOT verified from here: nobody on this machine holds an
   * OPENAI_API_KEY, so the id is a starting point rather than a measured
   * fact. `selftest-ai-models` asks OpenAI what it actually serves, and
   * ASSISTANT_MODEL overrides this without a code change -- the same escape
   * hatch the comment above describes for the others.
   */
  openai: "gpt-4o-mini",
  // OpenCode Zen's free flagship. The AI Command Center pin model ids that
  // start with "opencode/" here when the user picks one.
  zen: "opencode/big-pickle",
};

/**
 * Every configured provider, best first.
 *
 * Returning a LIST rather than a single winner matters: a key that is present
 * but dead (revoked, mistyped, rotated) would otherwise shadow a working key
 * further down and drop the assistant to search-only with no visible cause.
 * runAgent walks this list, so a broken provider costs one failed request
 * instead of the whole feature.
 *
 * ASSISTANT_MODEL only overrides the FIRST provider — it names a model id, and
 * model ids aren't portable across providers, so applying it to a fallback would
 * just guarantee the fallback fails too.
 */
export function resolveProviders(): ProviderConfig[] {
  const env = (k: string) => Deno.env.get(k) || "";
  const out: ProviderConfig[] = [];

  if (env("GROQ_API_KEY")) {
    out.push({ name: "groq", model: DEFAULTS.groq, label: "Groq · GPT-OSS 120B" });
  }
  if (env("OPENROUTER_API_KEY")) {
    out.push({ name: "openrouter", model: DEFAULTS.openrouter, label: "OpenRouter · Llama 3.3 70B (free)" });
  }
  if (env("ANTHROPIC_API_KEY")) {
    out.push({ name: "anthropic", model: DEFAULTS.anthropic, label: "Anthropic" });
  }
  // Zen last so existing deployments keep their current provider priority until
  // a caller explicitly pins an opencode/:* model id.
  if (env("OPENCODE_API_KEY")) {
    out.push({ name: "zen", model: DEFAULTS.zen, label: "OpenCode Zen · Big Pickle" });
  }

  const override = env("ASSISTANT_MODEL");
  if (override && out.length) out[0] = { ...out[0], model: override };
  return out;
}

/**
 * The secret that holds a provider's key. OpenAI used to fall through to
 * OPENROUTER_API_KEY here, so an OpenAI route would have sent the wrong key.
 */
export function keyNameFor(name: ProviderName): string {
  switch (name) {
    case "groq": return "GROQ_API_KEY";
    case "zen": return "OPENCODE_API_KEY";
    case "openai": return "OPENAI_API_KEY";
    case "anthropic": return "ANTHROPIC_API_KEY";
    default: return "OPENROUTER_API_KEY";
  }
}

/** True when the provider's key is set in this deployment. */
export function hasKey(name: ProviderName): boolean {
  return name !== "none" && !!Deno.env.get(keyNameFor(name));
}

/**
 * Claude 5-generation models (Opus/Sonnet/Haiku 5.x, Fable) think adaptively
 * and the thinking is billed and counted inside max_tokens. A small ceiling
 * that suited Opus 4.8 can be spent entirely on thinking and return no text.
 */
export function isThinkingClaude(model: string): boolean {
  return /^claude-(opus|sonnet|haiku|fable|mythos)-5/.test(model);
}

/** Opus and Sonnet 5.5 can hand a refused request to another model server-side; Haiku cannot. */
export function supportsServerFallback(model: string): boolean {
  return /^claude-(opus|sonnet)-5-5$/.test(model);
}

/** Smallest max_tokens a thinking Claude call gets, whatever the caller asked. */
export const THINKING_MIN_TOKENS = 4096;

/** The provider that will be tried first, or a "none" placeholder. */
export function resolveProvider(): ProviderConfig {
  return resolveProviders()[0] ?? { name: "none", model: "", label: "No model configured" };
}

// --- shared tool shape -------------------------------------------------------

export interface ToolDef {
  name: string;
  description: string;
  /** JSON Schema for the arguments. */
  parameters: Record<string, unknown>;
}

export interface AgentTurn {
  role: "user" | "assistant";
  content: string;
  /**
   * Pictures the model should look at, sent before the text. Only models
   * `canSeeImages` vouches for are tried; the rest are skipped rather than
   * asked to describe a picture they never received.
   */
  images?: TurnImage[];
}

export interface TurnImage {
  mime: "image/jpeg" | "image/png" | "image/webp";
  /** Raw base64, no data: prefix. */
  base64: string;
}

/**
 * Can this model read a picture? An allow-list: an unknown model is assumed
 * blind, because a text-only model handed a picture may answer anyway and
 * invent what it shows. Groq's vision page listed qwen/qwen3.8-27b on
 * 2026-12-25; the gpt-oss models are text only.
 */
export function canSeeImages(provider: ProviderName, model: string): boolean {
  if (provider === "anthropic") return model.startsWith("claude-");
  if (provider === "groq") return model === "qwen/qwen3.8-27b";
  return false;
}

/** A turn in the OpenAI-compatible shape. */
function openAiTurn(t: AgentTurn): { role: string; content: unknown } {
  if (!t.images?.length) return { role: t.role, content: t.content };
  return {
    role: t.role,
    content: [
      ...t.images.map((i) => ({ type: "image_url", image_url: { url: `data:${i.mime};base64,${i.base64}` } })),
      { type: "text", text: t.content },
    ],
  };
}

/** A turn in Anthropic's shape. */
function anthropicTurn(t: AgentTurn): { role: string; content: unknown } {
  if (!t.images?.length) return { role: t.role, content: t.content };
  return {
    role: t.role,
    content: [
      ...t.images.map((i) => ({ type: "image", source: { type: "base64", media_type: i.mime, data: i.base64 } })),
      { type: "text", text: t.content },
    ],
  };
}

/**
 * What a model call cost, as the provider reported it.
 *
 * MEASURED 2026-10-09: 8,060 enrichment jobs had run and nothing recorded
 * what any of them cost. Every provider returns a usage block and this
 * wrapper discarded it, so "what does an enriched profile cost?" — the
 * question behind every pricing decision — had no answer anywhere.
 *
 * Tokens are reported, never a price. A rate card belongs with whoever is
 * paying the bill and changes without warning; multiplying tokens by a
 * hardcoded figure here would produce a number that looks authoritative and
 * quietly goes wrong.
 */
export interface TokenUsage {
  inputTokens: number;
  outputTokens: number;
  /** Calls made, which is more than one whenever a tool round-trips. */
  calls: number;
}

export interface AgentResult {
  text: string;
  provider: ProviderName;
  model: string;
  /** True when a tool actually ran — useful for logging and tests. */
  usedTool: boolean;
  /**
   * Null when the provider reported nothing — which is NOT the same as zero,
   * and must not be recorded as a free call.
   */
  usage: TokenUsage | null;
}

/**
 * Read a usage block from either provider shape.
 *
 * OpenAI-compatible returns prompt_tokens/completion_tokens; Anthropic
 * returns input_tokens/output_tokens. Returns null when neither is present,
 * so an unreported call stays unknown rather than becoming a zero.
 */
export function readUsage(data: unknown): TokenUsage | null {
  const u = (data as { usage?: Record<string, unknown> } | null)?.usage;
  if (!u) return null;
  const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : null);
  const inTok = num(u.prompt_tokens) ?? num(u.input_tokens);
  const outTok = num(u.completion_tokens) ?? num(u.output_tokens);
  if (inTok === null && outTok === null) return null;
  return { inputTokens: inTok ?? 0, outputTokens: outTok ?? 0, calls: 1 };
}

/** Add a call's usage to a running total, preserving "never reported". */
export function addUsage(a: TokenUsage | null, b: TokenUsage | null): TokenUsage | null {
  if (!a) return b;
  if (!b) return a;
  return {
    inputTokens: a.inputTokens + b.inputTokens,
    outputTokens: a.outputTokens + b.outputTokens,
    calls: a.calls + b.calls,
  };
}

type RunTool = (name: string, args: Record<string, unknown>) => Promise<unknown>;

/**
 * Why a turn produced no answer.
 *
 * The caller needs this to stay honest. "The model was rate-limited" and "the
 * directory has no matches" are completely different facts, and a fallback that
 * reports the second when the first happened tells the user something untrue
 * about their own platform.
 */
export type FailureReason = "no_provider" | "rate_limited" | "auth" | "error";

/**
 * Classify an upstream HTTP status. 429 survives a retry only when the limit is
 * genuinely exhausted, and that must not be reported as a generic error — it is
 * temporary, and the user should be told to try again rather than told the
 * directory came up empty.
 */
function statusToReason(status: number): FailureReason {
  if (status === 429) return "rate_limited";
  if (status === 401 || status === 403) return "auth";
  return "error";
}

/**
 * Collected as providers are tried.
 *
 * Only the FIRST failure is kept. The preferred provider is the one the
 * deployment actually intends to use, so its reason is the actionable one — a
 * later fallback failing on a stale key would otherwise overwrite "rate limited"
 * with "auth" and point at the wrong problem entirely.
 */
interface Diag {
  reason?: FailureReason;
  /** Upstream status and body of the first failure, for the debug endpoint. */
  status?: number;
  detail?: string;
}

function note(diag: Diag, reason: FailureReason, status?: number, detail?: string) {
  if (diag.reason) return;
  diag.reason = reason;
  diag.status = status;
  diag.detail = detail;
}

// --- OpenAI-compatible (Groq, OpenRouter) -----------------------------------

// How many search-then-think cycles a single turn may take. One is too few:
// open models routinely search, find little, and refine the query — ending that
// turn on a tool call means no answer at all. Beyond a handful it's a loop.
const MAX_TOOL_ROUNDS = 3;

/**
 * POST with one retry when the provider says "too many requests".
 *
 * Free tiers are metered per minute, and a single assistant turn can be three
 * or four upstream calls, so a busy moment trips the limit routinely. Without
 * this the user gets the search-only fallback for no reason they can see.
 *
 * By default ONE retry, capped at 4s: a chat widget has someone waiting, and
 * a longer wait is worse than a fast degraded answer.
 *
 * A caller that is not a live chat (the Spotlight writer, a press of "Write
 * copy") can ask for more: MEASURED 2026-11-22, Groq's free tier asks for
 * 10-30s after a burst, so the 4s cap turned every busy minute into
 * "AI writing failed" even though waiting a little would have worked.
 */
export interface RetryPolicy { retries: number; maxWaitMs: number }
export const CHAT_RETRY: RetryPolicy = { retries: 1, maxWaitMs: 4000 };
/** For writing that a person waits on with a progress message, not a chat reply. */
export const PATIENT_RETRY: RetryPolicy = { retries: 2, maxWaitMs: 25000 };

export async function postWithRetry(url: string, init: RequestInit, label: string, policy: RetryPolicy = CHAT_RETRY): Promise<Response> {
  let res = await fetch(url, init);
  for (let attempt = 0; res.status === 429 && attempt < policy.retries; attempt++) {
    const header = Number(res.headers.get("retry-after"));
    const asked = Number.isFinite(header) && header > 0 ? header * 1000 : 1500 * (attempt + 1);
    const waitMs = Math.min(asked, policy.maxWaitMs);
    console.warn(`${label} rate-limited; retry ${attempt + 1}/${policy.retries} in ${waitMs}ms`);
    await res.text().catch(() => "");
    await new Promise((r) => setTimeout(r, waitMs));
    res = await fetch(url, init);
  }
  // Whatever comes back is final — the caller reads the status and degrades.
  return res;
}

const OPENAI_BASE: Record<string, string> = {
  groq: "https://api.groq.com/openai/v1/chat/completions",
  openrouter: "https://openrouter.ai/api/v1/chat/completions",
  openai: "https://api.openai.com/v1/chat/completions",
  zen: "https://opencode.ai/zen/v1/chat/completions",
};

async function runOpenAICompatible(
  cfg: ProviderConfig,
  system: string,
  turns: AgentTurn[],
  tools: ToolDef[],
  runTool: RunTool,
  maxTokens: number,
  diag: Diag,
  retry: RetryPolicy = CHAT_RETRY,
): Promise<AgentResult | null> {
  const key = Deno.env.get(keyNameFor(cfg.name)) || "";
  const url = OPENAI_BASE[cfg.name];

  const messages: any[] = [{ role: "system", content: system }, ...turns.map(openAiTurn)];
  const toolSpec = tools.map((t) => ({
    type: "function",
    function: { name: t.name, description: t.description, parameters: t.parameters },
  }));

  // Set when the host rejects a malformed tool call, so the loop knows the turn
  // is still recoverable.
  let toolFormatFailed = false;

  const call = async (withTools: boolean) => {
    const res = await postWithRetry(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${key}`,
        // OpenRouter asks for these; harmless on Groq.
        "HTTP-Referer": Deno.env.get("APP_BASE_URL") || "https://nowopenafrica.com",
        "X-Title": "NowOpen Africa",
      },
      body: JSON.stringify({
        model: cfg.model,
        max_tokens: maxTokens,
        messages,
        // Some OpenAI-compatible hosts reject an empty `tools` array, so send
        // the keys only when there are actual tools (e.g. translation has none).
        ...(withTools && toolSpec.length ? { tools: toolSpec, tool_choice: "auto" } : {}),
      }),
    }, cfg.name, retry);
    if (!res.ok) {
      const body = await res.text();

      // Llama-family models sometimes emit a function call as raw text
      // ("<function=search_platform={...}>") instead of structured tool_calls,
      // and the host rejects the whole request with 400 tool_use_failed. That
      // is a formatting slip, not a real failure: the model still knows the
      // answer. Losing the turn over it is the wrong trade, so the caller
      // retries with the tools withheld and gets a prose answer instead.
      if (res.status === 400 && body.includes("tool_use_failed")) {
        toolFormatFailed = true;
        console.warn(`${cfg.name} emitted a malformed tool call; answering without tools.`);
        return null;
      }

      note(diag, statusToReason(res.status), res.status, body.slice(0, 300));
      console.error(`${cfg.name} API error:`, res.status, body);
      return null;
    }
    return res.json();
  };

  let usedTool = false;
  /* Accumulated across tool round-trips: a job's cost is every call it made. */
  let usage: TokenUsage | null = null;

  for (let round = 0; round < MAX_TOOL_ROUNDS; round++) {
    const data = await call(true);
    usage = addUsage(usage, readUsage(data));
    if (!data) {
      if (!toolFormatFailed) return null;
      break; // recoverable — fall through to the tool-less call below
    }
    const msg = data.choices?.[0]?.message;

    if (!msg?.tool_calls?.length) {
      return { text: (msg?.content || "").trim(), provider: cfg.name, model: cfg.model, usedTool, usage };
    }

    usedTool = true;
    messages.push(msg);
    for (const tc of msg.tool_calls) {
      let args: Record<string, unknown> = {};
      try {
        args = JSON.parse(tc.function?.arguments || "{}");
      } catch {
        // A model can emit malformed JSON; an empty object still lets the tool
        // run its own validation rather than blowing up the whole turn.
      }
      const result = await runTool(tc.function?.name || "", args);
      messages.push({
        role: "tool",
        tool_call_id: tc.id,
        content: JSON.stringify(result),
      });
    }
  }

  // Out of rounds and still searching. Ask once more with the tools withheld so
  // the model has to answer in prose from what it already gathered — otherwise
  // the turn ends on a tool call with no text and the whole answer is lost.
  const final = await call(false);
  if (!final) return null;
  usage = addUsage(usage, readUsage(final));
  return {
    usage,
    text: (final.choices?.[0]?.message?.content || "").trim(),
    provider: cfg.name,
    model: cfg.model,
    usedTool,
  };
}

// --- Anthropic ---------------------------------------------------------------

async function runAnthropic(
  cfg: ProviderConfig,
  system: string,
  turns: AgentTurn[],
  tools: ToolDef[],
  runTool: RunTool,
  maxTokens: number,
  diag: Diag,
  retry: RetryPolicy = CHAT_RETRY,
  effort?: Effort,
): Promise<AgentResult | null> {
  const thinking = isThinkingClaude(cfg.model);
  // No temperature/top_p is ever sent: Claude 5 models reject them.
  const ceiling = thinking ? Math.max(maxTokens, THINKING_MIN_TOKENS) : maxTokens;
  const serverFallback = supportsServerFallback(cfg.model);
  const messages: any[] = turns.map(anthropicTurn);
  const toolSpec = tools.map((t) => ({
    name: t.name,
    description: t.description,
    input_schema: t.parameters,
  }));

  const call = async (withTools: boolean) => {
    const res = await postWithRetry("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-api-key": Deno.env.get("ANTHROPIC_API_KEY") || "",
        "anthropic-version": "2023-06-01",
        // A refused request is retried server-side on a model Anthropic picks
        // for the refusal category, instead of coming back empty.
        ...(serverFallback ? { "anthropic-beta": "server-side-fallback-2026-07-01" } : {}),
      },
      body: JSON.stringify({
        model: cfg.model,
        max_tokens: ceiling,
        system,
        ...(withTools && toolSpec.length ? { tools: toolSpec } : {}),
        ...(thinking && effort ? { output_config: { effort } } : {}),
        ...(serverFallback ? { fallbacks: "default" } : {}),
        messages,
      }),
    }, "anthropic", retry);
    if (!res.ok) {
      const body = await res.text();
      note(diag, statusToReason(res.status), res.status, body.slice(0, 300));
      console.error("Anthropic API error:", res.status, body);
      return null;
    }
    return res.json();
  };

  const textOf = (data: any) => (data.content || [])
    .filter((b: any) => b.type === "text")
    .map((b: any) => b.text)
    .join("\n")
    .trim();

  let usedTool = false;
  /* Accumulated across tool round-trips: a job's cost is every call it made. */
  let usage: TokenUsage | null = null;

  for (let round = 0; round < MAX_TOOL_ROUNDS; round++) {
    const data = await call(true);
    usage = addUsage(usage, readUsage(data));
    if (!data) return null;

    if (data.stop_reason === "refusal") {
      // HTTP 200 with no usable answer: say so, so the next provider is tried
      // and the reason is recorded rather than an empty "error".
      const category = data.stop_details?.category ?? "unknown";
      note(diag, "error", 200, `refusal (${category})`);
      return null;
    }
    if (data.stop_reason !== "tool_use") {
      return { text: textOf(data), provider: cfg.name, model: cfg.model, usedTool, usage };
    }

    usedTool = true;
    const blocks = (data.content || []).filter((b: any) => b.type === "tool_use");
    messages.push({ role: "assistant", content: data.content });
    const results = await Promise.all(
      blocks.map(async (b: any) => ({
        type: "tool_result",
        tool_use_id: b.id,
        content: JSON.stringify(await runTool(b.name, b.input || {})),
      })),
    );
    messages.push({ role: "user", content: results });
  }

  // See the note in the OpenAI-compatible path: withhold the tools to force a
  // written answer rather than losing the turn to another tool call.
  const final = await call(false);
  if (!final) return null;
  usage = addUsage(usage, readUsage(final));
  return { text: textOf(final), provider: cfg.name, model: cfg.model, usedTool, usage };
}

// --- diagnostics -------------------------------------------------------------

export interface ProbeResult {
  provider: ProviderName;
  model: string;
  ok: boolean;
  /** Upstream HTTP status, or null if the request never completed. */
  status: number | null;
  /** Upstream error body, truncated. Never contains the API key. */
  error?: string;
  /** Model ids the provider says are available — only fetched when the call failed. */
  availableModels?: string[];
}

/**
 * Make the smallest possible real call to the configured provider.
 *
 * Edge function logs aren't reachable from every CLI version, so without this
 * the only symptom of a bad key or a retired model id is the assistant quietly
 * answering from search. This turns that into an actual status code.
 */
export async function probeProviders(): Promise<ProbeResult[]> {
  const configured = resolveProviders();
  if (!configured.length) {
    return [{ provider: "none", model: "", ok: false, status: null, error: "No API key configured." }];
  }
  return await Promise.all(configured.map(probeOne));
}

async function probeOne(cfg: ProviderConfig): Promise<ProbeResult> {
  const base: ProbeResult = { provider: cfg.name, model: cfg.model, ok: false, status: null };

  try {
    if (cfg.name === "anthropic") {
      const res = await fetch("https://api.anthropic.com/v1/messages", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-api-key": Deno.env.get("ANTHROPIC_API_KEY") || "",
          "anthropic-version": "2023-06-01",
        },
        body: JSON.stringify({ model: cfg.model, max_tokens: 1, messages: [{ role: "user", content: "hi" }] }),
      });
      return res.ok
        ? { ...base, ok: true, status: res.status }
        : { ...base, status: res.status, error: (await res.text()).slice(0, 400) };
    }

    const key = Deno.env.get(keyNameFor(cfg.name)) || "";
    const res = await fetch(OPENAI_BASE[cfg.name], {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
      body: JSON.stringify({ model: cfg.model, max_tokens: 1, messages: [{ role: "user", content: "hi" }] }),
    });
    if (res.ok) return { ...base, ok: true, status: res.status };

    const error = (await res.text()).slice(0, 400);
    // A failed call is usually a dead key or a retired model id. Listing what
    // the provider actually offers separates those two cases immediately.
    let availableModels: string[] | undefined;
    try {
      const listUrl = OPENAI_BASE[cfg.name].replace("/chat/completions", "/models");
      const list = await fetch(listUrl, { headers: { Authorization: `Bearer ${key}` } });
      if (list.ok) {
        const body = await list.json();
        availableModels = (body.data || []).map((m: any) => m.id).sort();
      }
    } catch {
      // Best-effort only — the status and error above are the real signal.
    }
    return { ...base, status: res.status, error, availableModels };
  } catch (e) {
    return { ...base, error: String(e).slice(0, 400) };
  }
}

// --- entry point -------------------------------------------------------------

export type Effort = "low" | "medium" | "high";

/** One provider tried during a turn, for the usage ledger. */
export interface Attempt {
  provider: ProviderName;
  model: string;
  ok: boolean;
  ms: number;
  status?: number;
  detail?: string;
}

export type AgentOutcome =
  | ({ ok: true; attempts: Attempt[] } & AgentResult)
  | { ok: false; reason: FailureReason; status?: number; detail?: string; attempts: Attempt[] };

/**
 * Run one assistant turn against whichever providers are configured, in order.
 *
 * Always returns an outcome rather than null: the caller must be able to tell
 * "no model was reachable" from "the model answered nothing", because those
 * warrant different things being said to the user.
 */
export async function runAgent(
  system: string,
  turns: AgentTurn[],
  tools: ToolDef[] = [],
  runTool: RunTool = async () => ({ error: "no tools" }),
  opts: {
    maxTokens?: number;
    model?: string;
    retry?: RetryPolicy;
    /**
     * An explicit, ordered provider list (the gateway's task route). When
     * given it replaces the default order entirely; ASSISTANT_MODEL and the
     * opencode pin do not apply.
     */
    providers?: ProviderConfig[];
    effort?: Effort;
  } = {},
): Promise<AgentOutcome> {
  const maxTokens = opts.maxTokens ?? 1024;
  let providers = opts.providers ?? resolveProviders();

  // The AI Command Center forwards opencode/:* ids from its model picker. Those
  // ids only exist on OpenCode Zen, so a picked id pins the provider list to
  // Zen — and when no Zen key is configured the other providers still serve, so
  // an honest configured-provider reply comes back rather than a picker that
  // silently means nothing.
  if (!opts.providers && opts.model?.startsWith("opencode/")) {
    const zen = providers.find((p) => p.name === "zen");
    if (zen) providers = [{ ...zen, model: opts.model }];
  }

  if (turns.some((t) => t.images?.length)) {
    providers = providers.filter((p) => canSeeImages(p.name, p.model));
  }

  const attempts: Attempt[] = [];
  if (!providers.length) return { ok: false, reason: "no_provider", attempts };

  const diag: Diag = {};

  for (const cfg of providers) {
    const started = Date.now();
    // Per-attempt diagnosis, separate from `diag` which keeps the FIRST failure.
    const own: Diag = {};
    try {
      const result = cfg.name === "anthropic"
        ? await runAnthropic(cfg, system, turns, tools, runTool, maxTokens, own, opts.retry, opts.effort)
        : await runOpenAICompatible(cfg, system, turns, tools, runTool, maxTokens, own, opts.retry);
      if (result?.text) {
        attempts.push({ provider: cfg.name, model: cfg.model, ok: true, ms: Date.now() - started });
        return { ok: true, attempts, ...result };
      }
      if (!own.reason) note(own, "error", undefined, "empty answer");
      console.warn(`Provider ${cfg.name} gave no answer — trying the next one.`);
    } catch (e) {
      note(own, "error", undefined, String(e).slice(0, 200));
      console.error(`Provider ${cfg.name} threw:`, e);
    }
    attempts.push({
      provider: cfg.name, model: cfg.model, ok: false, ms: Date.now() - started,
      status: own.status, detail: own.detail,
    });
    if (own.reason) note(diag, own.reason, own.status, own.detail);
  }

  return { ok: false, reason: diag.reason ?? "error", status: diag.status, detail: diag.detail, attempts };
}
