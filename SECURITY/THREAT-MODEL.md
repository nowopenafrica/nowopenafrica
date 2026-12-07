# Threat model (STRIDE)

Scope: the web platform, its Supabase backend, the edge functions, integrations and the
developer PC. Risk IDs refer to `RISK-REGISTER.md`.

## Actors

| Actor | Capability | Main targets |
|-------|-----------|--------------|
| Anonymous internet user / bot | anon key (public), any HTTP | Public RPCs, anonymous-write tables, scraping, storage |
| Registered user (free signup) | `authenticated` JWT | Storage buckets, own-row UPDATE policies, credits, other users' data (IDOR) |
| Business owner / member | Ownership rows | Other businesses, verification columns, paid features without paying |
| Compromised admin account | `is_admin()` | Everything |
| Malicious insider / editor | Staff role | Moderation, customer data |
| Payment attacker | Tampered checkout or webhook | Plans and credits for free, replayed webhooks |
| AI / MCP client, prompt injection | Public `/mcp`, text inside listings | Misleading output, draft links |
| Supply chain | npm, GitHub Actions, Deno imports | Build and runtime code |
| Developer-PC compromise | Linked CLI, Vercel CLI, `.env.social` | Direct production access |

## STRIDE by asset

| Threat | Example against NowOpen | Current control | Gap |
|--------|------------------------|-----------------|-----|
| **S**poofing | Admin account takeover with a reused password | Supabase Auth, `/security` MFA available | No admin MFA (S-02). Dormant admins (S-08). |
| | Forged webhook | Paystack and WhatsApp HMAC | — |
| | Forged live caption | — | S-09 |
| | Fake workforce alert | — | `record_scheduled_run` is public (S-01) |
| **T**ampering | Overwrite listing fields | Owner RLS + `guard_claimed_profile_edits` | `_apply_proposal_write` is public (S-01) |
| | Replace or delete homepage videos | — | S-03 |
| | Self-grant admin | `guard_user_role_column` + CHECK | — |
| | Grant self credits or plans | Server pricing, frozen intents, ledger constraints | Live mode not yet exercised (S-10) |
| **R**epudiation | Admin denies a change | `audit_log` on core admin actions | Owner-side actions aren't audited. Logs live in the same DB the admin controls. |
| **I**nformation disclosure | Internal metrics and AI spend | RLS | Definer views (S-07). Facts RPCs (S-01). |
| | Verification documents | Private bucket, folder-scoped | — |
| | Secrets in the bundle | Only `VITE_*` public values | Pexels key (S-16) |
| **D**enial of service | Spam anonymous inserts | Hashed-IP rate limits on 9 tables | 8 more tables (S-14). Hijacked enrichment queue (S-01). No WAF rules (Hobby). |
| | Dependency DoS | — | ws and react-router advisories (S-11) |
| **E**levation of privilege | anon → owner-rights function | search_path pinned everywhere | 13 unguarded functions (S-01). Default EXECUTE for anon (S-15). |
| | Business member → other business | `is_business_member` / `has_business_role` | Per-role UI gating unfinished (2026-07-29 note) |

## AI and MCP specifics

- `/mcp` is read-only and public. Draft-link tools return URLs with `#draft=`, which hold
  no contact details and are cleared on read. A model can't submit, pay or claim through
  them. The user has to act on the page.
- Listing text reaches AI clients and the in-app chatbot. Treat it as hostile input. The
  server instructions say so, and no tool takes an action on the strength of it.
- OAuth for AI clients was refused on purpose. Supabase tokens are full user JWTs that 27
  edge functions accept.
- Internal AI agents (the workforce) may read, log and notify. They never publish,
  message, approve or change a business (`_shared/agents.ts`).

## Highest-value attack paths, ranked

1. Phish an admin password → full platform control. **(S-02)**
2. Anonymous RPC → tamper listings, hijack the enrichment queue, spoof alerts. **(S-01)**
3. Free account → delete hero videos or host malicious files. **(S-03, S-06)**
4. Developer-PC compromise → linked CLI → production SQL. Protect the PC: disk
   encryption, OS updates, no shared logins.
5. Data loss with no confirmable backup. **(S-04)**
