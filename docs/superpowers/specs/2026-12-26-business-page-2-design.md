# Business page 2.0: design

> **Changed by the founder, 26 December 2026. This section governs; where the text below says the new page replaces the profile, it no longer applies.**
>
> 1. The profile page stays. The design below is a second page at `/<username>/website` (or `/businesses/<id>/website`), reached from an **Open Digital Website** button in the row with Keep, Call and WhatsApp.
> 2. The profile page gets its own tidy-up: phone buttons no longer covered, one Verified badge, calmer button colours, price lists set out, empty tabs not offered, story first, no empty activity box, no zero statistics.
> 3. The profile stays the canonical page for search. Crawlers asking for `/website` are given the profile.
> 4. Demo listings have no website page. Owner controls and own web addresses come later.


**Why.** The profile should stand as a business's own professional site. Approved by the founder on 2026-12-26 from a clickable mockup ("Build the new page").

**Goals.** One scrolling page. The business's name, colour and menu lead; NowOpen is a slim line. A section exists only when it has content. One status answer everywhere. It must look good for the 14,860 listings with no owner.

**Must not change.** The 31 trade layouts, booking, cart, Pay, reviews, Updates, share links, `?tab=`, `?product=`, `?update=`, `?watch=`, draft links, telemetry, crawler pages, photo credit and stock-photo labels.

**Approaches.** (1) Tidy the tabs: quick, still a directory. (2) One own-site page for every trade: **chosen**. (3) A website builder: little use while 11 businesses have an owner.

**Decisions**
- Hero: owner's video fills the screen under the headline. A photo is never covered by text, because many covers already contain lettering. Stock or missing cover: the name set large on the page colour.
- Colour: `businesses.brand_color` when it exists, else a colour for the trade. Always darkened until white text passes 4.5:1. Never described as "your brand colour" unless the owner set it.
- Prices: a line followed by a price line is an offer. If the text does not fit that shape it is shown as written. No line is ever dropped.
- Suggested-only services/products become one "What to ask for" list, labelled as unconfirmed.
- Trust score shows once at least one check is confirmed. Otherwise one plain sentence.
- Live stays on every listing (founder's rule): full section when there are streams, one folded line when not.
- New, voice and chat buttons leave phones on this page; the NowOpen menu button brings the full site menu back.

**Not in this stage.** Owner controls (colour, order, main button), own web address, deployment.
