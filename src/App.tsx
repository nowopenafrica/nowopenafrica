import { Suspense } from 'react';
import { lazyRoute } from './lib/lazyRoute';
import { Navigate, Routes, Route, useLocation } from 'react-router-dom';
import AdvertiseRedirect from './components/promote/AdvertiseRedirect';
import { Toaster } from 'react-hot-toast';
import Navbar from './components/layout/Navigation';
import InstallBanner from './components/InstallBanner';
import LimitedModeBanner from './components/LimitedModeBanner';
import Footer from './components/layout/Footer';
import ScrollToTop from './components/ScrollToTop';
import UniversalCreateButton from './components/universalCreate/UniversalCreateButton';
import ErrorBoundary from './components/ErrorBoundary';
import ProtectedRoute from './components/ProtectedRoute';
import AdminRoute from './components/AdminRoute';
import CookieConsent from './components/CookieConsent';
import PlanSync from './components/promote/PlanSync';
/*
 * ChatBot, VoiceAssistant and TrialPromoModal are no longer imported here.
 * They were in the entry bundle, so every visitor downloaded an unopened chat
 * panel and a speech-recognition runtime before the first paint. See
 * DeferredOverlays for how a voice opt-in is still honoured immediately.
 */
import DeferredOverlays from './components/DeferredOverlays';
import { isDigitalWebsitePath } from './lib/businessPage/pageRules';
import WelcomeHost from './components/welcome/WelcomeHost';
import RouteAnnouncer from './components/RouteAnnouncer';
import { useI18n } from './contexts/I18nContext';
import { contentLocale } from './lib/i18n';
import Home from './pages/Home';
import './index.css';

// Route-level code splitting: only Home ships in the main bundle so the
// landing page paints fast on slow connections; everything else loads on demand.
const Businesses = lazyRoute(() => import('./pages/Businesses'));
const Discover = lazyRoute(() => import('./pages/Discover'));
const Keeps = lazyRoute(() => import('./pages/Keeps'));
const Nearby = lazyRoute(() => import('./pages/Nearby'));
const OpenNow = lazyRoute(() => import('./pages/OpenNow'));
const Offers = lazyRoute(() => import('./pages/Offers'));
const Founding = lazyRoute(() => import('./pages/Founding'));
const Campaign = lazyRoute(() => import('./pages/Campaign'));
const BusinessDetail = lazyRoute(() => import('./pages/BusinessDetail'));
const BusinessWebsite = lazyRoute(() => import('./pages/BusinessWebsite'));
const ProjectDetail = lazyRoute(() => import('./pages/ProjectDetail'));
const Adverts = lazyRoute(() => import('./pages/Adverts'));
const MediaPlan = lazyRoute(() => import('./pages/MediaPlan'));
const Unsubscribe = lazyRoute(() => import('./pages/Unsubscribe'));
const ClaimLink = lazyRoute(() => import('./pages/ClaimLink'));
const AdvertDetail = lazyRoute(() => import('./pages/AdvertDetail'));
const Media = lazyRoute(() => import('./pages/Media'));
const MediaServices = lazyRoute(() => import('./pages/MediaServices'));
const CreativeAtlas = lazyRoute(() => import('./pages/CreativeAtlas'));
const AdminAtlas = lazyRoute(() => import('./pages/AdminAtlas'));
const AdminPromoteIntegrations = lazyRoute(() => import('./pages/AdminPromoteIntegrations'));
const AdminIntelligentImporter = lazyRoute(() => import('./pages/AdminIntelligentImporter'));
const AdminBuilderHome = lazyRoute(() => import('./pages/AdminBuilderHome'));
const AdminBusinessBuilder = lazyRoute(() => import('./pages/AdminBusinessBuilder'));
const BusinessAssistant = lazyRoute(() => import('./pages/BusinessAssistant'));
const AdminHomepage = lazyRoute(() => import('./pages/AdminHomepage'));
const PromoteQuotes = lazyRoute(() => import('./pages/PromoteQuotes'));
const MediaDetail = lazyRoute(() => import('./pages/MediaDetail'));
const TemplateDetail = lazyRoute(() => import('./pages/TemplateDetail'));
const OrderStatus = lazyRoute(() => import('./pages/OrderStatus'));
const PayOrder = lazyRoute(() => import('./pages/PayOrder'));
const SendBusiness = lazyRoute(() => import('./pages/SendBusiness'));
const Nominate = lazyRoute(() => import('./pages/Nominate'));
const AfricaTour = lazyRoute(() => import('./pages/AfricaTour'));
/*
 * These three sat as bare `import` statements in the middle of the lazyRoute
 * list — no comment, no test, every neighbouring route lazy. Measured in the
 * entry chunk: AddBusiness 23.5 kB, and CreateRoute dragged CreateHub (11.5 kB)
 * in with it, defeating the `lazy()` that UniversalCreateButton already had.
 */
const AddBusiness = lazyRoute(() => import('./pages/AddBusiness'));
const InstagramOnboarding = lazyRoute(() => import('./pages/InstagramOnboarding'));
const SpotlightPublic = lazyRoute(() => import('./pages/SpotlightPublic'));
const FeaturedKit = lazyRoute(() => import('./pages/FeaturedKit'));
const CreateRoute = lazyRoute(() => import('./pages/CreateRoute'));
const IndustryExamplePage = lazyRoute(() => import('./pages/IndustryExamplePage'));
const StudioEditor = lazyRoute(() => import('./pages/StudioEditor'));
const VideoStudio = lazyRoute(() => import('./pages/VideoStudio'));
const Login = lazyRoute(() => import('./pages/Login'));
const Register = lazyRoute(() => import('./pages/Register'));
const Profile = lazyRoute(() => import('./pages/Profile'));
const Security = lazyRoute(() => import('./pages/Security'));
const Studio = lazyRoute(() => import('./pages/Studio'));
const DiscoveryPage = lazyRoute(() => import('./pages/DiscoveryPage'));
const Dashboard = lazyRoute(() => import('./pages/Dashboard'));
const AdminDashboard = lazyRoute(() => import('./pages/AdminDashboard'));
const AdminCreator = lazyRoute(() => import('./pages/AdminCreator'));
const BusinessIntelligence = lazyRoute(() => import('./pages/BusinessIntelligence'));
const AdminCredits = lazyRoute(() => import('./pages/AdminCredits'));
const AdminPay = lazyRoute(() => import('./pages/AdminPay'));
const Wallet = lazyRoute(() => import('./pages/Wallet'));
const DigitalForms = lazyRoute(() => import('./pages/DigitalForms'));
const Pricing = lazyRoute(() => import('./pages/Pricing'));
const Waitlist = lazyRoute(() => import('./pages/Waitlist'));
const Founder = lazyRoute(() => import('./pages/Founder'));
const Platform = lazyRoute(() => import('./pages/Platform'));
const NowOpenOs = lazyRoute(() => import('./pages/NowOpenOs'));
const Forms = lazyRoute(() => import('./pages/Forms'));
const ForgotPassword = lazyRoute(() => import('./pages/ForgotPassword'));
const ResetPassword = lazyRoute(() => import('./pages/ResetPassword'));
const Terms = lazyRoute(() => import('./pages/Terms'));
const Privacy = lazyRoute(() => import('./pages/Privacy'));
const About = lazyRoute(() => import('./pages/About'));
const Install = lazyRoute(() => import('./pages/Install'));
const Contact = lazyRoute(() => import('./pages/Contact'));
const Help = lazyRoute(() => import('./pages/Help'));
const AiConnect = lazyRoute(() => import('./pages/AiConnect'));
const NotFound = lazyRoute(() => import('./pages/NotFound'));

function PageLoader() {
  return (
    <div className="min-h-[60vh] flex items-center justify-center">
      <div className="animate-spin rounded-full h-12 w-12 border-t-2 border-b-2 border-blue-500" />
    </div>
  );
}

function App() {
  const { pathname } = useLocation();
  const { locale, t } = useI18n();
  // A business's own website: its name and menu lead, so NowOpen's step aside.
  const ownSite = isDigitalWebsitePath(pathname);

  // overflow-x-clip, not overflow-x-hidden. The marquee sliders clip their own
  // tracks correctly, but their fractional widths still left the document 7px
  // wider than the viewport — enough for a horizontal scrollbar across the whole
  // site. `hidden` would also fix it, but a hidden axis makes the other axis
  // compute to auto, turning this div into a scroll container and breaking every
  // position:sticky inside it (the Studio preview panes). `clip` removes the
  // overflow without creating a scroll container.
  return (
    <div className="min-h-screen flex flex-col overflow-x-clip bg-gray-50 dark:bg-gray-900">
      <ScrollToTop />
      {/* Skip link. The nav carries ~20 focusable items on every page, so a
          keyboard or screen-reader user otherwise traverses all of them before
          reaching content, on every navigation. Visually hidden until focused
          rather than display:none, which would remove it from the tab order and
          defeat the point. */}
      <a
        href="#main-content"
        className="absolute left-3 -top-20 z-[100] inline-flex items-center min-h-[44px] px-4 rounded-lg bg-gray-900 text-white text-sm font-semibold shadow-lg transition-[top] duration-150 focus:top-3 focus:outline-none focus:ring-2 focus:ring-purple-500"
      >
        {t('a11y.skipToContent')}
      </a>
      {/* <header> wraps the nav so assistive tech has a banner landmark to jump
          to. Navbar renders a <nav>, which is a navigation landmark but not a
          banner, so the region was simply absent. */}
      {/* Announces each route change and moves focus into <main>. A SPA does
          neither on its own, so navigation was silent and focus was stranded
          on the previous page. */}
      <RouteAnnouncer />
      {/*
        * The STICKY lives here, not on the <nav> inside.
        *
        * A sticky element can only travel within its containing block, and
        * this <header> is exactly as tall as the nav — so a `sticky top-0`
        * on the nav had a range of zero pixels and scrolled away with the
        * page. It was measured doing exactly that on production: at scroll
        * 900, the nav's top was -900.
        *
        * The <header> was added later, for the banner landmark, and silently
        * capped the sticky it was wrapping. Moving the positioning out here
        * gives it the full height of the page to stick against; the nav keeps
        * its own background and border.
        */}
      {!ownSite && (
        <header className="sticky top-0 z-50">
          <Navbar />
        </header>
      )}
      {/*
        Below the sticky header, so it never covers the navigation.

        It renders NOTHING unless the browser has actually handed over an
        install prompt — see InstallBanner. The install code suppresses
        Chrome's own prompt to show a nicer one, and that only works if a
        nicer one is genuinely shown.
      */}
      {!ownSite && <InstallBanner />}
      {/* Renders nothing unless Supabase is known to be failing (serviceStatus.ts). */}
      <LimitedModeBanner />
      {/* tabIndex={-1} so the skip target can actually receive focus; without it
          the browser scrolls but focus stays in the nav. */}
      {/* lang on <main>, not just <html>: the chrome is translated and the page
          bodies are not yet, so this declares what language the content is
          actually in. Without it a French screen reader reads English prose
          with French pronunciation. */}
      <main
        id="main-content"
        tabIndex={-1}
        lang={contentLocale(pathname, locale)}
        className="flex-grow focus:outline-none"
      >
        <ErrorBoundary>
          <Suspense fallback={<PageLoader />}>
            <Routes>
              <Route path="/" element={<Home />} />
              <Route path="/businesses" element={<Businesses />} />
              {/* The people side. Declared before /:username for readability;
                  the router ranks static segments above the dynamic one anyway,
                  and middleware.ts reserves these slugs so a crawler asking for
                  /keeps is not handed the business-profile renderer. */}
              <Route path="/discover" element={<Discover />} />
              <Route path="/keeps" element={<Keeps />} />
              <Route path="/nearby" element={<Nearby />} />
              <Route path="/open-now" element={<OpenNow />} />
              <Route path="/offers" element={<Offers />} />
              <Route path="/founding" element={<Founding />} />
              {/* Canonical campaign URL, plus the two short aliases meant for
                  posters, QR codes and creator videos. All three render the same
                  page; applySeo points the canonical tag at the first, so the
                  aliases never compete with it in search. */}
              <Route path="/campaign/founding-1000" element={<Campaign />} />
              <Route path="/founding-1000" element={<Campaign />} />
              <Route path="/join" element={<Campaign />} />
              {/* Discovery pages before /businesses/:id — otherwise "in"
                  is parsed as a business id and the page 404s. */}
              <Route path="/businesses/in/:place" element={<DiscoveryPage />} />
              <Route path="/businesses/:category/in/:place" element={<DiscoveryPage />} />
              <Route path="/businesses/:id" element={<BusinessDetail />} />
              {/* A project story, with its own shareable URL. Declared before
                  /:username so a business called "work" cannot swallow it. */}
              <Route path="/work/:slug" element={<ProjectDetail />} />
              {/* Friendly profile URLs at the root, e.g. /kalahari-films.
                  Static routes above always win over this dynamic segment.
                  /business/:username is kept for backwards compatibility. */}
              <Route path="/business/:username" element={<BusinessDetail />} />
              <Route path="/:username" element={<BusinessDetail />} />
              <Route path="/businesses/:id/website" element={<BusinessWebsite />} />
              <Route path="/:username/website" element={<BusinessWebsite />} />
              {/* /advertise folded into the Promote hub (/adverts); old links
                  land on its On NowOpen section. The plan builder stays. */}
              <Route path="/advertise" element={<AdvertiseRedirect />} />
              <Route path="/advertise/plan" element={<MediaPlan />} />
              <Route path="/advertise/plan/:id" element={<MediaPlan />} />
              {/* Reached from a link in an outreach email. No account, no
                  login — the recipient never asked to have one. */}
              <Route path="/unsubscribe" element={<Unsubscribe />} />
              <Route path="/claim" element={<ClaimLink />} />
              {/* The hub is called Promote but lives at /adverts. Without this,
                  /promote is read as a business name and shows "not found". */}
              <Route path="/promote" element={<Navigate replace to="/adverts" />} />
              <Route path="/adverts" element={<Adverts />} />
              <Route path="/adverts/:id" element={<AdvertDetail />} />
              <Route path="/media" element={<Media />} />
              {/*
                * The Creative Studio workspace. Declared BEFORE /media/:id so
                * "studio" is not swallowed as a media id.
                */}
              <Route path="/media/studio" element={<StudioEditor />} />
              <Route path="/media/studio/:id" element={<StudioEditor />} />
              <Route path="/media/video" element={<VideoStudio />} />
              <Route path="/media/video/:id" element={<VideoStudio />} />
              {/* Hire a creator, services, packs and credits - off the Create page.
                  Also before /media/:id, or "services" would be read as a media id. */}
              <Route path="/media/services" element={<MediaServices />} />
              {/* NowOpen Creative Atlas: every kind of creative work, its sizes,
                  its questions and how to get it made. Static "atlas" and
                  "type" segments, declared before /media/:id. */}
              <Route path="/media/atlas" element={<CreativeAtlas />} />
              <Route path="/media/atlas/type/:slug" element={<CreativeAtlas />} />
              <Route path="/media/atlas/:family" element={<CreativeAtlas />} />
              <Route path="/media/atlas/:family/:category" element={<CreativeAtlas />} />
              {/* One design, before you edit it. Before /media/:id, or "templates" would be read as a media id. */}
              <Route path="/media/templates/:key" element={<TemplateDetail />} />
              {/* No index page of its own: the catalogue is /media. */}
              <Route path="/media/templates" element={<Navigate to="/media" replace />} />
              <Route path="/media/:id" element={<MediaDetail />} />
              {/* Tracking a Create order. Placed without an account, so the
                  reference in the URL is the only way back to it. Static
                  segment, so it ranks above the /:username catch-all. */}
              <Route path="/order" element={<OrderStatus />} />
              <Route path="/order/:reference" element={<OrderStatus />} />
              <Route path="/pay" element={<PayOrder />} />
              <Route path="/pay/:reference" element={<PayOrder />} />
              <Route path="/login" element={<Login />} />
              <Route path="/register" element={<Register />} />
              <Route path="/forgot-password" element={<ForgotPassword />} />
              <Route path="/reset-password" element={<ResetPassword />} />
              <Route path="/terms" element={<Terms />} />
              <Route path="/privacy" element={<Privacy />} />
              <Route path="/about" element={<About />} />
              <Route path="/install" element={<Install />} />
              <Route path="/contact" element={<Contact />} />
              <Route path="/help" element={<Help />} />
              <Route path="/ai-connect" element={<AiConnect />} />
              <Route path="/digital-forms" element={<DigitalForms />} />
              <Route path="/pricing" element={<Pricing />} />
              <Route path="/waitlist" element={<Waitlist />} />
              {/* NOWOPEN YOUR BUSINESS. /send-business is the canonical
                  campaign URL — it is what goes on the flyer, the QR code and
                  the WhatsApp status. The other two are aliases people will
                  type or half-remember; applySeo points the canonical tag at
                  the first, so they never compete with it in search. */}
              <Route path="/send-business" element={<SendBusiness />} />
              <Route path="/send-your-business" element={<SendBusiness />} />
              <Route path="/yourbusiness" element={<SendBusiness />} />
              <Route path="/nominate" element={<Nominate />} />
              <Route path="/africa-tour" element={<AfricaTour />} />
              {/*
                * The shareable acquisition link. Static paths outrank the
                * /:username catch-all in react-router's ranking, so these do not
                * collide with a business called "add-business".
                */}
              {/* NowOpen Create, deep-linkable. /create/:type forwards to the real
                  workflow using the same destinations the hub uses. */}
              <Route path="/create" element={<CreateRoute />} />
              <Route path="/create/:type" element={<CreateRoute />} />
              <Route path="/add-business" element={<AddBusiness />} />
              {/*
                * NOWOPEN | INSTAGRAM. Declared before the /:username catch-all
                * for the same reason /add-business is: a business called
                * "instagram" would otherwise take the route.
                */}
              <Route path="/instagram" element={<InstagramOnboarding />} />
              <Route path="/spotlight" element={<SpotlightPublic />} />
              <Route path="/featured/:id" element={<FeaturedKit />} />
              <Route path="/join/business" element={<AddBusiness />} />
              {/* Industry page examples. NOT under /business/ — that namespace
                  belongs to real businesses, and an example living there would
                  put an invented company one URL away from looking real. */}
              <Route path="/example" element={<IndustryExamplePage />} />
              <Route path="/example/:slug" element={<IndustryExamplePage />} />
              {/* Founder hub. Static path — ranks above the /:username catch-all. */}
              <Route path="/founder" element={<Founder />} />
              <Route path="/platform" element={<Platform />} />
              <Route path="/os" element={<NowOpenOs />} />
              {/* Universal Forms Hub — one public URL for every relationship
                  journey. Static route, ranked above the /:username catch-all. */}
              <Route path="/forms" element={<Forms />} />
              {/* Promote quotes (Phase 4): the advertiser's own requests and quotes. */}
              <Route path="/promote/quotes" element={<ProtectedRoute><PromoteQuotes /></ProtectedRoute>} />
              <Route path="/promote/quotes/:reference" element={<ProtectedRoute><PromoteQuotes /></ProtectedRoute>} />
              <Route path="/profile" element={
                <ProtectedRoute>
                  <Profile />
                </ProtectedRoute>
              } />
              <Route path="/security" element={
                <ProtectedRoute>
                  <Security />
                </ProtectedRoute>
              } />
              <Route path="/studio" element={
                <ProtectedRoute>
                  <Studio />
                </ProtectedRoute>
              } />
              <Route path="/dashboard" element={
                <ProtectedRoute>
                  <Dashboard />
                </ProtectedRoute>
              } />
              {/* The owner's AI assistant. builder_guard() lets in the owner only. */}
              <Route path="/dashboard/assistant/:businessId" element={
                <ProtectedRoute>
                  <BusinessAssistant />
                </ProtectedRoute>
              } />
              {/* Route-level gate: requires a signed-in admin (or the dev-only
                  ?preview mode). The pages still re-check the role and RLS
                  backs every read — this is defence in depth. */}
              <Route path="/admin" element={
                <AdminRoute>
                  <AdminDashboard />
                </AdminRoute>
              } />
              {/* Internal growth operating system — same role gating + preview,
                  but admins only: the 32 creation sections have no per-role
                  boundary the way the console tabs do. */}
              <Route path="/admin-creator" element={
                <AdminRoute adminOnly>
                  <AdminCreator />
                </AdminRoute>
              } />
              {/* NowOpen Credits operations: admins only (every write is also
                  refused by the database for anyone else). */}
              <Route path="/admin/credits" element={
                <AdminRoute adminOnly>
                  <AdminCredits />
                </AdminRoute>
              } />
              {/* Creative Atlas manager: admins only (every write is is_admin()
                  in RLS, and audited). */}
              <Route path="/admin/atlas" element={
                <AdminRoute adminOnly>
                  <AdminAtlas />
                </AdminRoute>
              } />
              {/* Homepage Intelligence: admins only (every homepage_* write
                  function checks is_admin() and writes the audit log). */}
              <Route path="/admin/homepage" element={
                <AdminRoute adminOnly>
                  <AdminHomepage />
                </AdminRoute>
              } />
              {/* Promote Integration Centre: admins only (every table is
                  is_admin() under RLS; writes go through the sync functions). */}
              <Route path="/admin/promote/integrations" element={
                <AdminRoute adminOnly>
                  <AdminPromoteIntegrations />
                </AdminRoute>
              } />
              {/* Intelligent Importer: admins only (importer_* tables are
                  is_admin() under RLS; writes go through definer functions). */}
              <Route path="/admin/importer" element={
                <AdminRoute adminOnly>
                  <AdminIntelligentImporter />
                </AdminRoute>
              } />
              {/* AI Business Builder: admins only (builder_* tables are is_admin()
                  under RLS; the page changes only through builder_approve()). */}
              <Route path="/admin/builder" element={
                <AdminRoute adminOnly>
                  <AdminBuilderHome />
                </AdminRoute>
              } />
              <Route path="/admin/builder/:businessId" element={
                <AdminRoute adminOnly>
                  <AdminBusinessBuilder />
                </AdminRoute>
              } />
              {/* NowOpen Pay operations: admins only (every read is a pay_admin_*
                  function that checks is_admin(); account numbers are masked). */}
              <Route path="/admin/pay" element={
                <AdminRoute adminOnly>
                  <AdminPay />
                </AdminRoute>
              } />
              <Route path="/wallet" element={
                <ProtectedRoute>
                  <Wallet />
                </ProtectedRoute>
              } />
              <Route path="/admin/business-intelligence" element={
                <AdminRoute editorPlus>
                  <BusinessIntelligence />
                </AdminRoute>
              } />
              {/* Multi-segment unknown URLs land here. Single-segment unknowns
                  match /:username above → BusinessDetail renders NotFound when
                  no business is found. */}
              <Route path="*" element={<NotFound />} />
            </Routes>
          </Suspense>
        </ErrorBoundary>
      </main>
      {!ownSite && <Footer />}
      {/* Always reachable, outside the dashboard — the brief's core
          requirement. It hides itself on routes where it would compete with
          an existing creation surface (see the component). */}
      {!ownSite && <UniversalCreateButton />}
      {/* Moves a signed-out visitor's browser-held plan into their account at sign-in. Renders nothing. */}
      <PlanSync />
      {/* Hides itself on browsers without SpeechRecognition (notably most of
          Safari), so it never offers a control that cannot work. */}
      {!ownSite && <DeferredOverlays />}
      {!ownSite && <WelcomeHost />}
      <CookieConsent />
      <Toaster position="top-right" />
    </div>
  );
}

export default App;
