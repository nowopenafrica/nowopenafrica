# NowOpen Global Growth Engine — audit, phase 1 build, operating manual

6 December 2026. Worktree `Latest Web UI Updates/nowopen-opportunity`, branch `opportunity-engine`, built on
production `925846e`. **Nothing is committed, applied or deployed.**

## 1. Architecture audit (what already exists)

The brief reads as greenfield. Most of the plumbing exists; the missing piece was an opportunity pipeline
with evidence rules and a founder approval gate.

| Brief module | Already in the product | Verdict |
|---|---|---|
| Agents, schedules, audit | `os_workforce` (24 agents), `workforce_runs`, pg_cron `tick_workforce()` every 15 min, `_shared/agents.ts` | Reuse. Agents may read, log and notify; never publish or message. |
| AI providers | `_shared/llm.ts` (Groq, OpenRouter, Anthropic, OpenCode Zen) | Reuse. **Anthropic key has no credit; Groq free tier is ~200k tokens/day and mostly spent by the chatbot.** Web research capacity today is a handful of searches a day. |
| Approvals | `os_approvals` (tied to work items), `ai_approvals` (tied to AI tool calls, 0 rows) | Neither carries benefit/risk/evidence/cost. New `growth_actions` table. |
| Partner / sponsor CRM | `os_partners` (`PartnershipCrm`) | **Contains seeded, invented rows** — see §5. Thin (name, type, note, stage). |
| Press CRM | `os_press` (`PressRoom`) | Seeded by its migration; check before relying on it. |
| Volunteers / ambassadors | `os_form_applications` (relationship `volunteer`, review statuses), Onboarding Command Centre | Reuse for phase 3. 6 live applications. |
| Business acquisition | `radar_candidates`, ClaimReach, `/nominate`, `/send-business`, AutoAcquire, Instagram intake, web search | Reuse. The funnel is the bottleneck: **14,841 open listings, 9 owner-claimed, 22 user accounts.** |
| Social / campaigns | `brand_social_*`, experiments, retention gate, Postiz | Reuse. Engagement is near zero (diagnosis 2026-12-05). |
| Africa Tour sponsors | `tour_*` + `os_partners` | Sponsor prospects now belong in `growth_opportunities` (kind `sponsor`). |

Honest positioning that follows from the numbers: NowOpen has a large imported directory and very little
owner adoption or audience yet. Sponsorship and investor material must sell founding visibility, category
exclusivity and measurable pilots, not reach.

## 2. What phase 1 adds

Migration `supabase/migrations/20261206040000_growth_opportunity_engine.sql`:

- **`growth_facts`** — the verified company-information repository. 22 questions seeded with **empty values**
  (legal name, CAC number, revenue to date, funding raised, team size, founder bio…). A fact is `verified` only
  with a value, a source and the signed-in admin who verified it; editing a verified value sends it back.
  `growth_live_facts()` counts listings, claimed listings and accounts from production rows, with labels that
  say exactly what is counted.
- **`growth_opportunities`** — funding, investor, sponsor, partner, media, event, community in one pipeline
  (DISCOVERED → … → WON/LOST/DECLINED). Deduplicated on organisation + title.
  The database refuses: *open/upcoming/rolling* without an http source and a check date; a fit score without
  reasoning; an estimate without its basis; amounts without currency; *won* without an outcome note;
  *submitted/contacted* without an approved outreach or submission action.
- **`growth_actions`** — tasks and the founder approval queue (action, reason, benefit, risks, evidence, cost,
  draft payload, autonomy level 1–4). Outreach, submissions, publishing, spending and contracts — and anything
  with a cost — always need approval. **Only a signed-in admin can approve; the service role (agents, cron)
  cannot.** Editing an approved action's content withdraws the approval.
- **`growth_opportunity_events`** — audit trail written by triggers; admins read it, nobody writes it directly.
- **`growth_daily_sweep()`**, pg_cron `nowopen-growth-daily-sweep` at 05:15 UTC (06:15 Lagos) — deterministic,
  no AI: closes passed deadlines, raises a "confirm it opened" task when an upcoming programme's date arrives
  (never marks anything open itself), raises a re-check task for sources older than 30 days, and notifies admins
  of deadlines inside 14 days (once a week per opportunity).
- **`growth_briefing()`** — the eight daily questions, answered from rows. Actuals and estimates never mix.
- RLS: admins only on everything.

App: admin section **Global Growth Engine** (`/admin-creator?section=growth-engine`, #37, Grow) →
`GrowthEngineCommand.tsx` with Briefing / Pipeline / Approvals / Facts. Rules mirrored in `src/lib/growthEngine.ts`.

## 3. Test results (6 Dec)

- Migration dry run against live inside `BEGIN … ROLLBACK`: **15/15 rule checks pass** (`scripts/check-growth-engine.sql`).
  The first run caught two real bugs, both fixed: a generated column is not yet computed inside a BEFORE trigger
  (so "done without approval" slipped through), and a NULL in an access guard let a caller through.
- Migration + first research cycle dry run: 5 opportunities, 5 verify tasks, 10 audit events; rolled back,
  live confirmed untouched.
- `src/lib/growthEngine.test.ts` 10 tests, `src/test/growthEngineCommand.smoke.test.tsx` 3 tests,
  `adminCreator.test.ts` updated (37 sections). `npm run verify:quick`: guards, typecheck, lint, tests pass.
- **Not tested:** the screen signed in against real tables (they do not exist until the migration is applied).

## 4. First funding research cycle — `scripts/growth-seed-2026-12-06.sql` (not applied)

All five are **unverified**: the research surfaced them mostly through third-party listings whose dates and
amounts disagree, which is exactly the recycled-list problem the brief warns about.

| Opportunity | What the sources say | Verify task |
|---|---|---|
| TEF Entrepreneurship Programme 2027 | Expected 1 Jan – 1 Mar 2027 from past cycles; one listing says 31 Mar; not announced | Check tefconnect.com |
| Nigeria Startup Act label (startup.gov.ng) | Free, 10 years; tax incentives changed with the Nigeria Tax Act 2025; seed fund reported undelivered | Confirm criteria and documents |
| AWS Activate Founders | Official guide: USD 1,000 (some up to 5,000), self-funded, founded < 10 years | Value depends on actual AWS use |
| Microsoft for Startups | Self-serve amounts conflict (USD 200 to 25,000) | Check official page |
| Google for Startups Accelerator: Africa | Cohort 10 closed Mar 2026; no 2027 intake announced | Join mailing list; check AI-first fit |

## 5. Outstanding blockers and decisions

1. **Go-ahead to apply** the migration (production write; there is no staging database) and, separately, the seed.
2. **Invented CRM rows.** `os_partners` holds rows seeded by its 2026-08-08 migration, including
   "Aurora Growth Fund — Late-stage funding conversations for the Creator Studio" (Investor) and others, shown as
   real in the Partnership CRM. That is exactly the "never invent investor interest" failure. Recommend deleting
   the seeded rows (or marking them as examples). `os_press` was also seeded; check it. Your call.
3. **The 22 company facts** need your answers before any application, deck or sponsor proposal can be drafted.
   Revenue in particular: the September revenue audit found 2 client-verified payments ($50) and none
   webhook-verified; re-check before stating any figure.
4. **AI research capacity.** Anthropic has no credit; Groq's free tier is nearly spent daily by the chatbot.
   Autonomous discovery (phase 2) needs either Anthropic credit or a paid Groq tier. Cost is a founder decision.
5. Paystack webhook still unregistered (blocks any verified-revenue fact).

## 6. What is genuinely autonomous vs human

| Autonomous today (once applied) | Requires you |
|---|---|
| Daily sweep: deadline closing, re-check tasks, deadline alerts | Verifying every opportunity's official page |
| Briefing computed from rows | Answering and verifying company facts |
| Audit trail of every stage and decision | Approving any outreach, submission, publication, spend or contract |
| | Sending/submitting (approval records the decision; it sends nothing) |
| | Every relationship: intros, meetings, negotiation |

Discovery agents, document drafting and approved sending do not exist yet (phases 2–4).

## 7. Deployment (on go-ahead)

1. `npx supabase db query --linked -f supabase/migrations/20261206040000_growth_opportunity_engine.sql`
2. Ledger: `insert into supabase_migrations.schema_migrations (version, name) values ('20261206040000', 'growth_opportunity_engine') on conflict do nothing;`
3. `npm run check:drift`, then `npx supabase db query --linked -f scripts/check-growth-engine.sql` (rolls back).
4. Optional: `scripts/growth-seed-2026-12-06.sql`.
5. `npm run verify`, commit, `npx vercel --prod --yes` from this worktree (built on prod `925846e`); confirm the
   bundle hash changed and open the section signed in.

## 8. Operating manual (daily, ~15 minutes)

1. Open Global Growth Engine → **Briefing**. Read the eight answers.
2. **Approvals**: approve, reject or defer each outward action. Approval records your decision; you (or a later
   approved workflow) do the sending, then mark it done.
3. **Pipeline**: work the verify tasks — open the official page, set availability, dates, eligibility and the
   check date. Add new finds with their source.
4. Weekly: **Facts** — answer what's missing; re-verify anything that changed.

## 9. 30-day plan (controlled sprint)

- **Week 1:** apply; answer the 22 facts; verify the five seeded opportunities; clean the invented CRM rows; add
  Africa Tour sponsor prospects as `sponsor` opportunities (unverified until researched).
- **Week 2 (phase 2 start):** Funding Scout edge function on the workforce schedule — checks a fixed list of
  official source pages (startup.gov.ng, TEF, Google, AWS, Microsoft, AfDB, Mastercard Foundation, MEST,
  Catalyst Fund…) and proposes `verify` tasks on change. Proposes only; never sets availability.
- **Week 3:** document drafting from verified facts only (`factsForDocument` returns missing keys to you instead
  of inventing them): investor brief, sponsor proposal for the Africa Tour pilot, grant answers.
- **Week 4:** review: opportunities verified, applications submitted, responses, time spent. Decide whether to
  fund AI capacity and move any low-risk action to autonomy level 4.

## 10. Recommended next investments

1. Anthropic credit (or paid Groq) for research and drafting — small, metered, behind the existing budgets.
2. A staging Supabase project — every local test writes to production today.
3. Owner claims before audience: 9 of 14,841 listings claimed is the number investors and sponsors will ask about.
