# AI Business Builder, stage 4: the owner's assistant (founder: "Build stage 4", 2026-12-25)

**Intent.** Section 16 of the brief: a simplified builder in the owner's dashboard, so owners of claimed pages can improve wording, add brand pictures, services, products and portfolio, see what is missing and refresh old content.

**Facts (live, 2026-12-25).** 11 listings have an owner. No team members exist. Only the owner may edit a claimed page's details (businesses RLS and `guard_claimed_profile_edits`).

## Approaches considered
1. A second, separate tool for owners: two copies of the reading, review and undo rules to keep in step. Rejected.
2. Let owners into the admin's session for their listing: shows them our notes and found files. Rejected.
3. **Picked:** the same engine and workspace, with a separate session per owner. One database rule decides whose session it is.

## Behaviour
- "AI assistant" button on each of the owner's businesses, and on the "Your page is N% complete" card. Page: `/dashboard/assistant/:businessId`.
- Same steps as admin: add materials, read, then approve, edit, reject or undo each item. The page changes only on Approve.
- Write or rewrite the tagline, descriptions, reasons and questions from the owner's page and materials. No materials are needed for this.
- "What to add next": what is missing and what looks old, each with the place to fix it.
- "Start a new update" clears the old draft and materials. What is on the page stays.
- Approved services, products and photos are saved as confirmed by the owner, with no "not confirmed" label.

## Rules
- The owner only, as today. Team members keep their existing rights and do not get this.
- An owner never sees an admin's draft or materials, and an admin never sees an owner's. A new owner of a listing never sees the last owner's.
- The admin builder, batches and verification stay admin-only.
- 20 readings and 10 writings a day for each owner, across all their businesses, inside the shared free allowance.

## Limits
- The shared free allowance (60 pictures, 60 texts, 40 writings a day) also serves the admin batches. On a full batch day about 10 writings are left for owners.
- Not tied to a paid plan or credits. That is the founder's decision.
