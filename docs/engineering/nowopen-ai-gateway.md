# NowOpen AI gateway (Phase 1, live 19 Dec 2026)

Every AI feature asks for work by **task**, not by model. The gateway picks the model, falls back when one fails, keeps to a daily budget, and logs what each call cost.

## How a call flows

`edge function` → `runTask(task, system, turns)` in `supabase/functions/_shared/nowopenAi.ts`
→ reads `ai_task_routes` (cached 60 s) → `planRoute()` in `_shared/aiGateway.ts` drops models that are off, have no key, or cost money once the day's budget is spent
→ `runAgent()` in `_shared/llm.ts` tries the rest in order
→ one row in `ai_usage` (tokens, `cost_usd`, latency, user, ref, every attempt).

A task with no route row uses llm.ts's built-in order (Groq, OpenRouter, Anthropic, Zen), so moving a function onto the gateway can't make it go dark.

## Tables (migration 20261219120000)

| Table | What it holds | Who can read |
| --- | --- | --- |
| `ai_text_models` | Text models with price per million tokens, source and date. NULL price = unknown, never free. | Admins |
| `ai_task_routes` | Task → ordered models, token ceiling, Claude effort, daily USD cap, on/off | Admins (read + update) |
| `ai_usage` | One row per gateway call | Admins; only edge functions write |

Budgets reset at midnight Lagos time. If the ledger can't be read, or a full 1,000-row page of today's priced calls comes back, spend counts as unknown and only free models run.

## Tasks live today

Every text-AI feature runs through the gateway (migrations 20261219120000, 20261219130000 and 20261219160000). Every route falls back to three free Groq models in order: GPT-OSS 120B, GPT-OSS 20B, Qwen 3.8 27B. Groq counts its free daily limit per model, so each one adds answers (on 12-19, gpt-oss-120b allowed 100 requests a day). The Intelligent Importer's three routes (importer.*) were added by that feature's own migration.

| Task | Function(s) | First choice | Effort | $/day |
| --- | --- | --- | --- | --- |
| `business.describe` | generate-profile (1 NOC) | Haiku 5.5 | low | 2 |
| `business.enrich` | enrich-business | Haiku 5.5 | low | 3 |
| `business.recategorise` | recategorise-businesses | Haiku 5.5 | low | 1 |
| `search.assistant` | chatbot (web, Live, mobile) | Haiku 5.5 | low | 3 |
| `platform.command_centre` | ai-command (its model picker overrides the route) | Opus 5.5 | medium | 3 |
| `create.concept_ideas` | create-concept-ideas (not deployed) | Opus 5.5 | medium | 2 |
| `media.social_post` | brand-social-generate | Haiku 5.5 | medium | 1 |
| `media.spotlight_write` | spotlight-write, spotlight-autopilot | Haiku 5.5 | low | 1 |
| `media.spotlight_public` | spotlight-public | Haiku 5.5 | low | 1 |
| `media.translate_caption` | translate-caption | Haiku 5.5 | low | 1 |
| `operations.whatsapp_reply` | whatsapp-inbox | Haiku 5.5 | low | 1 |

If every cap were used in full, the most it can spend is $19 a day. The function's own token limit wins over the route's default. A model picked by hand (the Command Centre picker, an enrichment job's `model`) bypasses the route.

## Adding a task

1. Insert a row in `ai_task_routes` (task name `department.verb_noun`). Do this in a migration, or in the admin panel once a row exists.
2. In the function, replace `runAgent(` with `taskAgent("dept.task")(`; the arguments stay the same. Or call `runTask("dept.task", system, turns, { userId, ref })` directly.
3. Redeploy that function. Anything in `_shared/` only reaches a function when it is redeployed.

## Claude specifics (llm.ts)

- The default Anthropic model is `claude-opus-5-5`. Claude 5 models think adaptively. Thinking counts inside `max_tokens`, so these calls get at least 4,096 tokens.
- A route's `effort` is sent as `output_config.effort`. No `temperature` is ever sent, because Claude 5 rejects it.
- Opus and Sonnet 5.5 send `fallbacks: "default"` (beta `server-side-fallback-2026-07-01`), so a refused request is retried on another model by Anthropic. Haiku has no server-side fallback.
- A `refusal` stop is recorded as a failed attempt and the next provider is tried.

## Admin

`/admin-creator?section=ai-command` shows the **NowOpen AI gateway** panel, above the image/video model registry. From there you can edit routes and see the last 7 days of calls and cost. It reads from the database only; it never calls a model.

## Credentials

Production uses `ANTHROPIC_API_KEY` (Supabase secret), billed to the Anthropic Console organisation. That's separate from any claude.ai or Claude Code subscription. As of 19 Dec 2026 that organisation has **no credit balance**: the first live call got "credit balance is too low" and Groq answered instead. Top up under Billing at platform.claude.com. No code change is needed; the next call uses Claude.

## Phase 2: jobs, monitoring, history (2026-12-19)

- **Queue** `ai_jobs` (migration 20261219180000). Server code calls
  `enqueueTask(db, {task, system, turns, ref, idempotencyKey}, "server")` from
  `_shared/aiJobs.ts`; the same task + key returns the first job.
- **Worker** `ai-jobs` edge function. pg_cron `nowopen-ai-jobs` runs
  `tick_ai_jobs()` every minute and calls it only when a job is due.
  `ai_job_claim` leases one job (SKIP LOCKED, 240 s). A job whose worker died is
  taken back when its lease runs out; after `max_attempts` it fails with
  "interrupted on every attempt". Retries (1, 5, 15 min) only for
  `rate_limited` / `error`; `no_provider` and `auth` fail at once.
  A failed job's `error` lists what every provider said.
- **Monitor** `ai_monitor(p_days)` (admin only): spend against each task's cap,
  failures, provider health over 24 h, queue counts.
  `my_ai_activity()` gives a signed-in person their own history, without prompts.
- **Panel**: Admin Creator → AI command → "AI operations" (Monitor / Jobs / History).
- **Verified live**: queued job ran via cron; an expired-lease job was taken
  back and succeeded on try 2; an exhausted job failed without a model call;
  no key → 401, anon key → 403.
- **Not built**: automatic task classification. Every call already names its
  task, so a classifier would only add a model call and a way to be wrong.
- Rollback: see the migration header.
