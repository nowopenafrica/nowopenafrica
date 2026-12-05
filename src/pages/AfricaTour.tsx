import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Building2, MapPin, Handshake, Megaphone, Store, Landmark, Clapperboard, HeartHandshake, Globe2 } from 'lucide-react';

import { applySeo } from '../lib/seo';
import PlatformEnquiryModal from '../components/PlatformEnquiryModal';
import { PUBLIC_ROUTE } from '../lib/africaTour';

/**
 * nowopenafrica.com/africa-tour — the public face of the Africa Tour.
 *
 * WHAT IT MAY SAY. Only what is true today: the tour is in planning, Lagos is the first stop, and
 * the route is a proposal. No dates, no sponsor logos, no visit counts, no audience numbers — the
 * command centre holds the real state and none of it is public yet. When a stop is confirmed, it
 * appears here because someone published it, not because the page guessed.
 *
 * WHERE THE BUTTONS GO. Into queues that already have reviewers:
 *   - Nominate a business  → /nominate (radar_candidates), tagged ?src=africa-tour
 *   - Send your business   → /send-business (profile_requests), tagged ?src=africa-tour
 *   - Invite us / sponsor  → platform_enquiries, kind 'platform', read in the admin dashboard
 * No new submission table: a second pipeline is a second place for a message to be forgotten.
 */

type Enquiry = { id: string; title: string; prefix: string } | null;

const INVITE: NonNullable<Enquiry> = {
  id: 'africa-tour-invite',
  title: 'Africa Tour: invite NowOpen to my city',
  prefix: 'Africa Tour invitation',
};
const PARTNER: NonNullable<Enquiry> = {
  id: 'africa-tour-partner',
  title: 'Africa Tour: sponsorship or partnership',
  prefix: 'Africa Tour partnership',
};

const IN_EVERY_CITY = [
  { icon: Store, title: 'Businesses', text: 'We visit the people building African brands, film their story, and with their consent put them on NowOpen.' },
  { icon: Landmark, title: 'Places', text: 'Landmarks, markets, culture and food, and the local businesses around them.' },
  { icon: Megaphone, title: 'Advertising', text: 'Billboards, screens, radio and transit media, recorded with the owner and verified before anyone can book them.' },
  { icon: Clapperboard, title: 'Stories', text: 'Founder interviews, city films and a documentary series: 54 Nations, One Africa.' },
  { icon: HeartHandshake, title: 'Community', text: 'Support for young entrepreneurs and creatives through credible local organisations, reported openly.' },
  { icon: Handshake, title: 'Partnerships', text: 'Introductions between businesses, institutions and brands across borders.' },
];

export default function AfricaTour() {
  const [enquiry, setEnquiry] = useState<Enquiry>(null);

  useEffect(() => applySeo({
    title: 'The Africa Tour — NowOpen Africa',
    description:
      'NowOpen Africa is going on the road to discover African businesses, places and stories, one city at a time. Lagos is the first stop. Nominate a business or invite us to your city.',
    path: '/africa-tour',
    image: '/og-image.png',
  }), []);

  return (
    <div className="bg-white dark:bg-gray-950">
      {/* Hero */}
      <section className="bg-gray-950 text-white">
        <div className="max-w-5xl mx-auto px-4 py-16 sm:py-24">
          <p className="text-xs font-bold uppercase tracking-[0.25em] text-amber-400">NowOpen Africa · The Africa Tour</p>
          <h1 className="mt-4 text-4xl sm:text-6xl font-extrabold leading-[1.05]">
            54 nations. Countless stories. One open continent.
          </h1>
          <p className="mt-6 max-w-2xl text-lg text-gray-300">
            We are taking NowOpen off the screen and onto the road: meeting the people behind African businesses,
            discovering cities and making what we find easy for everyone to discover.
          </p>
          <p className="mt-3 max-w-2xl text-sm text-gray-400">
            The tour is in planning. Lagos is the first stop. Dates and confirmed stops will be announced on this page.
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <Link to="/nominate?src=africa-tour"
              className="inline-flex min-h-[48px] items-center gap-2 rounded-full bg-amber-400 px-6 font-bold text-gray-950 hover:bg-amber-300">
              Nominate a business <ArrowRight size={18} />
            </Link>
            <button type="button" onClick={() => setEnquiry(INVITE)}
              className="inline-flex min-h-[48px] items-center gap-2 rounded-full border border-white/30 px-6 font-semibold hover:bg-white/10">
              Invite us to your city
            </button>
          </div>
          <p className="mt-10 text-sm font-bold tracking-[0.3em] text-white/70">AFRICA IS NOWOPEN.</p>
        </div>
      </section>

      {/* What happens in each city */}
      <section className="max-w-5xl mx-auto px-4 py-14">
        <h2 className="text-2xl sm:text-3xl font-extrabold text-gray-900 dark:text-white">What we do in every city</h2>
        <p className="mt-2 max-w-2xl text-gray-600 dark:text-gray-300">
          The tour is the physical side of the platform. Everything we find comes back to NowOpen, so it stays discoverable after we leave.
        </p>
        <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {IN_EVERY_CITY.map(({ icon: Icon, title, text }) => (
            <div key={title} className="rounded-2xl border border-gray-200 dark:border-gray-800 p-5">
              <Icon size={22} className="text-amber-600 dark:text-amber-400" />
              <p className="mt-3 font-bold text-gray-900 dark:text-white">{title}</p>
              <p className="mt-1 text-sm text-gray-600 dark:text-gray-300">{text}</p>
            </div>
          ))}
        </div>
      </section>

      {/* The route */}
      <section className="bg-gray-50 dark:bg-gray-900">
        <div className="max-w-5xl mx-auto px-4 py-14">
          <h2 className="text-2xl sm:text-3xl font-extrabold text-gray-900 dark:text-white">The proposed route</h2>
          <p className="mt-2 max-w-2xl text-gray-600 dark:text-gray-300">
            Six regional phases, starting with a Lagos pilot. This is a plan, not a booked itinerary: every country is
            visited only after its travel, safety and permission checks are done.
          </p>
          <ol className="mt-8 grid gap-3 sm:grid-cols-2">
            {PUBLIC_ROUTE.map((p, i) => (
              <li key={p.phase} className="rounded-2xl bg-white dark:bg-gray-950 border border-gray-200 dark:border-gray-800 p-5">
                <p className="text-xs font-bold tracking-[0.2em] text-gray-500">{String(i + 1).padStart(2, '0')}</p>
                <p className="mt-1 font-bold text-gray-900 dark:text-white">{p.label}</p>
                <p className="mt-1 flex items-start gap-1.5 text-sm text-gray-600 dark:text-gray-300">
                  <MapPin size={15} className="mt-0.5 shrink-0" /> {p.cities}
                </p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      {/* Get involved */}
      <section className="max-w-5xl mx-auto px-4 py-14">
        <h2 className="text-2xl sm:text-3xl font-extrabold text-gray-900 dark:text-white">Join the journey</h2>
        <div className="mt-8 grid gap-4 sm:grid-cols-2">
          <Link to="/nominate?src=africa-tour" className="group rounded-2xl border border-gray-200 dark:border-gray-800 p-5 hover:border-amber-400">
            <Building2 size={22} className="text-amber-600 dark:text-amber-400" />
            <p className="mt-3 font-bold text-gray-900 dark:text-white">Nominate a business</p>
            <p className="mt-1 text-sm text-gray-600 dark:text-gray-300">A business we should visit. Its name and town are enough.</p>
          </Link>
          <Link to="/send-business?src=africa-tour" className="group rounded-2xl border border-gray-200 dark:border-gray-800 p-5 hover:border-amber-400">
            <Store size={22} className="text-amber-600 dark:text-amber-400" />
            <p className="mt-3 font-bold text-gray-900 dark:text-white">Put your own business forward</p>
            <p className="mt-1 text-sm text-gray-600 dark:text-gray-300">We set up your NowOpen page; you check it and claim it.</p>
          </Link>
          <button type="button" onClick={() => setEnquiry(INVITE)} className="text-left rounded-2xl border border-gray-200 dark:border-gray-800 p-5 hover:border-amber-400">
            <Globe2 size={22} className="text-amber-600 dark:text-amber-400" />
            <p className="mt-3 font-bold text-gray-900 dark:text-white">Invite us to your city</p>
            <p className="mt-1 text-sm text-gray-600 dark:text-gray-300">For communities, tourism bodies, business associations and hosts.</p>
          </button>
          <button type="button" onClick={() => setEnquiry(PARTNER)} className="text-left rounded-2xl border border-gray-200 dark:border-gray-800 p-5 hover:border-amber-400">
            <Handshake size={22} className="text-amber-600 dark:text-amber-400" />
            <p className="mt-3 font-bold text-gray-900 dark:text-white">Sponsor or partner with the tour</p>
            <p className="mt-1 text-sm text-gray-600 dark:text-gray-300">Brands and institutions who want to support the journey. We reply personally.</p>
          </button>
        </div>
      </section>

      {enquiry && (
        <PlatformEnquiryModal
          kind="platform"
          itemId={enquiry.id}
          itemTitle={enquiry.title}
          subjectPrefix={enquiry.prefix}
          onClose={() => setEnquiry(null)}
        />
      )}
    </div>
  );
}
