import { useEffect, useMemo, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import {
  ArrowRight, Bug, ChevronDown, Compass, KeyRound, LifeBuoy, Map, Megaphone, MessageCircle, Palette, Sparkles,
} from 'lucide-react';

import { JOURNEYS, PILLARS, type PillarId } from '../lib/journeys/config';
import { applySeo } from '../lib/seo';
import { track } from '../lib/telemetry';
import { officialWhatsAppLink, OFFICIAL_WHATSAPP_DISPLAY } from '../lib/officialContact';
import { useJourney } from '../hooks/useJourney';
import JourneyPlan from '../components/welcome/JourneyPlan';
import { openJourneySelector, startTour } from '../components/welcome/tourEvents';
import { openAssistant } from '../lib/assistantEvents';

interface Faq { q: string; a: React.ReactNode; pillar: PillarId | 'account' }

/**
 * Every answer describes what the site does today. Where something depends
 * on a person (a media owner confirming dates, an admin reviewing a claim),
 * the answer says so rather than promising an instant result.
 */
const FAQS: readonly Faq[] = [
  {
    pillar: 'business',
    q: 'How do I find a business?',
    a: <>Use the search on the <Link className="underline" to="/">homepage</Link> or open <Link className="underline" to="/discover">Discover</Link>. You can filter by what is open now, what is near you and current offers. No account is needed.</>,
  },
  {
    pillar: 'business',
    q: 'How do I contact a business?',
    a: <>Open its profile and use the call, WhatsApp or enquiry buttons. An enquiry goes to the business; you will see a confirmation on screen once it is sent.</>,
  },
  {
    pillar: 'business',
    q: 'How do I claim my business?',
    a: <>Search for it, open its profile and press <strong>Claim this business</strong>. Sign in when asked and send the request. The NowOpen team reviews each claim before handing over the profile. If your business is not listed yet, <Link className="underline" to="/add-business">add it here</Link>; we check for duplicates first.</>,
  },
  {
    pillar: 'business',
    q: 'How do I receive payments?',
    a: <>In your <Link className="underline" to="/dashboard?tab=businesses">dashboard</Link>, open your business and choose <strong>Payments</strong>. Add a bank transfer, mobile money, pay on delivery or a payment link. Customers then pay you directly using those details.</>,
  },
  {
    pillar: 'business',
    q: 'Are listings verified?',
    a: <>Listings start from public information. Owners claim theirs to manage it, and claimed profiles are marked. NowOpen does not invent businesses, ratings or reviews.</>,
  },
  {
    pillar: 'advertise',
    q: 'How do I book a billboard or another placement?',
    a: <>Open <Link className="underline" to="/adverts">Promote</Link>, choose a placement, then press <strong>Request a quote</strong> and pick your dates. The media owner confirms the dates and price and you are notified. Nothing is paid until you accept the quote. You can follow it under <Link className="underline" to="/promote/quotes">My quotes</Link>.</>,
  },
  {
    pillar: 'advertise',
    q: 'Are the prices on placements final?',
    a: <>Most are indicative estimates. The confirmed price is the one in your quote.</>,
  },
  {
    pillar: 'advertise',
    q: 'How do I promote my business?',
    a: <>Pick a placement on <Link className="underline" to="/adverts">Promote</Link>, and get the artwork made on <Link className="underline" to="/media">Create</Link> if you need it. A complete business profile also helps people find you in search.</>,
  },
  {
    pillar: 'create',
    q: 'How do I request a design, print or video?',
    a: <>Open <Link className="underline" to="/media">Create</Link>, choose what you need, set the options and send the request. You get an order reference straight away and can check it on the <Link className="underline" to="/order">order page</Link>.</>,
  },
  {
    pillar: 'create',
    q: 'How do I join as a creative professional?',
    a: <><Link className="underline" to="/register?role=media_service">Create a creative-service account</Link>, then list your services and link your portfolio from <Link className="underline" to="/dashboard?tab=media">My Media Services</Link>.</>,
  },
  {
    pillar: 'account',
    q: 'Do I need an account?',
    a: <>Not to browse, search or contact a business. You need one to keep businesses, claim a listing, list services and follow your quotes and orders.</>,
  },
  {
    pillar: 'account',
    q: 'I cannot sign in',
    a: <>Reset your password on the <Link className="underline" to="/forgot-password">forgot password</Link> page. To check where you are signed in, open <Link className="underline" to="/security">Security</Link>.</>,
  },
];

const PILLAR_ICON: Record<PillarId, typeof Compass> = { business: Compass, advertise: Megaphone, create: Palette };

/** /help: how NowOpen works, every journey, honest FAQs and a real way to reach a person. */
export default function Help() {
  const location = useLocation();
  const { journey } = useJourney();
  const [open, setOpen] = useState<string | null>(null);
  // Arriving from a section opens that section's questions first.
  const fromPillar = useMemo<PillarId | null>(() => {
    const p = new URLSearchParams(location.search).get('topic');
    return p === 'business' || p === 'advertise' || p === 'create' ? p : null;
  }, [location.search]);

  useEffect(() => {
    track('help_opened', { topic: fromPillar });
    return applySeo({
      title: 'Help: how NowOpen Africa works',
      description: 'How to discover businesses, book advertising and request creative work on NowOpen Africa, with answers to common questions and how to reach us.',
      path: '/help',
    });
  }, [fromPillar]);

  const faqs = fromPillar ? [...FAQS].sort((a, b) => Number(b.pillar === fromPillar) - Number(a.pillar === fromPillar)) : FAQS;
  const uniqueJourneys = JOURNEYS.filter((j, i, all) => all.findIndex((k) => k.steps === j.steps) === i && j.id !== 'exploring');
  const problemHref = `mailto:hello@nowopenafrica.com?subject=${encodeURIComponent('Problem on NowOpen')}&body=${encodeURIComponent(`Page: ${typeof document !== 'undefined' ? document.referrer || 'not known' : ''}\n\nWhat happened:\n`)}`;

  return (
    <div className="min-h-screen bg-gray-50 dark:bg-gray-900">
      <div className="site-container py-10 sm:py-14 space-y-12">
        <header className="max-w-2xl">
          <p className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-blue-600 dark:text-blue-400">
            <LifeBuoy size={14} /> Help
          </p>
          <h1 className="mt-2 text-3xl sm:text-4xl font-bold text-gray-900 dark:text-white">How NowOpen Africa works</h1>
          <p className="mt-2 text-gray-600 dark:text-gray-300">
            Africa's marketplace for businesses, advertising and creative services. Here is what you can do and how to do it.
          </p>
          <div className="mt-5 flex flex-wrap gap-2">
            <button type="button" onClick={openJourneySelector} className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 min-h-[44px] text-sm font-semibold text-white hover:bg-blue-700">
              <Map size={16} /> {journey.intent ? 'Change what I am here to do' : 'Choose what you are here to do'}
            </button>
            <button type="button" onClick={startTour} className="inline-flex items-center gap-1.5 rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 px-4 min-h-[44px] text-sm font-medium text-gray-800 dark:text-gray-100">
              <Sparkles size={16} /> {journey.tourDone ? 'Restart the tour' : 'Take the tour'}
            </button>
          </div>
        </header>

        <section aria-labelledby="pillars-title">
          <h2 id="pillars-title" className="text-xl font-bold text-gray-900 dark:text-white">Three things you can do</h2>
          <ul className="mt-4 grid gap-3 md:grid-cols-3">
            {PILLARS.map((p) => {
              const Icon = PILLAR_ICON[p.id];
              return (
                <li key={p.id} id={p.id} className="rounded-2xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 p-5">
                  <Icon size={20} className="text-blue-600 dark:text-blue-400" aria-hidden="true" />
                  <h3 className="mt-2 font-semibold text-gray-900 dark:text-white">{p.title}</h3>
                  <p className="mt-1 text-sm text-gray-600 dark:text-gray-300">{p.blurb}</p>
                  <Link to={p.to} className="mt-3 inline-flex items-center gap-1.5 text-sm font-semibold text-blue-700 dark:text-blue-300">
                    {p.cta} <ArrowRight size={15} />
                  </Link>
                </li>
              );
            })}
          </ul>
        </section>

        <section aria-labelledby="journeys-title">
          <h2 id="journeys-title" className="text-xl font-bold text-gray-900 dark:text-white">Step by step</h2>
          <div className="mt-4 grid gap-4 lg:grid-cols-2">
            {uniqueJourneys.map((j) => (
              <div key={j.id} className="rounded-2xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 p-5">
                <h3 className="font-semibold text-gray-900 dark:text-white">{j.label}</h3>
                <p className="mb-3 text-sm text-gray-500 dark:text-gray-400">{j.hint}</p>
                <JourneyPlan journey={j} milestones={journey.milestones} compact />
              </div>
            ))}
          </div>
        </section>

        <section aria-labelledby="faq-title">
          <h2 id="faq-title" className="text-xl font-bold text-gray-900 dark:text-white">Questions people ask</h2>
          <div className="mt-4 divide-y divide-gray-200 dark:divide-gray-700 rounded-2xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800">
            {faqs.map((f) => {
              const isOpen = open === f.q;
              const id = `faq-${f.q.replace(/[^a-z]+/gi, '-').toLowerCase()}`;
              return (
                <div key={f.q}>
                  <h3>
                    <button
                      type="button"
                      aria-expanded={isOpen}
                      aria-controls={id}
                      onClick={() => setOpen(isOpen ? null : f.q)}
                      className="flex w-full items-center justify-between gap-3 px-5 py-4 min-h-[52px] text-left text-sm font-semibold text-gray-900 dark:text-white"
                    >
                      {f.q}
                      <ChevronDown size={16} className={`shrink-0 transition ${isOpen ? 'rotate-180' : ''}`} aria-hidden="true" />
                    </button>
                  </h3>
                  <div id={id} hidden={!isOpen} className="px-5 pb-4 text-sm text-gray-600 dark:text-gray-300">{f.a}</div>
                </div>
              );
            })}
          </div>
        </section>

        <section aria-labelledby="contact-title">
          <h2 id="contact-title" className="text-xl font-bold text-gray-900 dark:text-white">Still stuck?</h2>
          <ul className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <li>
              <button type="button" onClick={openAssistant} className="flex h-full w-full flex-col items-start rounded-2xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 p-5 text-left hover:border-blue-400">
                <Sparkles size={18} className="text-blue-600" aria-hidden="true" />
                <span className="mt-2 font-semibold text-gray-900 dark:text-white">Ask the assistant</span>
                <span className="text-sm text-gray-600 dark:text-gray-300">It looks up real businesses, placements and services.</span>
              </button>
            </li>
            <li>
              <a href={officialWhatsAppLink('Hello NowOpen, I need help with ')} target="_blank" rel="noopener noreferrer" className="flex h-full flex-col rounded-2xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 p-5 hover:border-blue-400">
                <MessageCircle size={18} className="text-green-600" aria-hidden="true" />
                <span className="mt-2 font-semibold text-gray-900 dark:text-white">WhatsApp us</span>
                <span className="text-sm text-gray-600 dark:text-gray-300 tabular-nums">{OFFICIAL_WHATSAPP_DISPLAY}</span>
              </a>
            </li>
            <li>
              <a href={problemHref} className="flex h-full flex-col rounded-2xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 p-5 hover:border-blue-400">
                <Bug size={18} className="text-red-600" aria-hidden="true" />
                <span className="mt-2 font-semibold text-gray-900 dark:text-white">Report a problem</span>
                <span className="text-sm text-gray-600 dark:text-gray-300">Opens an email to hello@nowopenafrica.com.</span>
              </a>
            </li>
            <li>
              <Link to="/contact" className="flex h-full flex-col rounded-2xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 p-5 hover:border-blue-400">
                <KeyRound size={18} className="text-gray-700 dark:text-gray-300" aria-hidden="true" />
                <span className="mt-2 font-semibold text-gray-900 dark:text-white">Contact page</span>
                <span className="text-sm text-gray-600 dark:text-gray-300">Accounts, partnerships and everything else.</span>
              </Link>
            </li>
          </ul>
        </section>
      </div>
    </div>
  );
}
