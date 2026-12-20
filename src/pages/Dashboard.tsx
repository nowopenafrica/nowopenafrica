import { useState, useEffect, useMemo, useRef } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import toast from 'react-hot-toast';
import { supabase } from '../lib/supabase';
import { SERVER_ROW_CAP } from '../lib/fetchAllBusinesses';
import { useAuth } from '../contexts/AuthContext';
import { useCurrency } from '../contexts/CurrencyContext';
import { Business, Advert, MediaService } from '../types';
import { User, ShoppingBag, Award, Film, Plus, Shield, LayoutGrid, CalendarCheck, MessageSquare, Inbox, Crown, Check, ArrowUpRight, Sparkles, Activity, Megaphone, Wallet } from 'lucide-react';
import { getBusinessTier, getCreativeTier, nextBusinessTier } from '../data/pricingPlans';
import ProfileCompleteness from '../components/dashboard/ProfileCompleteness';
import BusinessInsights from '../components/dashboard/BusinessInsights';
import FoundingPanel from '../components/dashboard/FoundingPanel';
import BusinessStoryEditor from '../components/dashboard/BusinessStoryEditor';
import OffersManager from '../components/dashboard/OffersManager';
import UpdatesManager from '../components/dashboard/UpdatesManager';
import BusinessForm from '../components/dashboard/BusinessForm';
import BusinessList from '../components/dashboard/BusinessList';
import BusinessContentManager from '../components/dashboard/BusinessContentManager';
import GoLiveModal from '../components/live/GoLiveModal';
import TrustPanel from '../components/dashboard/TrustPanel';
import TeamManager from '../components/dashboard/TeamManager';
import PaymentsManager from '../components/dashboard/PaymentsManager';
import PayOrdersTab from '../components/pay/PayOrdersTab';
import NotificationsBell from '../components/dashboard/NotificationsBell';
import AdvertForm from '../components/dashboard/AdvertForm';
import AdvertList from '../components/dashboard/AdvertList';
import MediaForm from '../components/dashboard/MediaForm';
import MediaList from '../components/dashboard/MediaList';
import MediaOwnerTab, { type MemberBusiness } from '../components/dashboard/MediaOwnerTab';
import BusinessClockCard from '../components/dashboard/BusinessClockCard';
import WhatsAppUpdatesCard from '../components/dashboard/WhatsAppUpdatesCard';
import BusinessTimeline from '../components/BusinessTimeline';
import { loadClockConfig, getBusinessHealth } from '../lib/businessStatus';
import { useProfileCompleteness } from '../hooks/useProfileCompleteness';
import { applySeo } from '../lib/seo';
import { NOWOPEN_GRADIENT } from '../lib/brand';
import OnboardingChecklist from '../components/welcome/OnboardingChecklist';

type TabId = 'overview' | 'businesses' | 'orders' | 'adverts' | 'media' | 'inbox' | 'media-owner';

const TABS: { id: TabId; label: string; icon: typeof LayoutGrid }[] = [
  { id: 'overview', label: 'Overview', icon: LayoutGrid },
  { id: 'businesses', label: 'My Businesses', icon: ShoppingBag },
  { id: 'inbox', label: 'Bookings & Enquiries', icon: Inbox },
  // NowOpen Pay orders. Same visibility rule as Media owner (see visibleTabs).
  { id: 'orders', label: 'Orders & Payments', icon: Wallet },
  { id: 'adverts', label: 'My Adverts', icon: Award },
  { id: 'media', label: 'My Media Services', icon: Film },
  // Shown only to someone who owns or is a member of a business (see visibleTabs).
  { id: 'media-owner', label: 'Media owner', icon: Megaphone },
];

// Friendly labels for the booking module_key values (mirrors categoryFeatures).
const MODULE_LABELS: Record<string, string> = {
  rooms: 'Room booking', reservations: 'Table reservation', orders: 'Order',
  viewings: 'Property viewing', 'test-drive': 'Test drive', appointments: 'Appointment',
  classes: 'Class', sessions: 'Session', events: 'Event booking', trips: 'Trip / seat',
  admissions: 'Admission', consultations: 'Consultation', applications: 'Application',
  quotes: 'Quote request', requests: 'Service request', projects: 'Project enquiry',
  performances: 'Performance booking', repairs: 'Repair', service: 'Service booking',
  care: 'Childcare booking',
};
const moduleLabel = (key?: string | null): string =>
  !key ? 'Booking' : (MODULE_LABELS[key] ?? key.replace(/[-_]/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()));

interface PlanState {
  plan: string;
  creative_plan: string;
  plan_status: string;
  plan_billing_cycle: string | null;
  plan_renews_at: string | null;
}
const DEFAULT_PLAN_STATE: PlanState = {
  plan: 'starter', creative_plan: 'creative-starter', plan_status: 'active',
  plan_billing_cycle: null, plan_renews_at: null,
};

export default function Dashboard() {
  const { user } = useAuth();
  const { format } = useCurrency();
  const [businesses, setBusinesses] = useState<Business[]>([]);
  /*
   * Has the first fetch finished?
   *
   * The deep-link effect below decides "they have exactly one business, open
   * it" — and an empty array mid-fetch looks identical to having none. There
   * was no loading flag on this screen because nothing needed to tell those
   * two states apart before.
   */
  const [businessesLoaded, setBusinessesLoaded] = useState(false);
  /*
   * Businesses shared with this user as an active team member. Media owner
   * mode is open to any member (enable_media_owner checks is_business_member),
   * not only the person whose user_id is on the business, so the Media owner
   * tab needs both lists. Kept apart from `businesses` so every other panel
   * here still shows only what the user owns.
   */
  const [memberBusinesses, setMemberBusinesses] = useState<MemberBusiness[]>([]);
  // The memberships read failed: membership is unknown, not "none". The tab
  // stays and says so, rather than vanishing for a member with no business of
  // their own.
  const [membershipsFailed, setMembershipsFailed] = useState(false);
  // Which business's story is open for editing, if any.
  const [storyFor, setStoryFor] = useState<Business | null>(null);

  useEffect(() => {
    return applySeo({
      title: 'Dashboard — NowOpen Africa',
      description: 'Manage your NowOpen Africa business.',
      path: '/dashboard',
      robots: 'noindex, nofollow',
    });
  }, []);
  const [adverts, setAdverts] = useState<Advert[]>([]);
  const [mediaServices, setMediaServices] = useState<MediaService[]>([]);
  const [bookings, setBookings] = useState<any[]>([]);
  const [enquiries, setEnquiries] = useState<any[]>([]);
  const [userRole, setUserRole] = useState<string>('user');
  const [planState, setPlanState] = useState<PlanState>(DEFAULT_PLAN_STATE);
  /*
   * QA-1, 2026-12-07: role and plan start as 'user' and the free plan, and
   * the business list as []. Rendered before their reads answered, that told
   * a Business Pro admin "Free Launch plan" and "0 Businesses" for about a
   * second. Until both reads have answered once, the panel shows a skeleton.
   */
  const [roleLoaded, setRoleLoaded] = useState(false);
  /**
   * Tab state lives in the URL.
   *
   * Without it an owner could not bookmark "my bookings", a refresh dumped them
   * back on Overview mid-task, and browser Back left the dashboard altogether
   * instead of returning to the previous tab. `replace` so flicking between
   * tabs does not bury the page they arrived from.
   */
  const [searchParams, setSearchParams] = useSearchParams();
  const tabParam = searchParams.get('tab');
  // Owned first, then shared; one entry per business.
  const ownerBusinesses: MemberBusiness[] = useMemo(() => {
    const seen = new Set<string>();
    const all = [
      ...businesses.map((b) => ({ id: String(b.id), name: b.name })),
      ...memberBusinesses,
    ];
    return all.filter((b) => (seen.has(b.id) ? false : (seen.add(b.id), true)));
  }, [businesses, memberBusinesses]);
  const visibleTabs = TABS.filter((t) => (t.id !== 'media-owner' && t.id !== 'orders') || ownerBusinesses.length > 0 || membershipsFailed);
  // A ?tab=media-owner deep link is honoured while the business lists are
  // still loading; deciding "not a member" from an empty mid-fetch list would
  // drop them on Overview.
  const activeTab: TabId =
    visibleTabs.some(t => t.id === tabParam) || ((tabParam === 'media-owner' || tabParam === 'orders') && !businessesLoaded)
      ? (tabParam as TabId)
      : 'overview';
  const setActiveTab = (id: TabId) => {
    const next = new URLSearchParams(searchParams);
    if (id === 'overview') next.delete('tab');
    else next.set('tab', id);
    setSearchParams(next, { replace: true });
  };

  // Which entity's form is open, and which row it's editing (null = create)
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  // Business whose services/products/gallery are being managed
  const [contentBusiness, setContentBusiness] = useState<Business | null>(null);
  // Business whose NowOpen Live modal (go live / schedule / history) is open
  const [goLiveBusiness, setGoLiveBusiness] = useState<Business | null>(null);
  // Business whose Trust & Verification panel is open
  const [trustBusiness, setTrustBusiness] = useState<Business | null>(null);
  // Business whose Team (members) manager is open
  const [teamBusiness, setTeamBusiness] = useState<Business | null>(null);
  // Business whose NowOpen Pay settings are open
  const [paymentsBusiness, setPaymentsBusiness] = useState<Business | null>(null);
  const [offersBusiness, setOffersBusiness] = useState<Business | null>(null);
  const [updatesBusiness, setUpdatesBusiness] = useState<Business | null>(null);
  // Bumping this remounts the list components so they refetch after a save
  const [refreshKey, setRefreshKey] = useState(0);

  // Which business the Business Clock (and the timeline / health panels beside
  // it) is showing. Defaults to the first; owners with more than one switch
  // between them from the clock's header. Falls back if the selected business
  // is deleted or the list reloads without it.
  const [clockBusinessId, setClockBusinessId] = useState<string | null>(null);

  /*
   * ── OPENING SOMETHING DIRECTLY ─────────────────────────────────────────
   *
   * `?open=content|offers|live|team|trust|payments|form` opens that panel on arrival,
   * and `?panel=services|gallery|locations|…` picks the tab inside the content
   * manager.
   *
   * NowOpen Create needs this. Without it every owner action it offers could
   * do no better than drop somebody on the business LIST — "Add a Service"
   * would mean: find your business, press Content, find the Services tab. Four
   * steps after they already said what they wanted.
   *
   * `business=<id>` names which business. When it is absent and the person has
   * exactly one, that one is used — the overwhelmingly common case, and
   * guessing between several would open the wrong profile, so with several it
   * deliberately does nothing and leaves them on the list to choose.
   */
  const openRequest = searchParams.get('open');
  const openPanel = searchParams.get('panel');
  const openBusinessId = searchParams.get('business');
  // Honour the request ONCE. Without this, closing the panel would re-open it
  // on the next render because the parameter is still in the URL.
  const openHandled = useRef(false);

  useEffect(() => {
    if (!openRequest || openHandled.current) return;
    // Wait for the list; acting on an empty array would decide "no business"
    // while the query is still running.
    if (!businessesLoaded) return;

    const target = openBusinessId
      ? businesses.find((b) => String(b.id) === openBusinessId)
      : businesses.length === 1 ? businesses[0] : null;

    // Named a business that is not theirs, or has several and named none.
    // Leaving them on the list to pick is the honest outcome.
    if (!target) { openHandled.current = true; return; }

    openHandled.current = true;
    switch (openRequest) {
      case 'content': setContentBusiness(target); break;
      case 'offers': setOffersBusiness(target); break;
      case 'updates': setUpdatesBusiness(target); break;
      case 'live': setGoLiveBusiness(target); break;
      case 'team': setTeamBusiness(target); break;
      case 'payments': setPaymentsBusiness(target); break;
      case 'trust': setTrustBusiness(target); break;
      case 'form': setEditingId(String(target.id)); setShowForm(true); break;
      // An unknown value is a stale or hand-written link; the business list is
      // a reasonable place to land and says nothing untrue.
      default: break;
    }
  }, [openRequest, openBusinessId, businesses, businessesLoaded]);

  const primaryBusiness =
    businesses.find((b) => String(b.id) === clockBusinessId) ?? businesses[0];
  const primaryCompleteness = useProfileCompleteness(primaryBusiness);
  const metaName = String((user?.user_metadata as Record<string, unknown> | undefined)?.full_name
    ?? (user?.user_metadata as Record<string, unknown> | undefined)?.name ?? '').trim();
  const firstName = metaName && !metaName.includes('@') ? metaName.split(/\s+/)[0] : '';
  const primaryHealth = useMemo(
    () => (primaryBusiness
      ? getBusinessHealth(primaryBusiness, loadClockConfig(primaryBusiness), primaryCompleteness?.percent)
      : null),
    [primaryBusiness, primaryCompleteness]
  );

  useEffect(() => {
    if (user) {
      fetchUserData();
      checkUserRole();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user, refreshKey]);

  const fetchUserData = async () => {
    if (!user) return;
    try {
      const [businessData, advertData, mediaData] = await Promise.all([
        supabase.from('businesses').select('*').eq('user_id', user.id).order('created_at', { ascending: false }).limit(SERVER_ROW_CAP),
        supabase.from('advertisements').select('*').eq('user_id', user.id).order('created_at', { ascending: false }),
        supabase.from('media_services').select('*').eq('user_id', user.id).order('created_at', { ascending: false }),
      ]);

      const myBusinesses = businessData.data || [];
      setBusinesses(myBusinesses);

      // Fails soft: without memberships the tab still works for owned
      // businesses, and the Media owner tab says the check failed.
      const { data: memberships, error: membershipsError } = await supabase
        .from('business_members')
        .select('business_id, businesses(id, name)')
        .eq('user_id', user.id)
        .eq('status', 'active');
      // A many-to-one embed arrives as an object; the generated type says
      // array. Accept either rather than trust one.
      type Embedded = { id: string; name: string };
      setMembershipsFailed(!!membershipsError);
      setMemberBusinesses(
        ((memberships ?? []) as unknown as { businesses: Embedded | Embedded[] | null }[])
          .map((m) => (Array.isArray(m.businesses) ? m.businesses[0] : m.businesses))
          .filter((b): b is Embedded => !!b)
          .map((b) => ({ id: String(b.id), name: b.name })),
      );
      setAdverts(advertData.data || []);
      setMediaServices(mediaData.data || []);

      // Incoming bookings + enquiries across the owner's businesses.
      const ids = myBusinesses.map((b) => b.id);
      if (ids.length > 0) {
        const [bookingData, enquiryData] = await Promise.all([
          supabase.from('business_bookings').select('*').in('business_id', ids).order('created_at', { ascending: false }),
          supabase.from('business_enquiries').select('*').in('business_id', ids).order('created_at', { ascending: false }),
        ]);
        setBookings(bookingData.data || []);
        setEnquiries(enquiryData.data || []);
      } else {
        setBookings([]);
        setEnquiries([]);
      }
    } catch (err) {
      console.error('Error fetching user data:', err);
    } finally {
      // In `finally` so a failed fetch still unblocks the deep-link effect.
      // Left unset it would wait forever, and a Create tile would look as if
      // nothing happened rather than landing somewhere honest.
      setBusinessesLoaded(true);
    }
  };

  const updateBookingStatus = async (id: string, status: string) => {
    const { error } = await supabase.from('business_bookings').update({ status }).eq('id', id);
    if (error) { toast.error('Could not update booking'); return; }
    setBookings((prev) => prev.map((b) => (b.id === id ? { ...b, status } : b)));
    toast.success(`Booking ${status}`);
  };

  const checkUserRole = async () => {
    if (!user) return;
    try {
      await readRoleAndPlan();
    } catch (err) {
      console.error('Error reading role/plan:', err);
    } finally {
      // Also on failure: the panel then shows the free-plan fallback, as it
      // always has, rather than a skeleton that never ends.
      setRoleLoaded(true);
    }
  };

  const readRoleAndPlan = async () => {
    if (!user) return;
    // Try to read role + plan together. If the subscriptions migration hasn't
    // been applied yet (plan columns missing), fall back to role-only so the
    // dashboard still loads — the account just shows the free plan.
    const withPlan = await supabase
      .from('users')
      .select('role, plan, creative_plan, plan_status, plan_billing_cycle, plan_renews_at')
      .eq('id', user.id)
      .maybeSingle();

    if (!withPlan.error && withPlan.data) {
      const row = withPlan.data as any;
      setUserRole(row.role || 'user');
      setPlanState({
        plan: row.plan || 'starter',
        creative_plan: row.creative_plan || 'creative-starter',
        plan_status: row.plan_status || 'active',
        plan_billing_cycle: row.plan_billing_cycle ?? null,
        plan_renews_at: row.plan_renews_at ?? null,
      });
      return;
    }

    const roleOnly = await supabase.from('users').select('role').eq('id', user.id).maybeSingle();
    setUserRole((roleOnly.data as any)?.role || 'user');
    setPlanState(DEFAULT_PLAN_STATE);
  };

  const openTab = (tab: TabId) => {
    setActiveTab(tab);
    setShowForm(false);
    setEditingId(null);
  };

  const openCreateForm = (tab: TabId) => {
    setActiveTab(tab);
    setEditingId(null);
    setShowForm(true);
  };

  const handleEdit = (id: string) => {
    setEditingId(id);
    setShowForm(true);
  };

  const handleFormSuccess = () => {
    setShowForm(false);
    setEditingId(null);
    setRefreshKey(k => k + 1);
    toast.success('Saved successfully');
  };

  const handleFormCancel = () => {
    setShowForm(false);
    setEditingId(null);
  };

  if (!user) {
    return (
      <div className="min-h-screen bg-gray-50 dark:bg-gray-900 flex items-center justify-center">
        <p className="text-gray-600 dark:text-gray-400">Loading...</p>
      </div>
    );
  }

  // Full class strings (not template-built) so Tailwind's compiler sees them
  const statCards = [
    { tab: 'businesses' as TabId, label: 'Businesses', count: businesses.length, icon: ShoppingBag, iconBg: 'bg-blue-100 dark:bg-blue-900/30', iconText: 'text-blue-600 dark:text-blue-400', btn: 'bg-blue-600 hover:bg-blue-700', cta: 'Add Business' },
    { tab: 'adverts' as TabId, label: 'Adverts', count: adverts.length, icon: Award, iconBg: 'bg-purple-100 dark:bg-purple-900/30', iconText: 'text-purple-600 dark:text-purple-400', btn: 'bg-purple-600 hover:bg-purple-700', cta: 'Create Advert' },
    { tab: 'media' as TabId, label: 'Media Services', count: mediaServices.length, icon: Film, iconBg: 'bg-pink-100 dark:bg-pink-900/30', iconText: 'text-pink-600 dark:text-pink-400', btn: 'bg-pink-600 hover:bg-pink-700', cta: 'Add Service' },
  ];

  // First load only: a refetch after a save keeps the panel on screen.
  const ready = businessesLoaded && roleLoaded;

  const pendingBookings = bookings.filter((b) => (b.status || 'pending') === 'pending').length;
  const businessNameById: Record<string, string> = Object.fromEntries(businesses.map((b) => [String(b.id), b.name]));

  // Current subscription for this account (creative accounts see their creative
  // tier; everyone else sees the business tier). Every account has at least the
  // free Free Launch plan, provisioned at signup — and new business registrations
  // start on a 3-month all-access trial.
  const isCreativeAcct = userRole === 'media_service';
  const nowMs = Date.now();
  const renewMs = planState.plan_renews_at ? new Date(planState.plan_renews_at).getTime() : 0;
  const onTrial = planState.plan_status === 'trialing' && renewMs > nowMs;
  const trialExpired = planState.plan_status === 'trialing' && renewMs > 0 && renewMs <= nowMs;
  const trialDaysLeft = onTrial ? Math.max(1, Math.ceil((renewMs - nowMs) / 86_400_000)) : 0;

  const storedTierId = isCreativeAcct ? planState.creative_plan : planState.plan;
  // Once the trial lapses the account effectively reverts to the free tier.
  const currentTierId = trialExpired ? (isCreativeAcct ? 'creative-starter' : 'starter') : storedTierId;
  const tierObj: any = isCreativeAcct ? getCreativeTier(currentTierId) : getBusinessTier(currentTierId);
  const isFreePlan = !onTrial && currentTierId === (isCreativeAcct ? 'creative-starter' : 'starter');
  const upgradeTier = isCreativeAcct ? null : nextBusinessTier(currentTierId);
  const annualCycle = planState.plan_billing_cycle === 'annual';
  const planRenews = planState.plan_renews_at ? new Date(planState.plan_renews_at).toLocaleDateString() : null;
  const planPriceLabel = onTrial
    ? `Free trial — ${trialDaysLeft} day${trialDaysLeft !== 1 ? 's' : ''} left`
    : tierObj?.custom
      ? 'Custom pricing'
      : isFreePlan
        ? 'Free forever'
        : !isCreativeAcct && annualCycle
          ? `${format(tierObj?.annualUsd ?? 0)}/year`
          : `${format(tierObj?.monthlyUsd ?? 0)}/month`;
  const planMetaSuffix = onTrial && planRenews ? ` · ends ${planRenews}`
    : !isFreePlan && !onTrial && planRenews ? ` · renews ${planRenews}` : '';

  return (
    <div className="min-h-screen bg-gray-50 dark:bg-gray-900">
      <div className="site-container py-12">
        {/* Header */}
        <div className="mb-8 flex items-center justify-between flex-wrap gap-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 bg-blue-100 dark:bg-blue-900/30 rounded-full flex items-center justify-center">
              <User size={20} className="text-blue-600 dark:text-blue-400" />
            </div>
            {/* Premium refinement 10.9, 2026-12-07: the greeting was the
                email address ("Welcome back, name@gmail.com"). A person's own
                name when sign-in gave us one, the business underneath, and
                the email as a quiet "signed in as" line. */}
            <div>
              <h1 className="text-2xl font-bold text-gray-900 dark:text-white">
                {firstName ? `Welcome back, ${firstName}` : 'Welcome back'}
              </h1>
              {primaryBusiness?.name && (
                <p className="text-gray-700 dark:text-gray-300 font-medium">{primaryBusiness.name}</p>
              )}
              <p className="text-xs text-gray-500 dark:text-gray-400">
                Signed in as {user.email}
                {userRole === 'admin' ? ' · Administrator' : userRole === 'media_service' ? ' · Media service' : ''}
              </p>
            </div>
          </div>
          {/* Wraps. Five actions in a nowrap row ran 32px past a 375px screen,
              and because an ancestor clips the overflow rather than scrolling
              it, Sign Out was simply unreachable on a phone. */}
          <div className="flex flex-wrap items-center gap-2 sm:gap-3">
            <NotificationsBell userId={user.id} />
            <Link
              to="/studio"
              className="inline-flex items-center gap-1.5 px-4 min-h-[44px] bg-purple-600 text-white rounded-lg hover:bg-purple-700 transition text-sm font-medium"
            >
              <Sparkles size={14} /> Studio
            </Link>
            <Link
              to="/profile"
              className="inline-flex items-center justify-center px-4 min-h-[44px] bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 text-gray-700 dark:text-gray-300 rounded-lg hover:bg-gray-50 dark:hover:bg-gray-700 transition text-sm font-medium"
            >
              Edit Profile
            </Link>
            <Link
              to="/security"
              className="inline-flex items-center gap-1.5 px-4 min-h-[44px] bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 text-gray-700 dark:text-gray-300 rounded-lg hover:bg-gray-50 dark:hover:bg-gray-700 transition text-sm font-medium"
            >
              <Shield size={14} /> Security
            </Link>
            {/* No Sign Out here (10.9): the site header already has one, on
                every page. A second, full-width red button was the loudest
                thing on a phone's first screen. */}
          </div>
        </div>

        {/* The few steps that matter for this person, ticked from data. */}
        <OnboardingChecklist userId={user.id} refreshKey={refreshKey} />

        {/* Admin banner */}
        {userRole === 'admin' && (
          <div className="rounded-xl p-4 sm:p-6 mb-6 sm:mb-8 text-white" style={{ background: NOWOPEN_GRADIENT }}>
            <div className="flex items-center justify-between flex-wrap gap-4">
              <div>
                <h2 className="text-xl font-bold mb-1 flex items-center gap-2">
                  <Shield size={20} />
                  Admin Dashboard
                </h2>
                <p className="hidden sm:block text-sm opacity-90">
                  Manage all users, businesses, adverts, and media services across the platform.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <Link
                  to="/admin-creator"
                  className="inline-flex items-center justify-center px-6 min-h-[44px] bg-white text-purple-600 font-medium rounded-lg hover:bg-gray-100 transition"
                >
                  Admin Creator
                </Link>
                <Link
                  to="/admin"
                  className="inline-flex items-center justify-center px-6 min-h-[44px] bg-white/20 text-white font-medium rounded-lg hover:bg-white/30 transition"
                >
                  Open Admin Panel
                </Link>
              </div>
            </div>
          </div>
        )}

        {/* Tabs */}
        <div className="bg-white dark:bg-gray-800 rounded-xl shadow-lg mb-8">
          <div className="relative">
          {/* A fade on the right edge on phones: six tabs are 738px in a
              348px strip, and nothing said there were more (10.9). */}
          <div aria-hidden="true" className="pointer-events-none absolute inset-y-0 right-0 z-10 w-10 rounded-tr-xl bg-gradient-to-l from-white dark:from-gray-800 sm:hidden" />
          <div className="border-b border-gray-200 dark:border-gray-700 overflow-x-auto">
            {/* A real tablist. These were plain buttons inside a <nav>, so a
                screen reader announced five unrelated links with no group, no
                selected state and no arrow-key movement between them. */}
            <div role="tablist" aria-label="Dashboard sections" className="flex px-4">
              {visibleTabs.map((tab, i) => (
                <button
                  key={tab.id}
                  id={`dash-tab-${tab.id}`}
                  role="tab"
                  type="button"
                  aria-selected={activeTab === tab.id}
                  aria-controls="dash-tabpanel"
                  tabIndex={activeTab === tab.id ? 0 : -1}
                  onKeyDown={(e) => {
                    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
                    e.preventDefault();
                    const next = visibleTabs[(i + (e.key === 'ArrowRight' ? 1 : visibleTabs.length - 1)) % visibleTabs.length];
                    openTab(next.id);
                    document.getElementById(`dash-tab-${next.id}`)?.focus();
                  }}
                  onClick={() => openTab(tab.id)}
                  className={`flex items-center gap-2 min-h-[44px] px-4 text-sm font-medium whitespace-nowrap border-b-2 transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${
                    activeTab === tab.id
                      ? 'text-blue-600 dark:text-blue-400 border-blue-600'
                      : 'text-gray-600 dark:text-gray-400 border-transparent hover:text-gray-900 dark:hover:text-white'
                  }`}
                >
                  <tab.icon size={16} />
                  {tab.label}
                </button>
              ))}
            </div>
          </div>
          </div>

          <div id="dash-tabpanel" role="tabpanel" aria-labelledby={`dash-tab-${activeTab}`} aria-busy={!ready} className="p-6">
            {!ready && (
              <div role="status" className="space-y-4">
                <span className="sr-only">Loading your dashboard…</span>
                <div aria-hidden="true" className="h-6 w-48 rounded bg-gray-200 dark:bg-gray-700 motion-safe:animate-pulse" />
                <div aria-hidden="true" className="h-24 rounded-xl bg-gray-100 dark:bg-gray-700/60 motion-safe:animate-pulse" />
                <div aria-hidden="true" className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div className="h-20 rounded-xl bg-gray-100 dark:bg-gray-700/60 motion-safe:animate-pulse" />
                  <div className="h-20 rounded-xl bg-gray-100 dark:bg-gray-700/60 motion-safe:animate-pulse" />
                  <div className="h-20 rounded-xl bg-gray-100 dark:bg-gray-700/60 motion-safe:animate-pulse" />
                </div>
              </div>
            )}
            {/* Mounted while hidden so the panels' own reads start at once. */}
            <div hidden={!ready}>
            {/* Overview */}
            {activeTab === 'overview' && (
              <div className="space-y-6">
              {/* Page completeness, above the plan card: what an owner can act
                  on today, before what they might pay for. Shown per business,
                  capped at three so a long tail does not read as a wall. */}
              {businesses.slice(0, 3).map((b) => (
                <div key={String(b.id)} className="space-y-4">
                  {/* Results before homework.
                      The dashboard could tell an owner their profile was 86%
                      complete and nothing about whether it worked — no
                      component anywhere read business_viewed or
                      business_contact_clicked for the owner, though the
                      analytics_owner_read RLS policy had always allowed it.
                      A business pays for customers, not for tools, so the
                      answer to "is this helping me?" goes first. */}
                  <BusinessInsights businessId={String(b.id)} />
                  <div className="grid gap-4 lg:grid-cols-2 items-start">
                  <ProfileCompleteness business={b} onEdit={() => setStoryFor(b)} />
                  {/* Beside completeness on purpose: the founding checklist is
                      the same work with a deadline attached, and the two read
                      as one task rather than two competing nags. */}
                  <FoundingPanel business={b as unknown as Record<string, unknown>} />
                  </div>
                </div>
              ))}

              {/* Your plan / subscription */}
              <div className="rounded-xl border border-gray-100 dark:border-gray-800 bg-gradient-to-br from-gray-50 to-white dark:from-gray-900 dark:to-gray-800 p-5">
                <div className="flex items-start justify-between gap-4 flex-wrap">
                  <div className="flex items-center gap-4">
                    <div className="w-12 h-12 rounded-lg bg-purple-100 dark:bg-purple-900/30 flex items-center justify-center">
                      <Crown size={24} className="text-purple-600 dark:text-purple-400" />
                    </div>
                    <div>
                      <div className="flex items-center gap-2 flex-wrap">
                        <p className="font-bold text-gray-900 dark:text-white">
                          {tierObj?.name ?? 'Free Launch'} plan{onTrial ? ' — all access' : ''}
                        </p>
                        <span className={`text-[11px] font-semibold px-2 py-0.5 rounded-full ${
                          onTrial ? 'bg-amber-100 dark:bg-amber-900/40 text-amber-700 dark:text-amber-400'
                          : isFreePlan ? 'bg-gray-200 dark:bg-gray-700 text-gray-700 dark:text-gray-300'
                          : 'bg-green-100 dark:bg-green-900/40 text-green-700 dark:text-green-400'}`}>
                          {onTrial ? 'Free trial' : isFreePlan ? 'Free' : planState.plan_status === 'active' ? 'Active' : planState.plan_status}
                        </span>
                      </div>
                      <p className="text-sm text-gray-600 dark:text-gray-400">
                        {planPriceLabel}{planMetaSuffix}
                      </p>
                    </div>
                  </div>
                  <Link
                    to="/pricing"
                    className="inline-flex items-center gap-1.5 px-4 min-h-[44px] rounded-lg text-sm font-medium bg-purple-600 text-white hover:bg-purple-700 transition"
                  >
                    {onTrial ? 'Choose a plan' : isFreePlan ? (upgradeTier ? `Upgrade to ${upgradeTier.name}` : 'View plans') : 'Manage plan'}
                    <ArrowUpRight size={15} />
                  </Link>
                </div>
                {tierObj?.features?.length ? (
                  <ul className="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-1.5">
                    {tierObj.features.slice(0, 6).map((f: string) => (
                      <li key={f} className="flex items-start gap-2 text-xs text-gray-700 dark:text-gray-300">
                        <Check size={14} className="text-green-500 mt-0.5 flex-shrink-0" /> {f}
                      </li>
                    ))}
                  </ul>
                ) : null}
              </div>
              {/* Live Business Clock — the owner's master open/closed switch */}
              {primaryBusiness && primaryHealth && (
                <div className="space-y-6">
                  <BusinessClockCard
                    business={primaryBusiness}
                    businesses={businesses}
                    onSelectBusiness={setClockBusinessId}
                    profilePercent={primaryCompleteness?.percent}
                  />
                  {/* The owner's own WhatsApp opt-in (owner-checked in the database). */}
                  {(primaryBusiness as { claim_status?: string }).claim_status === 'claimed' && (
                    <WhatsAppUpdatesCard businessId={String(primaryBusiness.id)} location={primaryBusiness.location} />
                  )}
                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                    <div className="rounded-xl border border-gray-100 dark:border-gray-800 bg-white dark:bg-gray-800 p-5">
                      <BusinessTimeline business={primaryBusiness} config={loadClockConfig(primaryBusiness)} />
                    </div>
                    <div className="rounded-xl border border-gray-100 dark:border-gray-800 bg-white dark:bg-gray-800 p-5">
                      <div className="flex items-center gap-2 mb-3">
                        <Activity size={16} className="text-purple-600 dark:text-purple-400" />
                        <h3 className="font-bold text-gray-900 dark:text-white text-sm">Business Health</h3>
                        <span className="ml-auto text-sm font-bold text-gray-900 dark:text-white">
                          {primaryHealth.score === null ? '—' : `${primaryHealth.score}%`}
                        </span>
                      </div>
                      <div className="space-y-2.5">
                        {/* Measured rows get a bar. Five of these eight used to
                            be seeded random numbers, and because the seed was
                            the business id they never moved — so they read as a
                            real measurement stuck at 68%. The unmeasured ones
                            are now one line at the bottom rather than five
                            identical "Not tracked yet" rows, which is honest but
                            reads as a broken panel. */}
                        {primaryHealth.parts.filter((p) => p.score !== null).map((p) => (
                          <div key={p.label}>
                            <div className="flex items-center justify-between text-xs mb-1">
                              <span className="text-gray-600 dark:text-gray-400">{p.label}</span>
                              <span className="font-semibold text-gray-900 dark:text-white tabular-nums">{p.score}%</span>
                            </div>
                            <div className="h-1.5 rounded-full bg-gray-200 dark:bg-gray-700 overflow-hidden">
                              <div
                                className={`h-full rounded-full ${(p.score as number) >= 70 ? 'bg-green-500' : (p.score as number) >= 50 ? 'bg-amber-500' : 'bg-red-500'}`}
                                style={{ width: `${p.score}%` }}
                              />
                            </div>
                          </div>
                        ))}

                        {/* The one score we can measure, turned into the work it
                            implies. "78%" tells an owner they have something to
                            do without telling them what. */}
                        {(() => {
                          const gaps = (primaryCompleteness?.missing ?? []).map((f) => f.hint || f.label);
                          if (gaps.length === 0) return null;
                          return (
                            <div className="rounded-lg bg-blue-50 dark:bg-blue-900/20 border border-blue-100 dark:border-blue-900/40 p-3">
                              <p className="text-xs font-semibold text-blue-900 dark:text-blue-200">
                                To finish your profile, add {gaps.length === 1 ? 'one thing' : `${gaps.length} things`}:
                              </p>
                              <ul className="mt-1.5 space-y-1">
                                {gaps.slice(0, 4).map((g) => (
                                  <li key={g} className="text-[11px] text-blue-800 dark:text-blue-300">• {g}</li>
                                ))}
                              </ul>
                              <button
                                type="button"
                                onClick={() => { setEditingId(primaryBusiness.id); openTab('businesses'); }}
                                className="mt-2 inline-flex items-center min-h-[44px] px-3 rounded-lg bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700 transition"
                              >
                                Edit profile
                              </button>
                            </div>
                          );
                        })()}

                        {(() => {
                          const pending = primaryHealth.parts.filter((p) => p.score === null).map((p) => p.label);
                          if (pending.length === 0) return null;
                          return (
                            <p className="text-[11px] text-gray-400 dark:text-gray-500 pt-1 border-t border-gray-100 dark:border-gray-700">
                              Not tracked yet: {pending.join(', ')}. These start once there is activity to measure.
                            </p>
                          );
                        })()}
                      </div>
                    </div>
                  </div>
                </div>
              )}
              {/* Incoming bookings + enquiries summary */}
              <button
                onClick={() => openTab('inbox')}
                className="w-full flex items-center justify-between gap-4 rounded-xl border border-gray-100 dark:border-gray-800 bg-gray-50 dark:bg-gray-900 p-5 text-left hover:border-blue-300 dark:hover:border-blue-700 transition"
              >
                <div className="flex items-center gap-4">
                  <div className="w-12 h-12 rounded-lg bg-blue-100 dark:bg-blue-900/30 flex items-center justify-center">
                    <Inbox size={24} className="text-blue-600 dark:text-blue-400" />
                  </div>
                  <div>
                    <p className="font-bold text-gray-900 dark:text-white">Bookings &amp; enquiries</p>
                    <p className="text-sm text-gray-600 dark:text-gray-400">
                      {bookings.length} booking{bookings.length !== 1 ? 's' : ''} · {enquiries.length} enquir{enquiries.length !== 1 ? 'ies' : 'y'}
                      {pendingBookings > 0 && <span className="text-amber-600 dark:text-amber-400 font-medium"> · {pendingBookings} pending</span>}
                    </p>
                  </div>
                </div>
                <span className="text-sm font-semibold text-blue-600 dark:text-blue-400">View →</span>
              </button>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                {statCards.map(card => (
                  <div key={card.tab} className="bg-gray-50 dark:bg-gray-900 rounded-xl p-6 text-center border border-gray-100 dark:border-gray-800">
                    <div className={`w-12 h-12 ${card.iconBg} rounded-lg flex items-center justify-center mx-auto mb-4`}>
                      <card.icon size={24} className={card.iconText} />
                    </div>
                    <h3 className="text-2xl font-bold text-gray-900 dark:text-white mb-2">{card.count}</h3>
                    <p className="text-gray-600 dark:text-gray-400 mb-4">{card.label}</p>
                    <div className="flex justify-center gap-2">
                      <button
                        onClick={() => openTab(card.tab)}
                        className="inline-flex items-center justify-center px-4 min-h-[44px] bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700 rounded-lg text-sm font-medium"
                      >
                        Manage
                      </button>
                      <button
                        onClick={() => openCreateForm(card.tab)}
                        className={`inline-flex items-center gap-1 px-4 min-h-[44px] text-white rounded-lg text-sm font-medium ${card.btn}`}
                      >
                        <Plus size={14} />
                        {card.cta}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
              </div>
            )}

            {/* Bookings & Enquiries (incoming) */}
            {activeTab === 'inbox' && (
              <div className="space-y-8">
                {/* Bookings */}
                <div>
                  <div className="flex items-center gap-2 mb-4">
                    <CalendarCheck size={18} className="text-blue-600 dark:text-blue-400" />
                    <h2 className="text-lg font-bold text-gray-900 dark:text-white">Bookings received</h2>
                    <span className="text-sm text-gray-500 dark:text-gray-400">{bookings.length}</span>
                  </div>
                  {bookings.length === 0 ? (
                    <div className="rounded-xl border border-dashed border-gray-200 dark:border-gray-700 p-8 text-center text-sm text-gray-500 dark:text-gray-400">
                      No bookings yet. When customers book from your business profiles, they'll appear here.
                    </div>
                  ) : (
                    <div className="space-y-3">
                      {bookings.map((b) => (
                        <div key={b.id} className="rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 p-4">
                          <div className="flex items-start justify-between gap-3 flex-wrap">
                            <div className="min-w-0">
                              <div className="flex items-center gap-2 flex-wrap">
                                <span className="inline-block px-2 py-0.5 rounded-full bg-blue-50 dark:bg-blue-900/30 text-blue-700 dark:text-blue-400 text-[11px] font-semibold">{moduleLabel(b.module_key)}</span>
                                <span className="text-sm font-medium text-gray-900 dark:text-white">{businessNameById[String(b.business_id)] || 'Business'}</span>
                              </div>
                              <p className="mt-1 text-sm text-gray-700 dark:text-gray-300">
                                {Array.isArray(b.items) && b.items.length > 0
                                  ? b.items.map((it: any) => `${it.quantity ?? 1}× ${it.name}`).join(', ')
                                  : (b.item_name || '—')}
                              </p>
                              <p className="mt-0.5 text-xs text-gray-500 dark:text-gray-400">
                                {b.customer_name}{b.customer_phone ? ` · ${b.customer_phone}` : ''}{b.customer_email ? ` · ${b.customer_email}` : ''}
                              </p>
                              {(b.requested_date || b.requested_time || b.quantity) && (
                                <p className="mt-0.5 text-xs text-gray-500 dark:text-gray-400">
                                  {b.requested_date ? new Date(b.requested_date).toLocaleDateString() : ''}
                                  {b.requested_time ? ` · ${b.requested_time}` : ''}
                                  {b.quantity ? ` · qty ${b.quantity}` : ''}
                                </p>
                              )}
                            </div>
                            <select
                              value={b.status || 'pending'}
                              onChange={(e) => updateBookingStatus(b.id, e.target.value)}
                              className="px-2.5 min-h-[44px] border border-gray-300 dark:border-gray-600 rounded-lg text-xs bg-white dark:bg-gray-800 dark:text-white flex-shrink-0"
                            >
                              <option value="pending">Pending</option>
                              <option value="confirmed">Confirmed</option>
                              <option value="declined">Declined</option>
                              <option value="cancelled">Cancelled</option>
                            </select>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Enquiries */}
                <div>
                  <div className="flex items-center gap-2 mb-4">
                    <MessageSquare size={18} className="text-purple-600 dark:text-purple-400" />
                    <h2 className="text-lg font-bold text-gray-900 dark:text-white">Enquiries</h2>
                    <span className="text-sm text-gray-500 dark:text-gray-400">{enquiries.length}</span>
                  </div>
                  {enquiries.length === 0 ? (
                    <div className="rounded-xl border border-dashed border-gray-200 dark:border-gray-700 p-8 text-center text-sm text-gray-500 dark:text-gray-400">
                      No enquiries yet.
                    </div>
                  ) : (
                    <div className="space-y-3">
                      {enquiries.map((e) => (
                        <div key={e.id} className="rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 p-4">
                          <div className="flex items-center justify-between gap-3 flex-wrap">
                            <span className="text-sm font-medium text-gray-900 dark:text-white">{businessNameById[String(e.business_id)] || 'Business'}</span>
                            {e.context ? <span className="text-[11px] px-2 py-0.5 rounded-full bg-gray-100 dark:bg-gray-700 text-gray-600 dark:text-gray-300">{e.context}</span> : null}
                          </div>
                          <p className="mt-1 text-sm text-gray-700 dark:text-gray-300">{e.message}</p>
                          <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">
                            {e.name}{e.phone ? ` · ${e.phone}` : ''}{e.email ? ` · ${e.email}` : ''}
                          </p>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* Businesses */}
            {activeTab === 'businesses' && (
              <div className="space-y-6">
                <div className="flex items-center justify-between">
                  <h2 className="text-xl font-bold text-gray-900 dark:text-white">Your Businesses</h2>
                  {!showForm && (
                    <button
                      onClick={() => openCreateForm('businesses')}
                      className="inline-flex items-center gap-1 px-4 min-h-[44px] bg-blue-600 text-white hover:bg-blue-700 rounded-lg text-sm font-medium"
                    >
                      <Plus size={14} />
                      Add Business
                    </button>
                  )}
                </div>
                {showForm && (
                  <BusinessForm editingId={editingId} onSuccess={handleFormSuccess} onCancel={handleFormCancel} />
                )}
                {contentBusiness && (
                  <BusinessContentManager
                    businessId={String(contentBusiness.id)}
                    businessName={contentBusiness.name}
                    category={contentBusiness.category}
                    enabledModules={(contentBusiness as any).enabled_modules ?? null}
                    location={contentBusiness.location}
                    phone={contentBusiness.phone}
                    openingHours={contentBusiness.opening_hours ?? contentBusiness.hours}
                    timezone={contentBusiness.timezone}
                    initialTab={openPanel ?? undefined}
                    onClose={() => setContentBusiness(null)}
                  />
                )}
                <BusinessList
                  key={`biz-${refreshKey}`}
                  onEdit={handleEdit}
                  onManageContent={(business) => { setContentBusiness(business); setShowForm(false); }}
                  onGoLive={(business) => setGoLiveBusiness(business)}
                  onManageTrust={(business) => setTrustBusiness(business)}
                  onManageTeam={(business) => setTeamBusiness(business)}
                  onManageOffers={(business) => setOffersBusiness(business)}
                  onManageUpdates={(business) => setUpdatesBusiness(business)}
                  onManagePayments={(business) => setPaymentsBusiness(business)}
                />
                {goLiveBusiness && (
                  <GoLiveModal
                    business={{
                      id: String(goLiveBusiness.id),
                      name: goLiveBusiness.name,
                      category: goLiveBusiness.category,
                      image_url: goLiveBusiness.image_url,
                      logo_url: goLiveBusiness.logo_url,
                    }}
                    onClose={() => setGoLiveBusiness(null)}
                  />
                )}
                {trustBusiness && (
                  <TrustPanel
                    businessId={String(trustBusiness.id)}
                    businessName={trustBusiness.name}
                    onClose={() => setTrustBusiness(null)}
                    onSaved={() => setRefreshKey((k) => k + 1)}
                  />
                )}
                {teamBusiness && (
                  <TeamManager
                    businessId={String(teamBusiness.id)}
                    businessName={teamBusiness.name}
                    onClose={() => setTeamBusiness(null)}
                  />
                )}
                {paymentsBusiness && (
                  <PaymentsManager
                    businessId={String(paymentsBusiness.id)}
                    businessName={paymentsBusiness.name}
                    onClose={() => setPaymentsBusiness(null)}
                  />
                )}
              </div>
            )}

            {/* Adverts */}
            {activeTab === 'adverts' && (
              <div className="space-y-6">
                <div className="flex items-center justify-between">
                  <h2 className="text-xl font-bold text-gray-900 dark:text-white">Your Advert Campaigns</h2>
                  {!showForm && (
                    <button
                      onClick={() => openCreateForm('adverts')}
                      className="inline-flex items-center gap-1 px-4 min-h-[44px] bg-purple-600 text-white hover:bg-purple-700 rounded-lg text-sm font-medium"
                    >
                      <Plus size={14} />
                      Create Advert
                    </button>
                  )}
                </div>
                {showForm && (
                  <AdvertForm editingId={editingId} onSuccess={handleFormSuccess} onCancel={handleFormCancel} />
                )}
                <AdvertList key={`adv-${refreshKey}`} onEdit={handleEdit} />
              </div>
            )}

            {/* NowOpen Pay: orders, receipts, confirmations, payment requests */}
            {activeTab === 'orders' && (
              businessesLoaded
                ? <PayOrdersTab businesses={ownerBusinesses} initialBusinessId={searchParams.get('business')} initialReference={searchParams.get('order')} />
                : <p className="text-sm text-gray-500">Loading…</p>
            )}

            {/* Media owner: sell advertising space, get verified */}
            {activeTab === 'media-owner' && (
              businessesLoaded ? (
                <div className="space-y-4">
                  {membershipsFailed && (
                    <p role="status" className="rounded-lg bg-amber-50 dark:bg-amber-900/30 text-amber-800 dark:text-amber-200 text-sm p-3">
                      We couldn't check your business memberships just now.
                    </p>
                  )}
                  {(ownerBusinesses.length > 0 || !membershipsFailed) && <MediaOwnerTab businesses={ownerBusinesses} />}
                </div>
              ) : <p className="text-sm text-gray-500">Loading…</p>
            )}

            {/* Media services */}
            {activeTab === 'media' && (
              <div className="space-y-6">
                <div className="flex items-center justify-between">
                  <h2 className="text-xl font-bold text-gray-900 dark:text-white">Your Media Services</h2>
                  {!showForm && (
                    <button
                      onClick={() => openCreateForm('media')}
                      className="inline-flex items-center gap-1 px-4 min-h-[44px] bg-pink-600 text-white hover:bg-pink-700 rounded-lg text-sm font-medium"
                    >
                      <Plus size={14} />
                      Add Service
                    </button>
                  )}
                </div>
                {showForm && (
                  <MediaForm editingId={editingId} onSuccess={handleFormSuccess} onCancel={handleFormCancel} />
                )}
                <MediaList key={`med-${refreshKey}`} onEdit={handleEdit} />
              </div>
            )}
            </div>
          </div>
        </div>
      </div>

      {/* The story editor, opened from the completeness panel on Overview.
          Mounted at the root rather than inside a tab so closing it does not
          depend on which tab is showing. Bumping refreshKey is what makes the
          percentage move without a reload. */}
      {offersBusiness && (
        <OffersManager
          businessId={String(offersBusiness.id)}
          businessName={offersBusiness.name}
          onClose={() => setOffersBusiness(null)}
        />
      )}

      {/* Business Updates: 24-hour posts. isOwner decides only whether the
          offer picker is offered; the database decides what may be written. */}
      {updatesBusiness && (
        <UpdatesManager
          businessId={String(updatesBusiness.id)}
          businessName={updatesBusiness.name}
          isOwner={String(updatesBusiness.user_id ?? '') === String(user?.id ?? '-')}
          onClose={() => setUpdatesBusiness(null)}
        />
      )}

      {storyFor && (
        <BusinessStoryEditor
          business={storyFor}
          onClose={() => setStoryFor(null)}
          onSaved={() => setRefreshKey((k) => k + 1)}
        />
      )}
    </div>
  );
}
