-- Intelligent Importer: raise the daily AI call caps from 30 to 90
-- (2026-12-20, founder's decision).
--
-- On 12-20 nine vendor imports queued about 650 placement pages; at 30 a
-- Lagos day that is about three weeks. 90 a day clears it in about a week.
-- The free Groq models allow about 100 requests a day each, shared site-wide,
-- so other AI features have less headroom on busy days.
--
-- Rollback: update public.ai_task_routes set daily_call_cap = 30
--            where task in ('importer.classify', 'importer.extract_placement', 'importer.extract_service');

update public.ai_task_routes set daily_call_cap = 90
 where task in ('importer.classify', 'importer.extract_placement', 'importer.extract_service');
