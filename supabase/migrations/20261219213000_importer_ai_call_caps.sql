-- Intelligent Importer: daily AI call caps (2026-12-19, founder's decision).
--
-- The free Groq models allow about 100 requests a day each, shared by every
-- task. On 12-19 the XL Billboards import alone made 70 importer.extract_placement
-- calls, and the models ran out by evening. 30 a Lagos day per importer task.
-- When importer.extract_placement is at its cap, the Promote worker leaves
-- drafts queued and does not fetch the vendor's pages until the next day;
-- classify falls back to structured data or asks an admin to pick; service
-- extraction uses the page's own data.
--
-- Rollback: update public.ai_task_routes set daily_call_cap = null
--            where task like 'importer.%';

update public.ai_task_routes set daily_call_cap = 30
 where task in ('importer.classify', 'importer.extract_placement', 'importer.extract_service');
