# Asset inventory and attack surface

Snapshot taken 2026-12-07 from `cdd9cee` and the production catalogue. Secret **names**
only. Values are never recorded here.

## Infrastructure

| Asset | Detail | Owner of the configuration |
|-------|--------|---------------------------|
| Domain | `www.nowopenafrica.com` (the bare host 308-redirects to www) | DNS registrar |
| Frontend hosting | Vercel project `prj_WbR7…`, Hobby plan, deployed with the CLI (`npx vercel --prod`), not git | Vercel dashboard |
| Serverless | 10 Vercel functions in `api/` (Hobby cap: 12), plus `middleware.ts` (`/health`) | repo |
| Backend | One Supabase project `wvayqqfqqocwjripugnb`, Pro plan. **Also used by local development.** | Supabase dashboard |
| Edge functions | 49 functions plus `_shared` | repo + `supabase secrets` |
| Scheduled jobs | 25 pg_cron jobs (workforce, enrichment, discovery, social publish, credits sweeps…) and the Windows task "NowOpen nightly backup" | DB / this PC |
| Self-hosted | Postiz (social scheduling) on this PC; Truehost cPanel backup host | this PC / Truehost |
| CI | GitHub Actions `ci.yml`: `npm ci`, build, `verify` | repo |

## Application surface

**Frontend.** About 75 routes in `src/App.tsx`, mapped in `NOWOPEN_ROUTE_MAP.md`. The
privileged ones are `/admin` (tabs gated by `src/lib/permissions.ts`), `/admin/credits`,
`/admin/business-intelligence`, `/admin-creator`, plus `/dashboard`, `/studio`, `/wallet`
and `/security`. Client gating is UX only. The database enforces access.

**Vercel functions.**
- `api/mcp.ts`: public MCP server, read-only tools plus draft links.
- `api/business/[slug]`, `api/project/[slug]`, `api/r/[id]`, `api/live/[id]`,
  `api/marketing.ts`: crawler HTML.
- `api/acquire/[source]`: inbound acquisition.
- `api/discovery.ts`, `api/sitemap.xml.ts`, `api/llms.txt.ts`.
- `/sb-fn/*` is a rewrite proxy to the Supabase functions.

**Edge functions, by authentication.**

| Auth model | Functions |
|-----------|-----------|
| Provider HMAC signature | `paystack-webhook`, `whatsapp-webhook` |
| `x-automation-key` (fail closed) | `run-automations`, `run-workforce`, `enrich-business`, cron paths of `brand-social-*` |
| User JWT + `is_admin()` | `social-auth`, `whatsapp-inbox`, `brand-social-*`, `admin-user-support`, `ai-command`, selftests |
| User JWT | `payment-checkout`, `initialize-transaction`, `verify-payment`, `generate-profile`, `generate-image`, `social-publish`, `spotlight-write`, … |
| Public by design | `spotlight-public`, `chatbot`, `instagram-intake` (anonymous intake has its own checks) |

Gateway JWT verification is off (`verify_jwt = false`) for 14 functions, and each of
those authenticates itself. Verified 2026-12-07.

## Data assets, by sensitivity

| Class | Tables (examples) | Protection |
|-------|-------------------|-----------|
| Credentials / config | `private_config`, social OAuth tokens | RLS with no policies; service role only |
| Identity / PII | `users`, `auth.users`, `login_events`, enquiries, bookings, `create_orders`, WhatsApp threads | Owner or staff RLS |
| Ownership / trust | `businesses` (user_id, claim, verification columns), `business_members`, claims | RLS + guard triggers |
| Money | `payment_intents`, `payment_webhook_events`, `credit_wallets`, `credit_transactions`, `noc_ledger_lines`, `noc_accounts` | RLS + freeze triggers + deferred ledger constraints |
| Audit | `audit_log`, `workforce_runs` | Admin read only |
| Files | 9 buckets: `verification-docs`, `plan-artwork`, `create-artwork`, `business-updates` and `design-assets-intake` private; `business-images`, `hero-videos`, `social-media` and `design-assets` public | storage.objects policies |

## Third parties

Paystack (payments, TEST mode). Planned: Flutterwave and 6 other gateways. Grey
(treasury, no checkout). Meta: WhatsApp Cloud API, Instagram Graph, Facebook. Postiz,
OneUp, Zoho. Groq and other LLM providers through `_shared`. Pexels. Wikidata. Google
Places. bigdatacloud. open.er-api. Resend or SMTP for email.

## Trust boundaries

1. **Browser → Supabase REST/RPC.** The anon key is public, so every grant to `anon` or
   `authenticated` is internet-facing. RLS and function-level checks are the boundary.
2. **Browser → edge functions.** A user JWT, the automation key, or nothing.
3. **Provider → webhooks.** Must pass an HMAC.
4. **AI / MCP clients → `/mcp`.** Public read-only. Results contain third-party text, and
   the server instructions mark it as data.
5. **Edge functions and cron → database.** Service role. Bypasses RLS, so these are
   trusted code paths.
6. **Developer PC → production.** `npm run dev`, the linked CLI and the Vercel CLI all
   reach production directly. This PC is a production credential holder.
