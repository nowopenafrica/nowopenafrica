import { Fragment, useEffect, useMemo, useState } from 'react';
import { Link, Navigate, useLocation, useParams } from 'react-router-dom';
import { CalendarCheck, MessageCircle, Palette, Phone, Radio, ShoppingCart, Star } from 'lucide-react';
import toast from 'react-hot-toast';

import BookingModal from '../components/BookingModal';
import CartModal, { type CartLine } from '../components/CartModal';
import EnquiryModal from '../components/EnquiryModal';
import LoadFailure from '../components/LoadFailure';
import SmartImg from '../components/SmartImg';
import ClaimBusiness from '../components/business/ClaimBusiness';
import OpenRing from '../components/business/OpenRing';
import ReportListing from '../components/business/ReportListing';
import SuggestedContentNotice from '../components/business/SuggestedContentNotice';
import MakePaymentModal from '../components/pay/MakePaymentModal';
import { ProductList, ServiceList } from '../components/businessWebsite/Offerings';
import { btn, muted, pad, Section } from '../components/businessWebsite/parts';
import { pickShowcase, ProjectCards, Showcase } from '../components/businessWebsite/Showcase';
import { About, hasAbout, hasPurposeOrTeam, PurposeAndTeam, Questions, storyOf } from '../components/businessWebsite/StorySections';
import { isWide, useBusinessWebsite, type WebsiteData } from '../components/businessWebsite/useBusinessWebsite';
import WebsiteCustomiser, { type StyleDraft } from '../components/businessWebsite/WebsiteCustomiser';
import WebsiteHero from '../components/businessWebsite/WebsiteHero';
import { useAuth } from '../contexts/AuthContext';
import { getActiveFeatures } from '../data/categoryFeatures';
import { getTabLabel, portfolioLabel } from '../data/categoryTabLabels';
import { isSampleId } from '../data/populateData';
import { socialEntries, stringList, yearsInBusiness } from '../lib/businessProfile';
import { digitalWebsitePath, isManaged, isSuggestedOnly, profilePath, shortIntro } from '../lib/businessPage/pageRules';
import { pageColour, pageVars } from '../lib/businessPage/theme';
import { canStyle, sectionOrder, type SectionId } from '../lib/businessPage/websiteStyle';
import { publicOpenState } from '../lib/openingHours';
import { telHref, whatsappHref } from '../lib/phone';
import { applySeo, SITE_URL } from '../lib/seo';
import { track } from '../lib/telemetry';
import { publicTrustSummary } from '../lib/trust';
import { websiteHref } from '../lib/webLink';

const SOCIAL_LABEL: Record<string, string> = {
  twitter: 'X', x: 'X', tiktok: 'TikTok', youtube: 'YouTube', linkedin: 'LinkedIn',
};
const socialLabel = (key: string) => SOCIAL_LABEL[key] ?? key.replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase());

/** `/:username/website`: a listing shown as the business's own site. */
export default function BusinessWebsite() {
  const { id, username } = useParams<{ id?: string; username?: string }>();
  const { read, retry } = useBusinessWebsite({ id, username });
  const profile = profilePath({ id, username });

  if (read.state === 'loading') {
    return (
      <div role="status" className="min-h-screen flex items-center justify-center">
        <span className="sr-only">Loading</span>
        <div className="motion-safe:animate-spin rounded-full h-12 w-12 border-t-2 border-b-2 border-blue-500" />
      </div>
    );
  }
  if (read.state === 'failed') {
    return (
      <div className="min-h-[80vh] flex items-center justify-center px-4">
        <div className="w-full max-w-lg">
          <LoadFailure what="this website" onRetry={retry} />
          <p className="mt-4 text-center"><Link to={profile} className="underline underline-offset-4 text-gray-700 dark:text-gray-200">Open the NowOpen profile</Link></p>
        </div>
      </div>
    );
  }
  // Demo profiles are not in the database, and the profile page owns the 404.
  if (read.state === 'missing' || isSampleId(String(read.data.business.id))) return <Navigate to={profile} replace />;
  return <Website key={String(read.data.business.id)} data={read.data} retry={retry} />;
}

function Website({ data, retry }: { data: WebsiteData; retry: () => void }) {
  const { user } = useAuth();
  const location = useLocation();
  // What the owner has changed here: saved choices, then the ones still being tried.
  const [saved, setSaved] = useState<StyleDraft>({});
  const [draft, setDraft] = useState<StyleDraft>({});
  const [customising, setCustomising] = useState(false);
  const [newCoverWide, setNewCoverWide] = useState<boolean | null>(null);
  const b = useMemo(() => ({ ...data.business, ...saved, ...draft }), [data.business, saved, draft]);
  const uploaded = draft.image_url ?? saved.image_url;
  const cover = uploaded ?? data.cover;
  useEffect(() => {
    if (!uploaded) { setNewCoverWide(null); return undefined; }
    let live = true;
    void isWide(uploaded).then((wide) => { if (live) setNewCoverWide(wide); });
    return () => { live = false; };
  }, [uploaded]);
  const isOwner = Boolean(user && data.business.user_id && user.id === data.business.user_id);
  // `?customise` opens the panel without an account while developing. It cannot save.
  const trying = import.meta.env.DEV && new URLSearchParams(location.search).has('customise');
  const mayCustomise = (isOwner && canStyle(data.business)) || trying;
  const { services, products, reviews, gallery, projects, payWith, contentFailed } = data;
  const id = String(b.id);
  const profile = profilePath(b);
  const fromProfile = Boolean((location.state as { fromProfile?: boolean } | null)?.fromProfile);

  const [enquiry, setEnquiry] = useState<{ context?: string } | null>(null);
  const [booking, setBooking] = useState<{ moduleKey: string; itemId?: string } | null>(null);
  const [cart, setCart] = useState<CartLine[]>([]);
  const [cartOpen, setCartOpen] = useState(false);
  const [payOpen, setPayOpen] = useState(false);

  // Opening the website from the profile is the same visit, already counted there.
  useEffect(() => {
    if (!fromProfile) track('business_viewed', { category: b.category ?? null, verified: Boolean(b.verified), surface: 'website' }, b.id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [b.id]);

  // One business, one search result: the profile stays the canonical page.
  useEffect(() => applySeo({
    title: `${b.name}${b.tagline ? `: ${b.tagline}` : ''}`,
    description: shortIntro(b.description, 300) || `${b.name} on NowOpen Africa.`,
    path: profile,
    image: cover || data.logo || '/og-image.png',
    type: 'profile',
  }), [b, profile, cover, data.logo]);

  const features = getActiveFeatures(b.category, b.enabled_modules);
  const cartModule = features.find((f) => f.itemSource === 'product' && f.cart);
  const viewing = features.find((f) => f.itemSource === 'product' && !f.cart);
  const bookable = features.filter((f) => f.itemSource !== 'product');
  const primary = bookable.find((f) => f.itemSource === 'none') ?? bookable[0];
  const serviceBooking = features.find((f) => f.itemSource === 'service');
  const activeModule = booking ? features.find((f) => f.key === booking.moduleKey) : undefined;

  const managed = isManaged(b);
  const suggested = [services, products].filter(isSuggestedOnly).flat();
  const ideas = [...new Set(suggested.map((s) => String(s.name).trim()))];
  const realServices = isSuggestedOnly(services) ? [] : services;
  const realProducts = isSuggestedOnly(products) ? [] : products;
  // Older listings kept their services as one comma-separated line.
  const legacy = services.length === 0
    ? String(b.services ?? '').split(',').map((n, i) => ({ id: `legacy-${i}`, name: n.trim() })).filter((s) => s.name)
    : [];
  const serviceRows = realServices.length > 0 ? realServices : legacy;

  const showcase = useMemo(() => pickShowcase(gallery), [gallery]);
  const story = useMemo(() => storyOf(b), [b]);
  const socials = socialEntries(b.social_links);
  const payments = stringList(b.payment_methods);
  const languages = stringList(b.languages);
  const ownSite = websiteHref(b.website);
  const state = publicOpenState(b);

  const phone = b.phone ? String(b.phone) : '';
  const whatsapp = phone || b.whatsapp
    ? whatsappHref(String(b.whatsapp || phone), b.location, `Hi ${b.name}, I found your website on NowOpen Africa and I'd like to make an enquiry.`)
    : null;
  const contacted = (channel: 'phone' | 'whatsapp' | 'email' | 'website') =>
    track('business_contact_clicked', { channel, surface: 'website' }, b.id);

  const mainAction = primary
    ? { label: primary.ctaLabel, run: () => setBooking({ moduleKey: primary.key }) }
    : { label: 'Send a message', run: () => setEnquiry({}) };

  const cartCount = cart.reduce((n, l) => n + l.quantity, 0);
  const changeCart = (p: any, change: number) => setCart((prev) => {
    const key = String(p.id);
    if (prev.some((l) => l.productId === key)) {
      return prev.map((l) => (l.productId === key ? { ...l, quantity: l.quantity + change } : l)).filter((l) => l.quantity > 0);
    }
    return [...prev, {
      productId: key, name: p.name, price: p.price || '', quantity: 1,
      priceMinor: p.price_minor === null || p.price_minor === undefined ? null : Number(p.price_minor),
      priceCurrency: p.price_currency ?? null,
    }];
  });

  const share = async () => {
    const url = `${SITE_URL}${digitalWebsitePath(b)}`;
    try {
      if (navigator.share) { await navigator.share({ title: b.name, url }); return; }
      await navigator.clipboard.writeText(url);
      toast.success('Link copied');
    } catch (err) {
      if ((err as Error)?.name !== 'AbortError') toast.error(`Copy this link: ${url}`);
    }
  };

  const contactLinks = (dark: boolean) => (
    <>
      {whatsapp && (
        <a href={whatsapp} target="_blank" rel="noopener noreferrer" onClick={() => contacted('whatsapp')} className={`${btn.base} ${dark ? btn.glass : btn.outline}`}>
          <MessageCircle size={18} aria-hidden="true" /> WhatsApp
        </a>
      )}
      {phone && (
        <a href={telHref(phone)} onClick={() => contacted('phone')} className={`${btn.base} ${dark ? btn.glass : btn.outline}`}>
          <Phone size={18} aria-hidden="true" /> Call {phone}
        </a>
      )}
    </>
  );

  const trust = publicTrustSummary(b);
  const years = yearsInBusiness(b.founded_year, new Date());
  const facts = [
    years !== null && { value: `${years} ${years === 1 ? 'year' : 'years'} in business`, note: `Since ${b.founded_year}` },
    trust.confirmedCount > 0 && { value: `${trust.confirmedCount} of ${trust.totalCount} checks confirmed`, note: 'By the NowOpen team' },
    b.rating && reviews.length > 0 && { value: `${Number(b.rating).toFixed(1)} from ${reviews.length} review${reviews.length === 1 ? '' : 's'}`, note: 'Left on NowOpen Africa' },
    languages.length > 1 && { value: `${languages.length} languages`, note: languages.join(', ') },
    b.service_area && { value: 'Area served', note: b.service_area },
  ].filter((f): f is { value: string; note: string } => Boolean(f)).slice(0, 4);

  const productsLabel = getTabLabel(b.category, 'products', 'Products');
  const servicesLabel = getTabLabel(b.category, 'services', 'Services');
  const workLabel = projects.length > 0 ? portfolioLabel(b.category) : 'Photos and videos';

  const sections = {
    products: realProducts.length > 0 && (
      <Section key="products" id="products" title={productsLabel} tone="soft">
        <SuggestedContentNotice items={realProducts} noun="products" />
        <ProductList
          products={realProducts}
          actionLabel={cartModule ? 'Add' : viewing?.ctaLabel ?? 'Ask about this'}
          inCart={cartModule ? (pid) => cart.find((l) => l.productId === pid)?.quantity ?? 0 : undefined}
          onAction={(p, change) => {
            if (cartModule) changeCart(p, change);
            else if (viewing) setBooking({ moduleKey: viewing.key, itemId: String(p.id) });
            else setEnquiry({ context: p.name });
          }}
        />
      </Section>
    ),
    services: serviceRows.length > 0 && (
      <Section key="services" id="services" title={servicesLabel} tone="soft">
        <SuggestedContentNotice items={realServices} noun="services" />
        <ServiceList
          services={serviceRows}
          actionLabel={serviceBooking?.ctaLabel ?? 'Ask about this'}
          onAction={(s) => (serviceBooking ? setBooking({ moduleKey: serviceBooking.key, itemId: String(s.id) }) : setEnquiry({ context: s.name }))}
          onAsk={(context) => setEnquiry({ context })}
        />
      </Section>
    ),
    work: (showcase.length > 0 || projects.length > 0) && (
      <Section key="work" id="work" title={workLabel}>
        {projects.length > 0 && <ProjectCards projects={projects} />}
        {showcase.length > 0 && <Showcase items={showcase} name={b.name} />}
        {gallery.length > showcase.length && (
          <Link to={`${profile}?tab=gallery`} className={`${btn.base} ${btn.outline} mt-7`}>See all {gallery.length}</Link>
        )}
      </Section>
    ),
    ask: ideas.length > 0 && (
        <Section key="ask" id="ask" title="What to ask for" intro="Typical for this kind of business. The owner has not confirmed these, so check before you travel or pay.">
          <ul className="grid gap-x-14 sm:grid-cols-2 lg:grid-cols-3">
            {ideas.map((name) => (
              <li key={name} className="border-t border-gray-200 dark:border-gray-700">
                <button type="button" onClick={() => setEnquiry({ context: name })} className="flex min-h-[52px] w-full items-center justify-between gap-4 text-left text-lg hover:underline underline-offset-4">
                  {name}<span className={`text-sm ${muted}`}>Ask</span>
                </button>
              </li>
            ))}
          </ul>
        </Section>
      ),
    about: (hasAbout(story) || hasPurposeOrTeam(story)) && (
      <Fragment key="about">
        {hasAbout(story) && <About story={story} name={b.name} />}
        <PurposeAndTeam story={story} />
      </Fragment>
    ),
    reviews: reviews.length > 0 && (
        <Section key="reviews" id="reviews" title="Reviews">
          <ul className="grid gap-8 lg:grid-cols-2 lg:gap-14">
            {reviews.slice(0, 6).map((r) => (
              <li key={r.id}>
                <p className="flex gap-1" role="img" aria-label={`${r.rating} out of 5`}>
                  {[1, 2, 3, 4, 5].map((n) => <Star key={n} size={20} className={n <= r.rating ? 'fill-amber-500 text-amber-500' : 'text-gray-300 dark:text-gray-600'} />)}
                </p>
                {r.comment && <blockquote className="mt-3 text-[clamp(22px,2.6vw,36px)] leading-tight font-bold">“{r.comment}”</blockquote>}
                <p className={`mt-3 ${muted}`}>{r.author_name}</p>
              </li>
            ))}
          </ul>
          <Link to={`${profile}?tab=reviews`} className={`${btn.base} ${btn.outline} mt-9`}>{reviews.length > 6 ? `Read all ${reviews.length} reviews` : 'Write a review'}</Link>
        </Section>
      ),
    questions: story.questions.length > 0 && <Questions key="questions" story={story} />,
  };
  const order = sectionOrder(b.website_sections, Boolean(cartModule || viewing));

  const sectionLabel: Record<SectionId, string> = {
    products: productsLabel, services: servicesLabel, ask: 'What to ask for', work: projects.length > 0 ? workLabel : 'Photos',
    about: 'About', reviews: 'Reviews', questions: 'Questions',
  };
  const shown = order.filter((s) => sections[s]).map((s) => ({ id: s, label: sectionLabel[s] }));
  const nav = [
    ...shown.filter((s) => s.id !== 'questions' && (s.id !== 'about' || hasAbout(story))),
    { id: 'contact', label: 'Contact' },
  ];

  const contactRow = 'min-h-[44px] flex items-center underline-offset-4 hover:underline break-words';

  return (
    <div style={pageVars(pageColour(b))} className={`bg-white dark:bg-gray-900 text-gray-900 dark:text-white ${customising ? 'pb-[58vh] lg:pb-0 lg:pr-[380px]' : 'pb-[calc(76px+env(safe-area-inset-bottom))] sm:pb-0'}`}>
      <div className={`${pad} flex min-h-[44px] items-center justify-between gap-4 text-[13px] ${muted}`}>
        <Link to="/" className="inline-flex min-h-[44px] items-center">On&nbsp;<b className="text-gray-900 dark:text-white">NowOpen Africa</b></Link>
        <div className="flex items-center gap-5">
          {mayCustomise && (
            <button type="button" onClick={() => setCustomising(true)} aria-expanded={customising} className="inline-flex min-h-[44px] items-center gap-1.5 font-bold text-gray-900 dark:text-white">
              <Palette size={16} aria-hidden="true" /> Customise
            </button>
          )}
          <Link to={profile} className="inline-flex min-h-[44px] items-center underline underline-offset-4">Back to profile</Link>
        </div>
      </div>

      <header className={`sticky top-0 z-40 flex h-[60px] items-center gap-5 border-y border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 ${pad}`}>
        <a href="#top" className="flex min-w-0 items-center gap-3 text-lg font-bold">
          <OpenRing business={b} thickness={3} className="shrink-0">
            {data.logo
              ? <SmartImg src={data.logo} alt="" referrerPolicy="no-referrer" className="h-9 w-9 rounded-full bg-white object-cover" />
              : <span aria-hidden="true" className="flex h-9 w-9 items-center justify-center rounded-full bg-[var(--bp)] text-base text-white">{String(b.name).trim().slice(0, 1).toUpperCase()}</span>}
          </OpenRing>
          <span className="truncate">{b.name}</span>
        </a>
        <nav aria-label={`${b.name} sections`} className="ml-auto hidden lg:flex items-center gap-6 text-base">
          {nav.map((n) => (
            <a key={n.id} href={`#${n.id}`} className={`inline-flex min-h-[44px] items-center whitespace-nowrap hover:text-gray-900 dark:hover:text-white ${muted}`}>{n.label}</a>
          ))}
        </nav>
        <p className="ml-auto lg:ml-0 flex shrink-0 items-center gap-2 text-sm">
          <span aria-hidden="true" className={`h-2.5 w-2.5 rounded-full ${state.kind === 'open' ? 'bg-emerald-500' : state.kind === 'closing-soon' ? 'bg-amber-500' : state.kind === 'closed' ? 'bg-red-500' : 'bg-gray-400'}`} />
          {state.label}
        </p>
        <button type="button" onClick={mainAction.run} className={`${btn.base} ${btn.brand} !min-h-[44px] hidden sm:inline-flex`}>{mainAction.label}</button>
      </header>

      <WebsiteHero
        business={b}
        cover={cover} wide={newCoverWide ?? data.coverWide}
        managed={managed}
        actions={(dark) => (
          <>
            <button type="button" onClick={mainAction.run} className={`${btn.base} ${dark ? btn.white : btn.brand}`}>{mainAction.label}</button>
            {contactLinks(dark)}
          </>
        )}
      />

      {data.isLive && (
        <Link to={`${profile}?tab=live`} className={`${pad} flex min-h-[56px] items-center gap-3 bg-red-700 text-white font-bold`}>
          <Radio size={18} aria-hidden="true" /> {b.name} is live now. Watch
        </Link>
      )}

      {facts.length > 0 && (
        <dl className={`${pad} grid grid-cols-1 min-[420px]:grid-cols-2 lg:flex lg:flex-wrap gap-x-16 gap-y-5 border-b border-gray-200 dark:border-gray-700 py-7`}>
          {facts.map((f) => (
            <div key={f.value} className="max-w-xs">
              <dt className="text-lg sm:text-xl font-bold">{f.value}</dt>
              <dd className={`text-[15px] ${muted}`}>{f.note}</dd>
            </div>
          ))}
        </dl>
      )}

      {contentFailed && <div className={`${pad} py-10`}><LoadFailure what="this business’s details" onRetry={retry} /></div>}

      {order.map((s) => sections[s])}

      {!managed && (
        <section id="owner" aria-label="For the owner" className={`${pad} py-10`}>
          <div className="max-w-2xl"><ClaimBusiness business={b} /></div>
        </section>
      )}

      <section id="contact" aria-labelledby="contact-title" className={`scroll-mt-[60px] bg-[var(--bp)] text-white py-14 sm:py-20 lg:py-24 ${pad}`}>
        <h2 id="contact-title" className="max-w-[16ch] text-[clamp(36px,6vw,88px)] leading-none font-bold text-balance">Get in touch</h2>
        <div className="mt-8 flex flex-wrap gap-3">
          <button type="button" onClick={mainAction.run} className={`${btn.base} ${btn.white}`}>{mainAction.label}</button>
          {contactLinks(true)}
          {primary && !/enquir|message/i.test(primary.ctaLabel) && <button type="button" onClick={() => setEnquiry({})} className={`${btn.base} ${btn.glass}`}>Send a message</button>}
          {bookable.filter((f) => f !== primary).map((f) => (
            <button key={f.key} type="button" onClick={() => setBooking({ moduleKey: f.key })} className={`${btn.base} ${btn.glass}`}>
              <CalendarCheck size={18} aria-hidden="true" /> {f.ctaLabel}
            </button>
          ))}
          {payWith.length > 0 && <button type="button" onClick={() => setPayOpen(true)} className={`${btn.base} ${btn.glass}`}>Make a payment</button>}
        </div>
        <div className="mt-14 grid gap-9 border-t border-white/30 pt-8 sm:grid-cols-2 lg:grid-cols-4">
          {b.location && (
            <div>
              <h3 className="font-bold">Visit</h3>
              <a href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${b.name}, ${b.location}`)}`} target="_blank" rel="noopener noreferrer" onClick={() => track('directions_opened', { placement: 'website' }, b.id)} className={contactRow}>{b.location}</a>
            </div>
          )}
          {(phone || b.email || ownSite) && (
            <div>
              <h3 className="font-bold">Talk</h3>
              {phone && <a href={telHref(phone)} onClick={() => contacted('phone')} className={contactRow}>{phone}</a>}
              {b.email && <a href={`mailto:${b.email}`} onClick={() => contacted('email')} className={`${contactRow} break-all`}>{b.email}</a>}
              {ownSite && <a href={ownSite} target="_blank" rel="noopener noreferrer" onClick={() => contacted('website')} className={contactRow}>Their own website</a>}
            </div>
          )}
          {payments.length > 0 && <div><h3 className="font-bold">Pay by</h3><p className="mt-2.5">{payments.join(', ')}</p></div>}
          {socials.length > 0 && (
            <div>
              <h3 className="font-bold">Follow</h3>
              <ul className="flex flex-wrap gap-x-5">
                {socials.map((s) => <li key={s.key}><a href={s.url} target="_blank" rel="noopener noreferrer nofollow" className={contactRow}>{socialLabel(s.key)}</a></li>)}
              </ul>
            </div>
          )}
        </div>
      </section>

      <footer className={`${pad} flex flex-wrap items-center justify-between gap-x-8 gap-y-2 py-5 text-sm ${muted}`}>
        <p>{managed ? `${b.name} on NowOpen Africa` : 'Listed from public sources. Not yet managed by the owner.'}</p>
        <div className="flex flex-wrap items-center gap-x-6">
          <button type="button" onClick={share} className="min-h-[44px] underline underline-offset-4">Share this website</button>
          <ReportListing businessId={id} businessName={b.name} />
        </div>
      </footer>

      {cartModule && cartCount > 0 && !cartOpen && (
        <button type="button" onClick={() => setCartOpen(true)} className={`${btn.base} ${btn.brand} fixed right-4 bottom-[calc(84px+env(safe-area-inset-bottom))] sm:bottom-6 z-40 shadow-overlay`}>
          <ShoppingCart size={18} aria-hidden="true" /> Basket ({cartCount})
        </button>
      )}

      <div className="sm:hidden fixed inset-x-0 bottom-0 z-40 flex gap-2 border-t border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 px-3 pt-2 pb-[calc(0.5rem+env(safe-area-inset-bottom))]">
        {phone && <a href={telHref(phone)} onClick={() => contacted('phone')} aria-label={`Call ${b.name}`} className={`${btn.base} ${btn.outline} !px-3`}><Phone size={18} aria-hidden="true" /></a>}
        {whatsapp && <a href={whatsapp} target="_blank" rel="noopener noreferrer" onClick={() => contacted('whatsapp')} className={`${btn.base} ${btn.outline} flex-1 !px-2`}><MessageCircle size={18} aria-hidden="true" /> WhatsApp</a>}
        <button type="button" onClick={mainAction.run} className={`${btn.base} ${btn.brand} flex-1 !px-2 !whitespace-normal leading-tight`}>{mainAction.label}</button>
      </div>

      {customising && (
        <WebsiteCustomiser
          business={b} draft={draft} order={order} shown={shown}
          onChange={(change) => setDraft((d) => ({ ...d, ...change }))}
          onMoved={(sectionId) => requestAnimationFrame(() => document.getElementById(sectionId)?.scrollIntoView({ block: 'start' }))}
          onClose={() => { setDraft({}); setCustomising(false); }}
          onSaved={(done) => { setSaved((s) => ({ ...s, ...done })); setDraft({}); setCustomising(false); }}
        />
      )}

      {enquiry && <EnquiryModal businessId={id} businessName={b.name} businessEmail={b.email} context={enquiry.context} onClose={() => setEnquiry(null)} />}
      {activeModule && (
        <BookingModal
          businessId={id} businessName={b.name} businessEmail={b.email} feature={activeModule}
          items={(activeModule.itemSource === 'product' ? realProducts : activeModule.itemSource === 'service' ? serviceRows : [])
            .map((i: any) => ({ id: String(i.id), name: i.name, price: i.price ?? '' }))}
          initialItemId={booking?.itemId} onClose={() => setBooking(null)}
        />
      )}
      {payOpen && <MakePaymentModal businessId={id} businessName={b.name} currencies={payWith} onClose={() => setPayOpen(false)} />}
      {cartOpen && cartModule && (
        <CartModal
          businessId={id} businessName={b.name} businessEmail={b.email} moduleKey={cartModule.key} lines={cart}
          onUpdateQuantity={(pid, quantity) => setCart((c) => c.map((l) => (l.productId === pid ? { ...l, quantity } : l)))}
          onRemove={(pid) => setCart((c) => c.filter((l) => l.productId !== pid))}
          onClose={() => setCartOpen(false)} onSuccess={() => setCart([])} payCurrencies={payWith}
        />
      )}
    </div>
  );
}
