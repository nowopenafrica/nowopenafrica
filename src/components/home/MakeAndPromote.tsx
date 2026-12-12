import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, BadgeCheck, Eye, FileText, Megaphone } from 'lucide-react';

import { bankPreview, type BankDesign } from '../../lib/create/templateBank';
import { Editable } from '../editor/PageContent';

/**
 * Create and Promote, on the homepage.
 *
 * The homepage used to speak only for the directory. Two of the three things
 * in the header (Create, Promote) had no presence on the page most visitors
 * land on, apart from an "Ad Placements" tab that is empty while Promote 2.0
 * rebuilds its inventory from real owners.
 *
 * ── CREATE: REAL DESIGNS, NOT A MOCKUP ──────────────────────────────────
 *
 * The tiles are boards from the Template Bank, served from the same bucket
 * Create uses and opening the same design in Studio. Each is drawn for a
 * fictional demo brand and says so on the design itself. The count comes from
 * the catalogue, loaded lazily so the 760-row list never joins the entry
 * bundle: until it arrives the copy simply omits the number.
 *
 * ── PROMOTE: WHAT IS TRUE TODAY ─────────────────────────────────────────
 *
 * No counts and no "available" claims. The placement count is zero while
 * legacy stock rows stay archived, so this says what Promote does (preview
 * artwork on a surface drawn to scale, request a quote, pay only once the
 * owner confirms) and invites media owners to list a site. Trust wording for
 * individual placements stays in lib/promote/trust.ts.
 */

/*
 * A fresh six on every visit, drawn from the whole library (founder's call,
 * 2026-12-12) so the panel shows the range rather than the same menu forever.
 *
 * The draw is limited to boards the wall can show well: square to portrait
 * (1:1 up to 9:16), so no leaderboards, skyscrapers or three-slide carousels
 * squeezed into a column. Motion graphics are left out: some still carry
 * editable text from hidden animation frames (see the Template Bank notes),
 * and their first frame is not what the board looks like.
 */
const SHOWCASE_COUNT = 6;

function showcaseable(d: BankDesign): boolean {
  if (d.batch.startsWith('06')) return false;
  const ratio = d.height / d.width;
  return ratio >= 1 && ratio <= 16 / 9;
}

function drawShowcase(all: readonly BankDesign[], n = SHOWCASE_COUNT): BankDesign[] {
  const pool = all.filter(showcaseable);
  // Partial Fisher-Yates: the first n slots end up a uniform random sample.
  const out = [...pool];
  for (let i = 0; i < Math.min(n, out.length); i++) {
    const j = i + Math.floor(Math.random() * (out.length - i));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out.slice(0, n);
}

/** Placeholder heights while the catalogue chunk loads, so the wall does not jump. */
const SKELETON_HEIGHTS = ['h-56', 'h-40', 'h-64', 'h-44', 'h-52', 'h-36'];

const PROMOTE_POINTS = [
  { icon: Eye, text: 'See your artwork on a billboard, screen, bus or feed, drawn to scale, before you commission anything.' },
  { icon: FileText, text: 'Ask for a quote on the placements you want. The media owner confirms dates and price.' },
  { icon: BadgeCheck, text: 'Nothing is charged until the owner has confirmed. Prices stay indicative until then.' },
];

export default function MakeAndPromote() {
  const [designCount, setDesignCount] = useState<number | null>(null);
  const [showcase, setShowcase] = useState<BankDesign[] | null>(null);

  useEffect(() => {
    let alive = true;
    import('../../lib/create/templateBankData')
      .then((m) => {
        if (!alive) return;
        setDesignCount(m.BANK_DESIGNS.length);
        setShowcase(drawShowcase(m.BANK_DESIGNS));
      })
      .catch(() => { /* the copy reads fine without the number */ });
    return () => { alive = false; };
  }, []);

  return (
    <section aria-labelledby="make-promote-heading" className="py-16 sm:py-24 bg-white dark:bg-gray-950">
      <div className="site-container">
        <div className="max-w-2xl">
          <h2 id="make-promote-heading" className="text-[clamp(26px,2.4vw+14px,44px)] font-bold leading-[1.08] tracking-[-0.02em] text-gray-950 dark:text-white text-balance">
            <Editable slot="home.make.heading" as="span">Look the part. Then get seen.</Editable>
          </h2>
          <p className="mt-3 text-base sm:text-lg text-gray-600 dark:text-gray-400 max-w-[60ch]">
            <Editable slot="home.make.sub" as="span">
              Design what your business needs in Create, then plan where it runs with Promote.
            </Editable>
          </p>
        </div>

        <div className="mt-10 grid gap-5 lg:grid-cols-12">
          {/* CREATE — the wide panel, because it is the one with something to show. */}
          <div className="lg:col-span-7 rounded-[20px] bg-[#f4f1ec] dark:bg-gray-900 p-5 sm:p-8 flex flex-col">
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div className="max-w-md">
                <h3 className="text-xl sm:text-2xl font-bold tracking-[-0.01em] text-gray-950 dark:text-white">
                  Create
                </h3>
                <p className="mt-1.5 text-sm sm:text-base text-gray-700 dark:text-gray-300">
                  {designCount ? `${designCount.toLocaleString('en-US')} ready-made designs` : 'Ready-made designs'}{' '}
                  for flyers, posts, menus, signage and more. Open one, put your name and prices on it, download.
                </p>
              </div>
              <Link
                to="/media"
                className="inline-flex items-center gap-2 min-h-[44px] px-5 rounded-full bg-gray-950 text-white dark:bg-white dark:text-gray-950 text-sm font-semibold hover:bg-gray-800 dark:hover:bg-gray-100 transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-brand-600"
              >
                Open Create <ArrowRight size={16} aria-hidden />
              </Link>
            </div>

            {/* Masonry by columns: the boards keep their own proportions, which is
                the point of showing them as drawn. The wall is cut to a fixed
                height and fades out, so it reads as a glimpse of a larger
                library rather than a gallery to scroll past. */}
            <div className="relative mt-7 max-h-[300px] sm:max-h-[420px] overflow-hidden [mask-image:linear-gradient(to_bottom,black_72%,transparent)]">
            <div className="columns-2 sm:columns-3 gap-3 [&>*]:mb-3">
              {!showcase && SKELETON_HEIGHTS.map((h, i) => (
                <div key={i} aria-hidden="true" className={`break-inside-avoid rounded-xl bg-white/70 dark:bg-gray-800 ${h} motion-safe:animate-pulse`} />
              ))}
              {showcase?.map((d) => (
                <Link
                  key={d.id}
                  to={`/media/studio?bank=${d.id}`}
                  className="group relative block break-inside-avoid overflow-hidden rounded-xl bg-white dark:bg-gray-800 shadow-[0_1px_2px_rgba(16,24,40,0.06),0_8px_24px_-12px_rgba(16,24,40,0.18)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-600"
                  aria-label={`${d.name} design: open in Studio`}
                >
                  <img
                    src={bankPreview(d.id)}
                    alt=""
                    width={d.width}
                    height={d.height}
                    loading="lazy"
                    decoding="async"
                    className="block w-full h-auto motion-safe:transition-transform motion-safe:duration-500 motion-safe:ease-out motion-safe:group-hover:scale-[1.03]"
                  />
                  <span className="pointer-events-none absolute left-2 bottom-2 rounded-full bg-white/95 dark:bg-gray-900/90 px-2.5 py-1 text-[11px] font-semibold text-gray-900 dark:text-white opacity-0 translate-y-1 motion-safe:transition group-hover:opacity-100 group-hover:translate-y-0 group-focus-visible:opacity-100">
                    {d.name}
                  </span>
                </Link>
              ))}
            </div>
            </div>
            <p className="mt-3 text-xs text-gray-500 dark:text-gray-400">
              Shown with fictional demo brands. Yours carries your name, logo and prices.
            </p>
          </div>

          {/* PROMOTE */}
          <div className="lg:col-span-5 rounded-[20px] bg-gray-950 text-white p-5 sm:p-8 flex flex-col relative overflow-hidden">
            {/* A billboard frame, drawn as geometry: the one surface Promote is
                known for, at the 3:1 of a 48-sheet. */}
            <div aria-hidden="true" className="relative mx-auto w-full max-w-[360px] mb-8">
              <div className="aspect-[3/1] rounded-md border border-white/15 bg-gradient-to-br from-[#1e3a5f] via-[#172554] to-[#4c1d95] flex items-center justify-center overflow-hidden">
                <span className="text-[clamp(15px,1.4vw+8px,22px)] font-bold tracking-[-0.01em] text-white/95">
                  Your business here
                </span>
              </div>
              <div className="mx-auto h-10 w-[3px] bg-white/20" />
              <div className="mx-auto h-[3px] w-24 rounded-full bg-white/15" />
            </div>

            <h3 className="text-xl sm:text-2xl font-bold tracking-[-0.01em]">
              Promote
            </h3>
            <p className="mt-1.5 text-sm sm:text-base text-white/75">
              Plan outdoor, transit, radio and digital advertising in one place, and send one request to the people who own the space.
            </p>

            <ul className="mt-5 space-y-3">
              {PROMOTE_POINTS.map(({ icon: Icon, text }) => (
                <li key={text} className="flex gap-3 text-sm text-white/85">
                  <Icon size={17} className="mt-0.5 shrink-0 text-amber-300" aria-hidden />
                  <span>{text}</span>
                </li>
              ))}
            </ul>

            <div className="mt-auto pt-7 flex flex-wrap items-center gap-3">
              <Link
                to="/adverts"
                className="inline-flex items-center gap-2 min-h-[44px] px-5 rounded-full bg-white text-gray-950 text-sm font-semibold hover:bg-gray-100 transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-offset-gray-950 focus-visible:ring-white"
              >
                Plan a campaign <ArrowRight size={16} aria-hidden />
              </Link>
              <Link
                to="/dashboard?tab=adverts"
                className="inline-flex items-center gap-2 min-h-[44px] px-3 text-sm font-semibold text-white/80 hover:text-white underline-offset-4 hover:underline"
              >
                <Megaphone size={15} aria-hidden /> Own ad space? List it
              </Link>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
