-- NowOpen AI gateway: more free fallbacks (2026-12-19).
--
-- Anthropic has no credit yet, so Groq's free tier answers everything, and
-- gpt-oss-120b ran out of its 100 requests a day on 12-19. Groq counts that
-- limit per model, so two more free chat models from this key's own catalogue
-- (selftest-ai-models, 12-19) give every route more daily answers before it
-- falls back to plain copy.
--
-- Rows only. Each route keeps its own order and has the new models appended
-- after it; a route that already lists one is not changed for that model.
-- Rollback: remove the two ids from ai_task_routes.models, then delete the
-- two ai_text_models rows.

insert into public.ai_text_models (id, provider, model, label, input_usd_per_mtok, output_usd_per_mtok, price_source, price_checked_at, enabled, notes)
values
  ('groq/openai/gpt-oss-20b', 'groq', 'openai/gpt-oss-20b', 'Groq · GPT-OSS 20B', 0, 0,
   'Groq free tier (key on the free plan)', '2026-12-19', true,
   'Smaller sibling of gpt-oss-120b; its own daily request allowance.'),
  ('groq/qwen/qwen3.8-27b', 'groq', 'qwen/qwen3.8-27b', 'Groq · Qwen 3.8 27B', 0, 0,
   'Groq free tier (key on the free plan)', '2026-12-19', true,
   'Listed by this key''s Groq catalogue on 2026-12-19; its own daily request allowance.')
on conflict (id) do nothing;

update public.ai_task_routes r
set models = r.models
      || (case when 'groq/openai/gpt-oss-20b' = any (r.models) then '{}'::text[] else array['groq/openai/gpt-oss-20b'] end)
      || (case when 'groq/qwen/qwen3.8-27b' = any (r.models) then '{}'::text[] else array['groq/qwen/qwen3.8-27b'] end),
    updated_at = now()
where cardinality(r.models) <= 4;
