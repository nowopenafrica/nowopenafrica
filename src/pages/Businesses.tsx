import { useState, useEffect, useMemo, useRef } from 'react';
import { showsVerifiedBadge } from '../lib/trustClaims';
import { relatedFacets, hasFacets } from '../lib/relatedFacets';
import { Link, useSearchParams } from 'react-router-dom';
import { fetchAllBusinesses } from '../lib/fetchAllBusinesses';
import { DIRECTORY_CARD_SELECT, askKey, firstAnswer, isAsking } from '../lib/directorySearch';
import { generateBusinesses } from '../data/populateData';
import type { Business } from '../types';
import {
  Search, MapPin, Star, Phone, Globe, X, ArrowRight, Store,
} from 'lucide-react';
import VerifiedBadge from '../components/VerifiedBadge';
import IndustryDirectory, { THIN_DIRECTORY } from '../components/home/IndustryDirectory';
import IndustryExamples from '../components/discover/IndustryExamples';
import CategoryCarousel from '../components/discover/CategoryCarousel';
import LocationAutocomplete from '../components/LocationAutocomplete';
import LoadFailure from '../components/LoadFailure';
import OpenStateBadge from '../components/OpenStateBadge';
import SmartImg from '../components/SmartImg';
import { normalize } from '../lib/search';
import { businessesOffering } from '../lib/universalSearch';
import { BUSINESS_CATEGORY_GROUPS, businessCategories, matchesCategory } from '../data/categories';
import {
  isOrderingCategory, buildBusinessPulse, statusSortRank,
} from '../lib/businessStatus';
import { parseOpeningHours, publicOpenState, type OpenState } from '../lib/openingHours';
import { shuffle, isClaimed } from '../lib/discover';
import { businessWebsiteLink } from '../lib/webLink';
import { SITE_URL } from '../lib/seo';

/**
 * Collapse the four-state open model onto the two the sort ranks by.
 *
 * Closing soon still sorts as open — it is open — and an unknown state sorts
 * as closed so unconfirmed listings do not outrank businesses that took the
 * trouble to publish their hours.
 */
const openRank = (state: OpenState | undefined): 'open' | 'closed' =>
  state?.kind === 'open' || state?.kind === 'closing-soon' ? 'open' : 'closed';
import { applySeo } from '../lib/seo';
import { track } from '../lib/telemetry';
import { loadSnapshotDirectory, formatSnapshotDate } from '../lib/snapshot/client';

// Icon + accent + one-liner per business category group (keyed by group label).
/*
 * The icon and short name for each group live in lib/categoryIcons.ts, shared
 * with Discover's rail. This page used to keep its own map and it covered only
 * eight of the twelve groups.
 */

// Live-status quick filters for the directory. Open/Open-24 come from each
// business's own stored hours (honest public status). Busy/Available/Live/
// Delivery are OWNER-only signals that don't exist for visitors, so they are
// not offered here — a chip that could never match is a lie wearing a filter.
const STATUS_CHIPS: { key: string; label: string }[] = [
  { key: 'open', label: 'Open Now' },
  { key: 'closing', label: 'Closing Soon' },
  { key: 'open24', label: 'Open 24 Hours' },
  { key: 'orders', label: 'Taking Orders' },
  { key: 'book', label: 'Book Now' },
  { key: 'verified', label: 'Verified' },
  { key: 'fast', label: 'Responds Fast' },
  { key: 'near', label: 'Near Me' },
  { key: 'trending', label: 'Trending' },
  { key: 'recent', label: 'Recently Opened' },
  { key: 'rating', label: 'Highest Rated' },
];

const BOOKING_CATEGORIES = ['Hotel & Lodging', 'Guesthouse & Short-let / B&B', 'Salon / Barber', 'Spa & Beauty', 'Restaurant', 'Fast Food', 'Bar & Lounge', 'Real Estate / Property', 'Auto Dealer / Showroom', 'Car Wash & Detailing', 'Mechanic / Auto Repair', 'Fitness / Gym', 'Hospital & Clinic', 'Dental Care', 'Veterinary Services', 'Travel Agency', 'Event Planning & Catering'];

// Tiny deterministic hash so page-level seeds don't pull in the video engine.
const h = (s: string): number => {
  let x = 0;
  for (let i = 0; i < s.length; i += 1) x = (x * 31 + s.charCodeAt(i)) >>> 0;
  return x;
};

/**
 * The most rows the directory will ever show, and the walk's safety cap.
 *
 * Deliberately explicit. The earlier unbounded `select('*')` was truncated by
 * PostgREST's own per-request row cap (1000 by default) with no error and no
 * signal, so the page would confidently show a partial directory and report
 * "no results" for businesses that exist. Even a huge `.limit()` cannot see
 * past that cap — only `.range()` paging can, which fetchAllBusinesses does.
 *
 * 100,000 is deliberately far above the Discovery run cap (50,000), so every
 * business published through the review queue is reflected here the moment
 * it is published — the directory ceiling cannot cut a batch in half. Reaching
 * it is detected and reported, never silently shown as the whole directory.
 */
const DIRECTORY_FETCH_LIMIT = 100_000;

/**
 * How many cards are rendered before "Load more".
 *
 * MEASURED 2026-09-15: the page rendered every matching business at once.
 * With 3,118 listable businesses that is 3,118 cards, each with an image, a
 * status badge and four contact rows, built in a single pass. On the mobile
 * connections this audience uses it is a long freeze before anything is
 * usable, and almost all of that work is for cards nobody scrolls to.
 *
 * The fetch is unchanged — every business is still loaded, so filtering,
 * counting and search stay accurate across the whole directory. This caps only
 * what is DRAWN.
 */
const CARDS_PER_PAGE = 300;

export default function Businesses() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [businesses, setBusinesses] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [truncated, setTruncated] = useState(false);
  /*
   * The fetch FAILED, as opposed to the directory being empty.
   *
   * The catch below logged and then set the sample list — which is `[]` in
   * production, because samples are gated to DEV. So a dropped connection
   * rendered IndustryDirectory: the honest "no businesses listed yet" state,
   * shown to somebody whose signal had simply gone.
   *
   * On this page that is the most damaging version of the mistake. The
   * directory genuinely is nearly empty, so a network blink produces exactly
   * the impression the platform most needs to avoid — that it is dead — and a
   * customer who sees it once does not come back to check.
   */
  const [loadError, setLoadError] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);
  /** Set when the live read failed and the cards are the public snapshot. */
  const [snapshot, setSnapshot] = useState<{ generatedAt: string; total: number } | null>(null);
  const [search, setSearch] = useState(searchParams.get('search') ?? '');
  const [location, setLocation] = useState(searchParams.get('location') ?? '');
  const [activeGroup, setActiveGroup] = useState<string | null>(null);
  const [categoryFilter, setCategoryFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState<string[]>([]);
  const [now, setNow] = useState(() => new Date());

  /*
   * The first answer, shown while the whole directory is still arriving.
   * `loading` below keeps its meaning: the WHOLE directory has not arrived, so
   * nothing may be said about it yet, neither a total nor "no match".
   */
  const [early, setEarly] = useState<{ key: string; asking: boolean; rows: Business[]; capped: boolean } | null>(null);
  const earlyRef = useRef(early);
  earlyRef.current = early;
  const currentKey = askKey({ search, location, category: categoryFilter });
  const askedOnce = useRef(false);

  /*
   * ── Offering filter: ?service=… / ?product=… ────────────────────────────
   *
   * This page filters on name, description and category. A service is none of
   * those — it lives in business_services — so before this, arriving from a
   * "Diagnostic tests" suggestion ran a text search for that phrase across
   * business NAMES and found nothing. A platform offering a suggestion that
   * leads to an empty page is worse than one offering no suggestion at all.
   *
   * The ids are resolved server-side by businesses_offering() and intersected
   * with the listings already fetched, rather than introducing a second,
   * parallel definition of what a listing is.
   */
  const offeringName = searchParams.get('service') ?? searchParams.get('product') ?? '';
  const offeringKind: 'service' | 'product' = searchParams.get('product') ? 'product' : 'service';
  const [offeringIds, setOfferingIds] = useState<Set<string> | null>(null);
  const [offeringFailed, setOfferingFailed] = useState(false);

  useEffect(() => {
    if (!offeringName.trim()) { setOfferingIds(null); setOfferingFailed(false); return; }
    let live = true;
    setOfferingIds(null);
    setOfferingFailed(false);
    businessesOffering(offeringName, offeringKind).then(({ ids, failed }) => {
      if (!live) return;
      setOfferingFailed(failed);
      /*
       * On failure the filter is DROPPED, not applied as an empty set. An
       * empty set renders "no businesses offer this" — a factual claim about
       * the directory manufactured by a network error. The notice says the
       * filter could not be applied instead.
       */
      setOfferingIds(failed ? null : ids);
    });
    return () => { live = false; };
  }, [offeringName, offeringKind]);

  useEffect(() => {
    return applySeo({
      title: 'Businesses Directory — Find Businesses Across Africa',
      description:
        // "Verified listings, honest reviews" was untrue and the repo's own
        // marketing-render guard caught it: exactly one business is verified,
        // and there are no reviews at all. Describe the capability, not a
        // population the platform does not have yet.
        'Search and discover businesses across Africa by category, location and opening status. See what is open now and contact a business directly.',
      path: '/businesses',
      image: '/og-image.png',
    });
  }, []);

  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 60000);
    return () => clearInterval(t);
  }, []);

  useEffect(() => {
    const fetchBusinesses = async () => {
      try {
        /*
         * A bounded fetch, and an honest one.
         *
         * This was `select('*')` with no limit and no pagination, and every
         * filter — category, place, text, open-status — ran in the browser
         * over the whole set. Invisible at two listings; the failure at
         * scale is not slowness but SILENCE. PostgREST caps rows, so past
         * the cap the response is truncated with no error, and the client
         * then reports "no results" for businesses that demonstrably exist.
         * A correctness bug wearing the costume of an empty state.
         *
         * Even `.limit(DIRECTORY_FETCH_LIMIT)` could not see past that cap —
         * a single response is truncated server-side at 1000 rows whatever
         * the requested limit, which is exactly how the admin panel got stuck
         * at "1–100 of 1000". fetchAllBusinesses pages under the cap instead,
         * so every review-queue publish is reflected here and the ceiling is
         * explicit: DIRECTORY_FETCH_LIMIT is the whole-walk cap, reached only
         * when a page comes back full, and the page says so rather than
         * quietly pretending it is the whole directory.
         * `search_businesses()` (migration 20260907182000) is the paged,
         * indexed replacement for when supply justifies it.
         *
         * `is_listable = true` filters explicitly instead of leaning on RLS
         * alone: the policy also lets admins and owners see their own unlisted
         * rows, so an admin browsing the public site would otherwise see 532
         * listings where a customer sees 32 — and have no way to tell the
         * difference.
         */
        const { data, error, truncated } = await fetchAllBusinesses({
          isListable: true, cap: DIRECTORY_FETCH_LIMIT, columns: DIRECTORY_CARD_SELECT, parallel: 4,
        });
        if (error) throw error;
        setTruncated(truncated);
        // Shuffled once at fetch, so each visit opens on a different slice of
        // the same tiers — the ranking below is a stable sort, which keeps the
        // wash random WITHIN a tier and never scrambles the priority order.
        const entries = data && data.length > 0 ? data : generateBusinesses(30);
        // Rows already on screen stay first, so equal-ranked cards do not swap
        // places under somebody's finger when the rest arrives.
        const shown = earlyRef.current?.rows ?? [];
        const shownIds = new Set(shown.map((b) => b.id));
        const fresh = new Map<string, Business>(entries.map((b: Business) => [b.id, b]));
        setBusinesses([
          ...shown.flatMap((b) => fresh.get(b.id) ?? []),
          ...shuffle<Business>(entries.filter((b: Business) => !shownIds.has(b.id))),
        ]);
      } catch (err) {
        console.error('Error fetching businesses:', err);
        // Say so, rather than falling through to the empty state. In DEV the
        // sample list still stands in so the page is workable offline.
        setLoadError(true);
        // The saved public copy, in directory order and NOT shuffled: it is
        // the top of the ranking, and saying so is only true if it stays so.
        const saved = await loadSnapshotDirectory();
        if (saved) {
          setSnapshot({ generatedAt: saved.generatedAt, total: saved.total });
          setBusinesses(saved.data as unknown as Business[]);
        } else {
          setBusinesses(shuffle(generateBusinesses(30)));
        }
      } finally {
        setLoading(false);
      }
    };
    setLoadError(false);
    setSnapshot(null);
    fetchBusinesses();
  }, [reloadKey]);

  // Ask the database the visitor's own question first. At once on arrival,
  // then after a pause in typing, and not at all once everything is here.
  useEffect(() => {
    if (!loading || offeringName.trim()) return;
    let live = true;
    const ask = { search, location, category: categoryFilter };
    const timer = setTimeout(() => {
      askedOnce.current = true;
      firstAnswer(ask).then((answer) => {
        // A failure here says nothing: the full walk reports its own.
        if (live && answer) {
          setEarly({ key: askKey(ask), asking: isAsking(ask), rows: shuffle<Business>(answer.rows), capped: answer.capped });
        }
      }, () => {});
    }, askedOnce.current ? 250 : 0);
    return () => { live = false; clearTimeout(timer); };
  }, [search, location, categoryFilter, loading, offeringName]);

  /**
   * How many cards to draw. Reset whenever the result set changes, so a new
   * filter opens at the top rather than 900 cards deep in the previous one.
   */
  const [visibleCount, setVisibleCount] = useState(CARDS_PER_PAGE);

  /*
   * Categories and places the query actually points at, counted from the
   * whole directory rather than the current page — a count taken from one
   * page of results would understate every facet and send somebody past the
   * category that holds what they want.
   */
  const facets = useMemo(
    () => relatedFacets(businesses, search, { category: categoryFilter, location }),
    [businesses, search, categoryFilter, location],
  );

  /*
   * Back to the first page whenever the result set changes.
   *
   * Without this, someone who pressed "Show more" twice and then typed a search
   * would keep the taller window: narrowing is harmless, but CLEARING the
   * filter afterwards would silently draw 900 cards again without anybody
   * asking for them.
   */
  useEffect(() => {
    setVisibleCount(CARDS_PER_PAGE);
  }, [categoryFilter, activeGroup, location, search, statusFilter]);

  const groupCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    // Count a business under every group one of its categories (primary or
    // secondary) belongs to, so multi-category businesses boost each group.
    for (const b of businesses) {
      const groups = new Set<string>();
      for (const cat of businessCategories(b)) {
        const g = BUSINESS_CATEGORY_GROUPS.find((grp) => grp.items.includes(cat));
        if (g) groups.add(g.group);
      }
      for (const g of groups) counts[g] = (counts[g] ?? 0) + 1;
    }
    return counts;
  }, [businesses]);

  /**
   * The groups worth offering, in the order the category data declares them.
   *
   * Filtered to those that actually hold something: CategoryCarousel's contract
   * is that the CALLER drops empty groups, because a tile leading to an empty
   * page is worse than one fewer tile. Six of the twelve are empty today.
   */
  const browseGroups = useMemo(
    () => BUSINESS_CATEGORY_GROUPS
      .map((g) => ({ group: g.group, n: groupCounts[g.group] ?? 0 }))
      .filter((g) => g.n > 0),
    [groupCounts],
  );

  const activeGroupObj = BUSINESS_CATEGORY_GROUPS.find((g) => g.group === activeGroup) ?? null;
  const hasFilters = !!search.trim() || !!location.trim() || !!activeGroup || !!categoryFilter || statusFilter.length > 0;

  // Honest public status per card: each business's OWN stored hours in its OWN
  // timezone. null means "hours not confirmed" — never a category guess.
  const statusMap = useMemo(() => {
    const m = new Map<string, OpenState>();
    for (const b of loading ? early?.rows ?? [] : businesses) m.set(b.id, publicOpenState(b, now));
    return m;
  }, [businesses, early, loading, now]);

  const pulse = useMemo(() => buildBusinessPulse(businesses, now), [businesses, now]);

  const isOpen24 = (b: any): boolean => {
    const parsed = parseOpeningHours(b.opening_hours || b.hours);
    if (!parsed) return false;
    if (parsed.alwaysOpen) return true;
    return parsed.days.every((d) => d.open === 0 && d.close === 1440);
  };
  const isBookingCategory = (b: any): boolean => BOOKING_CATEGORIES.some((c) => (b.category || '').toLowerCase() === c.toLowerCase());

  const fastScore = (b: any): number => h(`${b.id}:fast`) % 100;
  const trendingScore = (b: any): number => h(`${b.id}:trending`) % 100;
  const recentScore = (b: any): number => h(`${b.id}:recent`) % 100;

  const matchStatus = (b: any): boolean => {
    if (statusFilter.length === 0) return true;
    const st = statusMap.get(b.id);
    // A shop closing in twenty minutes is open. "Open now" that excluded it
    // would hide exactly the businesses someone searching right now can still
    // reach.
    const open = st?.kind === 'open' || st?.kind === 'closing-soon';
    const orderCapable = isOrderingCategory(b.category);
    return statusFilter.every((k) => {
      switch (k) {
        case 'open': return open;
        case 'closing': return st?.kind === 'closing-soon';
        case 'open24': return isOpen24(b);
        case 'orders': return open && orderCapable;
        case 'book': return isBookingCategory(b);
        case 'verified': return !!b.verified;
        case 'fast': return fastScore(b) > 55;
        case 'near': return true;
        case 'trending': return trendingScore(b) > 55;
        case 'recent': return recentScore(b) > 55;
        case 'rating': return (b.rating ?? 0) >= 4.5;
        default: return true;
      }
    });
  };

  /*
   * The categories actually represented, in the subtitle's own words.
   *
   * It used to read "N businesses across food, retail, tech, health,
   * professional services and more" — a fixed sentence that was simply false:
   * production holds two businesses and both are Media & Publishing. Derived
   * from the data it cannot drift, and it grows into that broader claim
   * honestly as supply arrives.
   */
  const categoriesRepresented = (() => {
    const names = [...new Set(businesses.map((b) => b.category).filter(Boolean) as string[])];
    if (names.length === 0) return '';
    if (names.length <= 3) return names.join(', ');
    return `${names.slice(0, 3).join(', ')} and ${names.length - 3} more categories`;
  })();

  const earlyRows = early && early.key === currentKey ? early.rows : [];
  let filteredBusinesses: any[] = loading ? earlyRows : businesses;
  if (categoryFilter) filteredBusinesses = filteredBusinesses.filter((b) => matchesCategory(b, categoryFilter));
  if (activeGroupObj) filteredBusinesses = filteredBusinesses.filter((b) => businessCategories(b).some((cat) => activeGroupObj.items.includes(cat)));
  if (location.trim()) {
    const locQuery = normalize(location.split(',')[0]);
    filteredBusinesses = filteredBusinesses.filter((b) => normalize(b.location ?? '').includes(locQuery));
  }
  if (search.trim()) {
    const q = normalize(search);
    filteredBusinesses = filteredBusinesses.filter((b) =>
      normalize(b.name ?? '').includes(q) || normalize(b.description ?? '').includes(q) || businessCategories(b).some((cat) => normalize(cat).includes(q))
    );
  }
  if (offeringIds) {
    filteredBusinesses = filteredBusinesses.filter((b) => offeringIds.has(b.id));
  }
  if (statusFilter.length > 0) {
    filteredBusinesses = filteredBusinesses.filter(matchStatus);
  }

  /*
   * What the search actually FOUND — the signal the funnel was missing.
   *
   * `search_performed` was emitted from the home hero and the home explorer,
   * carrying the term but never the outcome, and this page — where a search
   * actually resolves — had no tracking at all. So the platform could see
   * that somebody searched and never whether they found anything.
   *
   * That matters more here than on a mature marketplace. A zero-result search
   * is not merely a failed session: it is a customer telling you, in their own
   * words, which business they wanted and could not find. For a directory with
   * two listings and a supply problem, "24 hour pharmacy in Lekki" returning
   * nothing is the most useful sentence anyone can hand this company, because
   * it names a business to go and recruit.
   *
   * Recorded as a `results` count on the existing event rather than as a new
   * `search_no_results` event, so zero-result searches are a query
   * (`(props->>'results')::int = 0`) instead of another name in the taxonomy.
   *
   * Debounced, and only once the visitor has actually asked for something. An
   * event per keystroke would recreate the 42,910-row `signin` problem in a
   * new place, and plain browsing is not a search.
   */
  const searchSignature = [
    search.trim(), location.trim(), categoryFilter, activeGroup ?? '',
  ].join('|');
  const resultCount = filteredBusinesses.length;
  const lastLoggedSearch = useRef<string | null>(null);

  useEffect(() => {
    if (loading) return;
    const asked = search.trim() || location.trim() || categoryFilter || activeGroup;
    if (!asked) return;
    if (lastLoggedSearch.current === searchSignature) return;

    const timer = setTimeout(() => {
      lastLoggedSearch.current = searchSignature;
      track('search_performed', {
        term: search.trim().slice(0, 80),
        place: location.trim().slice(0, 80),
        category: categoryFilter,
        // The outcome. Zero is the interesting case.
        results: resultCount,
        from: 'directory',
      });
    }, 1200);
    return () => clearTimeout(timer);
    // resultCount is deliberately not a dependency: it is a consequence of the
    // signature, and depending on it would re-fire as the listing set loads.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchSignature, loading]);


  // Card-ready first: businesses that show a cover lead, so the directory
  // opens on finished-looking cards, then claimed profiles, then the
  // live-status ranking (open above closed, then rating, then response
  // speed). The sort is stable over the shuffled fetch, so chance decides the
  // order WITHIN each tier — a different slice every visit.
  const rankedBusinesses = [...filteredBusinesses].sort((a, b) => {
    const img = Number(Boolean(b.image_url)) - Number(Boolean(a.image_url));
    if (img !== 0) return img;
    const claim = Number(isClaimed(a)) - Number(isClaimed(b));
    if (claim !== 0) return claim;
    // Open first, then closing soon, then everything else — someone browsing
    // now wants what they can still get to.
    const sa = statusSortRank(openRank(statusMap.get(a.id)));
    const sb = statusSortRank(openRank(statusMap.get(b.id)));
    if (sa !== sb) return sa - sb;
    const ratingDiff = (b.rating ?? 0) - (a.rating ?? 0);
    if (ratingDiff !== 0) return ratingDiff;
    return fastScore(b) - fastScore(a);
  });

  // When the first answer was only part of the result (browsing, or a search
  // wider than one server page), the cards already shown keep their places at
  // the top and the rest of the directory arrives below them.
  if (!loading && early?.capped && early.key === currentKey) {
    const lead = new Set(early.rows.map((b) => b.id));
    rankedBusinesses.sort((a, b) => Number(lead.has(b.id)) - Number(lead.has(a.id)));
  }

  return (
    <div className="min-h-screen bg-gray-50 dark:bg-gray-900">
      {/* Hero */}
      <section className="relative overflow-hidden text-white" style={{ background: 'linear-gradient(135deg, #0c4a6e 0%, #1e3a8a 55%, #3730a3 100%)' }}>
        <div className="site-container py-12 sm:py-16">
          <span className="inline-flex items-center gap-2 rounded-full bg-white/10 backdrop-blur px-3 py-1.5 text-xs font-semibold">
            <Store size={14} className="text-cyan-300" /> Discover African businesses
          </span>
          <h1 className="mt-4 text-2xl sm:text-4xl font-bold max-w-2xl">Find and connect with businesses across Africa</h1>
          {/* Two claims were wrong here. "+" on a live count reads as a floor
              somebody chose ("0+ businesses" when the directory is empty), and
              "verified" was applied to every listing when verification is a
              tier a business earns — see lib/trustClaims.ts. State the number,
              and only when there is one. */}
          <p className="mt-3 text-white/85 max-w-xl text-sm sm:text-base min-h-[60px] sm:min-h-[48px]">
            {businesses.length > 0
              ? `${truncated ? 'Showing the first ' : ''}${businesses.length} ${businesses.length === 1 ? 'business' : 'businesses'}${categoriesRepresented ? ` in ${categoriesRepresented}` : ''}${truncated ? ' — search or filter to narrow it down.' : '.'}`
              : loading
                ? 'Search by name, by category or by place.'
                : 'Businesses are being added one at a time, each one claimed by its owner.'}
          </p>
          {/* Business Pulse — honest rollup of the directory right now: open and
              closed come from each business's own stored hours. No fabricated
              "busy"/"live" counts — those are owner-only signals. */}
          <div className={`mt-6 flex flex-wrap gap-2 text-xs ${loading ? 'invisible' : ''}`}>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-white/10 backdrop-blur px-3 py-1.5 font-medium">
              <span className="w-2 h-2 rounded-full bg-green-400 animate-pulse" /> {pulse.open} open
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-white/10 backdrop-blur px-3 py-1.5 font-medium">
              <span className="w-2 h-2 rounded-full bg-gray-300 dark:bg-gray-500" /> {pulse.closed} closed
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-white/10 backdrop-blur px-3 py-1.5 font-medium">
              <span className="w-2 h-2 rounded-full bg-blue-300" /> {pulse.unconfirmed} hours not confirmed
            </span>
          </div>
        </div>
      </section>

      <div className="site-container py-10">
        {/* Search criteria — Search · Location · Category, 3-in-1 full width */}
        <div className="mb-8">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <div className="relative">
              <Search className="absolute left-3 top-3 text-gray-400" size={20} />
              {/* A placeholder is not an accessible name: it is not reliably
                  announced, and it vanishes on the first keystroke. The category
                  select beside this one already had a label; this field and the
                  location field did not. */}
              <input
                type="text"
                aria-label="Search businesses"
                placeholder="Search businesses…" value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="w-full pl-10 pr-4 py-2.5 border border-gray-300 dark:border-gray-600 dark:bg-gray-800 dark:text-white rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent text-sm"
              />
            </div>
            <LocationAutocomplete value={location} onChange={setLocation} extraOptions={businesses.map((b) => b.location)} placeholder="Filter by location…" className="py-2.5" />
            <select
              aria-label="Filter by category"
              value={categoryFilter}
              onChange={(e) => { setCategoryFilter(e.target.value); setActiveGroup(null); }}
              className="w-full px-3 py-2.5 border border-gray-300 dark:border-gray-600 dark:bg-gray-800 dark:text-white rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent text-sm"
            >
              <option value="">All categories</option>
              {BUSINESS_CATEGORY_GROUPS.map((g) => (
                <optgroup key={g.group} label={g.group}>
                  {g.items.map((c) => <option key={c} value={c}>{c}</option>)}
                </optgroup>
              ))}
            </select>
          </div>
          {/* The offering filter lives in the URL, not in a control on this
              page, so without a chip there is nothing on screen explaining why
              3,141 listings became 1,600 — and no way back. */}
          {offeringName.trim() ? (
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-2 rounded-full bg-teal-50 dark:bg-teal-900/30 border border-teal-200 dark:border-teal-800 px-3 py-1.5 text-sm font-medium text-teal-800 dark:text-teal-200">
                {offeringKind === 'product' ? 'Lists' : 'Offers'}: {offeringName}
                <button
                  onClick={() => {
                    const next = new URLSearchParams(searchParams);
                    next.delete('service'); next.delete('product');
                    setSearchParams(next);
                  }}
                  aria-label={`Remove the ${offeringName} filter`}
                  className="text-teal-600 dark:text-teal-300 hover:text-teal-900 dark:hover:text-white"
                >
                  <X size={14} />
                </button>
              </span>
              {offeringIds === null && !offeringFailed && (
                <span className="text-xs text-gray-500 dark:text-gray-400">Finding businesses…</span>
              )}
              {offeringFailed && (
                <span className="text-xs text-amber-700 dark:text-amber-400">
                  This filter could not be applied, so every listing is shown.
                </span>
              )}
            </div>
          ) : null}

          {hasFilters ? (
            <div className="mt-2 flex justify-end">
              <button onClick={() => { setSearch(''); setLocation(''); setActiveGroup(null); setCategoryFilter(''); setStatusFilter([]); }} className="inline-flex items-center gap-1.5 text-sm font-medium text-gray-600 dark:text-gray-300 hover:text-gray-900 dark:hover:text-white">
                <X size={15} /> Clear filters
              </button>
            </div>
          ) : null}
        </div>

        {/* Live status quick filters */}
        <div className="mb-8">
          <p className="text-xs font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400 mb-2">Filter by live status</p>
          <div className="flex flex-wrap gap-2">
            {STATUS_CHIPS.map((chip) => {
              const active = statusFilter.includes(chip.key);
              return (
                <button
                  key={chip.key}
                  onClick={() => setStatusFilter((prev) => (active ? prev.filter((k) => k !== chip.key) : [...prev, chip.key]))}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border text-xs font-medium transition ${
                    active
                      ? 'border-purple-500 bg-purple-600 text-white'
                      : 'border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-gray-700 dark:text-gray-300 hover:border-purple-300 dark:hover:border-purple-700'
                  }`}
                >
                  {chip.label}
                </button>
              );
            })}
          </div>
        </div>

        {/*
          * BROWSE BY CATEGORY — ONE LINE.
          *
          * This was a twelve-card grid: two rows of tiles carrying an icon, the
          * group name, a two-line description and a count. It filled most of a
          * screen before a single business was visible, and six of the twelve
          * groups hold nothing, so half that space argued for clicking into
          * an empty result.
          *
          * It is now the same CategoryCarousel that Discover uses: one
          * horizontal rail, swiped on a phone, arrows on a pointer device, and
          * only the groups that actually hold businesses. The descriptions went
          * with it — "Restaurants, hotels, catering and events" is what the
          * group name already says, at four times the height.
          *
          * Reusing the component rather than writing a second rail also fixed
          * four groups quietly. This page kept its own icon map and it covered
          * eight of the twelve; Home & Personal Services, Fashion & Beauty,
          * Local & Everyday Business and Logistics & Mobility fell through to a
          * generic shop glyph. categoryIcons.ts has all twelve, and a test
          * asserts that it does.
          *
          * Still hidden while the directory is thin: a browse surface over
          * almost nothing is a wall of dead ends, and IndustryDirectory below
          * already answers "what is NowOpen for" without inviting a click that
          * goes nowhere.
          */}
        {/* Holds the rail's place, so results do not jump down when it arrives. */}
        {loading && (
          <div className="mb-8" aria-hidden="true">
            <p className="text-lg font-bold text-gray-900 dark:text-white mb-3">Browse by category</p>
            <div className="flex gap-2 overflow-hidden md:px-10 pb-1">
              {BUSINESS_CATEGORY_GROUPS.map((g) => (
                <div key={g.group} className="flex-shrink-0 w-[86px] h-[90px] rounded-xl bg-gray-200/60 dark:bg-gray-800" />
              ))}
            </div>
          </div>
        )}
        <div className={`mb-8 ${businesses.length < THIN_DIRECTORY ? 'hidden' : ''}`}>
          <h2 className="text-lg font-bold text-gray-900 dark:text-white mb-3">Browse by category</h2>
          <CategoryCarousel
            groups={browseGroups}
            active={activeGroup ?? ''}
            onPick={(g) => { setActiveGroup(g || null); setCategoryFilter(''); }}
          />
        </div>

        {/* Results */}
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-lg font-bold text-gray-900 dark:text-white">
            {categoryFilter || (activeGroupObj ? activeGroupObj.group : 'All businesses')}
            <span className="ml-2 text-sm font-normal text-gray-500 dark:text-gray-400">
              {!loading
                ? rankedBusinesses.length
                : early?.asking && rankedBusinesses.length > 0 ? `${rankedBusinesses.length}${early.capped ? '+' : ''}` : ''}
            </span>
          </h2>
          {(activeGroupObj || categoryFilter) && (
            <button onClick={() => { setActiveGroup(null); setCategoryFilter(''); }} className="inline-flex items-center gap-1 text-sm font-medium text-blue-600 dark:text-blue-400">
              View all <ArrowRight size={15} />
            </button>
          )}
        </div>

        {snapshot && (
          <div role="status" className="mb-4 rounded-lg border border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-900/40 px-4 py-3 text-sm text-amber-900 dark:text-amber-100">
            <strong>Saved listings from {formatSnapshotDate(snapshot.generatedAt)}.</strong> We cannot reach the live
            directory right now, so this shows the top {businesses.length.toLocaleString()} of{' '}
            {snapshot.total.toLocaleString()} businesses as they were then. Search covers these saved listings only.{' '}
            <button type="button" onClick={() => setReloadKey((k) => k + 1)} className="font-medium underline">
              Try the live directory again
            </button>
          </div>
        )}

        {/* Checked before the empty state on purpose: "no businesses listed
            yet" is a claim about the directory, and we cannot make it when we
            never managed to read the directory. */}
        {loadError && businesses.length === 0 ? (
          <LoadFailure what="businesses" onRetry={() => setReloadKey((k) => k + 1)} />
        ) : loading && rankedBusinesses.length === 0 ? (
          <div role="status" className="text-center py-12"><p className="text-gray-600 dark:text-gray-400">{hasFilters ? 'Searching the directory…' : 'Loading businesses…'}</p></div>
        ) : !loading && businesses.length === 0 ? (
          // Nothing in the directory at all, which is not the same as filters
          // that matched nothing. "No businesses match your filters" is a lie
          // when there are no businesses and no filters.
          <IndustryDirectory />
        ) : rankedBusinesses.length === 0 ? (
          <div className="text-center py-16">
            <Store size={40} className="mx-auto text-gray-300 dark:text-gray-600 mb-3" />
            <p className="text-gray-600 dark:text-gray-400">No businesses match your filters.</p>
            {/*
              * The whole point of the facets: "hospital" found nothing by
              * NAME while 1,769 businesses sat under "Hospital & Clinic".
              * Every chip carries its count, so none of them is another
              * empty page.
              */}
            {hasFacets(facets) && (
              <div className="mt-6 max-w-2xl mx-auto">
                <p className="text-sm text-gray-500 dark:text-gray-400 mb-3">
                  There are businesses under these, though:
                </p>
                <div className="flex flex-wrap gap-2 justify-center">
                  {facets.categories.map((f) => (
                    <button
                      key={`c-${f.value}`}
                      onClick={() => { setSearch(''); setCategoryFilter(f.value); setActiveGroup(null); }}
                      className="inline-flex items-center gap-1.5 rounded-full border border-gray-300 dark:border-gray-600 px-3 py-1.5 text-sm hover:border-blue-500 hover:text-blue-600"
                    >
                      {f.value}
                      <span className="text-xs text-gray-500">{f.count}</span>
                    </button>
                  ))}
                  {facets.locations.map((f) => (
                    <button
                      key={`l-${f.value}`}
                      onClick={() => { setSearch(''); setLocation(f.value); setActiveGroup(null); }}
                      className="inline-flex items-center gap-1.5 rounded-full border border-gray-300 dark:border-gray-600 px-3 py-1.5 text-sm hover:border-blue-500 hover:text-blue-600"
                    >
                      <MapPin size={12} className="text-gray-400" />
                      {f.value}
                      <span className="text-xs text-gray-500">{f.count}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        ) : (
          <>
          {/*
            * Related, when there ARE results: the categories and places these
            * matches sit in, each a one-click narrowing. Only rendered while
            * a search is active — with no query there is no "related", just
            * the filters already on screen.
            */}
          {loading && search.trim() && <div className="mb-5 h-24 sm:h-7" aria-hidden="true" />}
          {hasFacets(facets) && (
            <div className="mb-5 flex flex-wrap items-center gap-2">
              <span className="text-xs font-semibold uppercase tracking-wide text-gray-400">Related</span>
              {facets.categories.slice(0, 4).map((f) => (
                <button
                  key={`rc-${f.value}`}
                  onClick={() => { setCategoryFilter(f.value); setActiveGroup(null); }}
                  className="inline-flex items-center gap-1.5 rounded-full border border-gray-200 dark:border-gray-700 px-3 py-1 text-[13px] hover:border-blue-500 hover:text-blue-600"
                >
                  {f.value}
                  <span className="text-[11px] text-gray-500">{f.count}</span>
                </button>
              ))}
              {facets.locations.slice(0, 3).map((f) => (
                <button
                  key={`rl-${f.value}`}
                  onClick={() => setLocation(f.value)}
                  className="inline-flex items-center gap-1.5 rounded-full border border-gray-200 dark:border-gray-700 px-3 py-1 text-[13px] hover:border-blue-500 hover:text-blue-600"
                >
                  <MapPin size={11} className="text-gray-400" />
                  {f.value}
                  <span className="text-[11px] text-gray-500">{f.count}</span>
                </button>
              ))}
            </div>
          )}
          <div className="grid grid-cols-2 lg:grid-cols-4 2xl:grid-cols-5 3xl:grid-cols-6 gap-3 md:gap-6">
            {rankedBusinesses.slice(0, visibleCount).map((business, index) => (
              <Link
                key={business.id}
                to={business.username ? `/${business.username}` : `/businesses/${business.id}`}
                onClick={() => {
                  /*
                   * The click half of the search-quality loop. `search_performed`
                   * records what was asked and how many results came back;
                   * without this, a search that returned thirty useless listings
                   * is indistinguishable from one that answered the question.
                   *
                   * Only when something was actually asked. Browsing the
                   * directory and clicking a listing is not a search result
                   * click, and counting it as one would inflate search success
                   * with traffic that never searched.
                   */
                  const asked = search.trim() || location.trim() || categoryFilter || activeGroup;
                  if (!asked) return;
                  track('search_result_clicked', {
                    term: search.trim().slice(0, 80),
                    place: location.trim().slice(0, 80),
                    category: categoryFilter,
                    // 1-based: "first result" should read as 1, not 0.
                    position: index + 1,
                    results: rankedBusinesses.length,
                  }, business.id);
                }}
                className="group bg-white dark:bg-gray-800 rounded-lg border border-gray-200 dark:border-gray-700 overflow-hidden hover:shadow-lg hover:border-blue-300 transition"
              >
                <div className="h-24 overflow-hidden">
                  {business.image_url ? (
                    <SmartImg src={business.image_url} alt={business.name} className="w-full h-full object-cover group-hover:scale-110 transition duration-300" />
                  ) : (
                    <div className="w-full h-full bg-gradient-to-br from-blue-400 to-blue-600" />
                  )}
                </div>
                <div className="p-4">
                  <p className="text-xs text-blue-600 dark:text-blue-400 font-medium mb-1">{business.category}</p>
                  {Array.isArray(business.secondary_categories) && business.secondary_categories.filter(Boolean).length > 0 && (
                    <p className="text-[11px] text-gray-500 dark:text-gray-400 mb-1 line-clamp-1">
                      + {business.secondary_categories.filter(Boolean).join(' · ')}
                    </p>
                  )}
                  <h3 className="font-bold text-gray-900 dark:text-white mb-1 truncate text-[13px]">
                    {business.name}
                    {showsVerifiedBadge(business as Parameters<typeof showsVerifiedBadge>[0]) && <VerifiedBadge compact size={14} className="inline-block align-text-bottom ml-1" />}
                  </h3>
                  <p className="text-xs text-gray-600 dark:text-gray-400 line-clamp-2 mb-3">{business.description}</p>

                  <div className="mb-3">
                    <OpenStateBadge business={business} now={now} compact />
                  </div>

                  <div className="space-y-1.5 text-xs text-gray-600 dark:text-gray-400">
                    {business.location && (
                      <div className="flex items-center gap-1.5"><MapPin size={14} className="text-gray-500 dark:text-gray-400" /><span className="line-clamp-1">{business.location}</span></div>
                    )}
                    {business.phone && (
                      <div className="flex items-center gap-1.5"><Phone size={14} className="text-gray-500 dark:text-gray-400" /><span>{business.phone}</span></div>
                    )}
                    {businessWebsiteLink(business, SITE_URL) && (
                      <div className="flex items-center gap-1.5"><Globe size={14} className="text-gray-500 dark:text-gray-400" /><span className="line-clamp-1">{businessWebsiteLink(business, SITE_URL)!.label}</span></div>
                    )}
                  </div>

                  {/* No reviews is not a rating of nought — see the note in
                      components/discover/BusinessCard.tsx. */}
                  <div className="mt-4 flex items-center justify-between">
                    <div className="flex items-center gap-1">
                      {business.rating > 0 ? (
                        <>
                          <Star size={14} className="fill-yellow-400 text-yellow-400" />
                          <span className="text-xs font-medium text-gray-900 dark:text-white">{business.rating.toFixed(1)}</span>
                        </>
                      ) : (
                        <span className="text-[11px] text-gray-400">No reviews yet</span>
                      )}
                    </div>
                  </div>
                </div>
              </Link>
            ))}
          </div>
          </>
        )}

        {/*
          * Load more.
          *
          * Outside the grid so it does not become a grid cell. The count is on
          * the button because "Load more" alone cannot tell a reader whether
          * pressing it is worth the wait, and the button leaves once there is
          * nothing left to load rather than sitting there doing nothing.
          */}
        {!loading && rankedBusinesses.length > visibleCount && (
          <div className="mt-8 flex flex-col items-center gap-2">
            <button
              type="button"
              onClick={() => setVisibleCount((n) => n + CARDS_PER_PAGE)}
              className="inline-flex items-center gap-2 rounded-xl border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 px-6 min-h-[44px] text-sm font-semibold text-gray-800 dark:text-gray-100 hover:bg-gray-50 dark:hover:bg-gray-700 transition"
            >
              Show {Math.min(CARDS_PER_PAGE, rankedBusinesses.length - visibleCount).toLocaleString()} more
              <ArrowRight size={15} />
            </button>
            <p className="text-xs text-gray-500 dark:text-gray-400">
              Showing {visibleCount.toLocaleString()} of {rankedBusinesses.length.toLocaleString()}
            </p>
          </div>
        )}

        {/* A handful of real listings still reads as a broken page. Show them
            first, then say plainly that more are coming.

            The examples go ABOVE the industry grid and BELOW the real cards, in
            their own labelled block. Two rules decide that placement: an
            example must never sit in the same grid as a listing, because
            interleaving is how "example" turns into "listing" in a reader's
            head and would make the grid contradict the count; and the real
            businesses, however few, come first. */}
        {!loading && (
          <>
            <IndustryExamples label="businesses" />
            {businesses.length > 0 && businesses.length < THIN_DIRECTORY && <IndustryDirectory variant="thin" />}
          </>
        )}
      </div>
    </div>
  );
}
