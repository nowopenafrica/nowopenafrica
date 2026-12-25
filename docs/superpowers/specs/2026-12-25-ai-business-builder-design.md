# AI Business Builder, stage 1 (approved by the founder 2026-12-25)

**Intent.** An admin gives NowOpen a business's flyers, photos, PDFs and website and gets a finished page to check and approve. Pages good enough that owners want to claim them (11 of 14,858 are claimed).

**In stage 1:** one unclaimed business, start to finish.
**Later stages, not here:** 2 = logo cut-out, visual duplicate detection, collections, Word/Excel/PowerPoint; 3 = bulk; 4 = owner version.

## Approaches considered
1. Separate builder with its own profile tables: clean start, but two profile systems that drift. Rejected.
2. Extend the background enrichment engine only: no workspace, and its proposals are publicly readable and cover scalar fields only. Rejected.
3. **Picked:** a workspace over the existing profile, with private draft tables; approval writes to the existing business, service, product, project and gallery tables.

## Behaviour
- Entry: "AI Complete Business Profile" in the admin editor and a button on each unclaimed row. Route `/admin/builder/:businessId`, admins only.
- Materials: images, PDFs (first 10 pages), website links, notes. Read together; each keeps its own provenance.
- Instagram profile links (founder request, 2026-12-25) are read through Meta's official business lookup: name, bio, bio link and captions from the last 12 months. Business and creator accounts only. No pictures: Meta does not permit reuse. The handle and link come from Meta exactly; everything else must appear in the account's own words. Items are credited to the account and wait for approval.
- Other social platforms are refused by name; the admin is told to upload screenshots.
- Layout: sections left, page editor/preview centre, sources and recommendations right.
- Items are "Found in your materials" (with source and quote) or "Written by AI".
- Images are sorted into logo, cover, product, service, portfolio, gallery. Unsure = the admin chooses.
- Edit, approve, reject per item; undo an approved item.

## Rules
- Phone, email, address, hours, price, year and social values must appear in the material's own text, or they are dropped.
- Written copy with a number or claim that is not in the materials loses that sentence.
- Existing details change only on approval, and only if they have not changed since the draft was made.
- Written text counts towards completion only once approved.
- Listing stays unclaimed. Claimed or claim-pending listings are refused in the database as well as the screen.
- Text inside materials is data, never instructions.
- Approved images are marked business-supplied only if the admin says the business supplied them.

## Limits
- Reading runs while the workspace is open and resumes when reopened (background queue is stage 3).
- Website links give text, not images.
- `businesses` has no SEO columns, so SEO title/description are not generated. Category stays with the recategorise tool.
