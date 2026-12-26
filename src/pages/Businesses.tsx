import { useState, useEffect, useMemo, useRef } from 'react';
import { relatedFacets, hasFacets } from '../lib/relatedFacets';
import { useSearchParams } from 'react-router-dom';
import { fetchAllBusinesses } from '../lib/fetchAllBusinesses';
import { DIRECTORY_CARD_SELECT, askKey, firstAnswer, isAsking } from '../lib/directorySearch';
import { generateBusinesses } from '../data/populateData';
import type { Business } from '../types';
import {
  Search, MapPin, X, ArrowRight, Store,
} from 'lucide-react';
import IndustryDirectory, { THIN_DIRECTORY } from '../components/home/IndustryDirectory';
import IndustryExamples from '../components/discover/IndustryExamples';
import DirectoryCard from '../components/directory/DirectoryCard';
import GroupTiles from '../components/directory/GroupTiles';
import LocationAutocomplete from '../components/LocationAutocomplete';
import LoadFailure from '../components/LoadFailure';
import { normalize } from '../lib/search';
import { businessesOffering } from '../lib/universalSearch';
import { businessCategories, matchesCategory } from '../data/categories';
import { DIRECTORY_GROUPS, groupsOf } from '../lib/directoryGroups';
import { statusSortRank } from '../lib/businessStatus';
import { parseOpeningHours, publicOpenState, type OpenState } from '../lib/openingHours';
import { shuffle, isClaimed } from '../lib/discover';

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
// Four more were removed 2026-12-26: Responds Fast, Trending and Recently
// Opened were a hash of the listing's id, and Near Me matched everything.
// Taking Orders and Book Now went with them: they were guessed from the
// category, so 5,341 listings nobody has set up read as bookable.
const STATUS_CHIPS: { key: string; label: string }[] = [
  { key: 'open', label: 'Open Now' },
  { key: 'closing', label: 'Closing Soon' },
  { key: 'open24', label: 'Open 24 Hours' },
  { key: 'verified', label: 'Verified' },
  { key: 'rating', label: 'Highest Rated' },
];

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
const CARDS_PER_PAGE = 60; // ten full rows of six

/** A category or place to narrow to, beside the results or instead of none. */
const FACET_CHIP = 'inline-flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-full border border-gray-300 bg-white px-4 text-sm font-medium text-gray-700 transition hover:border-blue-400 dark:border-gray-600 dark:bg-gray-800 dark:text-gray-300';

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
  const resultsRef = useRef<HTMLElement>(null);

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
    for (const b of businesses) for (const g of groupsOf(b)) counts[g] = (counts[g] ?? 0) + 1;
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
    () => DIRECTORY_GROUPS
      .map((g) => ({ group: g.group, n: groupCounts[g.group] ?? 0 }))
      .filter((g) => g.n > 0),
    [groupCounts],
  );

  const activeGroupObj = DIRECTORY_GROUPS.find((g) => g.group === activeGroup) ?? null;
  const hasFilters = !!search.trim() || !!location.trim() || !!activeGroup || !!categoryFilter || statusFilter.length > 0;

  // Honest public status per card: each business's OWN stored hours in its OWN
  // timezone. null means "hours not confirmed" — never a category guess.
  const statusMap = useMemo(() => {
    const m = new Map<string, OpenState>();
    for (const b of loading ? early?.rows ?? [] : businesses) m.set(b.id, publicOpenState(b, now));
    return m;
  }, [businesses, early, loading, now]);

  const isOpen24 = (b: any): boolean => {
    const parsed = parseOpeningHours(b.opening_hours || b.hours);
    if (!parsed) return false;
    if (parsed.alwaysOpen) return true;
    return parsed.days.every((d) => d.open === 0 && d.close === 1440);
  };

  /** A fixed, meaningless order for listings that rank the same. Never shown. */
  const tieBreak = (b: any): number => h(`${b.id}:fast`) % 100;

  const matchStatus = (b: any, keys: string[]): boolean => {
    if (keys.length === 0) return true;
    const st = statusMap.get(b.id);
    // A shop closing in twenty minutes is open. "Open now" that excluded it
    // would hide exactly the businesses someone searching right now can still
    // reach.
    const open = st?.kind === 'open' || st?.kind === 'closing-soon';
    return keys.every((k) => {
      switch (k) {
        case 'open': return open;
        case 'closing': return st?.kind === 'closing-soon';
        case 'open24': return isOpen24(b);
        case 'verified': return !!b.verified;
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
    const sizes = new Map<string, number>();
    for (const b of businesses) if (b.category && b.category !== 'Other') sizes.set(b.category, (sizes.get(b.category) ?? 0) + 1);
    const names = [...sizes].sort((a, b) => b[1] - a[1]).map(([name]) => name);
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
  /*
   * How many each status chip would show, counted from the search as it stands.
   * A chip with nothing behind it is not offered: six businesses have confirmed
   * they are open, so most searches have no status to filter by.
   */
  const beforeStatus = filteredBusinesses;
  const statusChips = STATUS_CHIPS
    .map((c) => ({ ...c, n: loading && (!early?.asking || early.capped) ? 0 : beforeStatus.filter((b) => matchStatus(b, [c.key])).length }))
    .filter((c) => c.n > 0 || statusFilter.includes(c.key));
  if (statusFilter.length > 0) {
    filteredBusinesses = filteredBusinesses.filter((b) => matchStatus(b, statusFilter));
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
  // live-status ranking (open above closed, then rating). The sort is stable over the shuffled fetch, so chance decides the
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
    return tieBreak(b) - tieBreak(a);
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
      <div className="site-container space-y-8 py-6 sm:space-y-10 sm:py-10">
        {/*
          * The same panel Create and Promote open with (founder, 2026-12-26):
          * one question, one bar, a row of tiles. Its accent is the brand blue,
          * as Create's is green and Promote's orange.
          */}
        <section aria-labelledby="directory-title" className="rounded-3xl border border-gray-200 bg-white px-4 py-6 shadow-sm dark:border-gray-700 dark:bg-gray-800/60 sm:px-8 sm:py-9">
          <p className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-blue-700 dark:text-blue-400">
            <Store size={14} aria-hidden /> NowOpen Businesses
          </p>
          <h1 id="directory-title" className="mt-2 text-[1.6rem] font-bold leading-[1.15] tracking-tight text-gray-900 dark:text-white sm:text-[2.25rem]">
            Who are you looking for?
          </h1>
          {/* State the number, and only when there is one: "+" on a live count
              reads as a floor somebody chose, and "verified" is a tier a
              business earns — see lib/trustClaims.ts. */}
          <p className="mt-2 min-h-[40px] max-w-2xl text-sm text-gray-600 dark:text-gray-400 sm:min-h-[20px]">
            {businesses.length > 0
              ? `${truncated ? 'Showing the first ' : ''}${businesses.length.toLocaleString()} ${businesses.length === 1 ? 'business' : 'businesses'}${categoriesRepresented ? ` in ${categoriesRepresented}` : ''}${truncated ? ' — search or filter to narrow it down.' : '.'}`
              : loading
                ? 'Search by name, by category or by place.'
                : 'Businesses are being added one at a time, each one claimed by its owner.'}
          </p>

          <form
            role="search"
            onSubmit={(e) => {
              e.preventDefault();
              // Results follow the typing; the button takes a phone to them.
              (document.activeElement as HTMLElement | null)?.blur();
              resultsRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
            }}
            className="mt-5 flex flex-col gap-1 rounded-2xl border border-gray-300 bg-white p-2 focus-within:border-blue-500 focus-within:ring-2 focus-within:ring-blue-500/30 dark:border-gray-600 dark:bg-gray-900 md:flex-row md:items-center md:gap-2"
          >
            <div className="relative min-w-0 md:flex-[3]">
              <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" size={18} aria-hidden />
              {/* A placeholder is not an accessible name: it is not reliably
                  announced, and it vanishes on the first keystroke. */}
              <input
                type="text"
                aria-label="Search businesses"
                placeholder="A hotel, a school, a clinic…"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                autoComplete="off"
                className="min-h-[44px] w-full bg-transparent pl-10 pr-3 text-[15px] text-gray-900 placeholder:text-gray-500 focus:outline-none dark:text-white dark:placeholder:text-gray-400"
              />
            </div>
            <div className="min-w-0 border-t border-gray-200 pt-1 dark:border-gray-700 md:flex-[2] md:border-l md:border-t-0 md:pl-2 md:pt-0">
              <LocationAutocomplete
                value={location}
                onChange={setLocation}
                extraOptions={businesses.map((b) => b.location)}
                placeholder="Any city or country"
                className="min-h-[44px] placeholder:!text-gray-500 dark:placeholder:!text-gray-400 !border-0 !bg-transparent !text-[15px] focus:!outline-none focus:!ring-0"
              />
            </div>
            <button type="submit" className="inline-flex min-h-[44px] shrink-0 items-center justify-center gap-2 rounded-xl bg-blue-600 px-6 text-sm font-semibold text-white transition hover:bg-blue-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-2 dark:focus-visible:ring-offset-gray-900">
              Search
            </button>
          </form>

          {/* The offering filter lives in the URL, not in a control on this
              page, so without a chip there is nothing on screen explaining why
              3,141 listings became 1,600 — and no way back. */}
          {offeringName.trim() ? (
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1 rounded-full border border-blue-200 bg-blue-50 pl-4 text-sm font-medium text-blue-800 dark:border-blue-800 dark:bg-blue-900/30 dark:text-blue-200">
                {offeringKind === 'product' ? 'Lists' : 'Offers'}: {offeringName}
                <button
                  type="button"
                  onClick={() => {
                    const next = new URLSearchParams(searchParams);
                    next.delete('service'); next.delete('product');
                    setSearchParams(next);
                  }}
                  aria-label={`Remove the ${offeringName} filter`}
                  className="grid h-[44px] w-[44px] place-items-center rounded-full hover:text-blue-950 dark:hover:text-white"
                >
                  <X size={14} />
                </button>
              </span>
              {offeringIds === null && !offeringFailed && (
                <span className="text-xs text-gray-600 dark:text-gray-400">Finding businesses…</span>
              )}
              {offeringFailed && (
                <span className="text-xs text-amber-700 dark:text-amber-400">
                  This filter could not be applied, so every listing is shown.
                </span>
              )}
            </div>
          ) : null}

          {/*
            * Only groups that hold businesses, and none while the directory is
            * thin: a browse surface over almost nothing is a wall of dead ends,
            * and IndustryDirectory below already says what NowOpen is for.
            */}
          {(loading || businesses.length >= THIN_DIRECTORY) && (
            <div className="mt-6">
              <GroupTiles
                groups={loading ? DIRECTORY_GROUPS.slice(0, 11).map((g) => ({ group: g.group, n: null })) : browseGroups}
                total={loading ? null : businesses.length}
                all={!activeGroup && !categoryFilter}
                active={activeGroup ?? ''}
                onPick={(g) => { setActiveGroup(g || null); setCategoryFilter(''); }}
              />
            </div>
          )}
        </section>

        <section ref={resultsRef} aria-labelledby="directory-results" className="scroll-mt-20">
        {/* Results */}
        <div className="mb-4 flex flex-wrap items-center gap-x-3 gap-y-2">
          <h2 id="directory-results" className="mr-auto text-lg font-bold text-gray-900 dark:text-white sm:text-xl">
            {categoryFilter || (activeGroupObj ? activeGroupObj.group : 'All businesses')}
            <span className="ml-2 text-sm font-normal tabular-nums text-gray-600 dark:text-gray-400">
              {!loading
                ? rankedBusinesses.length.toLocaleString()
                : early?.asking && rankedBusinesses.length > 0 ? `${rankedBusinesses.length.toLocaleString()}${early.capped ? '+' : ''}` : ''}
            </span>
          </h2>
          {hasFilters && (
            <button type="button" onClick={() => { setSearch(''); setLocation(''); setActiveGroup(null); setCategoryFilter(''); setStatusFilter([]); }} className="inline-flex min-h-[44px] items-center gap-1.5 px-2 text-sm font-semibold text-gray-700 hover:text-blue-700 dark:text-gray-300 dark:hover:text-blue-300">
              <X size={15} aria-hidden /> Clear filters
            </button>
          )}
          <select
            aria-label="Filter by category"
            value={categoryFilter}
            onChange={(e) => { setCategoryFilter(e.target.value); setActiveGroup(null); }}
            className="min-h-[44px] w-full rounded-xl border border-gray-300 bg-white px-3 text-sm font-medium text-gray-800 focus:outline-none focus:ring-2 focus:ring-blue-500 dark:border-gray-600 dark:bg-gray-800 dark:text-gray-200 sm:w-64"
          >
            <option value="">Every category</option>
            {DIRECTORY_GROUPS.map((g) => (
              <optgroup key={g.group} label={g.group}>
                {g.items.map((c) => <option key={c} value={c}>{c}</option>)}
              </optgroup>
            ))}
          </select>
        </div>

        {/* Holds its height while the counts arrive, so no card jumps. */}
        {((loading && !isAsking({ search, location, category: categoryFilter })) || statusChips.length > 0) && (
          <div role="group" aria-label="Filter by live status" className="-mx-4 mb-5 flex min-h-[44px] gap-2 overflow-x-auto px-4 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden sm:mx-0 sm:flex-wrap sm:px-0">
            {statusChips.map((chip) => {
              const active = statusFilter.includes(chip.key);
              return (
                <button
                  key={chip.key}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setStatusFilter((prev) => (active ? prev.filter((k) => k !== chip.key) : [...prev, chip.key]))}
                  className={`inline-flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-full border px-4 text-sm font-semibold transition ${
                    active
                      ? 'border-transparent bg-blue-600 text-white'
                      : 'border-gray-300 bg-white text-gray-700 hover:border-blue-400 dark:border-gray-600 dark:bg-gray-800 dark:text-gray-300'
                  }`}
                >
                  {chip.label}
                  <span className={`text-xs font-normal tabular-nums ${active ? 'text-blue-100' : 'text-gray-500 dark:text-gray-400'}`}>{chip.n.toLocaleString()}</span>
                </button>
              );
            })}
          </div>
        )}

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
                      className={FACET_CHIP}
                    >
                      {f.value}
                      <span className="text-xs font-normal text-gray-500 dark:text-gray-400">{f.count}</span>
                    </button>
                  ))}
                  {facets.locations.map((f) => (
                    <button
                      key={`l-${f.value}`}
                      onClick={() => { setSearch(''); setLocation(f.value); setActiveGroup(null); }}
                      className={FACET_CHIP}
                    >
                      <MapPin size={12} className="text-gray-400" />
                      {f.value}
                      <span className="text-xs font-normal text-gray-500 dark:text-gray-400">{f.count}</span>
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
          {loading && search.trim() && <div className="mb-5 h-11" aria-hidden="true" />}
          {hasFacets(facets) && (
            <div className="-mx-4 mb-5 flex items-center gap-2 overflow-x-auto px-4 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden sm:mx-0 sm:px-0">
              <span className="shrink-0 text-sm font-semibold text-gray-600 dark:text-gray-400">Related</span>
              {facets.categories.slice(0, 4).map((f) => (
                <button
                  key={`rc-${f.value}`}
                  onClick={() => { setCategoryFilter(f.value); setActiveGroup(null); }}
                  className={FACET_CHIP}
                >
                  {f.value}
                  <span className="text-xs font-normal text-gray-500 dark:text-gray-400">{f.count}</span>
                </button>
              ))}
              {facets.locations.slice(0, 3).map((f) => (
                <button
                  key={`rl-${f.value}`}
                  onClick={() => setLocation(f.value)}
                  className={FACET_CHIP}
                >
                  <MapPin size={11} className="text-gray-400" />
                  {f.value}
                  <span className="text-xs font-normal text-gray-500 dark:text-gray-400">{f.count}</span>
                </button>
              ))}
            </div>
          )}
          {/* Six across (founder, 2026-12-26), from the width where six still
              leave room to read a name. Fewer on a tablet, two on a phone. */}
          <div data-testid="directory-grid" className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6 xl:gap-3.5">
            {rankedBusinesses.slice(0, visibleCount).map((business, index) => (
              <DirectoryCard
                key={business.id}
                business={business}
                now={now}
                onOpen={() => {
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
              />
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
        </section>
      </div>
    </div>
  );
}
