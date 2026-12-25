import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { GRID_COLUMNS_CLASS } from '../../lib/gridColumns';
import { showsVerifiedBadge } from '../../lib/trustClaims';
import { Button, ButtonLink } from '../ui';
import { Link, useNavigate } from 'react-router-dom';
import { Search, SlidersHorizontal, ChevronRight, ChevronLeft, MapPin, X } from 'lucide-react';
import { InfiniteSlider } from '../InfiniteSlider';
import BusinessCard from '../discover/BusinessCard';
import { isClaimed, hasListingImage, byClaimedThenImageThenVerified, shuffle } from '../../lib/discover';
import type { DiscoverBusiness } from '../../lib/discover';
import type { Advertisement, Business, MediaService } from '../../types';
import { track } from '../../lib/telemetry';
import { byDivision, priceLabel } from '../../lib/create/catalogue';
import { bankPreview, type BankDesign } from '../../lib/create/templateBank';
import { designCategory } from '../../lib/create/showcase';
/*
 * Deferred: this section pulled categoryFeatures.ts (39.8 kB, every category's
 * live modules) into the entry bundle, for content that sits below the
 * listings grid. See LazyIndustryExamples.
 */
import IndustryExamples from '../discover/LazyIndustryExamples';
import LoadFailure from '../LoadFailure';

// The homepage browse section, laid out the way a creative marketplace does it:
//
//   row 1   filter · search · type toggle · sort
//   row 2   category chips, scrolling sideways
//   row 3+  a dense card grid
//
// The card design is deliberately untouched — this renders through
// InfiniteSlider's existing renderer in grid mode, so cards here are the same
// cards as everywhere else. Only the chrome around them is new.
//
// WHY THE SEARCH FILTERS IN PLACE. The three datasets are already loaded for the
// grid, so filtering them client-side is instant and costs no request. Typing
// that navigates away to a results page would throw away work already done and
// make browsing feel heavier than it is. Enter still goes to the full search,
// for anyone who wants the whole index rather than what is on screen.

type ListingType = 'businesses' | 'adverts' | 'designs' | 'media';
type SortKey = 'recommended' | 'newest' | 'rating';

const TYPES: { key: ListingType; label: string; viewAll: string }[] = [
  { key: 'businesses', label: 'Businesses', viewAll: '/businesses' },
  { key: 'adverts', label: 'Ad Placements', viewAll: '/adverts' },
  { key: 'designs', label: 'Create Designs', viewAll: '/media' },
  { key: 'media', label: 'Creative Services', viewAll: '/media/services' },
];

/**
 * What to offer when a tab has nothing in it.
 *
 * An empty tab is not a dead end unless you make it one: each of these points
 * at a surface that DOES have something, and only then at the way to be listed.
 */
const EMPTY_HELP: Record<ListingType, { help: string; cta: string; to: string; second: string }> = {
  businesses: {
    help: 'Nothing matches here yet. The directory grows every week, and owners can add their business in a minute.',
    cta: 'Browse what NowOpen is for', to: '/platform', second: 'Add your business',
  },
  adverts: {
    help: 'Placements across outdoor, transit, digital and broadcast are on the Promote page.',
    cta: 'See placements', to: '/adverts', second: 'List your placement',
  },
  designs: {
    help: 'Every ready-made design is in NowOpen Create.',
    cta: 'Open NowOpen Create', to: '/media', second: 'Add your business',
  },
  media: {
    help: 'You can still make what you need — NowOpen Create has design, video, brand and print, with prices.',
    cta: 'Open NowOpen Create', to: '/media', second: 'Offer your services',
  },
};

const SORTS: { key: SortKey; label: string }[] = [
  { key: 'recommended', label: 'Recommended' },
  { key: 'newest', label: 'Newest' },
  { key: 'rating', label: 'Top rated' },
];

/** A row shaped for the card renderer, whatever it started as. */
interface Row {
  id: string;
  href?: string;
  title: string;
  /** Required by the card renderer, so it is defaulted rather than optional. */
  description: string;
  image_url: string;
  category?: string;
  rating?: number;
  price?: number;
  location?: string;
  status?: 'open' | 'closed' | 'active';
  verified?: boolean;
  /** A real person runs this one. Businesses only — see claimedFirst. */
  claimed?: boolean;
  /** Has a logo or cover photo to show. Businesses only. */
  hasImage?: boolean;
  reach?: number;
  created_at?: string;
  type: 'business' | 'advert' | 'design' | 'media';
  /**
   * The untouched business row, kept alongside the flattened card fields.
   *
   * The homepage used to show open/closed from the stored `status` column,
   * which is a snapshot and goes stale — a shop that closed an hour ago still
   * read as Open on the busiest page on the site. Carrying the original row
   * lets the same card the directory and Discover use compute the state from
   * the actual opening hours.
   */
  source?: DiscoverBusiness;
}

const FALLBACK_IMG = {
  business: 'https://images.pexels.com/photos/196644/pexels-photo-196644.jpeg?auto=compress&cs=tinysrgb&w=400',
};

const NO_DESIGNS: readonly BankDesign[] = [];

export default function ListingExplorer({
  businesses,
  adverts,
  mediaServices,
  designs = NO_DESIGNS,
  loadFailed,
  onRetry,
  loading = false,
  externalQuery,
  externalLocation,
  hideSearch = false,
  pageSize,
  heading,
  totalCount,
}: {
  businesses: Business[];
  adverts: Advertisement[];
  mediaServices: MediaService[];
  /** Create's own ready-made designs. The tab appears once there are some. */
  designs?: readonly BankDesign[];
  /*
   * Which reads failed, per tab. Without this the component cannot tell an
   * empty table from an unreachable one, and it says "No X listed yet — the
   * directory is being built" either way. That sentence is a claim about the
   * platform; making it when the network dropped is how a visitor concludes
   * NowOpen is dead rather than that their signal went.
   */
  loadFailed?: Partial<Record<ListingType, boolean>>;
  onRetry?: () => void;
  /*
   * True until the first read has answered. Without it the grid could not tell
   * "nothing yet" from "nothing at all", and on a cold first visit it said
   * "No businesses listed yet — the directory is being built" with "Showing 0
   * of 0" for as long as the network took (seen on www 2026-12-07). A
   * skeleton says the truth: the cards are on their way.
   */
  loading?: boolean;
  /**
   * What the hero search box currently holds.
   *
   * The page had TWO searches: this component's own box, and the big one in
   * the hero above it. Typing in the obvious one did nothing to the cards, so
   * the headline feature of the home page looked broken and the working box
   * was the one nobody saw first.
   *
   * These seed the filters rather than replacing them: the local box keeps
   * working, and when the hero changes, both agree.
   */
  externalQuery?: string;
  externalLocation?: string;
  /**
   * The homepage's hero box already drives the filter (externalQuery), so a
   * second search field here was a second control doing the same job. When
   * set, the filter row loses its box and its Filter toggle; the chips, the
   * type tabs and the sort stay.
   */
  hideSearch?: boolean;
  /**
   * Cards shown before "Show more". The homepage used to render every loaded
   * card (~80): 7,500px of page, with everything else NowOpen does buried
   * under it. Unset shows everything, as before.
   */
  pageSize?: number;
  /**
   * A visible heading for the row. It must carry id="explorer-heading": it
   * replaces the screen-reader-only heading the section is labelled by.
   */
  heading?: ReactNode;
  /** The whole directory's size, for the "See all" link. Never a guess. */
  totalCount?: number | null;
}) {
  const navigate = useNavigate();
  const [type, setType] = useState<ListingType>('businesses');
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('all');
  const [sort, setSort] = useState<SortKey>('recommended');
  const [showFilters, setShowFilters] = useState(false);
  const [location, setLocation] = useState('');
  const chipRail = useRef<HTMLDivElement>(null);

  const active = TYPES.find(t => t.key === type)!;

  /*
   * A tab is offered only when there is something behind it, or when its
   * read failed (then the tab carries the retry). The Ad Placements tab sat
   * empty on the homepage while Promote rebuilds from real owners: a door to
   * an empty room on the busiest page. Promote has its own section below.
   * While loading, the tabs known to fill stay so the row does not jump.
   * Creative Services waits for its rows: no real provider is listed yet, and
   * a tab that shows and then vanishes is worse than one that arrives.
   */
  const typeCounts: Record<ListingType, number> = {
    businesses: businesses.length,
    adverts: adverts.length,
    designs: designs.length,
    media: mediaServices.length,
  };
  const shownTypes = TYPES.filter(t =>
    t.key === 'businesses' || (loading && t.key === 'adverts') || typeCounts[t.key] > 0 || Boolean(loadFailed?.[t.key]));

  const [limit, setLimit] = useState(pageSize ?? Infinity);

  /*
   * The homepage (a paged grid) uses the same columns as the Ad Placements
   * and Creative Services tabs (InfiniteSlider's grid) and compact cards, so
   * all three tabs look like one set. Home's gridColumns() mirrors these
   * breakpoints so its pages are whole rows. Other pages keep the larger card.
   */
  const gridClass = pageSize
    ? GRID_COLUMNS_CLASS
    : 'grid gap-3 grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 2xl:grid-cols-6 3xl:grid-cols-7';

  // One shape for all three, so filtering and sorting are written once instead
  // of three times with three sets of field names.
  const rows: Row[] = useMemo(() => {
    if (type === 'adverts') {
      return adverts.map(a => ({
        id: a.id,
        title: a.title,
        description: a.description ?? '',
        // No photo means no photo: a stock picture here claimed to be the site.
        image_url: a.image_url || '',
        category: a.type || a.category,
        // No status: the badge is a shop's opening hours, and a board has none.
        price: a.pricing ?? a.price_per_day,
        location: a.location,
        created_at: (a as { created_at?: string }).created_at,
        type: 'advert' as const,
      }));
    }
    if (type === 'designs') {
      return designs.map(d => ({
        id: d.id,
        href: `/media/studio?bank=${d.id}`,
        title: d.name,
        description: 'Shown with a demo brand. Open it and make it yours.',
        image_url: bankPreview(d.id),
        category: designCategory(d),
        type: 'design' as const,
      }));
    }
    if (type === 'media') {
      return mediaServices.map(m => ({
        id: m.id,
        title: m.title,
        description: m.description ?? '',
        image_url: m.image_url || '',
        category: m.service_type,
        // A star is a claim about customers, so it needs one.
        rating: (m.review_count ?? 0) > 0 ? m.rating : undefined,
        price: m.pricing,
        reach: m.reach,
        created_at: (m as { created_at?: string }).created_at,
        type: 'media' as const,
      }));
    }
    return businesses.map(b => ({
      id: b.id,
      href: b.username ? `/${b.username}` : `/businesses/${b.id}`,
      // Claimed-only, the same rule every card follows (lib/trustClaims).
      verified: showsVerifiedBadge(b as Parameters<typeof showsVerifiedBadge>[0]),
      claimed: isClaimed(b as unknown as DiscoverBusiness),
      hasImage: hasListingImage(b),
      title: b.name,
      description: b.description ?? '',
      image_url: b.image_url || FALLBACK_IMG.business,
      category: b.category,
      rating: b.rating,
      status: b.status as Row['status'],
      location: b.location,
      created_at: (b as { created_at?: string }).created_at,
      type: 'business' as const,
      source: b as unknown as DiscoverBusiness,
    }));
  }, [type, businesses, adverts, mediaServices, designs]);

  /**
   * The random wash the homepage leads with.
   *
   * Businesses alone, and only once per data arrival — not per keystroke —
   * so Recommended changes between visits without shuffling the grid while
   * somebody is reading it. The tier sort below stays stable over this base,
   * which is what turns the wash into "random WITHIN each priority tier"
   * rather than a scramble.
   */
  const shuffledRows = useMemo(() => shuffle(rows), [rows]);

  /**
   * Chips come from the data, not a fixed list.
   *
   * A hardcoded category list would show chips that match nothing — the worst
   * kind of dead end, because the visitor blames themselves for the empty
   * result. These are the categories actually present, commonest first.
   */
  const chips = useMemo(() => {
    const counts = new Map<string, number>();
    for (const r of rows) {
      const c = (r.category || '').trim();
      if (c) counts.set(c, (counts.get(c) ?? 0) + 1);
    }
    return [...counts.entries()]
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .map(([label, n]) => ({ label, n }));
  }, [rows]);

  // One clock for the whole grid, refreshed each minute: a homepage that says
  // "open" is making a claim about right now, and it goes stale while somebody
  // reads it.
  /*
   * Follow the hero box.
   *
   * Only when the value actually CHANGES, so somebody typing in this
   * component's own field is never interrupted by a stale hero value being
   * pushed back over what they wrote.
   */
  useEffect(() => {
    if (externalQuery !== undefined) setQuery(externalQuery);
  }, [externalQuery]);

  useEffect(() => {
    if (externalLocation !== undefined) setLocation(externalLocation);
  }, [externalLocation]);

  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 60_000);
    return () => clearInterval(id);
  }, []);

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    const loc = location.trim().toLowerCase();
    // Only "Recommended businesses" gets the random wash; adverts and the
    // media services keep the order they arrived in.
    let out = sort === 'recommended' && type === 'businesses' ? shuffledRows : rows;

    if (category !== 'all') out = out.filter(r => (r.category || '') === category);
    // A design is not in a place, so the hero's city box does not empty this tab.
    if (loc && type !== 'designs') out = out.filter(r => (r.location || '').toLowerCase().includes(loc));
    if (q) {
      out = out.filter(r =>
        r.title.toLowerCase().includes(q)
        || (r.description || '').toLowerCase().includes(q)
        || (r.category || '').toLowerCase().includes(q));
    }

    if (sort === 'rating') {
      out = [...out].sort((a, b) => (b.rating ?? 0) - (a.rating ?? 0));
    } else if (sort === 'newest') {
      out = [...out].sort((a, b) => String(b.created_at ?? '').localeCompare(String(a.created_at ?? '')));
    } else if (type === 'businesses') {
      /*
       * "Recommended" leads with the businesses that look finished.
       *
       * A card with a logo or cover is one a visitor can recognise; the
       * enrichment pipeline keeps attaching those to unclaimed listings, and
       * the owner wants the front page to lead with them. Within an image
       * tier, a profile a real person claims outranks an imported guess, and
       * a verified one outranks an unverified one.
       *
       * The sort is stable over `shuffledRows`, so chance alone decides which
       * image-bearing businesses open the page — a fresh slice every visit.
       *
       * Deliberately independent of open/closed. A business that shuts at six
       * is still the one somebody wants to find at seven, and ranking on the
       * clock would drop every image-bearing listing out of view for most of
       * the day — including under the "All" chip, where everything is supposed
       * to be on show.
       */
      out = [...out].sort(byClaimedThenImageThenVerified);
    }
    return out;
  }, [shuffledRows, rows, query, category, location, sort, type]);

  // A new filter starts from the first page again, not from wherever "Show
  // more" had reached on the previous one.
  useEffect(() => { setLimit(pageSize ?? Infinity); }, [pageSize, type, query, category, location, sort]);
  const shown = useMemo(() => visible.slice(0, limit), [visible, limit]);

  const onSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const q = query.trim();
    if (!q) return;
    // Enter means "search everything", not just what is loaded here.
    track('search_performed', { type, term: q, hasLocation: Boolean(location.trim()), from: 'home-explorer' });
    navigate(`/search?q=${encodeURIComponent(q)}&type=${type}${location.trim() ? `&location=${encodeURIComponent(location.trim())}` : ''}`);
  };

  const scrollChips = (dir: 1 | -1) => {
    chipRail.current?.scrollBy({ left: dir * 320, behavior: 'smooth' });
  };

  const filtersOn = Boolean(location.trim()) || category !== 'all';

  return (
    <section aria-labelledby="explorer-heading" className="py-8 bg-gray-50 dark:bg-gray-900">
      <div className="site-container">

        {!heading && (
          <h2 id="explorer-heading" className="sr-only">Browse businesses, ad placements and creative services</h2>
        )}

        {/* Row 1 — filter, search, type, sort */}
        <form onSubmit={onSubmit} className="flex flex-wrap items-center gap-2">
          {heading && <div className="mr-auto min-w-0 pr-2">{heading}</div>}
          {!hideSearch && (<>
          <button
            type="button"
            onClick={() => setShowFilters(v => !v)}
            aria-expanded={showFilters}
            className={`inline-flex items-center gap-2 px-3 min-h-[44px] rounded-xl border text-sm font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${
              filtersOn
                ? 'border-blue-500 text-blue-700 dark:text-blue-300 bg-blue-50 dark:bg-blue-900/30'
                : 'border-gray-200 dark:border-gray-700 text-gray-700 dark:text-gray-300 bg-white dark:bg-gray-800 hover:bg-gray-50 dark:hover:bg-gray-700'
            }`}
          >
            <SlidersHorizontal size={15} />
            Filter
            {filtersOn && <span className="w-1.5 h-1.5 rounded-full bg-blue-500" aria-hidden="true" />}
          </button>

          <div className="relative flex-1 min-w-[200px]">
            <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none" />
            {/* "Filter", not "Search". The hero band above searches all of
                NowOpen and navigates; this narrows the grid below it. Two
                controls that look identical and do different things is the
                confusion, not the two controls. */}
            <label htmlFor="explorer-search" className="sr-only">Filter {active.label.toLowerCase()}</label>
            <input
              id="explorer-search"
              type="search"
              value={query}
              onChange={e => setQuery(e.target.value)}
              placeholder={`Filter ${active.label.toLowerCase()}…`}
              className="w-full pl-9 pr-9 min-h-[44px] rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-sm text-gray-900 dark:text-white placeholder:text-gray-400 focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery('')}
                aria-label="Clear filter"
                className="absolute right-2 top-1/2 -translate-y-1/2 inline-flex items-center justify-center w-8 h-8 rounded-lg text-gray-400 hover:text-gray-600 dark:hover:text-gray-200"
              >
                <X size={15} />
              </button>
            )}
          </div>
          </>)}

          {/* Type toggle. Real tabs: the grid below is its panel. */}
          {shownTypes.length > 1 && (
          <div role="tablist" aria-label="Listing type" className="inline-flex rounded-xl bg-gray-100 dark:bg-gray-800 border border-gray-200 dark:border-gray-700">
            {shownTypes.map((t, i) => {
              const on = type === t.key;
              return (
                <button
                  key={t.key}
                  id={`explorer-tab-${t.key}`}
                  role="tab"
                  type="button"
                  aria-selected={on}
                  aria-controls="explorer-grid"
                  tabIndex={on ? 0 : -1}
                  onClick={() => { setType(t.key); setCategory('all'); }}
                  onKeyDown={e => {
                    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
                    e.preventDefault();
                    const next = shownTypes[(i + (e.key === 'ArrowRight' ? 1 : shownTypes.length - 1)) % shownTypes.length];
                    setType(next.key);
                    setCategory('all');
                    document.getElementById(`explorer-tab-${next.key}`)?.focus();
                  }}
                  className={`px-3 min-h-[44px] rounded-[10px] text-sm font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${
                    on
                      ? 'bg-white dark:bg-gray-900 text-gray-900 dark:text-white shadow-sm'
                      : 'text-gray-600 dark:text-gray-400 hover:text-gray-900 dark:hover:text-white'
                  }`}
                >
                  {t.label}
                </button>
              );
            })}
          </div>
          )}

          <label htmlFor="explorer-sort" className="sr-only">Sort</label>
          <select
            id="explorer-sort"
            value={sort}
            onChange={e => setSort(e.target.value as SortKey)}
            /* With a page heading (the homepage) a phone gets the chips and
               the cards; a sort control on a line of its own cost a row of
               the first screen for little use. */
            className={`${heading ? 'hidden sm:block ' : ''}min-h-[44px] px-3 rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-sm font-medium text-gray-700 dark:text-gray-300 focus:outline-none focus:ring-2 focus:ring-blue-500`}
          >
            {SORTS.map(s => <option key={s.key} value={s.key}>{s.label}</option>)}
          </select>
        </form>

        {showFilters && !hideSearch && (
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <div className="relative flex-1 min-w-[200px] max-w-sm">
              <MapPin size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none" />
              <label htmlFor="explorer-location" className="sr-only">Location</label>
              <input
                id="explorer-location"
                value={location}
                onChange={e => setLocation(e.target.value)}
                placeholder="Filter by city or country…"
                className="w-full pl-9 pr-3 min-h-[44px] rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-sm text-gray-900 dark:text-white placeholder:text-gray-400 focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>
            {filtersOn && (
              <button
                type="button"
                onClick={() => { setLocation(''); setCategory('all'); }}
                className="inline-flex items-center min-h-[44px] px-3 text-sm font-semibold text-gray-600 dark:text-gray-300 hover:text-gray-900 dark:hover:text-white"
              >
                Clear filters
              </button>
            )}
          </div>
        )}

        {/* Row 2 — category chips */}
        {chips.length > 0 && (
          <div className="relative mt-3">
            <button
              type="button"
              onClick={() => scrollChips(-1)}
              aria-label="Scroll categories left"
              className="hidden sm:inline-flex absolute left-0 top-1/2 -translate-y-1/2 z-10 items-center justify-center w-[44px] h-[44px] rounded-full bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 shadow-sm text-gray-500 hover:text-gray-900 dark:hover:text-white"
            >
              <ChevronLeft size={16} />
            </button>

            {/* overflow-x-auto with no scrollbar: the arrows and swipe are the
                affordance, and a visible bar under a chip row reads as clutter. */}
            <div
              ref={chipRail}
              className="flex gap-2 overflow-x-auto sm:px-10 pb-1 [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden"
            >
              <Chip label="All" count={rows.length} on={category === 'all'} onClick={() => setCategory('all')} />
              {chips.map(c => (
                <Chip key={c.label} label={c.label} count={c.n} on={category === c.label} onClick={() => setCategory(c.label)} />
              ))}
            </div>

            <button
              type="button"
              onClick={() => scrollChips(1)}
              aria-label="Scroll categories right"
              className="hidden sm:inline-flex absolute right-0 top-1/2 -translate-y-1/2 z-10 items-center justify-center w-[44px] h-[44px] rounded-full bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 shadow-sm text-gray-500 hover:text-gray-900 dark:hover:text-white"
            >
              <ChevronRight size={16} />
            </button>
          </div>
        )}

        {/* Row 3 — the grid. Same cards as everywhere else. */}
        <div id="explorer-grid" role="tabpanel" aria-labelledby={`explorer-tab-${type}`} className="mt-5">
          {visible.length > 0 ? (
            type === 'businesses' ? (
              /* Businesses get the full card — real open state from opening
                 hours, the details people read to choose, and Keep, so the
                 relationship can start on the page most visitors land on. */
              <div className={gridClass}>
                {shown.map((r) => (
                  r.source
                    ? <BusinessCard key={r.id} business={r.source} now={now} compact={Boolean(pageSize)} upperName />
                    : null
                ))}
              </div>
            ) : (
              <InfiniteSlider cards={shown} linkBase={type} layout="grid" />
            )
          ) : loading ? (
            <div
              className={gridClass}
              role="status"
              aria-live="polite"
            >
              <span className="sr-only">Loading {active.label.toLowerCase()}…</span>
              {Array.from({ length: Math.min(pageSize ?? 10, 10) }).map((_, i) => (
                <div
                  key={i}
                  aria-hidden="true"
                  className="rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 overflow-hidden motion-safe:animate-pulse"
                >
                  <div className="aspect-[4/3] bg-gray-100 dark:bg-gray-700/60" />
                  <div className="p-3 space-y-2">
                    <div className="h-2.5 w-1/3 rounded bg-gray-100 dark:bg-gray-700/60" />
                    <div className="h-3.5 w-3/4 rounded bg-gray-200 dark:bg-gray-700" />
                    <div className="h-2.5 w-full rounded bg-gray-100 dark:bg-gray-700/60" />
                    <div className="h-2.5 w-2/3 rounded bg-gray-100 dark:bg-gray-700/60" />
                  </div>
                </div>
              ))}
            </div>
          ) : loadFailed?.[type] ? (
            /* A failed read, not an empty directory. Replaces the empty state
               rather than sitting beside it, so what is on screen matches what
               actually happened — and carries the retry, which matters most on
               the connections that caused this. */
            <div className="py-8">
              <LoadFailure what={active.label.toLowerCase()} onRetry={() => onRetry?.()} />
            </div>
          ) : rows.length === 0 ? (
            // Nothing exists for this type at all — a different problem from a
            // filter that excluded everything, and it needs a different answer.
            // Offering "reset your filters" when there is no inventory sends
            // somebody round a loop that cannot end well.
            /* Short on purpose. The section directly below this one ("The
               directory is being built") carries the full explanation and the
               industry grid; repeating it here is what made the homepage read
               as two copies of the same message. */
            <div className="py-12 text-center">
              <p className="text-sm text-gray-600 dark:text-gray-300">
                No {active.label.toLowerCase()} listed yet — the directory is being built.
              </p>
              {/* The way out has to suit the tab. "Add your business" under
                  Creative Services sent a photographer to a business waitlist,
                  and — worse — left the visitor with nothing to look at when
                  NowOpen Create already answers exactly what they came for. An
                  empty tab should hand you the surface that is not empty. */}
              <p className="mt-1 text-sm text-gray-600 dark:text-gray-400">
                {EMPTY_HELP[type].help}
              </p>
              {/* Creative Services is empty because the thirty invented ones
                  were deleted — but NowOpen Create genuinely does have these,
                  free, with prices. Showing them beats sending somebody away
                  from a blank tab to find out. */}
              {type === 'media' && (
                <div className="mt-4 flex flex-wrap justify-center gap-2">
                  {byDivision('create').filter((i) => i.free).slice(0, 5).map((i) => (
                    <Link
                      key={i.sku}
                      to="/media/services"
                      className="inline-flex items-center gap-2 px-3 py-2 rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-xs font-semibold text-gray-800 dark:text-gray-200 hover:border-pink-400 transition"
                    >
                      {i.name}
                      <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-green-100 text-green-800 dark:bg-green-900/40 dark:text-green-200">
                        {priceLabel(i)}
                      </span>
                    </Link>
                  ))}
                </div>
              )}

              <div className="mt-3 flex flex-wrap justify-center gap-2">
                <ButtonLink to={EMPTY_HELP[type].to}>{EMPTY_HELP[type].cta}</ButtonLink>
                <ButtonLink to="/waitlist" variant="secondary">{EMPTY_HELP[type].second}</ButtonLink>
              </div>
            </div>
          ) : (
            // Say which filter emptied it, and offer the way back. A bare "no
            // results" leaves the visitor guessing which of four controls to undo.
            <div className="py-12 text-center">
              <p className="text-sm text-gray-600 dark:text-gray-300">
                Nothing here{query.trim() && <> for “{query.trim()}”</>}
                {category !== 'all' && <> in {category}</>}
                {location.trim() && <> near {location.trim()}</>}.
              </p>
              <Button
                variant="secondary"
                className="mt-2"
                onClick={() => { setQuery(''); setCategory('all'); setLocation(''); }}
              >
                Reset filters
              </Button>
            </div>
          )}

          {/*
            A thin grid is the state this whole block spends most of its life
            in, and it had no answer for it.

            Two real listings read as a broken page — and the industry examples
            were only wired into /businesses, which is not where anybody
            actually meets the problem. The homepage is.

            Businesses only: the Creative Services tab already answers its own
            emptiness with the free items from Create, and adverts have their
            own surface. And only when there ARE listings — with none, the
            empty state above and the directory section below already speak.
          */}
          {shown.length < visible.length && (
            <div className="mt-8 flex justify-center">
              <button
                type="button"
                onClick={() => setLimit(l => l + (pageSize ?? visible.length))}
                className="inline-flex items-center gap-2 min-h-[44px] px-6 rounded-full border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 text-sm font-semibold text-gray-800 dark:text-gray-100 hover:border-gray-900 dark:hover:border-white transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-600"
              >
                Show more
                <span className="tabular-nums text-gray-500 dark:text-gray-400">{visible.length - shown.length}</span>
              </button>
            </div>
          )}

          {/* With a page size the host page places the industry examples
              itself (the homepage gives them their own section). */}
          {type === 'businesses' && !pageSize && (
            <IndustryExamples label="businesses" />
          )}

        </div>


        <div className="mt-6 flex items-center justify-between gap-3">
          <p className="text-xs text-gray-500 dark:text-gray-400 tabular-nums">
            {loading && rows.length === 0 ? ' ' : <>Showing {shown.length} of {visible.length === rows.length ? rows.length : `${visible.length} matching`}</>}
          </p>
          <a
            href={active.viewAll}
            className="inline-flex items-center min-h-[44px] gap-1 text-sm font-medium text-blue-600 dark:text-blue-400 hover:text-blue-700"
          >
            {type === 'businesses' && totalCount
              ? <>See all {totalCount.toLocaleString('en-US')} businesses</>
              : <>View all {active.label.toLowerCase()}</>}
            <ChevronRight size={16} />
          </a>
        </div>
      </div>
    </section>
  );
}

function Chip({ label, count, on, onClick }: { label: string; count: number; on: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={on}
      className={`flex-shrink-0 inline-flex items-center gap-1.5 px-3.5 min-h-[44px] rounded-full border text-xs font-semibold whitespace-nowrap transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${
        on
          ? 'border-transparent bg-gray-900 dark:bg-white text-white dark:text-gray-900'
          : 'border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-gray-600 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-700'
      }`}
    >
      {label}
      <span className={`tabular-nums ${on ? 'opacity-70' : 'text-gray-400'}`}>{count}</span>
    </button>
  );
}
