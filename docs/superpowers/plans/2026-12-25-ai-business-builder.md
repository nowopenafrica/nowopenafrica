# AI Business Builder stage 1 Implementation Plan

**Goal:** One unclaimed listing goes from uploaded materials to an approved page.
**Architecture:** Pure rules in `_shared/businessBuilder.ts`; an admin-only edge function reads materials through the AI gateway into private tables; definer SQL functions are the only route onto the live profile; a React workspace drives them.
**Spec:** docs/superpowers/specs/2026-12-25-ai-business-builder-design.md

## Global Constraints
- Base 04077ec. Do not apply migrations or deploy without the founder's yes.
- Every definer function: `is_admin()`, unclaimed lock, revoked from anon.
- Site font Coolvetica; touch targets 44px; plain British English.

## Review Focus (each pinned by a test)
- A flyer for a different business: warned, low confidence.
- Model returns prose, `<think>` or truncated JSON: source fails with a reason, others continue.
- A price or phone the model made up: dropped.
- Same service on two flyers: one item, both sources.
- Listing claimed, or field edited, between draft and approve: refused.

## Tasks
- [ ] 1. `llm.ts`: `AgentTurn.images?: {mime,base64}[]`, `canSeeImages(provider, model)`; blind models skipped. Tests in `llm.test.ts`.
- [ ] 2. `_shared/businessBuilder.ts`: `parseReading`, `groundReading`, `mergeReadings`, `cleanWritten`, prompts. Tests.
- [ ] 3. Migration `20261225173500_ai_business_builder.sql`: tables, private bucket, RLS, `builder_*` functions, AI routes. Dry-run in a rolled-back transaction with assertions.
- [ ] 4. Edge function `ai-business-builder`: actions `read`, `write`.
- [ ] 5. `src/lib/businessBuilder.ts` (data + projected completion) and `src/lib/builderMaterials.ts` (uploads, PDF pages). Tests.
- [ ] 6. `src/pages/AdminBusinessBuilder.tsx`, components in `src/components/admin/builder/`, route, entry buttons. Smoke tests.
- [ ] 7. Full checks, browser check, commit.
