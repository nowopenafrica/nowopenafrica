-- Captions from speech in the Video Studio.
--
-- Uses the studio_ai_operations log that background removal started: one row
-- per request, written only by the edge function, read by its owner and by
-- admins. Two changes: the new operation is allowed, and audio_ms records how
-- much sound was heard, because the daily share is counted in minutes as well
-- as in requests. Neither the sound nor the words are stored.

alter table public.studio_ai_operations drop constraint if exists studio_ai_operations_operation_check;
alter table public.studio_ai_operations add constraint studio_ai_operations_operation_check
  check (operation in ('remove-background', 'speech-captions'));

alter table public.studio_ai_operations add column if not exists audio_ms integer check (audio_ms is null or audio_ms >= 0);

comment on column public.studio_ai_operations.audio_ms is 'speech-captions only: milliseconds of sound heard.';
