-- Create: the earlier designs become the Premium library, 25 NOC each.
--
-- Founder decision 2026-12-12: the Template Bank (the studio's ready-made
-- designs) is what Create shows and searches first; the designs Create had
-- before it move to a Premium category priced in NowOpen Credits, 25 NOC
-- (N1,250 at the NG face value of N50) per design. "Label now, charge
-- later": the price is shown, nothing can be bought yet.
--
-- WHAT THIS DOES
--   One credit_actions row, slug create.template.premium-library, category
--   'template', tier premium, 25 NOC. The Create page reads it through
--   src/lib/create/tiers.ts (fetchTemplateTiers), so the shown price is this
--   row, not a number typed into the page.
--
-- WHAT THIS DOES NOT DO
--   enabled = false, and the CHECK credit_actions_template_off (migration
--   20261118020000) keeps every template row off until entitlements (P3)
--   exist. credit_cost_of() and noc_quote() refuse disabled rows. No charge,
--   no unlock, no wallet change.

insert into public.credit_actions
  (slug, name, description, category, pillar, credit_cost, enabled, requires_reservation, metadata)
values (
  'create.template.premium-library',
  'Premium library design',
  'A design from the Premium library on Create: commercial use for one business, print-ready export.',
  'template',
  'create',
  25,
  false,
  false,
  jsonb_build_object(
    'engine_item', 'premium-library',
    'tier', 'premium',
    'min_review_score', 90,
    'no_criticals', true,
    'requires_named_reviewer', false,
    'includes_source_file', false,
    'price_rule', 'flat 25 NOC per design',
    'approved', '2026-12-12 founder (Premium library, label now, charge later)'
  )
)
on conflict (slug) do update set
  name        = excluded.name,
  description = excluded.description,
  category    = excluded.category,
  pillar      = excluded.pillar,
  credit_cost = excluded.credit_cost,
  enabled     = false,
  metadata    = excluded.metadata;
