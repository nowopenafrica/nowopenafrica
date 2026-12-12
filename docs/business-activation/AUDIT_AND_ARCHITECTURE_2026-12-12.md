# Business Activation & Growth Engine: Phase 1 audit and architecture

12 December 2026. I read the production code (branch `homepage-2.0` at `2abc8a7`, the commit that is live) and ran read-only queries on the live database. I changed nothing: no code, no database rows, no deploys.

---

## 1. Four things to know before anything else

### 1.1 Outreach is switched ON in the live database, and only luck stops it sending

| Flag | Value | Last changed |
|---|---|---|
| `claim_outreach` | **on** | 9 Oct 2026, 11:35 UTC |
| `auto_outreach_enabled` | **on** | 9 Oct 2026, 11:36 |
| `email_outreach_enabled` | **on** | 9 Oct 2026, 11:36 |
| `whatsapp_outreach_enabled` | **on** | 9 Oct 2026, 11:36 |

The email sender `claimreach-send` is deployed (version 31) and `RESEND_API_KEY` is set. The sender itself needs only these flags, the automation secret, and the key.

It has sent nothing (`claimreach_outreach` has 0 rows) for one reason: no cron job calls it. One scheduled job, or one person pressing the button, would start emailing real businesses. That would be today's directory, without a campaign record, a preview, follow-up rules or a working claim link (see 1.2).

**Done 12 December 2026, 21:09 UTC** (founder go-ahead): all four flags are now off and read back off. The sender refuses to run until they are switched back on, campaign by campaign, once Phase 3 is built.

### 1.2 The existing invitation's "Claim this listing" button points at a page that does not exist

`claimreach-send` links to `https://www.nowopenafrica.com/claim?ref=<token>`. `src/App.tsx` has **no `/claim` route**, so the link would open the site's "not found" fallback. That is the opposite of your recommendation 2 ("take the business directly to its existing profile"). Fixing this is the first piece of Phase 4.

### 1.3 Most of the directory is not businesses anyone would claim

| | Count |
|---|---|
| Listings (all listable) | 14,842 |
| Claimed | 9 (7 approved claims, ever) |
| From **Wikidata** (hospitals, schools, universities, hotels, public bodies) | **14,190 (96%)** |
| Owner-run sources (Instagram, admin CSV, manual extraction, public submissions) | 643 unclaimed |

Contact reach, measured live:

| Channel | Whole directory | Owner-run 643 |
|---|---|---|
| Email | 760 | **74** |
| Phone or WhatsApp number | 3,324 (631 in +234… format) | 162 |
| WhatsApp number recorded as WhatsApp | 12 | — |
| Instagram | 593 | **408** |
| Website | 2,493 | — |
| **No channel at all** | **10,923** | 95 |

Of the 760 emails, 684 belong to Wikidata institutions. An introduction campaign today would mostly reach teaching hospitals and universities, which is the problem found in October ([claim funnel diagnosis]). Email can reach only **74** owner-run businesses. The owner-run population lives on **Instagram**, and Instagram's API cannot start a conversation (see 3.2).

What this means: every business can be *accounted for* (requirement 15.1), but most cannot be *contacted*. The dashboard has to show both numbers honestly. The first campaigns should target owner-run listings, not the whole table.

### 1.4 The new spotlight rule reverses a decision made on 20 November

On 20 November you chose "no separate opt-in for unclaimed businesses" for Spotlight Studio. The new principle ("no business spotlight without collaboration") reverses that. What is live today:

| | Count |
|---|---|
| Spotlight projects | 530 (287 approved, 240 waiting for review) |
| Approved spotlights for **unclaimed** businesses | **281** |
| Brand Social items that mention a spotlight and are marked `sent` | about 120 (found by text match, still to be checked one by one) |
| Collaboration or consent records | 1 row in `brand_social_consents` |
| Share-kit messages to featured businesses | 0 |

`spotlight-autopilot` runs every 15 minutes and keeps filing new spotlights for unclaimed businesses. It never publishes on its own, but nothing yet asks for the business's agreement before an admin approves and sends.

**This needs your decision** (section 6, question 3): what to do with spotlights that are already approved or published, and whether the autopilot should pause until the collaboration gate exists.

---

## 2. What already exists and will be reused

Most of the foundations are built and tested. The engine should extend them rather than start a parallel system (requirement 15.12).

| Need in the brief | What exists today | State |
|---|---|---|
| One record per business | `businesses`: one row per listing with `claim_status`, `data_status`, `data_confidence`, `source_*`, `profile_state` | live |
| Contact sources, confidence, retrieval date | `business_evidence`: 82,024 rows (field, value, source, confidence, observed_at, method). Includes email 753, phone 3,312, website 2,487 | live |
| Contact discovery | `whatsapp-contact-sweep` (cron, every 15 min): reads websites and Instagram, writes `business_contact_findings` (741 rows: email 481, phone 287, WhatsApp 60). It only finds, never messages | live |
| Suppression / opt-out | `claimreach_suppressions`: keyed by **contact, not business**, so an opt-out follows the person. Opt-outs can never expire (enforced by a CHECK). `claimreach_is_suppressed()` fails closed | live, 0 rows |
| Message ledger, idempotency | `claimreach_outreach`: unique idempotency key, `provider_message_id` | live, 0 rows |
| No double contact, frequency caps, daily cap | `claimreach_claim_batch()`: re-checks under a row lock at send time (still unclaimed, not suppressed, contact has a source, not contacted recently, cap not spent) | live |
| Policy gate | `src/lib/claimreach/sendGate.ts`: 19 blockers, 71 tests, returns every blocker | live |
| Email sending + one-click unsubscribe | `claimreach-send` (Resend, List-Unsubscribe header), `/unsubscribe` page | deployed, see 1.1 and 1.2 |
| WhatsApp sending + delivery receipts | `_shared/notify.ts`, `whatsapp-webhook` (signature-checked; delivered/read/failed with Meta's reason), number +234 704 676 4907 verified, template `nowopen_listing_live_v2` approved (UTILITY) | live |
| Inbox and AI reply drafts | `whatsapp-inbox` (admin only): threads, `suggest` drafts a reply and never sends, broadcasts, CSV import, opt-out kept on delete. `whatsapp_inbound` has 163 rows | live |
| Claim request + review | `ClaimBusiness.tsx` (sign in on the page, evidence field, files a request, grants nothing), `ClaimsPanel` (admin approves, a trigger moves ownership) | live |
| Spotlight creation + approval | `spotlight_projects` (statuses, approved_by, approval_note), Spotlight Studio, `/spotlight`, `ShareKitOutreach` (one-tap drafts, a person presses send) | live |
| Referrals | `campaign_referrals` (referrer, referred, status, activated_at) | live, 0 rows |
| Unattended agents | `run-workforce`: 24 agents on cron. They may read, log and notify, and nothing else | live |
| Kill switches | `feature_flags` (29 flags) | live |
| Admin shell | `AdminDashboard.tsx`: tabs include ClaimReach, Claims, Onboarding messaging, WhatsApp Command Centre, Spotlight | live |

---

## 3. What the platforms allow (this shapes the channel plan)

### 3.1 Email: the main cold channel
B2B email to an address a business publishes, with a clear reason and a one-click opt-out, is the standard basis for a first introduction. **Nigeria's NDPA:** the lawful basis would be legitimate interest for business contact details, with the opt-out honoured at once. I am not a lawyer: please confirm this basis with counsel before the first bulk campaign (section 6, question 6).
**Gap:** Resend reports "accepted", not "delivered". Delivery, bounces and complaints need a Resend webhook, which is not built. Until it is, the dashboard says "accepted", never "delivered".

### 3.2 Instagram, Facebook Messenger, LinkedIn: cannot be automated for a first contact
- **Instagram and Messenger APIs only allow replies** to someone who messaged the Page first, inside a 24-hour window. Sending a first DM through the API breaks Meta's rules and risks the @nowopenafrica account.
- **LinkedIn** offers no messaging API for this.
- **Website contact forms:** filling them automatically is the kind of scraping and unsolicited bulk messaging the brief rules out.

So these channels are **assisted**: the engine writes the message, opens it ready to send in the app, a person presses send from @nowopenafrica, and the engine records it. `ShareKitOutreach` already works this way. For the 408 owner-run businesses reachable only by Instagram, this is the honest route.

### 3.3 WhatsApp: replies and opt-ins, not cold invitations
Meta requires recipients to have **opted in** before they receive business-initiated messages, and an invitation to claim a profile counts as **marketing**. Meta already re-labelled one of our templates from UTILITY to MARKETING in October for exactly this reason. Recommendation: use WhatsApp when a business has messaged us or opted in (for example by ticking it on the claim page), or via wa.me drafts a person sends. Do not use it for automated cold invitations.

### 3.4 SMS: no provider
`outbound_sms` is off and no provider is configured. That strands 2,600+ phone numbers. It needs a provider choice and a key (for example Termii or Africa's Talking), plus a registered sender ID.

---

## 4. Architecture

### 4.1 Principles
1. **One business, one relationship.** Everything keys on `businesses.id`. There are no duplicate business tables.
2. **A status that can be worked out is never stored.** CLAIMED comes from `claim_status`. REGISTERED and ACTIVATED come from the owner account and the onboarding score. SUBSCRIBED comes from `subscriptions`. Only outreach facts (sent, replied, interested, opted out) are stored. That keeps the dashboard from drifting away from the truth, which has bitten this codebase three times.
3. **The database decides at send time.** Every send goes through `claimreach_claim_batch` (extended), never through a list a browser supplies.
4. **Nothing reaches a business without a human-approved campaign.** The agent drafts, classifies and recommends. It never sends unprompted, approves a claim, grants access, publishes or commits money.
5. **Every number is a count of rows.** A missing value shows as a dash, never as zero.

### 4.2 Data model (new tables marked ✚, extended ones marked ✎)

| Table | Purpose |
|---|---|
| ✚ `business_contactability` (view) | One row per business, built from `businesses`, `business_evidence` and `business_contact_findings`: each channel's value, source, confidence, date, and the derived status (`CONTACT_INFORMATION_MISSING` / `_UNVERIFIED` / `READY_FOR_OUTREACH`). This covers requirement 15.2 without copying data |
| ✚ `business_contact_verifications` | Manual verifications: who checked which contact, how, and when |
| ✚ `activation_campaigns` | Name, scope (country, city, category, source), channel order, follow-up steps (day 0/3/7/14/30, editable), templates, daily caps, status `draft → approved → running ⇄ paused → finished`. `approved_by` and `approved_at` are required before it can run |
| ✚ `activation_enrollments` | A business in a campaign: current step, next due time, stop reason. **A unique index allows one active enrollment per business across all campaigns**, so two campaigns or agents cannot work the same business |
| ✎ `claimreach_outreach` | Becomes the message ledger for every channel: adds `enrollment_id`, `step`, `direction` (out/in), `assisted` (sent by a person), delivery columns as on `whatsapp_outbound` |
| ✚ `activation_events` | Append-only timeline: sent, accepted, delivered, opened, clicked, replied, classified, claim started, claim approved, onboarding step, opted out. Each event carries campaign and channel, so every claim can be traced back to where it came from |
| ✎ `claimreach_suppressions` | Unchanged: it is already right. Gains reasons `declined` and `wrong_contact` |
| ✚ `activation_replies` | Inbound messages (WhatsApp now, email when inbound mail is set up) with the AI's classification (the 11 intents in the brief), its confidence, and who confirmed it |
| ✚ `spotlight_collaborations` | Invitation → response → consent. Records who agreed, on which channel, and what they agreed to (name, logo, photos, video, captions, each separately), plus content approvals, correction requests and withdrawal |
| ✎ `spotlight_projects` | A trigger blocks `approved` and any Brand Social send unless a consented collaboration covers that use. Withdrawal moves it back automatically |
| ✎ `campaign_referrals` | Adds a referrer business, a code per business, owner, campaign, ambassador or city, and verified-claim attribution. Rewards stay `pending_approval` until an admin approves them |

RLS: every new table is staff-read and admin-write, using the existing `is_admin()` and `is_staff()` checks. The public gets no SELECT, only the narrow RPCs `/claim` and `/unsubscribe` need.

### 4.3 Server side
- **`activation-run`** (new edge function, pg_cron every 15 minutes, automation secret, fails closed). For each *approved, running* campaign it reserves the next due enrollments through the extended `claimreach_claim_batch`, renders the template, sends through a **provider interface** (`email: resend`, `whatsapp: meta`, `sms: <none yet>`, `assisted: queue for a person`), writes the ledger and events, and schedules the next step. It stops at the first opt-out, claim, decline or pause. Per-channel daily caps and quiet hours (Lagos time) apply.
- **`resend-webhook`** (new): delivered, bounced, complained, opened and clicked, checked by signature. A bounce or complaint suppresses the contact automatically.
- **`whatsapp-webhook`** (existing): also writes `activation_events` and copies inbound messages into `activation_replies`. The words "STOP" and "unsubscribe" suppress immediately, before any AI runs.
- **Preview and test send:** a campaign can be rendered for any sample business and sent only to the signed-in admin's own address or number. This is the same safety design as `selftest-email`.

### 4.4 Claim journey (Phase 4)
`/claim?ref=<token>` → looks up the business behind the token and records `claim_link_opened` against the campaign → redirects to **that business's own profile** with the claim panel already open. The owner signs in on the page and picks a verification method:

| Method | How it works | What it proves |
|---|---|---|
| Business email on the website's domain | A code is sent to an address on the domain | strong evidence |
| Official Instagram | The owner sends a code from the account to @nowopenafrica | strong evidence |
| Listed phone or WhatsApp | A code is sent to the number | evidence, not proof |
| Documents (CAC certificate and similar) | Uploaded and reviewed by an admin | strong evidence |

**An admin still approves every claim.** A code that reached a public contact is evidence for the reviewer, never automatic ownership (brief, section 4). After approval, the onboarding score (logo, cover, hours, services, gallery, socials, first update, shared profile) is worked out from the profile's own fields.

### 4.5 Admin: "Business Growth & Activation"
A new admin area at `/admin/activation`. It takes over ClaimReach's tab and reuses the existing panels inside it:

Overview (funnel DISCOVER → CONNECT → CLAIM → ACTIVATE → GROW, with filters) · All businesses (the table from brief section 12, with a timeline drawer) · Contact intelligence · Campaigns (create, preview, test send, approve, pause) · Message centre (the ledger plus the WhatsApp Command Centre) · Follow-up queue · Replies and interested businesses · Claims (`ClaimsPanel`) · Spotlight collaborations · Referrals · Growth agent · Reports (CSV export) · Settings (flags, caps, channels).

### 4.6 AI Business Relationship Agent
This is a new `run-workforce` agent, so it inherits that safety model: it may read, log and notify, and nothing else. It classifies replies, recommends the next action, drafts responses for a person to send, picks spotlight *candidates*, and writes the daily, weekly and monthly report from counted rows. Opt-out words are handled by rules before the model sees them, and anything ambiguous goes to a person.

---

## 5. Build order

| Phase | What | Needs from you |
|---|---|---|
| **0, safety (small, first)** | Outreach flags off · `/claim` route to the profile with the panel open · spotlight autopilot paused for unclaimed businesses until Phase 5 | go-ahead (production writes and a deploy) |
| **2, contact intelligence** | `business_contactability` view, verifications, contact-status counts on the Overview | — |
| **3, outreach** | Campaign, enrollment, event and reply tables · `activation-run` · provider interface · `resend-webhook` · templates for email, WhatsApp, SMS, Instagram, Facebook and LinkedIn (assisted) · preview and test send · Campaigns and Follow-up screens | answers to questions 2, 4, 6 |
| **4, claim conversion** | `/claim` attribution · verification methods · onboarding score · claim-to-campaign tracing | — |
| **5, spotlights** | `spotlight_collaborations` · consent gate trigger · invitation, correction and withdrawal flow · collaboration dashboard | answer to question 3 |
| **6, agent** | Reply classification · next-action recommendations · daily report | — |
| **7, referrals** | Codes per business and campaign · city campaigns (NowOpen Lagos, Abuja, Accra, Nairobi) · reward approval queue | — |
| **8, QA and release** | RLS tests, duplicate-send and opt-out tests, rolled-back live check script, typecheck, full test suite, deploy and rollback notes | go-ahead to deploy |

Each phase lands as its own commits with tests, on a branch cut from production (`homepage-2.0`) so the live homepage is never reverted. Migrations are applied by hand with a dry run first, as the handover requires.

**What I will build without external credentials:** all of Phases 0–8 for email, assisted Instagram, Facebook and LinkedIn, and WhatsApp replies and opt-ins.
**What waits on outside parties:** SMS (provider and key), inbound email replies (a reply-to mailbox or Resend inbound), cold WhatsApp (Meta policy), and email open and click tracking (Resend webhook signing secret, which you copy from the Resend dashboard).

---

## 6. Decisions for you

1. **Switch the four outreach flags off now**, until Phase 3 is built? (Recommended.)
2. **First campaign scope:** the 643 owner-run listings only (74 by email, 408 by assisted Instagram), with Wikidata institutions excluded unless a campaign names them?
3. **Spotlights already approved or published for unclaimed businesses (281):** (a) send each a collaboration invitation and take down any they decline, (b) unpublish until they agree, or (c) keep them and apply the rule only to new spotlights? And should the autopilot pause for unclaimed businesses now?
4. **WhatsApp:** email first for cold introductions, with WhatsApp only after a business opts in or messages us (Meta's rule)?
5. **SMS provider:** which one (Termii, Africa's Talking, or another)?
6. **Legal:** will you confirm the NDPA basis (legitimate interest for published business contacts, with an opt-out) with counsel before the first bulk send?

[claim funnel diagnosis]: measured 9 October 2026; 0 claims from 3,970 listings was a supply problem, not a broken funnel.

---

## 7. Founder decisions, 12 December 2026

| # | Question | Decision |
|---|---|---|
| 1 | Outreach flags | **Off** (done 21:09 UTC) |
| 2 | First campaign scope | **Owner-run listings only** (643); Wikidata institutions excluded |
| 3 | Existing spotlights for unclaimed businesses | **Invite each business to collaborate** (option a); take down any that decline |
| 4 | Channel order | **Email first**; WhatsApp only after an opt-in or an inbound message |
| 5 | SMS provider | open |
| 6 | NDPA legal confirmation | open |

The founder also asked for a walkthrough of the engine end to end.
