import { useState, useEffect, useCallback } from 'react';
import { ArrowRight } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { generateAdverts, generateBusinesses, generateMediaServices } from '../data/populateData';
import { Advertisement, Business, MediaService } from '../types';
import { useCacheBuster } from '../hooks/useCacheBuster';
import { Editable, PageContentProvider, useEditableSeo } from '../components/editor/PageContent';
import BrandMarquee from '../components/BrandMarquee';
import HeroSlider from '../components/HeroSlider';
import DiscoverySlides from '../components/home/DiscoverySlides';
import { fetchHomepagePlaylist, type HomepageSlide } from '../lib/homepageEngine';
import ListingExplorer from '../components/home/ListingExplorer';
import { useGridColumns } from '../lib/gridColumns';
import HeroSearch from '../components/home/HeroSearch';
import SendYourBusiness from '../components/home/SendYourBusiness';
import MakeAndPromote from '../components/home/MakeAndPromote';
import OwnerBand from '../components/home/OwnerBand';
import IndustryExamples from '../components/discover/LazyIndustryExamples';
import { loadHeroSettings, heroBackground, DEFAULT_HERO, type HeroSettings } from '../lib/heroSettings';
import { isListedPlacement, UNLISTED_LIFECYCLES_IN } from '../lib/promote/listing';
import { photoFirst } from '../lib/promote/photoFirst';
import type { BankDesign } from '../lib/create/templateBank';
import { drawShowcase } from '../lib/create/showcase';
import { loadSnapshotDirectory, formatSnapshotDate } from '../lib/snapshot/client';
import { isClaimed } from '../lib/discover';
import { NOWOPEN_VIDEO_TINT } from '../lib/brand';
import WelcomeExperience from '../components/welcome/WelcomeExperience';

/** 14841 -> "14,841". en-US grouping on purpose: the site copy is English. */
const formatCount = (n: number) => n.toLocaleString('en-US');

/*
 * Columns the business grid shows at each width (ListingExplorer's grid
 * classes), so the first page is always whole rows and never a ragged last
 * one. The founder's call (2026-12-12): eight rows before "Show more".
 */
const HOME_GRID_ROWS = 8;
function useGridPageSize(rows: number) {
  return useGridColumns() * rows;
}

function HomeContent() {
  const { cacheKey } = useCacheBuster();
  const pageSize = useGridPageSize(HOME_GRID_ROWS);
  const [adverts, setAdverts] = useState<Advertisement[]>([]);
  /*
   * What the hero search box holds, so the cards below can narrow as somebody
   * types. The home page had two separate searches and the prominent one did
   * nothing to what was on screen.
   */
  const [heroFilter, setHeroFilter] = useState({ term: '', place: '' });
  const [businesses, setBusinesses] = useState<Business[]>([]);
  // False until the first homepage read answers (success, failure or the
  // saved copy), so the grid shows a skeleton rather than an empty state.
  const [listingsLoaded, setListingsLoaded] = useState(false);
  const [mediaServices, setMediaServices] = useState<MediaService[]>([]);
  /*
   * Real Create designs for the Create Designs tab. The catalogue is a lazy
   * chunk that MakeAndPromote below loads anyway, so this adds no download.
   * Eight full rows at the widest grid is 64 cards.
   */
  const [designs, setDesigns] = useState<BankDesign[]>([]);
  useEffect(() => {
    let alive = true;
    import('../lib/create/templateBankData')
      .then((m) => { if (alive) setDesigns(drawShowcase(m.BANK_DESIGNS, 64)); })
      .catch(() => { /* the tab stays away; the Create section below still links out */ });
    return () => { alive = false; };
  }, []);
  /*
   * Which of the three reads failed. Not a single boolean: the reads are
   * independent, and claiming all three are unreachable because one is would
   * be its own inaccuracy.
   */
  const [loadFailed, setLoadFailed] = useState<Record<'adverts' | 'businesses' | 'media', boolean>>({
    adverts: false,
    businesses: false,
    media: false,
  });
  // Bumped by the retry button, which re-runs the effect.
  const [reloadNonce, setReloadNonce] = useState(0);
  /** Set when the live read failed and the cards are the saved public copy. */
  const [savedListings, setSavedListings] = useState<{ generatedAt: string; total: number } | null>(null);
  const [textVisible, setTextVisible] = useState(true);
  // Exact row counts for the stats band. head:true fetches no rows, so this
  // is three cheap COUNT queries rather than three more result sets.
  const [counts, setCounts] = useState<{ businesses: number | null; adverts: number | null; media: number | null }>({
    businesses: null, adverts: null, media: null,
  });

  useEffect(() => {
    let alive = true;
    (async () => {
      const q = (t: string) => supabase.from(t).select('id', { count: 'exact', head: true });
      // Placements waiting for review, rejected or archived are not public, so
      // they are not counted either (a count has no rows to filter after).
      const [b, a, m] = await Promise.all([
        q('businesses'),
        q('advertisements').not('lifecycle', 'in', UNLISTED_LIFECYCLES_IN),
        q('media_services').eq('is_sample', false),
      ]);
      if (!alive) return;
      setCounts({ businesses: b.count ?? null, adverts: a.count ?? null, media: m.count ?? null });
    })().catch(() => { /* a missing count hides its tile; never blocks the page */ });
    return () => { alive = false; };
  }, []);
  // Starts at the default so the hero paints the brand gradient on first frame;
  // the stored preference swaps in once it loads, with no flash of blank banner.
  const [hero, setHero] = useState<HeroSettings>(DEFAULT_HERO);

  useEffect(() => {
    let alive = true;
    loadHeroSettings().then((s) => { if (alive) setHero(s); });
    return () => { alive = false; };
  }, []);

  // The discovery engine's playlist (NIDE). One precomputed read; empty on any
  // failure, and empty means the hero below is exactly the brand hero it always was.
  const [engineSlides, setEngineSlides] = useState<HomepageSlide[]>([]);
  const [brandActive, setBrandActive] = useState(true);
  const onBrandActiveChange = useCallback((active: boolean) => setBrandActive(active), []);
  useEffect(() => {
    let alive = true;
    fetchHomepagePlaylist().then((p) => { if (alive) setEngineSlides(p.slides); });
    return () => { alive = false; };
  }, []);
  const hasEngine = engineSlides.length > 0;

  // Title and description are editable copy and must keep matching what
  // api/marketing serves crawlers — a test enforces that.
  useEditableSeo({
    titleSlot: 'home.seo.title',
    descriptionSlot: 'home.seo.description',
    title: 'NowOpen Africa — The Operating System for Business Growth in Africa',
    description:
      // "Verified listings" was untrue — nothing on the platform holds a
      // verification tier — and this is the description Google shows, which
      // is the most expensive place to put an unearned claim. It must also
      // match what api/marketing serves crawlers; a test enforces that.
      'Find businesses across Africa — what is open now, what is near you, and what they offer. Owners claim their listings, and claimed profiles are marked.',
    path: '/',
    image: '/og-image.png',
  });

  // Free-running fade, used only when the slider is NOT driving the text.
  // Both at once would fight: the timer could hide the headline halfway
  // through a clip that the slider had just faded it in for.
  const sliderDrivesText = hero.videoEnabled && hero.textSyncWithVideo;
  // With engine slides the brand slide is one turn of the rotation, so its
  // headline shows for the whole turn instead of the free-running fade.
  const brandTextVisible = hasEngine ? brandActive : textVisible;

  useEffect(() => {
    // A repeating fade is exactly what prefers-reduced-motion is for, and it
    // was honoured in only three places site-wide. Leave the headline up.
    if (typeof window !== 'undefined'
        && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
      setTextVisible(true);
      return;
    }
    if (sliderDrivesText) {
      // Leaving it hidden here would strand the headline invisible if the
      // setting is switched on while nothing is playing.
      setTextVisible(true);
      return;
    }
    // The video is the hero; the copy is a periodic reminder of what the site
    // is, not a permanent overlay. So the headline shows briefly and then gets
    // out of the way for a full minute of clean footage.
    //
    // The 2s crossfade below is deliberately unchanged: the dwell times decide
    // how often the text appears, the transition decides how gracefully — a
    // fade stretched to match the dwell would read as a rendering fault rather
    // than a choice.
    const VISIBLE_MS = 10000;
    const HIDDEN_MS = 60000;
    let timeout: ReturnType<typeof setTimeout>;

    const cycle = () => {
      setTextVisible(true);
      timeout = setTimeout(() => {
        setTextVisible(false);
        timeout = setTimeout(cycle, HIDDEN_MS);
      }, VISIBLE_MS);
    };

    cycle();
    return () => clearTimeout(timeout);
  }, [sliderDrivesText]);

  useEffect(() => {
    /*
     * Fetch the slider data, and REMEMBER WHICH READS FAILED.
     *
     * This block used to do `res.data && res.data.length > 0 ? res.data :
     * generate(30)`, which cannot tell a failed read from an empty table.
     * Samples are dev-only, so in production `generate(30)` is `[]` and both
     * paths landed on the same empty state — the homepage then told visitors
     * "No businesses listed yet — the directory is being built", which is a
     * claim about the platform made when the truth was that the database was
     * unreachable.
     *
     * That is the worst wrong answer this page can give. The audience is on
     * connections that drop, the directory genuinely IS nearly empty, and so
     * the failure mode confirms exactly the conclusion we most need to avoid.
     *
     * The `.catch()` below is kept for a genuinely thrown error, but it is not
     * the path that matters: supabase-js RESOLVES with `{ data: null, error }`
     * when a read fails, so `error` is what has to be inspected.
     *
     * Tracked per type. The three reads are independent, and one table being
     * unreachable is not evidence about the other two.
     */
    const fetchSliderData = async () => {
      /*
       * TWO READS FOR BUSINESSES, and the second one is the point.
       *
       * The homepage asked for the newest 30. Measured 2026-09-08: the only
       * two claimed businesses on the platform were the OLDEST rows in the
       * table, 451 listings from the top — so the two profiles run by real
       * people, the ones the whole platform is asking businesses to create,
       * had never once appeared on the front page.
       *
       * Ordering alone cannot fix that: a claimed business a thousand rows
       * down is not in the 30 rows fetched, so there is nothing to reorder.
       * They are asked for explicitly.
       */
      const [advertRes, advertPhotoRes, businessRes, claimedRes, withImageRes, mediaRes] = await Promise.all([
        // Filtered in the query so the 30 are 30 public placements, and again
        // below on the rows (isListedPlacement) as the rule every page uses.
        supabase.from('advertisements').select('*').not('lifecycle', 'in', UNLISTED_LIFECYCLES_IN)
          .order('created_at', { ascending: false }).limit(30),
        /*
         * Placements that HAVE a photo, asked for specifically, for the same
         * reason as the business images below. MEASURED 2026-12-25: none of
         * the newest 30 placements had one while 59 further down did, so
         * photoFirst had nothing to put first and every card was the same.
         */
        supabase.from('advertisements').select('*').not('lifecycle', 'in', UNLISTED_LIFECYCLES_IN)
          .not('image_url', 'is', null)
          .order('created_at', { ascending: false }).limit(64),
        /*
         * Both business queries filter visibility explicitly.
         *
         * Neither did before, and `Public can view businesses` is USING (true)
         * — so an admin browsing the site saw rows a customer never would, and
         * more importantly a profile submitted through /add-business lands
         * `profile_state = 'ready_for_review'` and would have appeared on the
         * FRONT PAGE before anybody reviewed it. Nothing was live in that state
         * when this was fixed (all 3,115 rows were published), so this closes
         * the hole rather than repairing damage.
         */
        supabase.from('businesses').select('*')
          .eq('is_listable', true)
          .eq('profile_state', 'published')
          .order('created_at', { ascending: false }).limit(30),
        supabase.from('businesses').select('*')
          .eq('is_listable', true)
          .eq('profile_state', 'published')
          .or('claim_status.eq.claimed,user_id.not.is.null')
          .order('listing_score', { ascending: false })
          .limit(24),
        /*
         * Businesses that HAVE a logo or cover, asked for specifically.
         *
         * Ranking cannot promote a row that was never fetched. MEASURED
         * 2026-09-14: of the newest 30 listings, ZERO carry an image, while
         * 1,825 image-bearing listings sit further down the table. So the
         * image tier of the sort was empty in practice and the front page led
         * with blank cards no matter what the comparator said.
         *
         * This is the same failure the claimed query above was added to fix —
         * a priority rule quietly defeated by the fetch that feeds it.
         */
        supabase.from('businesses').select('*')
          .eq('is_listable', true)
          .eq('profile_state', 'published')
          .or('logo_url.not.is.null,image_url.not.is.null')
          .order('listing_score', { ascending: false })
          // 60, not 30: eight full rows at the widest grid is 64 cards, and
          // the merged list was ~60, so the last row came up short.
          .limit(60),
        // Seeded sample studios are flagged, not deleted; every public read leaves them out.
        supabase.from('media_services').select('*').eq('is_sample', false).order('created_at', { ascending: false }).limit(30),
      ]);

      setLoadFailed({
        adverts: !!advertRes.error,
        businesses: !!businessRes.error,
        media: !!mediaRes.error,
      });

      // A failed photo read is not an outage: the newest placements still show.
      const allAdverts = [...(advertPhotoRes.data ?? []), ...(advertRes.data ?? [])] as Advertisement[];
      const uniqueAdverts = [...new Map(allAdverts.map((a) => [String(a.id), a])).values()];
      const listedAdverts = photoFirst(uniqueAdverts.filter(isListedPlacement));
      setAdverts(allAdverts.length > 0 ? listedAdverts : generateAdverts(30));

      /*
       * Claimed first, then the newest, with duplicates removed — a claimed
       * business that is ALSO recent must appear once.
       *
       * `claimedRes` failing is not treated as an outage: it means the front
       * page shows the newest, which is what it did before. Only a failed
       * `businessRes` is reported, because that one is the difference between
       * an empty directory and an unreachable one.
       */
      const claimed = claimedRes.error ? [] : (claimedRes.data ?? []);
      const withImage = withImageRes.error ? [] : (withImageRes.data ?? []);
      const newest = businessRes.data ?? [];
      const seen = new Set<string>();
      /*
       * Claimed, then the ones with a picture, then the newest — the same tier
       * order `byClaimedThenImageThenVerified` applies in the grid. Merging in
       * that order is not what enforces it (the comparator does), it is what
       * makes sure each tier has candidates to draw from.
       */
      const merged = [...claimed, ...withImage, ...newest].filter((b) => {
        const id = String((b as { id?: string }).id ?? '');
        if (!id || seen.has(id)) return false;
        seen.add(id);
        return true;
      });

      // The live read failed: show the saved public copy (src/lib/snapshot) in
      // the same grid, in directory order, and say how old it is.
      if (businessRes.error) {
        const saved = await loadSnapshotDirectory();
        if (saved) {
          setSavedListings({ generatedAt: saved.generatedAt, total: saved.total });
          // The top 60, not all 600: the live homepage shows ~80, and a
          // phone should not render the whole saved directory here.
          setBusinesses(saved.data.slice(0, 60) as unknown as Business[]);
        } else {
          setBusinesses(merged.length > 0 ? merged : generateBusinesses(30));
        }
      } else {
        setSavedListings(null);
        setBusinesses(merged.length > 0 ? merged : generateBusinesses(30));
      }
      setMediaServices(mediaRes.data && mediaRes.data.length > 0 ? mediaRes.data : generateMediaServices(30));
      setListingsLoaded(true);
    };

    fetchSliderData().catch(err => {
      console.error('Error fetching homepage data:', err);
      setLoadFailed({ adverts: true, businesses: true, media: true });
      setAdverts(generateAdverts(30));
      setBusinesses(generateBusinesses(30));
      setMediaServices(generateMediaServices(30));
      setListingsLoaded(true);
    });
  }, [cacheKey, reloadNonce]);




  /*
   * 2026-12-12 homepage rebuild. The four "Why businesses choose NowOpen"
   * cards, the stats band, the second industry grid and the "Ready to Grow"
   * band are gone. Their true content now lives where it does work: the
   * claim rule under the directory heading, Create and Promote in
   * MakeAndPromote, and the owner offer in OwnerBand. Removed wording must
   * not come back: see the 2026-12-07 notes in git history for why the old
   * feature claims were withdrawn.
   */

  // Sample rows (generateBusinesses) carry no owner, so they never qualify.
  const claimedBrands = businesses.filter((b) => isClaimed(b as unknown as Parameters<typeof isClaimed>[0]));

  return (
    <div className="min-h-screen bg-gray-50 dark:bg-gray-900">
      {/* Hero Banner Section.
          The gradient below is the always-on base. A video (HERO_VIDEO,
          defined at the top of this file) fades in on top of it once it can
          play, so the banner looks identical to the gradient-only version
          while the video is loading or if the file is missing. */}
      {/* height (not min/max-height) so the h-full flex child below can
          actually resolve its percentage height and truly center — CSS only
          lets height:100% resolve against an ancestor's explicit height.

          RESPONSIVE, since 2026-10-20. It was a flat 450px on every device.
          MEASURED on a 375x812 phone: header 55 + hero 450 + search panel 232
          = 703px of an 812px screen, so a visitor's entire first view was the
          banner and the search box, and the first actual listing sat below
          the fold. 330px on a phone gives that 120px back without touching
          the desktop composition, and the height stays explicit so the
          h-full centring still resolves. */}
      <section
        className="relative text-white overflow-hidden h-[330px] sm:h-[400px] lg:h-[450px]"
        style={{ background: heroBackground(hero) }}
      >
        {/* Not mounted at all when switched off, so the videos are never even
            requested — a real saving on the mobile data this audience uses. */}
        {hero.videoEnabled && (
          <HeroSlider
            overlayStyle={{ background: NOWOPEN_VIDEO_TINT }}
            onTextVisibilityChange={sliderDrivesText && !hasEngine ? setTextVisible : undefined}
            paused={!brandActive}
            hideControls={hasEngine}
          />
        )}
        <div
          /* pb-[56px] below sm: the content centres above the banner dots and
             the search card that overlaps the hero's last 40px; without it the
             hero buttons covered the dots, the only phone control. */
          className="relative z-10 site-container h-full flex flex-col items-center justify-center gap-6 pb-[56px] sm:pb-0"
          style={{
            opacity: brandTextVisible ? 1 : 0,
            // The CTAs fade with the copy, and unlike the copy they are
            // interactive — so opacity alone is not enough. A button at
            // opacity 0 is still clickable and still in the tab order, which
            // means someone can activate a control they cannot see.
            //
            // `visibility` fixes both: it removes the subtree from hit-testing
            // AND from the accessibility tree and tab order. The 2s delay
            // applies only while hiding, so it disappears after the fade
            // finishes rather than snapping out at the start; showing has no
            // delay, so it reappears immediately and then fades up.
            visibility: brandTextVisible ? 'visible' : 'hidden',
            transition: `opacity ${hasEngine ? '0.7s' : '2s'} ease-in-out, visibility 0s linear ${brandTextVisible ? '0s' : hasEngine ? '0.7s' : '2s'}`,
          }}
        >
          <div className="text-center space-y-5">
            {/* The "Built for Africa's 100M+ businesses" pill is gone: an
                unsourced number in an eyebrow above the headline. The real
                count now sits under the buttons, where it is evidence. */}

            {/* Fixed px-based fluid size (not rem) so this title is immune to
                the site-wide mobile font-size reduction below — the video
                banner headline stays exactly this size on every device. */}
            <h1 className="text-[clamp(27px,3.6vw_+_12px,50px)] font-bold leading-[1.04] tracking-[-0.025em] text-balance">
              <span style={{ textShadow: '0 2px 12px rgba(0,0,0,0.7), 0 1px 3px rgba(0,0,0,0.5)' }}>
                <Editable slot="home.hero.heading" as="span">What are you looking for?</Editable>
              </span>
              {/* Solid, not gradient-clipped text: emphasis from colour and
                  weight, and it keeps its shadow over bright video frames. */}
              <span className="block text-amber-300" style={{ textShadow: '0 2px 14px rgba(0,0,0,0.55)' }}>
                <Editable slot="home.hero.heading.accent" as="span">Africa is NowOpen.</Editable>
              </span>
            </h1>

            {/* max-w-3xl, not 2xl: the fifth phrase pushes "AI." onto a line of
                its own at common desktop widths. */}
            {/* Three verbs for the three things in the header (Discover,
                Create, Promote), instead of five slogans. New slot key so an
                old override of the five cannot come back. */}
            <p className="text-base md:text-xl text-white/90 max-w-2xl mx-auto" style={{ textShadow: '0 1px 6px rgba(0,0,0,0.5)' }}>
              <Editable slot="home.hero.lead.v2" as="span">Find businesses. Design what you need. Get seen.</Editable>
            </p>
          </div>

          {/* CTAs fade with the copy — see the wrapper above for why they
              also need visibility, not just opacity. */}
          <div className="flex flex-wrap items-center justify-center gap-3">
            <Editable
              slot="home.hero.cta.primary"
              to="/businesses"
              after={<ArrowRight size={18} />}
              className="inline-flex items-center gap-2 px-6 min-h-[44px] bg-white text-gray-900 font-semibold rounded-lg hover:bg-gray-100 transition shadow-lg"
            >
              Explore businesses
            </Editable>
            <Editable
              slot="home.hero.cta.secondary"
              to="/waitlist"
              className="inline-flex items-center gap-2 px-6 min-h-[44px] bg-white/10 backdrop-blur-sm border border-white/25 text-white font-semibold rounded-lg hover:bg-white/20 transition"
            >
              Add your business
            </Editable>
          </div>
          {counts.businesses ? (
            <p className="text-sm text-white/80 tabular-nums" style={{ textShadow: '0 1px 6px rgba(0,0,0,0.6)' }}>
              {formatCount(counts.businesses)} businesses listed so far
            </p>
          ) : null}
        </div>
        {/* Not mounted without engine slides: no controls, no timers, no change. */}
        {hasEngine && <DiscoverySlides slides={engineSlides} onBrandActiveChange={onBrandActiveChange} />}
      </section>

      {/* The answer to the headline: search, and the four things people come
          for. Outside the hero on purpose — the hero fades with the video
          slider, and a search field that disappears mid-typing is worse than
          no search field. */}
      <HeroSearch onFilterChange={setHeroFilter} />

      {/* First visit: what NowOpen is and the three things to do here.
          Returning: one line to continue a chosen journey, or nothing. */}
      <WelcomeExperience />






      {/* Browse — search, type toggle, category chips and the card grid,
          in one block. Replaces the standalone search band and the separate
          tabbed listings section. */}
      {savedListings && (
        <div className="site-container pt-4">
          <div role="status" className="rounded-lg border border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-900/40 px-4 py-3 text-sm text-amber-900 dark:text-amber-100">
            <strong>Saved listings from {formatSnapshotDate(savedListings.generatedAt)}.</strong> We cannot reach the live
            directory right now, so these businesses are shown as they were then.
          </div>
        </div>
      )}
      <ListingExplorer
        businesses={businesses}
        adverts={adverts}
        mediaServices={mediaServices}
        designs={designs}
        loadFailed={loadFailed}
        loading={!listingsLoaded}
        onRetry={() => setReloadNonce((n) => n + 1)}
        externalQuery={heroFilter.term}
        externalLocation={heroFilter.place}
        hideSearch
        pageSize={pageSize}
        totalCount={counts.businesses}
        heading={(
          <div>
            <h2 id="explorer-heading" className="text-xl sm:text-2xl font-bold tracking-[-0.015em] text-gray-950 dark:text-white">
              <Editable slot="home.directory.heading.v2" as="span">On NowOpen now</Editable>
            </h2>
            {/* The claim rule, said once and where the cards are. It replaces
                the "directory is being built" section further down, which
                repeated it beside a second industry grid. */}
            <p className="mt-0.5 text-sm text-gray-600 dark:text-gray-400 max-w-[64ch]">
              Listings start from public information. Owners claim theirs to manage it, and claimed profiles are
              marked. We never invent businesses, ratings or reviews.
            </p>
          </div>
        )}
      />

      {/* Businesses on NowOpen — claimed profiles only.
          2026-12-07: this strip was titled "Some of the amazing businesses and
          brands using NowOpen Africa" and scrolled every listing on the page,
          so CNN, UBA, Martell and Cold Stone Creamery appeared as if they had
          joined. They are unclaimed listings compiled from public sources.
          Only a business whose owner has claimed it is shown now, and the
          section disappears when there are none. Moved up 2026-12-12: it is
          evidence for the directory, so it sits beside it. */}
      {claimedBrands.length > 0 && (
      <section aria-label="Businesses that run their own NowOpen profile" className="pb-12 pt-2 bg-gray-50 dark:bg-gray-900">
        <div className="site-container">
          <div className="rounded-2xl bg-white dark:bg-gray-800/70 px-4 py-5 sm:px-6 shadow-[0_1px_2px_rgba(16,24,40,0.05)]">
            <p className="text-center text-sm font-semibold text-gray-700 dark:text-gray-300 mb-4">
              <Editable slot="home.brands.label.v2" as="span">
                Businesses running their own NowOpen profile
              </Editable>
            </p>
            <BrandMarquee
              brands={claimedBrands.map((b) => {
                const row = b as Business & { logo_url?: string | null; username?: string | null };
                return {
                  name: row.name,
                  logo: row.logo_url ?? undefined,
                  href: row.username ? `/${row.username}` : `/businesses/${row.id}`,
                };
              })}
            />
          </div>
        </div>
      </section>
      )}

      <MakeAndPromote />

      {/* What a profile becomes, per industry. Clearly labelled examples, not
          listings (lib/industryExamples); loaded only as it nears the screen. */}
      <section aria-label="Industry profile examples" className="py-14 sm:py-20 bg-gray-50 dark:bg-gray-900 border-t border-gray-100 dark:border-gray-800">
        <div className="site-container">
          <IndustryExamples label="businesses" />
        </div>
      </section>

      <OwnerBand
        listedCount={counts.businesses}
        form={(
          <SendYourBusiness
            fallbackSource="homepage"
            className="shadow-[0_24px_60px_-20px_rgba(2,6,23,0.55)] !border-transparent"
          />
        )}
      />
    </div>
  );
}

export default function Home() {
  return (
    <PageContentProvider page="home">
      <HomeContent />
    </PageContentProvider>
  );
}
