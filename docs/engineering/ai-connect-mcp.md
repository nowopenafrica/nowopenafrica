# NowOpen AI Connect — MCP server (public; phase 3: draft links)

Endpoint: `https://www.nowopenafrica.com/mcp` (vercel.json rewrites it to `api/mcp.ts`). Page: `/ai-connect`.
Plan and audit: `Documents\Claude\docs\AI_CONNECT_MCP_PLAN_2026-12-06.md`.

## Files

| File | Role |
|---|---|
| `api/mcp.ts` | Vercel function. `createMcpHandler` from `@modelcontextprotocol/server` 2.4.0: 2026-07-28 stateless protocol plus 2025-era stateless fallback from one factory. CORS, 64 KiB body cap, per-instance rate limit (60/min/IP), one log line per tool call (no query text, no message text, no IP). |
| `src/lib/mcp/server.ts` | Tool registry: names, descriptions, zod input schemas, annotations, server instructions. |
| `src/lib/mcp/publicData.ts` | The reads. Anon key only; field whitelists; text hygiene; paging caps. |
| `src/lib/mcp/draftLink.ts` | Draft links, shared by the server and the pages: fragment format, cleaning, contact-detail removal, reading and clearing. |
| `src/lib/mcp/catalogue.ts` | Tool list for `/ai-connect`; a test keeps it equal to the server's. |
| `src/test/mcpPublicData.test.ts` | Filters, whitelist, wording parity with `promote/trust.ts`, paging, protocol, draft links, no privileged keys. |
| `scripts/mcp-local.ts` | `npx vite-node scripts/mcp-local.ts` → `http://localhost:8787/mcp` against the (shared, live) database. |

## Tools

Read: `search_businesses`, `get_business_profile`, `get_business_categories`, `search_creative_services`, `search_advertising_placements`, `get_advertising_placement`.

Draft links: `prepare_business_enquiry`, `prepare_placement_enquiry`, `start_claim`, `start_listing`. Each reads the listing (public filter), then returns a NowOpen URL with `#draft=...`:

| Fragment | Page | What opens |
|---|---|---|
| `#draft=enquiry&message=` | `/<handle>` or `/businesses/<id>` | `EnquiryModal` with the message (`initialMessage`) |
| `#draft=enquiry&message=` | `/adverts/<id>` | `PlatformEnquiryModal` with the message |
| `#draft=claim` | business profile | `ClaimBusiness` form (sign-in first if needed; `autoOpen`) |
| `#draft=listing&name=&category=&city=&country=` | `/add-business` | the form, pre-filled; an unfinished saved draft wins |

## Why draft links and not OAuth (decided 2026-12-06)

Supabase's OAuth 2.1 server issues full user JWTs (scopes are only openid/email/profile/phone) and 27 edge functions accept any user JWT, payments and social publishing among them. An AI client holding one could do anything the user can. Draft links give the assistant no NowOpen credential at all: the person submits every action in their own browser.

## Rules (do not break)

- Businesses: `is_listable=eq.true&profile_state=eq.published` on every read.
- Creative services = `businesses` in `CREATIVE_CATEGORIES`. Never `media_services` (invented rows). "Arts & Culture" is excluded: on live rows it is museums.
- Placements: `lifecycle not in (rejected, archived, pending_review)`; price always carries its basis; availability wording mirrors `trust.ts` and a test keeps them equal; stock photos flagged (`is_stock_photo`).
- A failed read is a tool error ("temporarily unavailable"), never an empty list.
- Page size ≤ 25, offset ≤ 100.
- No service-role or secret key anywhere in the MCP path (tested).
- Drafts live in the URL fragment, never the query string (browsers do not send fragments to servers). Email addresses and phone numbers are removed from drafted messages on the server and again in the browser. Pages clear the fragment once read. Fragment text only ever lands in editable form fields.
- No tool sends, submits, claims, books or pays.

## Not yet

- Showing a person's own businesses or enquiries to an assistant: needs a credential narrower than a Supabase user JWT.
- Durable analytics table; today Vercel logs carry `{"mcp": tool, ok, ms, results}` lines.