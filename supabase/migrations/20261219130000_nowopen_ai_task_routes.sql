-- NowOpen AI gateway: routes for every remaining text-AI feature (2026-12-19).
--
-- Each feature moves from llm.ts's built-in order (Groq first, Claude Opus as
-- a fallback) onto a named task. Claude answers first; Groq's free tier is the
-- fallback, and the only model left once a task's daily budget is spent.
--
-- Haiku 5.5 (about $0.001-0.003 a call here) for volume work; Opus 5.5 only
-- for the two reasoning jobs (Command Centre, creative concepts). If every
-- budget below were used in full the ceiling is $17 a day; actual spend shows
-- in the admin panel. Change any route there.
--
-- Rows only, no schema change. Rollback: delete these task rows; the features
-- then use llm.ts's built-in order again.

insert into public.ai_task_routes (task, department, description, models, max_tokens, effort, daily_budget_usd)
values
  ('platform.command_centre', 'platform',
   'AI Command Centre: reasons over tool results for staff. A model picked in its picker overrides this route.',
   array['anthropic/claude-opus-5-5', 'groq/openai/gpt-oss-120b'], 4000, 'medium', 3),
  ('search.assistant', 'search',
   'The public chat assistant (web, Live, mobile): searches the directory and answers.',
   array['anthropic/claude-haiku-5-5', 'groq/openai/gpt-oss-120b'], 2000, 'low', 3),
  ('business.enrich', 'business',
   'Reads a business''s own website and extracts fields; every value is checked against the page text.',
   array['anthropic/claude-haiku-5-5', 'groq/openai/gpt-oss-120b'], 3500, 'low', 3),
  ('business.recategorise', 'business',
   'Proposes a category from a business''s own description. Proposals only; a person approves.',
   array['anthropic/claude-haiku-5-5', 'groq/openai/gpt-oss-120b'], 256, 'low', 1),
  ('create.concept_ideas', 'create',
   'Creative concept ideas for a Create request.',
   array['anthropic/claude-opus-5-5', 'groq/openai/gpt-oss-120b'], 3000, 'medium', 2),
  ('media.social_post', 'media',
   'Brand Social: drafts NowOpen''s own posts per channel under the honesty rules. Its monthly token limit still applies.',
   array['anthropic/claude-haiku-5-5', 'groq/openai/gpt-oss-120b'], 4000, 'medium', 1),
  ('media.spotlight_write', 'media',
   'Spotlight copy written by staff (Write button) and by the Spotlight autopilot.',
   array['anthropic/claude-haiku-5-5', 'groq/openai/gpt-oss-120b'], 2000, 'low', 1),
  ('media.spotlight_public', 'media',
   'Spotlight copy requested by signed-in members of the public (per-user allowance applies).',
   array['anthropic/claude-haiku-5-5', 'groq/openai/gpt-oss-120b'], 2000, 'low', 1),
  ('media.translate_caption', 'media',
   'Translates live-stream captions.',
   array['anthropic/claude-haiku-5-5', 'groq/openai/gpt-oss-120b'], 300, 'low', 1),
  ('operations.whatsapp_reply', 'operations',
   'Suggests a reply in the WhatsApp inbox from approved facts. Staff send it, never the model.',
   array['anthropic/claude-haiku-5-5', 'groq/openai/gpt-oss-120b'], 1200, 'low', 1)
on conflict (task) do nothing;
