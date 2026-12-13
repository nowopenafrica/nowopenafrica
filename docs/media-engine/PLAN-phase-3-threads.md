# Media Engine Phase 3a: Threads on the cloud engine

> For agentic workers: executed inline (superpowers:executing-plans), founder chose Native.

**Goal:** Threads posts go out from the cloud publisher, with NowOpen's own Threads account connected by OAuth, and the office-PC Postiz lane for Threads retired.

**Architecture:** Threads joins the existing brand OAuth flow (`social-auth`, `brand_social_connections`, encrypted tokens) as a fifth provider. The publisher already has `publishThreads`; it now takes its token from the connection (env secrets stay as a fallback). Long-lived Threads tokens last 60 days and can only be refreshed while still valid, so the publisher refreshes them when 7 days or fewer are left. The founder flips the route with the existing "Publish Threads directly" switch.

**Spec:** docs/media-engine/DESIGN.md (Phase 3: "per-channel native moves ... Threads token refresh, removing the Postiz lanes").

## Global constraints
- Never fake a connection: Threads shows "Connect" until a real OAuth round trip stores a token.
- One route per channel: the PC lane stops before the cloud route takes Threads.
- Tokens never reach the browser; stored encrypted (`encryptToken`).

## Review Focus
1. Token expiry: a 60-day token that is never refreshed dies silently. The refresh must start at 7 days left, and the monitor already alerts at 7 days.
2. Short-lived token stored by mistake (1 hour). The exchange must swap it for a long-lived token (`th_exchange_token`).
3. Double posting during the switch: PC lane and cloud route both reading pending Threads variants.

## Tasks
### Task 1: Provider and contract tests
- `src/test/socialOauth.contract.test.ts`: Threads authorize URL is `https://threads.net/oauth/authorize` with `threads_basic` and `threads_content_publish`; exchange calls `th_exchange_token`; refresh calls `th_refresh_token`; `social-auth` lists threads as a brand provider and names `THREADS_APP_ID`/`THREADS_APP_SECRET`; publisher reads `brandToken("threads")`.
- `src/lib/brandPublish.test.ts`: `providerForChannel('threads') === 'threads'`.
- Implement in `supabase/functions/_shared/social.ts`, `social-auth/index.ts`, `src/lib/brandPublish.ts` (+ sync), `brand-social-publish/index.ts` (token from connection, 7-day refresh lead for threads), `BrandConnections.tsx` (Threads row).
- Migration `20261213130000_media_engine_threads_provider.sql`: provider check allows `threads`.

### Task 2: Deploy
- Apply migration + ledger; deploy social-auth, brand-social-publish, brand-social-dispatch, brand-social-generate, brand-social-planner, brand-social-monitor (all `_shared` importers touched); site deploy.

### Task 3: Founder steps, then switch
- Founder: Meta app > add "Access the Threads API" use case; scopes threads_basic + threads_content_publish; redirect URI `https://wvayqqfqqocwjripugnb.supabase.co/functions/v1/social-auth?action=callback&provider=threads`; add @nowopenafrica as Threads Tester and accept the invite in Threads; set secrets `THREADS_APP_ID`, `THREADS_APP_SECRET`; press Connect Threads.
- Then: PC lane off (`THREADS = set()` in postiz-network.py, backup first), turn on "Publish Threads directly", confirm 3 live posts with attempt rows `sent`.
