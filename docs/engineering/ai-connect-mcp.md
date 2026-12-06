# NowOpen AI Connect — MCP server (phase 1: public, read-only)

Endpoint: `https://www.nowopenafrica.com/mcp` (vercel.json rewrites it to `api/mcp.ts`).
Plan and audit: `Documents\Claude\docs\AI_CONNECT_MCP_PLAN_2026-12-06.md`.

## Files

| File | Role |
|---|---|
| `api/mcp.ts` | Vercel function. `createMcpHandler` from `@modelcontextprotocol/server` 2.4.0: 2026-07-28 stateless protocol plus 2025-era stateless fallback from one factory. CORS, 64 KiB body cap, per-instance rate limit (60/min/IP), one log line per tool call (no query text, no IP). |
| `src/lib/mcp/server.ts` | Tool registry: names, descriptions, zod input schemas, read-only annotations, server instructions. |
| `src/lib/mcp/publicData.ts` | The reads. Anon key only; field whitelists; text hygiene; paging caps. |
| `src/test/mcpPublicData.test.ts` | 21 tests: filters, whitelist, wording parity with `promote/trust.ts`, paging, protocol (initialize, tools/list, errors), no privileged keys. |
| `scripts/mcp-local.ts` | `npx vite-node scripts/mcp-local.ts` → `http://localhost:8787/mcp` against the (shared, live) database. |

## Tools

`search_businesses`, `get_business_profile`, `get_business_categories`, `search_creative_services`, `search_advertising_placements`, `get_advertising_placement`.

## Rules (do not break)

- Businesses: `is_listable=eq.true&profile_state=eq.published` on every read.
- Creative services = `businesses` in `CREATIVE_CATEGORIES`. Never `media_services` (invented rows). "Arts & Culture" is excluded: on live rows it is museums.
- Placements: `lifecycle not in (rejected, archived, pending_review)`; price always carries its basis ("indicative · published rate card" for the 97 imported rows); availability wording mirrors `trust.ts` and a test keeps them equal; stock photos flagged (`is_stock_photo`), for business covers too.
- A failed read is a tool error ("temporarily unavailable"), never an empty list.
- Page size ≤ 25, offset ≤ 100.
- No service-role or secret key anywhere in the MCP path (tested).

## Not yet

- `/ai-connect` page (phase 2). The server's `websiteUrl` points at the homepage until it exists.
- OAuth via Supabase OAuth 2.1 server + signed-in tools (phase 3). Needs the founder to enable it in the Supabase dashboard.
- Durable analytics table (phase 4); today Vercel logs carry `{"mcp": tool, ok, ms, results}` lines.
