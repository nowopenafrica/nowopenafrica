import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';

import { Editable } from '../editor/PageContent';
import { NOWOPEN_GRADIENT } from '../../lib/brand';

/**
 * The one ask the homepage makes of a business owner.
 *
 * It replaces four blocks that each asked the same person for something
 * different: "Join the waitlist" and "Explore the platform" under the
 * directory, four "Why businesses choose NowOpen" cards, a gradient "Ready to
 * Grow Your Business?" band whose main button read "Africa is NowOpen", and an
 * "Add your business" link under that. Owners had five doors and no reason to
 * pick one.
 *
 * Now there is one: send the name, and NowOpen builds the profile
 * (SendYourBusiness, unchanged, still writing to the queue a person reads;
 * the page passes it in as `form` so its source is set where it is used).
 * Doing it yourself, pricing and the founding-member waitlist stay one click
 * away for the people who want them.
 *
 * The steps are numbered because they are a sequence. Every sentence here is
 * something the product does today; the founding-member line keeps the
 * corrected 2026-12-07 wording (priority review, not a free badge).
 *
 * Uses the brand gradient, which lib/brand.ts allows once per page: this is
 * the only band that carries it.
 */

const STEPS = [
  { title: 'Send the name', body: 'Your business name and a WhatsApp number, phone or Instagram. No account needed.' },
  { title: 'We build the profile', body: 'Hours, photos, services and contacts, from what you send us and what is already public.' },
  { title: 'You check it and claim it', body: 'Nothing goes live as yours until you have seen it. Claimed profiles are marked.' },
];

export default function OwnerBand({ listedCount, form }: { listedCount: number | null; form: ReactNode }) {
  return (
    <section
      aria-labelledby="owner-band-heading"
      className="relative overflow-hidden text-white"
      style={{ background: NOWOPEN_GRADIENT }}
    >
      <div className="site-container py-16 sm:py-24 grid gap-10 lg:grid-cols-12 lg:gap-14 items-start">
        <div className="lg:col-span-6">
          <h2 id="owner-band-heading" className="text-[clamp(28px,2.6vw+14px,48px)] font-bold leading-[1.05] tracking-[-0.02em] text-balance">
            <Editable slot="home.owner.heading" as="span">Run a business? Your profile is one message away.</Editable>
          </h2>
          <p className="mt-4 text-base sm:text-lg text-blue-100/90 max-w-[52ch]">
            {listedCount
              ? `${listedCount.toLocaleString('en-US')} businesses are already listed, most from public information. `
              : ''}
            <Editable slot="home.owner.sub" as="span">
              Send us yours and we will set it up properly, so customers can find you in search, Open now and Near me.
            </Editable>
          </p>

          <ol className="mt-9 space-y-6">
            {STEPS.map((s, i) => (
              <li key={s.title} className="flex gap-4">
                <span
                  aria-hidden="true"
                  className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-white/30 text-sm font-bold tabular-nums"
                >
                  {i + 1}
                </span>
                <div>
                  <p className="font-semibold text-white">{s.title}</p>
                  <p className="mt-0.5 text-sm text-blue-100/80 max-w-[46ch]">{s.body}</p>
                </div>
              </li>
            ))}
          </ol>
        </div>

        <div className="lg:col-span-6 lg:pt-2">
          {form}

          <div className="mt-6 flex flex-wrap items-center gap-x-5 gap-y-2 text-sm">
            <Link to="/add-business" className="inline-flex items-center gap-1.5 min-h-[44px] font-semibold text-white hover:underline underline-offset-4">
              Rather do it yourself? Add your business <ArrowRight size={15} aria-hidden />
            </Link>
            <Link to="/pricing" className="inline-flex items-center min-h-[44px] text-blue-100/85 hover:text-white hover:underline underline-offset-4">
              Pricing
            </Link>
          </div>

          <p className="mt-4 text-sm text-blue-100/75 max-w-[56ch]">
            <Editable slot="home.cta.body.v2" as="span">
              Invite-only early access. Founding members keep launch pricing for
              twelve months and get their verification reviewed first.
            </Editable>{' '}
            <Link to="/waitlist" className="font-semibold text-white underline underline-offset-4 decoration-white/40 hover:decoration-white">
              Join the waitlist
            </Link>
          </p>
        </div>
      </div>
    </section>
  );
}
