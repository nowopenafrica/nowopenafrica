# WhatsApp Command Centre

Admin → **WhatsApp** tab (`/admin?tab=whatsapp`, admin role only). Branch `whatsapp-command-centre`, built on production commit `5cfc8e4`.

## 1. Integration audit (2026-11-22)

**Provider.** One provider: Meta WhatsApp Cloud API, direct (no BSP). WABA `1790161078687252` "NowOpen Africa", number +234 704 676 4907 (VERIFIED). Token is a never-expiring System User token. No second integration was added.

| Piece | Where | State |
|---|---|---|
| Secrets | `WHATSAPP_TOKEN`, `WHATSAPP_PHONE_ID`, `WHATSAPP_WABA_ID`, `WHATSAPP_WELCOME_TEMPLATE`, `META_APP_SECRET`, `WHATSAPP_VERIFY_TOKEN` | all set (names only here) |
| Webhook | `whatsapp-webhook`, HMAC over raw body, fail-closed | live since 2026-10-10 |
| Inbound store | `whatsapp_inbound` (staff read) | live; 1 sender ever, 0 messages in the last 7 days |
| Sender | `_shared/notify.ts` `sendWhatsAppText` / `sendWhatsAppTemplate` | live |
| Template resolver | `_shared/whatsappTemplate.ts` | live; `nowopen_listing_live_v2` UTILITY APPROVED |
| Health probe | `selftest-whatsapp` | live |
| Click-to-chat | `src/lib/waLink.ts` + NOA- reference | live |
| AI | `_shared/llm.ts` `runAgent` (Groq free tier first) | live, rate-limited ~3–4 calls/min |

**The blocker that matters.** The last four business-initiated template sends (2026-10-10) were accepted by Meta and then failed with **131042 "Business eligibility payment issue"**: the WABA has no working payment method. Nothing has been sent since. Until a payment method is added in Meta Business Settings → Billing & payments, templates and campaigns cannot deliver. Whether free-text replies inside the 24-hour window are affected is unknown until one is tried.

**Not available from Meta at all:** publishing to WhatsApp **Channels** or **Status**. Both are manual workflows here.

## 2. What was built

- **Migration `20261122010000_whatsapp_command_centre.sql`**: `whatsapp_threads` (one per number: status, priority, assignee, tags, unread, marketing consent + source), `whatsapp_outbound` (replies, idempotency key, wamid, delivery), `whatsapp_thread_notes`, `whatsapp_knowledge` (the only facts the AI may state; 4 seeded, no prices), `whatsapp_publish_items` (Channel/Status queue), `whatsapp_settings`. Adds `message_type`, `media_id`, `media_mime` to `whatsapp_inbound`. A trigger turns each inbound row into a thread, reopens resolved threads, and opts out anyone who sends STOP / UNSUBSCRIBE. All admin-only RLS.
- **`whatsapp-webhook`**: stores media type/id and button-reply text; records delivery for inbox replies (`whatsapp_outbound` added to its ledgers); falls back to the old columns if deployed before the migration, so no message is lost.
- **`whatsapp-inbox`** (new, admin-only, `verify_jwt=false` + `auth.getUser()` + `is_admin()`): `send` (refuses outside the 24h window and records why; key claimed before calling Meta, so no double send), `suggest` (AI draft from approved facts only, flags anything needing a person, never sends), `templates` (live list from Meta), `media` (relays inbound media from Meta's CDN only, for media in our own inbox).
- **UI** `src/components/admin/whatsapp/`: Overview (live counts, connection, capability matrix), Inbox (poll every 15s, filters, status/priority/assign/tags, notes, AI draft → edit → send, media viewer, delivery state per reply), Contacts (consent with required source, CSV export with formula-injection guard), Channel and Status (queue → copy caption → post from phone → "I posted it" with link), Campaigns (live readiness checklist, no sender), Templates, AI assistant (Copilot/Off, facts editor).
- Tests: `_shared/whatsappInbox.test.ts` (18). Full suite 9,073 + those passing.

## 3. Deliberately not built

| Feature | Why |
|---|---|
| Campaign sender | No delivered channel (131042), no MARKETING template, 0 recorded opt-ins. The Campaigns tab checks all three live. |
| AI autopilot | Needs a track record of Copilot drafts on real conversations first. `ai_mode` only allows `off` / `copilot`. |
| CSV contact import | A number we were given carries no consent to be messaged. Contacts exist only because someone wrote in. |
| Automation builder | Nothing to automate until replies are proven to deliver. |
| Realtime push | Polling every 15s; a postgres_changes subscription can replace it later. |

## 4. To go live (in order)

1. Apply the migration: `supabase db query --linked -f supabase/migrations/20261122010000_whatsapp_command_centre.sql`, then record it in the migration ledger.
2. Deploy functions: `npx supabase functions deploy whatsapp-inbox` and `npx supabase functions deploy whatsapp-webhook` (migration first).
3. Deploy the site from this worktree: `npx vercel --prod --yes`, then confirm the bundle hash changed.
4. Test: message +234 704 676 4907 from a phone, see it in the Inbox, reply, and watch for "delivered". If it fails with 131042, the payment method is the fix.
5. Founder, in Meta: add a payment method to the WABA; add the Channel link in the Channel tab.

## 5. Unblocking the official number (founder, in Meta)

These are account settings only the account owner can change. No code can route around them, and unofficial
WhatsApp Web automation would put the number at risk of a ban.

1. **Payment method (fixes 131042, the blocker on every template send).** business.facebook.com → Business settings →
   Accounts → WhatsApp accounts → NowOpen Africa → Settings → Payment settings (or WhatsApp Manager → Overview →
   Add payment method). Add a card and make sure the WABA shows it as the payment method. Retry a New chat afterwards:
   the reply should show "delivered".
2. **Business verification (status: pending_submission).** Business settings → Security Centre → Start verification.
   Upload the CAC certificate (or utility bill / bank statement in the business name) and confirm by email, phone or
   domain. Until then sending is capped at the lowest tier (250 business-initiated chats per 24 hours).
3. **Number status ("not code-verified").** WhatsApp Manager → Phone numbers → +234 704 676 4907. If it offers
   "Verify" or "Register", follow it with the SMS/voice code sent to that line.

## 6. New chat, import and bulk (added 2026-11-22)

- **New chat** (Inbox): official number (approved template) or from my phone (wa.me link, any text).
- **Import CSV / contacts** (Contacts): file or paste; country code for 0-numbers chosen per import; consent basis
  required (service only, or opted in with a source); opt-outs can never be overwritten.
- **Bulk messages**: audience by tag; MARKETING templates go to opted-in contacts only; typed-count confirmation;
  official-number sends run in batches of 10 while the screen is open and pause themselves on Meta blocker codes;
  phone mode is a tap-through queue with undo. Migration `20261122030000_whatsapp_bulk.sql`.
