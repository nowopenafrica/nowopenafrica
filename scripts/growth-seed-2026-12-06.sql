-- Growth Engine: first research cycle, 6 Dec 2026. NOT APPLIED. Run only on the founder's go-ahead:
--   npx supabase db query --linked -f scripts/growth-seed-2026-12-06.sql
--
-- Every row is 'unverified': the research found these through third-party listings whose dates and
-- amounts disagree. Nothing becomes open/upcoming until someone checks the official page and records
-- the date (the database refuses it otherwise). Each row gets a 'verify' task naming that page.
-- Not a production fact: dates in notes are "expected", taken from past cycles.

BEGIN;

WITH rows(kind, instrument, title, organisation, official_url, benefit, eligibility, opens_on, deadline, notes, verify) AS (VALUES
  ('funding', 'grant', 'TEF Entrepreneurship Programme 2027', 'Tony Elumelu Foundation',
   'https://www.tonyelumelufoundation.org',
   'Seed capital (reported as USD 5,000), training, mentoring and network',
   'African entrepreneurs with a business under five years old (check the 2027 terms)',
   DATE '2027-01-01', DATE '2027-03-01',
   'Expected window from past cycles (1 Jan to 1 Mar). One listing says 31 Mar. Not announced yet.',
   'Check tefconnect.com / tonyelumelufoundation.org for the 2027 dates and terms'),
  ('funding', 'programme', 'Nigeria Startup Act label', 'NITDA / Nigeria Startup Portal',
   'https://www.startup.gov.ng',
   'Free 10-year label; access to labelled-startup programmes, consultative forum and Act incentives',
   'CAC-registered Nigerian startup meeting the Act''s definition (check age, ownership and innovation tests)',
   NULL, NULL,
   'Tax incentives changed with the Nigeria Tax Act 2025 (from 1 Jan 2026); the seed fund is reported as not yet delivered.',
   'Open startup.gov.ng, confirm the label criteria and list the documents it asks for'),
  ('funding', 'credits', 'AWS Activate Founders', 'Amazon Web Services',
   'https://aws.amazon.com/activate/',
   'Cloud credits (official guide: USD 1,000, some startups up to USD 5,000)',
   'Self-funded, working company website, founded in the last 10 years',
   NULL, NULL,
   'Higher Portfolio tier needs an Activate Provider (accelerator or investor) link.',
   'Check aws.amazon.com/activate for current terms; note we host on Vercel/Supabase, so value depends on actual AWS use'),
  ('funding', 'credits', 'Microsoft for Startups', 'Microsoft',
   'https://www.microsoft.com/en-us/startups',
   'Azure and tool credits (amounts conflict across sources)',
   'Self-serve tier; larger tier needs an investor link',
   NULL, NULL,
   'Third-party figures range from USD 200 to USD 25,000 self-serve. Unconfirmed.',
   'Check the official startups page for the current self-serve offer'),
  ('funding', 'programme', 'Google for Startups Accelerator: Africa (next cohort)', 'Google',
   'https://startup.google.com/programs/accelerator/ai-first/africa/',
   'Equity-free 12-week programme (cohort 10 was AI-first)',
   'Seed to Series A African startups using AI (check next cohort criteria)',
   NULL, NULL,
   'Cohort 10 ran Feb-Mar 2026 applications; no 2027 intake announced as of 6 Dec 2026.',
   'Join the official mailing list and check whether NowOpen meets the AI-first criteria')
),
ins AS (
  INSERT INTO public.growth_opportunities
    (kind, instrument, title, organisation, official_url, benefit, eligibility, opens_on, deadline,
     notes, availability, discovered_by, next_action)
  SELECT kind, instrument, title, organisation, official_url, benefit, eligibility, opens_on, deadline,
         notes, 'unverified', 'research_cycle_2026_12_06', verify
  FROM rows
  ON CONFLICT (kind, dedupe_key) DO NOTHING
  RETURNING id, title, next_action
)
INSERT INTO public.growth_actions (opportunity_id, kind, title, reason, proposed_by, autonomy_level, due_on)
SELECT id, 'verify', next_action,
       'Found through third-party listings; the official page decides availability, dates and eligibility.',
       'research_cycle_2026_12_06', 1, public.growth_lagos_today() + 7
FROM ins;

SELECT count(*) AS opportunities FROM public.growth_opportunities WHERE discovered_by = 'research_cycle_2026_12_06';

COMMIT;
