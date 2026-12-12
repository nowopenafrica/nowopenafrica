import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Compass, DoorOpen, Sparkles, Star, Gem, Search, Loader2, Heart, Tag, X, BadgeCheck, ChevronDown } from 'lucide-react';

import { supabase } from '../lib/supabase';
import { SERVER_ROW_CAP } from '../lib/fetchAllBusinesses';
import { useAuth } from '../contexts/AuthContext';
import { applySeo } from '../lib/seo';
import BusinessCard from '../components/discover/BusinessCard';
import IndustryExamples from '../components/discover/IndustryExamples';
import SearchSuggest from '../components/discover/SearchSuggest';
import LocationAutocomplete from '../components/LocationAutocomplete';
import CategoryCarousel from '../components/discover/CategoryCarousel';
import SuggestBusiness from '../components/business/SuggestBusiness';
import { BUSINESS_CATEGORY_GROUPS, matchesCategory } from '../data/categories';
import LoadFailure from '../components/LoadFailure';
import HappeningRow from '../components/updates/HappeningRow';
import {
  openNow, newest, topRated, hiddenGems,
  affinityCategories, recommended, featuredFirst,
  DISCOVER_SELECT, tallyReviews, withReviewCounts,
  searchBusinesses, availableCategories, availableGroups,
  STATUS_FILTERS, type StatusKey,
  type DiscoverBusiness,
} from '../lib/discover';

/**
 * The consumer home for discovery.
 *
 * Rails, not one ranked grid, because the questions people arrive with are
 * different from each other: what is open, what is new, what is good, what is
 * near me. A single sorted list answers none of them well.
 *
 * Every rail hides itself when empty. A column of headings above nothing is how
 * a young directory advertises how little it has.
 */
/** How many cards a rail shows before "See more". */
// Twelve divides into whole rows at every width of the grid below (2, 3, 4, 6),
// so a rail never ends on a ragged half row; "See more" adds 24, same reason.
const RAIL_PAGE = 12;

interface Rail {
  key: string;
  title: string;
  blurb: string;
  icon: typeof Compass;
  /**
   * EVERYTHING the rail matched, not the first eight.
   *
   * Each rail used to slice to eight before storing, so the page could not say
   * how many more there were — and "New on NowOpen" quietly hid most of a
   * month's listings behind a heading that looked complete. Slicing happens at
   * render time now, which is also what makes the count on the button honest.
   */
  items: DiscoverBusiness[];
}

export default function Discover() {
  const { user } = useAuth();
  const [params, setParams] = useSearchParams();
  const [all, setAll] = useState<DiscoverBusiness[]>([]);
  const [kept, setKept] = useState<{ business_id: string; category: string | null }[]>([]);
  const [loading, setLoading] = useState(true);
  /*
   * The primary read FAILED, as distinct from there being nothing to discover.
   *
   * The catch below only stopped the spinner, so a dropped connection rendered
   * the empty state. The recommendations effect further down stays
   * best-effort on purpose — its failure costs a suggestion, not the page —
   * but the business list is the page.
   */
  const [loadError, setLoadError] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);
  // Filters live in the URL so a search can be shared, bookmarked and
  // returned to by the back button. They update as you type — with 32
  // businesses already in memory, filtering is instant and a Search button
  // would only add a step between the question and the answer.
  const query = params.get('q') ?? '';
  const place = params.get('place') ?? '';
  const category = params.get('category') ?? '';
  const group = params.get('group') ?? '';
  const status = (params.get('status') ?? '') as StatusKey | '';

  /**
   * Update filters in the URL.
   *
   * Takes a patch rather than one key, and applies it through the functional
   * form of setParams. Two separate calls in the same handler both read the
   * same `params` snapshot, so the second silently discards the first — which
   * is how picking a place suggestion left the typed query behind and produced
   * ?q=la&place=Lagos instead of just the place.
   */
  // The URL as of the last write, not as of the last render.
  //
  // setParams' functional form does NOT compose within a tick: React Router
  // hands it the committed search params, so two calls in the same handler both
  // start from the same value and the second silently discards the first.
  // Measured: setting the query and the category together produced
  // ?category=Restaurant with the query dropped. Threading the writes through a
  // ref makes them accumulate.
  const pendingRef = useRef(params);
  useEffect(() => { pendingRef.current = params; }, [params]);

  const setFilters = (patch: Record<string, string>) => {
    const next = new URLSearchParams(pendingRef.current);
    for (const [key, value] of Object.entries(patch)) {
      if (value.trim()) next.set(key, value);
      else next.delete(key);
    }
    pendingRef.current = next;
    setParams(next, { replace: true });
  };
  const setFilter = (key: string, value: string) => setFilters({ [key]: value });

  const filtering = Boolean(query || place || category || group || status);

  // Business Updates: kept businesses come first within the hour, never above a
  // newer one. Place and category are left empty on purpose: the row is hidden
  // whenever either filter is set, so they could never apply here.
  const happeningContext = useMemo(
    () => ({ keptIds: new Set(kept.map((k) => k.business_id)), place: '', category: '' }),
    [kept],
  );

  useEffect(() => applySeo({
    title: 'Discover businesses — NowOpen Africa',
    description: 'Find what is open now, what is new, and the places worth knowing about near you.',
    path: '/discover',
  }), []);

  useEffect(() => {
    let cancelled = false;
    setLoadError(false);
    setLoading(true);
    (async () => {
      const [biz, reviews] = await Promise.all([
        supabase.from('businesses').select(DISCOVER_SELECT)
          // Filter explicitly, do not lean on RLS alone. The policy also lets
          // admins and owners see their own unlisted rows, so an admin browsing
          // the public site would otherwise see 532 listings where a customer
          // sees 32 — and have no way to tell the difference.
          .eq('is_listable', true)
          // Submissions awaiting review are not browsable yet.
          .eq('profile_state', 'published')
          // Ordered before the limit: with 532 listings an unordered
          // limit(400) can drop real businesses and keep empty shells.
          .order('listing_score', { ascending: false })
          .order('created_at', { ascending: false })
          .limit(400),
        supabase.from('business_reviews').select('business_id').limit(SERVER_ROW_CAP),
      ]);
      if (!cancelled) {
        // supabase-js RESOLVES with { data: null, error } instead of throwing,
        // so the catch never sees a network failure. The reviews call is only
        // a tally — its failure costs a count, not the page.
        if (biz.error) setLoadError(true);
        setAll(withReviewCounts(
          (biz.data as DiscoverBusiness[]) || [],
          tallyReviews((reviews.data as { business_id: string }[]) || []),
        ));
        setLoading(false);
      }
    })().catch(() => {
      if (cancelled) return;
      setLoadError(true);
      setLoading(false);
    });
    return () => { cancelled = true; };
  }, [reloadKey]);

  // What this person already keeps — used only to avoid recommending back
  // something they already follow, and to name the categories they care about.
  useEffect(() => {
    let cancelled = false;
    if (!user) { setKept([]); return; }
    (async () => {
      const { data } = await supabase
        .from('business_keeps')
        .select('business_id, businesses(category)')
        .eq('user_id', user.id);
      if (cancelled) return;
      const rows = (data as unknown as { business_id: string; businesses: { category: string | null } | null }[]) || [];
      setKept(rows.map((r) => ({ business_id: r.business_id, category: r.businesses?.category ?? null })));
    })().catch(() => { /* recommendations are a bonus, not a requirement */ });
    return () => { cancelled = true; };
  }, [user]);

  const now = useMemo(() => new Date(), []);

  // How many businesses sit under each category, so the dropdown can say which
  // ones lead somewhere.
  const counts = useMemo(() => {
    const map = new Map<string, number>();
    for (const c of availableCategories(all)) {
      map.set(c, all.filter((b) => matchesCategory(
        { category: b.category ?? undefined, secondary_categories: b.secondary_categories }, c,
      )).length);
    }
    return map;
  }, [all]);
  // Locations that really exist in the data, merged on top of the curated list
  // so a town nobody curated is still offered once a business is there.
  const placeOptions = useMemo(
    () => [...new Set(all.map((b) => (b.location ?? '').trim()).filter(Boolean))].sort(),
    [all],
  );
  const groups = useMemo(() => availableGroups(all), [all]);
  const matches = useMemo(
    () => searchBusinesses(all, { query, place, category, group, status, now }),
    [all, query, place, category, group, status, now],
  );

  /*
   * Rails an visitor has asked to see more of, by key.
   *
   * Expanding in place rather than linking away: the rail IS the answer,
   * and sending somebody to a filtered directory to see nine more shops
   * costs a page load and loses the reason they were looking.
   */
  const [expanded, setExpanded] = useState<Record<string, number>>({});

  const rails = useMemo<Rail[]>(() => {
    const keptIds = kept.map((k) => k.business_id);
    const cats = affinityCategories(kept);
    const scope = matches;
    const list: Rail[] = [];

    // While a filter is active the results themselves are the answer; the
    // themed rails below still apply, but this is what was asked for.
    if (filtering) {
      list.push({
        key: 'results',
        title: 'Matches',
        blurb: `${scope.length} ${scope.length === 1 ? 'business' : 'businesses'}`,
        // Same image-first lift as the themed rails, so a filtered search
        // opens on the cards that look finished.
        icon: Search, items: featuredFirst(scope),
      });
    }
    list.push({
      key: 'open', title: 'Open right now', blurb: 'Doors open as of this minute.',
      icon: DoorOpen, items: featuredFirst(openNow(scope, now)),
    });
    if (cats.length) {
      list.push({
        key: 'foryou',
        title: `Because you keep ${cats[0].toLowerCase()}`,
        blurb: 'Places like the ones you already follow.',
        icon: Heart, items: featuredFirst(recommended(scope, cats, keptIds)),
      });
    }
    list.push({
      key: 'new', title: 'New on NowOpen', blurb: 'Listed in the last month.',
      icon: Sparkles, items: featuredFirst(newest(scope, now)),
    });
    list.push({
      key: 'top', title: 'Top rated', blurb: 'Consistently well reviewed.',
      icon: Star, items: featuredFirst(topRated(scope)),
    });
    list.push({
      key: 'gems', title: 'Hidden gems', blurb: 'Well rated, not yet well known.',
      icon: Gem, items: featuredFirst(hiddenGems(scope)),
    });

    return list.filter((r) => r.items.length > 0);
  }, [matches, kept, filtering, now]);

  return (
    <div className="site-container py-8">
      <header className="mb-6">
        <h1 className="text-3xl font-bold text-gray-900 dark:text-white flex items-center gap-2">
          <Compass size={26} className="text-blue-600 dark:text-blue-400" /> Discover
        </h1>
        <p className="text-sm text-gray-500 dark:text-gray-400 mt-1">
          What is open, what is new, and what is worth knowing about.
        </p>
      </header>

      {/* Search, place and category. No submit button: the list narrows as
          you type, so the answer arrives while the question is being asked. */}
      <div className="mb-8 space-y-2">
        <div className="flex flex-col sm:flex-row gap-2">
          <SearchSuggest
            value={query}
            onChange={(v) => setFilter('q', v)}
            onPickPlace={(p) => setFilters({ q: '', place: p })}
            onPickCategory={(c) => setFilters({ q: '', category: c })}
            businesses={all}
          />

          {/* The same autocomplete the directory uses, so a place typed here
              behaves the way it does everywhere else on the site. */}
          {/* LocationAutocomplete brings no vertical padding, height or
              background of its own — its callers supply them. Without these the
              input rendered 21px tall inside a 44px row, two pixels low and on
              the wrong grey, which is what made this box look out of place next
              to the other two. */}
          <div className="sm:w-56">
            <LocationAutocomplete
              value={place}
              onChange={(v) => setFilter('place', v)}
              extraOptions={placeOptions}
              placeholder="Anywhere"
              ariaLabel="Filter by place"
              className="min-h-[44px] bg-white dark:bg-gray-800 text-gray-900 dark:text-white"
            />
          </div>

          <div className="relative sm:w-56">
            <Tag size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none" />
            <select
              value={category}
              onChange={(e) => setFilter('category', e.target.value)}
              aria-label="Filter by category"
              /* dark:bg-gray-900, not 800, so this matches the two inputs
                 beside it. A global rule paints dark inputs gray-900 and
                 outranks the utility class — its :not() arguments each add
                 specificity — while the same rule loses to the utility on a
                 <select>. Left at 800 the select was visibly a different
                 shade from its neighbours. */
              className="w-full pl-9 pr-3 min-h-[44px] rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-900 text-sm text-gray-900 dark:text-white appearance-none"
            >
              <option value="">All categories</option>
              {/* Every category, grouped as they are elsewhere, with a count
                  beside the ones that would return something. Showing only the
                  categories currently present kept the list honest but made it
                  useless for a directory still filling up — somebody looking
                  for a cobbler could not tell whether NowOpen has no cobbler or
                  no such category. The count is what keeps it honest now. */}
              {BUSINESS_CATEGORY_GROUPS.map((g) => (
                <optgroup key={g.group} label={g.group}>
                  {g.items.map((c) => {
                    const n = counts.get(c) ?? 0;
                    return <option key={c} value={c}>{n > 0 ? `${c} (${n})` : c}</option>;
                  })}
                </optgroup>
              ))}
            </select>
          </div>
        </div>

        {/* Status, directly under the search — the answer to "is it open" is
            why most people are here, so it sits above the browse rail. */}
        <div className="flex gap-2 flex-wrap">
          {STATUS_FILTERS.map((f) => {
            const on = status === f.key;
            return (
              <button
                key={f.key}
                type="button"
                onClick={() => setFilters({ status: on ? '' : f.key })}
                aria-pressed={on}
                className={`inline-flex items-center gap-1.5 px-3 min-h-[36px] rounded-full text-xs font-semibold border transition ${
                  on
                    ? 'bg-emerald-600 text-white border-transparent'
                    : 'bg-white dark:bg-gray-800 text-gray-700 dark:text-gray-300 border-gray-200 dark:border-gray-700 hover:border-gray-300 dark:hover:border-gray-600'
                }`}
              >
                {f.key === 'verified' ? <BadgeCheck size={13} /> : <DoorOpen size={13} />}
                {f.label}
              </button>
            );
          })}
        </div>

        {/* Browse by category — the twelve groups, not the hundred-odd
            categories underneath them. */}
        <CategoryCarousel groups={groups} active={group} onPick={(g) => setFilters({ group: g })} />

        {filtering && (
          <div className="flex items-center gap-3 flex-wrap">
            <p className="text-xs text-gray-500 dark:text-gray-400">
              {matches.length} {matches.length === 1 ? 'match' : 'matches'}
            </p>
            <button
              type="button"
              onClick={() => setParams(new URLSearchParams(), { replace: true })}
              className="inline-flex items-center gap-1 text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline"
            >
              <X size={12} /> Clear filters
            </button>
          </div>
        )}
      </div>

      {/* Live 24-hour Business Updates. Hidden while searching or filtering, so
          results stay about the search; hidden when nothing is live. */}
      {!filtering && !loadError && (
        <HappeningRow
          title="Happening on NowOpen"
          blurb="Live updates from businesses, newest first. Each one is up for 24 hours."
          rankContext={happeningContext}
          perBusiness={2}
          anchorId="happening"
        />
      )}

      {/* A failed read is shown as a failed read, never as an empty result. */}
      {loadError ? (
        <LoadFailure what="businesses" onRetry={() => setReloadKey((k) => k + 1)} />
      ) : loading ? (
        <div className="flex items-center gap-2 text-sm text-gray-500 dark:text-gray-400 py-10">
          <Loader2 size={16} className="animate-spin" /> Finding businesses…
        </div>
      ) : rails.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-gray-300 dark:border-gray-700 p-10 text-center">
          <p className="text-sm text-gray-600 dark:text-gray-300">
            {filtering
              ? 'Nothing matches that yet. Try a different word, or clear the filters.'
              : 'Nothing to show yet.'}
          </p>
          {/* An empty result is the best moment to ask: they were looking for
              something specific and just learned it is not here. Every other
              Radar source is waiting on a licence; this one needs nobody's
              permission, because the person is choosing to tell us. */}
          <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
            <SuggestBusiness place={place} />
            <Link to="/businesses" className="text-sm font-semibold text-blue-600 dark:text-blue-400 hover:underline">
              Browse the full directory →
            </Link>
          </div>
        </div>
      ) : (
        <div className="space-y-10">
          {rails.map((rail) => {
            const Icon = rail.icon;
            const shown = expanded[rail.key] ?? RAIL_PAGE;
            const remaining = rail.items.length - shown;
            return (
              <section key={rail.key}>
                <div className="flex items-baseline justify-between gap-3 mb-3">
                  <div>
                    <h2 className="text-lg font-bold text-gray-900 dark:text-white flex items-center gap-2">
                      <Icon size={17} className="text-blue-600 dark:text-blue-400" /> {rail.title}
                    </h2>
                    <p className="text-xs text-gray-500 dark:text-gray-400">{rail.blurb}</p>
                  </div>
                </div>
                {/* The same rows as Create (CategoryBrowse) and the Promote
                    browser: 2, 3, 4, then 6 across (founder, 2026-12-12). */}
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
                  {rail.items.slice(0, shown).map((b) => (
                    <BusinessCard key={`${rail.key}-${b.id}`} business={b} now={now} />
                  ))}
                </div>

                {/* The count is on the button because a bare "See more" cannot
                    say whether it is worth pressing — and after the last press
                    the button leaves rather than sitting there doing nothing. */}
                {remaining > 0 && (
                  <div className="mt-3 flex justify-center">
                    <button
                      type="button"
                      onClick={() => setExpanded((prev) => ({
                        ...prev,
                        [rail.key]: shown + RAIL_PAGE * 2,
                      }))}
                      className="inline-flex items-center gap-1.5 px-4 min-h-[44px] rounded-lg border border-gray-300 dark:border-gray-600 text-sm font-semibold text-gray-700 dark:text-gray-200 hover:bg-gray-50 dark:hover:bg-gray-800 transition"
                    >
                      See {Math.min(remaining, RAIL_PAGE * 2)} more
                      <ChevronDown size={15} />
                    </button>
                  </div>
                )}
              </section>
            );
          })}

          {/* Same reasoning as the homepage: a handful of real listings across
              several rails still reads as a page with nothing on it, and the
              examples were only wired into /businesses. Below the rails, in
              their own labelled block, never inside one. */}
          <IndustryExamples label="businesses" />
        </div>
      )}
    </div>
  );
}
