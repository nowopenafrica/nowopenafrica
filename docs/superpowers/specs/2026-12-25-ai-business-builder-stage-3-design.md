# AI Business Builder, stage 3: many businesses at once (founder: "Build stage 3", 2026-12-25)

**Intent.** Draft pages for many unclaimed listings without opening each one, and give the builder a front door in Admin (the founder could not find it).

**Facts (live, 2026-12-25).** 14,847 unclaimed listings; 2,556 already carry a website or Instagram link. The free AI allows 60 text readings and 40 writings a Lagos day.

## Approaches considered
1. The browser works through a list: nothing new on the server, but stops when the tab closes. Rejected.
2. The generic `ai_jobs` queue: built for single AI calls; a draft is several calls that resume. Rejected.
3. **Picked:** queue columns on `builder_sessions` and a two-minute cron tick that runs the existing reader, one business at a time.

## Behaviour
- `/admin/builder`, with a labelled button on the Admin page. Three parts: Choose businesses, Progress, Review.
- Choose: search unclaimed listings, filter by link, pick up to 100, name the batch. Links already on the listing are added as materials.
- No link: the business waits for files. Files are added per business, or as folders named exactly like the business. An unmatched or ambiguous folder is reported and never guessed.
- Progress: state, reason and retry per business; pause a batch; remove a business.
- Review: ten businesses at a time, every detail that would be published is on screen. The admin ticks businesses and approves exactly what is shown.
- Kept out of batch approval, always: AI wording, choices, notes of doubt, admin edits, and anything from a source that does not name the business. Those are opened one by one.

## Rules
- Approval still goes only through `builder_approve()`.
- Each business has its own session and folder; the reader is given one session and cannot see another.
- Claimed or claim-pending listings are skipped when queued and checked again when their turn comes.
- 30 businesses a day, so one-at-a-time work keeps some allowance. A used-up allowance waits until tomorrow and loses nothing. Three crashes stop a business with a reason.

## Limits
- All 2,556 linked listings would take about 85 days on the free AI.
- Instagram and websites give words, not pictures.
