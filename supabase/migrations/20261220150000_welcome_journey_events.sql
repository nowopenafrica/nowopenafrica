-- Welcome & Guided Experience telemetry names (welcome_*, journey_*, tour_*,
-- checklist_*, help_opened) and placement_quote_requested.
--
-- Telemetry swallows insert errors, so until this is applied the new events are
-- rejected by analytics_events_name_known and silently never arrive. Nothing
-- else in the feature depends on it. Generated list from
-- scripts/gen-event-constraint.mjs; NOT VALID then VALIDATE, as in
-- 20260908120000. Re-runnable. Writes no rows.

alter table public.analytics_events
  drop constraint if exists analytics_events_name_known;

alter table public.analytics_events
  add constraint analytics_events_name_known check (name in (
    'install_cta_clicked',
    'install_instructions_viewed',
    'install_prompt_accepted',
    'install_prompt_dismissed',
    'signup',
    'signin',
    'business_created',
    'business_viewed',
    'business_contact_clicked',
    'directions_opened',
    'business_kept',
    'profile_request_started',
    'profile_requested',
    'create_hub_opened',
    'create_action_selected',
    'create_auth_required',
    'create_deep_link',
    'creation_started',
    'create_claim_prompt_followed',
    'creation_completed',
    'create_tools_customised',
    'add_business_started',
    'add_business_step',
    'business_submitted',
    'business_nominated',
    'create_order_requested',
    'create_order_accepted',
    'search_performed',
    'search_result_clicked',
    'enquiry_sent',
    'booking_started',
    'studio_export',
    'template_picked',
    'plan_viewed',
    'campaign_view',
    'campaign_cta_click',
    'campaign_share',
    'campaign_referral_joined',
    'update_viewed',
    'update_cta_clicked',
    'update_shared',
    'follow_cta_clicked',
    'share_kit_viewed',
    'share_kit_downloaded',
    'share_kit_shared',
    'placement_quote_requested',
    'welcome_viewed',
    'welcome_skipped',
    'welcome_pillar_selected',
    'journey_selector_opened',
    'journey_selected',
    'journey_step_opened',
    'tour_started',
    'tour_completed',
    'tour_skipped',
    'checklist_task_opened',
    'checklist_dismissed',
    'help_opened',
    'client_error'
  )) not valid;

alter table public.analytics_events
  validate constraint analytics_events_name_known;
