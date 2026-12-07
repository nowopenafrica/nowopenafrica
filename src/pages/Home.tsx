import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Shield, MessageSquare, Search, Palette, Layers } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { INDUSTRIES } from '../data/industrySystems';
import { generateAdverts, generateBusinesses, generateMediaServices } from '../data/populateData';
import { Advertisement, Business, MediaService } from '../types';
import { useCacheBuster } from '../hooks/useCacheBuster';
import { Editable, PageContentProvider, useEditableSeo } from '../components/editor/PageContent';
import BrandMarquee from '../components/BrandMarquee';
import HeroSlider from '../components/HeroSlider';
import ListingExplorer from '../components/home/ListingExplorer';
import HeroSearch from '../components/home/HeroSearch';
import SendYourBusiness from '../components/home/SendYourBusiness';
import { loadHeroSettings, heroBackground, DEFAULT_HERO, type HeroSettings } from '../lib/heroSettings';
import { isListedPlacement, UNLISTED_LIFECYCLES_IN } from '../lib/promote/listing';
import { loadSnapshotDirectory, formatSnapshotDate } from '../lib/snapshot/client';
import { isClaimed } from '../lib/discover';

/** 14841 -> "14,841". en-US grouping on purpose: the site copy is English. */
const formatCount = (n: number) => n.toLocaleString('en-US');

function HomeContent() {
  const { cacheKey } = useCacheBuster();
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
        q('media_services'),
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
      const [advertRes, businessRes, claimedRes, withImageRes, mediaRes] = await Promise.all([
        // Filtered in the query so the 30 are 30 public placements, and again
        // below on the rows (isListedPlacement) as the rule every page uses.
        supabase.from('advertisements').select('*').not('lifecycle', 'in', UNLISTED_LIFECYCLES_IN)
          .order('created_at', { ascending: false }).limit(30),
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
          .limit(30),
        supabase.from('media_services').select('*').order('created_at', { ascending: false }).limit(30),
      ]);

      setLoadFailed({
        adverts: !!advertRes.error,
        businesses: !!businessRes.error,
        media: !!mediaRes.error,
      });

      const listedAdverts = ((advertRes.data ?? []) as Advertisement[]).filter(isListedPlacement);
      setAdverts(advertRes.data && advertRes.data.length > 0 ? listedAdverts : generateAdverts(30));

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




  // Full class strings (not template-built) so Tailwind's compiler sees them
  /*
   * Every card states something the product does today.
   *
   * 2026-12-07: the four cards were "Claimed by the owner — a listing only goes
   * live once the person who runs the business has claimed it", "Instant
   * Booking", "Targeted Reach … precision targeting" and "Performance Tracking
   * … real-time comprehensive analytics dashboards". The first was contradicted
   * by the grid above it (most listings come from public sources and are
   * unclaimed); the other three described features that are enquiry-based or
   * not built. New slot keys, so no Visual Editor override of the old wording
   * can resurrect it (page_content had no home rows when this was written).
   */
  const features = [
    {
      key: 'claim',
      icon: Shield,
      title: 'Claimed listings are marked',
      description: 'Owners claim their listing to manage it, and a claimed profile says so. You can see who stands behind each one.',
      iconBg: 'bg-blue-100 dark:bg-blue-900/30',
      iconText: 'text-blue-600 dark:text-blue-400',
    },
    {
      key: 'found',
      icon: Search,
      title: 'Found where people look',
      description: 'Your profile shows up in search, Open now and Near me when customers look for what you do.',
      iconBg: 'bg-purple-100 dark:bg-purple-900/30',
      iconText: 'text-purple-600 dark:text-purple-400',
    },
    {
      key: 'enquire',
      icon: MessageSquare,
      title: 'Enquire in one step',
      description: 'Ask about an ad placement or a creative service straight from its page. The team replies to you directly.',
      iconBg: 'bg-green-100 dark:bg-green-900/30',
      iconText: 'text-green-600 dark:text-green-400',
    },
    {
      key: 'create',
      icon: Palette,
      title: 'Design it yourself',
      description: 'Make flyers, social posts and adverts for your business in Create, using your own brand.',
      iconBg: 'bg-orange-100 dark:bg-orange-900/30',
      iconText: 'text-orange-600 dark:text-orange-400',
    },
  ];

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
            overlayStyle={{ background: 'linear-gradient(135deg, rgba(30,58,95,0.15) 0%, rgba(76,29,149,0.15) 20%, rgba(131,24,67,0.15) 40%, rgba(154,52,18,0.15) 60%, rgba(146,64,14,0.15) 80%, rgba(22,101,52,0.15) 100%)' }}
            onTextVisibilityChange={sliderDrivesText ? setTextVisible : undefined}
          />
        )}
        <div
          className="relative z-10 site-container h-full flex flex-col items-center justify-center gap-6"
          style={{
            opacity: textVisible ? 1 : 0,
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
            visibility: textVisible ? 'visible' : 'hidden',
            transition: `opacity 2s ease-in-out, visibility 0s linear ${textVisible ? '0s' : '2s'}`,
          }}
        >
          <div className="text-center space-y-6">
            <div className="inline-flex items-center gap-2 px-4 py-2 bg-white/10 backdrop-blur-sm rounded-full text-sm font-medium" style={{ textShadow: '0 1px 6px rgba(0,0,0,0.6)' }}>
              <span className="w-2 h-2 bg-green-400 rounded-full animate-pulse"></span>
              <Editable slot="home.hero.badge" as="span">Built for Africa's 100M+ businesses</Editable>
            </div>

            {/* Fixed px-based fluid size (not rem) so this title is immune to
                the site-wide mobile font-size reduction below — the video
                banner headline stays exactly this size on every device. */}
            <h1 className="text-[clamp(28px,4vw_+_15px,41.6px)] font-bold leading-tight">
              <span style={{ textShadow: '0 2px 12px rgba(0,0,0,0.7), 0 1px 3px rgba(0,0,0,0.5)' }}>
                <Editable slot="home.hero.heading" as="span">What are you looking for?</Editable>
              </span>
              <span className="block text-transparent bg-clip-text bg-gradient-to-r from-yellow-300 to-orange-400">
                <Editable slot="home.hero.heading.accent" as="span">Africa is NowOpen.</Editable>
              </span>
            </h1>

            {/* max-w-3xl, not 2xl: the fifth phrase pushes "AI." onto a line of
                its own at common desktop widths. */}
            <p className="text-base md:text-lg text-blue-100 max-w-3xl mx-auto" style={{ textShadow: '0 1px 6px rgba(0,0,0,0.5)' }}>
              <Editable slot="home.hero.lead" as="span">Discover customers. Find businesses. Advertise everywhere. Create anything. Grow with AI.</Editable>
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
        </div>
      </section>

      {/* The answer to the headline: search, and the four things people come
          for. Outside the hero on purpose — the hero fades with the video
          slider, and a search field that disappears mid-typing is worse than
          no search field. */}
      <HeroSearch onFilterChange={setHeroFilter} />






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
        loadFailed={loadFailed}
        loading={!listingsLoaded}
        onRetry={() => setReloadNonce((n) => n + 1)}
        externalQuery={heroFilter.term}
        externalLocation={heroFilter.place}
      />

      {/* The directory, honestly.
          This section used to open with "Not a directory. An operating
          system." — a positioning line aimed at investors, on the page where a
          customer is deciding whether to trust the place. It now says what is
          actually true about the directory, states the real count, and keeps
          the industry grid as the evidence behind the claim. */}
      <section className="pt-16 pb-10 bg-white dark:bg-gray-800/40 border-t border-gray-100 dark:border-gray-800">
        <div className="site-container">
          <div className="text-center max-w-2xl mx-auto mb-10">
            <span className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-blue-50 dark:bg-blue-900/30 text-blue-700 dark:text-blue-300 text-xs font-semibold">
              <Layers size={14} /> <Editable slot="home.directory.badge" as="span">The directory is being built</Editable>
            </span>
            <h2 className="mt-4 text-xl sm:text-3xl font-bold text-gray-900 dark:text-white">
              <Editable slot="home.directory.heading" as="span">Real businesses, added one at a time</Editable>
            </h2>
            <p className="mt-2 text-sm sm:text-base text-gray-600 dark:text-gray-400">
              {/* Three states, not two. `null` means the count has not loaded —
                  rendering "no businesses are listed" during that moment would
                  be a false statement shown on every cold start. */}
              {/* 2026-12-07: this said every listed business "was claimed by
                  the person who runs it" and "if a name is on NowOpen, you can
                  reach it". Neither is true: most listings are compiled from
                  public sources, and many carry no phone number. It now says
                  how the directory is actually built. */}
              {counts.businesses
                ? `${formatCount(counts.businesses)} ${counts.businesses === 1 ? 'business is' : 'businesses are'} listed so far. `
                : ''}
              Listings start from public information, and owners claim theirs to manage it. Claimed profiles are marked,
              and we never invent businesses, ratings or reviews.
            </p>
            <p className="mt-2 text-sm sm:text-base text-gray-600 dark:text-gray-400">
              <Editable slot="home.directory.body" as="span">
                Each industry below gets a purpose-built profile — property portals, restaurant menus, repair queues,
                booking engines — rather than one generic template.
              </Editable>
            </p>
          </div>

          <div className="grid grid-cols-3 sm:grid-cols-4 lg:grid-cols-7 gap-3">
            {INDUSTRIES.slice(0, 14).map((ind) => {
              const Icon = ind.icon;
              return (
                <Link
                  key={ind.slug}
                  to="/platform"
                  className="group flex flex-col items-center gap-2 rounded-2xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 p-4 text-center hover:-translate-y-0.5 hover:shadow-md transition"
                >
                  {/* One quiet treatment for all fourteen, not fourteen
                      gradients.

                      Each industry carries its own `accent`, and rendering all
                      of them at once turned an evidence grid into a colour
                      chart: fourteen competing gradients, none of which mean
                      anything to a visitor, all of them louder than the names
                      underneath — which are the part that actually says what
                      NowOpen covers.

                      The accent is not lost, only held back: it arrives on
                      hover, where it marks the one thing being pointed at. */}
                  <span className="w-10 h-10 rounded-xl bg-gray-100 dark:bg-gray-700/50 flex items-center justify-center transition-colors group-hover:bg-blue-50 dark:group-hover:bg-blue-900/30">
                    <Icon
                      size={19}
                      strokeWidth={1.75}
                      className="text-gray-500 dark:text-gray-400 transition-colors group-hover:text-blue-600 dark:group-hover:text-blue-400"
                    />
                  </span>
                  <span className="text-[11px] sm:text-xs font-semibold text-gray-800 dark:text-gray-100 leading-tight">{ind.name}</span>
                </Link>
              );
            })}
          </div>

          {/* The action this section should produce. It is a form rather than a
              link to one, because the point is that the owner does not have to
              go anywhere or fill anything in about themselves. */}
          <SendYourBusiness fallbackSource="homepage" className="mt-10 max-w-3xl mx-auto" />

          <div className="mt-6 flex flex-wrap justify-center gap-3">
            <Editable
              slot="home.directory.cta.primary"
              to="/waitlist"
              after={<ArrowRight size={18} />}
              className="inline-flex items-center gap-2 px-6 min-h-[44px] border border-gray-300 dark:border-gray-600 text-gray-800 dark:text-gray-200 font-semibold rounded-lg hover:bg-gray-50 dark:hover:bg-gray-700 transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
            >
              Join the waitlist
            </Editable>
            <Editable
              slot="home.directory.cta.secondary"
              to="/platform"
              className="inline-flex items-center gap-2 px-6 min-h-[44px] border border-gray-300 dark:border-gray-600 text-gray-800 dark:text-gray-200 font-semibold rounded-lg hover:bg-gray-50 dark:hover:bg-gray-700 transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
            >
              Explore the platform
            </Editable>
          </div>
        </div>
      </section>

      {/* Stats band */}
      <section className="pt-2 pb-16 bg-white dark:bg-gray-800/40 border-b border-gray-100 dark:border-gray-800" aria-label="NowOpen Africa at a glance">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="grid grid-cols-2 sm:grid-cols-4 divide-x divide-gray-200 dark:divide-gray-800 rounded-2xl border border-gray-100 dark:border-gray-800 bg-white dark:bg-gray-800 overflow-hidden">
            {/* Real numbers only.
                "30+", "20+", "3-in-1" and "AI" were three vague claims and one
                that is not a statistic at all. These are counted: the industry
                total comes from the config that drives the industry pages, and
                the rest are exact COUNT queries. A tile whose count is unknown
                or zero is dropped rather than shown as "0" or rounded up —
                which is the same rule the Trust Panel follows, and it means the
                band strengthens on its own as the platform fills. */}
            {[
              // Three counted tiles, then AI. The grid is four columns, so
              // dropping empty counts left a visible gap; capping the counted
              // ones at three keeps the row complete now and still complete
              // once ad placements exist. AI is a property of the product
              // rather than a metric, so it needs no count to be true.
              ...([
                { value: String(INDUSTRIES.length), label: 'Industry systems' },
                { value: counts.businesses ? formatCount(counts.businesses) : null, label: 'Businesses listed' },
                { value: counts.media ? formatCount(counts.media) : null, label: 'Creative services' },
                { value: counts.adverts ? formatCount(counts.adverts) : null, label: 'Ad placements' },
              ].filter((t): t is { value: string; label: string } => Boolean(t.value)).slice(0, 3)),
              { value: 'AI', label: 'Built in' },
            ].map((s) => (
              <div key={s.label} className="px-3 py-5 text-center">
                <div className="text-xl sm:text-2xl font-extrabold text-gray-900 dark:text-white">{s.value}</div>
                <div className="mt-1 text-[11px] sm:text-xs font-medium text-gray-500 dark:text-gray-400">{s.label}</div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Features Section */}
      <section className="py-16 bg-gray-50 dark:bg-gray-900">
        <div className="site-container">
          <div className="text-center max-w-2xl mx-auto mb-10">
            <h2 className="text-xl sm:text-3xl font-bold text-gray-900 dark:text-white">
              <Editable slot="home.features.heading" as="span">Why businesses choose NowOpen</Editable>
            </h2>
            <p className="mt-2 text-sm sm:text-base text-gray-600 dark:text-gray-400">
              <Editable slot="home.features.sub" as="span">Everything you need to get discovered, book, sell and grow — in one trusted platform.</Editable>
            </p>
          </div>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 lg:gap-8">
            {features.map((feature, index) => (
              <div key={index} className="text-center p-4 lg:p-6 bg-white dark:bg-gray-800 rounded-xl shadow-sm border border-gray-100 dark:border-gray-800 hover:shadow-md transition">
                <div className={`w-12 h-12 mx-auto mb-4 ${feature.iconBg} rounded-full flex items-center justify-center`}>
                  <feature.icon size={24} className={feature.iconText} />
                </div>
                <h3 className="text-base lg:text-lg font-semibold text-gray-900 dark:text-white mb-2">
                  <Editable slot={`home.feature.${feature.key}.title`} as="span">{feature.title}</Editable>
                </h3>
                <p className="text-xs lg:text-sm text-gray-600 dark:text-gray-400">
                  <Editable slot={`home.feature.${feature.key}.body`} as="span">{feature.description}</Editable>
                </p>
              </div>
            ))}
          </div>
        </div>
      </section>





      {/* CTA Section */}
      <section className="py-16 text-white" style={{ background: 'linear-gradient(135deg, #1e3a5f 0%, #4c1d95 20%, #831843 40%, #9a3412 60%, #92400e 80%, #166534 100%)' }}>
        <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 text-center">
          <h2 className="text-xl sm:text-3xl md:text-4xl font-bold mb-4">
            <Editable slot="home.cta.heading" as="span">Ready to Grow Your Business?</Editable>
          </h2>
          {/* This read "Join thousands of African businesses already in line
              for launch". The waitlist table has zero rows, so it was simply
              untrue — and an invented number on the most-visited page
              contradicts the standard the rest of the product holds itself to.
              Replaced with what is actually on offer, which needs no count. */}
          {/* 2026-12-07: promised founding members "a verified badge". The
              badge is earned through verification (lib/addBusiness.ts says
              so), so it cannot be a perk; priority review is what we can
              actually give. New slot key for the same reason as the features. */}
          <p className="text-lg mb-8 text-blue-100">
            <Editable slot="home.cta.body.v2" as="span">
              Invite-only early access. Founding members keep launch pricing for
              twelve months and get their verification reviewed first.
            </Editable>
          </p>
          <div className="flex flex-col sm:flex-row gap-4 justify-center">
            <Editable
              slot="home.cta.primary"
              to="/waitlist"
              after={<ArrowRight size={20} />}
              className="inline-flex items-center justify-center gap-2 px-8 py-4 bg-white text-blue-600 font-semibold rounded-lg hover:bg-blue-50 transition shadow-lg hover:shadow-xl"
            >
              Africa is NowOpen
            </Editable>
            <Editable
              slot="home.cta.secondary"
              to="/pricing"
              className="inline-flex items-center justify-center gap-2 px-8 py-4 border-2 border-white/30 text-white font-semibold rounded-lg hover:bg-white/10 transition backdrop-blur-sm"
            >
              View Pricing
            </Editable>
          </div>
          <p className="mt-6 text-sm text-blue-200">
            Registering a business?{' '}
            <Link to="/add-business" className="inline-flex items-center min-h-[44px] underline hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/70 rounded">
              Add your business
            </Link>
          </p>
        </div>
      </section>




      {/* Businesses on NowOpen — claimed profiles only.
          2026-12-07: this strip was titled "Some of the amazing businesses and
          brands using NowOpen Africa" and scrolled every listing on the page,
          so CNN, UBA, Martell and Cold Stone Creamery appeared as if they had
          joined. They are unclaimed listings compiled from public sources.
          Only a business whose owner has claimed it is shown now, and the
          section disappears when there are none. */}
      {claimedBrands.length > 0 && (
      <section aria-label="Businesses that run their own NowOpen profile" className="py-14 bg-gray-50 dark:bg-gray-900">
        <div className="site-container">
          <p className="text-center text-sm font-semibold uppercase tracking-wider text-gray-500 dark:text-gray-400 mb-8">
            <Editable slot="home.brands.label.v2" as="span">
              Businesses running their own NowOpen profile
            </Editable>
          </p>
          <BrandMarquee
            brands={claimedBrands.map(b => ({
              name: b.name,
              logo: (b as any).logo_url,
              href: (b as any).username ? `/${(b as any).username}` : `/businesses/${b.id}`,
            }))}
          />
        </div>
      </section>
      )}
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
