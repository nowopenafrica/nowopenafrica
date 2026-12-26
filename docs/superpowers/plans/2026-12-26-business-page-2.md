# Business page 2.0 Implementation Plan

> **Changed by the founder, 26 December 2026. This section governs; where the text below says the new page replaces the profile, it no longer applies.**
>
> 1. The profile page stays. The design below is a second page at `/<username>/website` (or `/businesses/<id>/website`), reached from an **Open Digital Website** button in the row with Keep, Call and WhatsApp.
> 2. The profile page gets its own tidy-up: phone buttons no longer covered, one Verified badge, calmer button colours, price lists set out, empty tabs not offered, story first, no empty activity box, no zero statistics.
> 3. The profile stays the canonical page for search. Crawlers asking for `/website` are given the profile.
> 4. Demo listings have no website page. Owner controls and own web addresses come later.


**Goal:** Replace the tabbed profile with one own-site page. **Spec:** `../specs/2026-12-26-business-page-2-design.md`

**Architecture:** Pure rules in `src/lib/businessPage/`, presentation in `src/components/businessPage/`. `BusinessDetail.tsx` keeps loading, handlers, media block, trade layouts and dialogs.

**Constraints:** relative imports, px touch sizes (44px), Coolvetica only, dark mode, `motion-safe`, no invented claims.

**Review focus:** hours past midnight; a price list that is not a price list; a pale owner colour; a failed content read; a `?tab=` link to a section that is not there.

- [x] 1. Holiday rule: `publicOpenState` never closes a business without hours (`holidays.test.ts`)
- [ ] 2. `theme.ts`: `pageColour(business): string`, `pageVars(hex): CSSProperties`
- [ ] 3. `priceLadder.ts`: `parsePriceLadder(text): Offer[] | null`, `lowestPrice(offers): string | null`
- [ ] 4. `dayBar.ts`: `dayBar(business, now): { segments, nowPct, clock } | null`
- [ ] 5. `pageRules.ts`: `heroKind`, `isManaged`, `isSuggestedOnly`
- [ ] 6. Components: Section, BusinessBar, PageHero, DayBar, FactRow, PriceList, AskList, StorySections, PlatformStrip
- [ ] 7. Recompose `BusinessDetail.tsx`; `?tab=` scrolls to a section; update the tests that described tabs
- [ ] 8. Browser check: owner, restaurant, hotel, unclaimed, sample, dark, phone; then `npm run verify` and `npm run build`
