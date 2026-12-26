import SmartImg from '../SmartImg';
import { credentialList, faqList, stringList, teamList, policyEntries } from '../../lib/businessProfile';
import { shortIntro } from '../../lib/businessPage/pageRules';
import { muted, pad, Section } from './parts';

const text = (v: unknown) => String(v ?? '').trim();

const POLICY_LABEL: Record<string, string> = {
  refund: 'Refunds', cancellation: 'Cancellations', delivery: 'Delivery',
  booking: 'Bookings', warranty: 'Warranty', returns: 'Returns',
};

export function storyOf(b: any) {
  const description = text(b.description);
  const about = text(b.about);
  // The first screen may have shortened the description; the rest belongs here.
  const rest = !about && shortIntro(description) !== description ? description : '';
  // Owners often open both texts with the same sentence; the first screen has said it.
  const intro = shortIntro(description);
  const main = about || rest;
  const fresh = intro && main !== intro && main.startsWith(intro) ? main.slice(intro.length).trim() : main;
  const prose = [fresh === intro ? '' : fresh, text(b.story)].filter((t, i, all) => t && all.indexOf(t) === i);
  return {
    prose,
    whyUs: stringList(b.why_us),
    values: stringList(b.core_values),
    credentials: credentialList(b.credentials),
    vision: text(b.vision),
    mission: text(b.mission),
    team: teamList(b.team),
    questions: [
      ...faqList(b.faqs),
      ...policyEntries(b.policies).map((p) => ({ q: POLICY_LABEL[p.key] ?? p.key.replace(/_/g, ' '), a: p.text })),
    ],
  };
}

export type Story = ReturnType<typeof storyOf>;

export const hasAbout = (s: Story) =>
  s.prose.length + s.whyUs.length + s.values.length + s.credentials.length > 0;

export const hasPurposeOrTeam = (s: Story) => Boolean(s.vision || s.mission || s.team.length);

/** "Strategy first - we understand the idea" reads better with its name set apart. */
function Reason({ text: t }: { text: string }) {
  const m = /^(.{3,40}?)\s*(?: [-–—] |: )\s*(.+)$/s.exec(t);
  if (!m) return <>{t}</>;
  return <><b className="block text-lg text-gray-900 dark:text-white">{m[1]}</b>{m[2]}</>;
}

export function About({ story, name }: { story: Story; name: string }) {
  const lists = [
    { title: 'Why choose us', items: story.whyUs },
    { title: 'What we stand for', items: story.values },
    {
      title: 'Credentials',
      items: story.credentials.map((c) => [c.label, c.issuer, c.year].filter(Boolean).join(', ')),
    },
  ].filter((l) => l.items.length > 0);
  return (
    <Section id="about" title={`About ${name}`}>
      <div className={story.prose.length > 0 && lists.length > 0 ? 'grid gap-12 lg:grid-cols-[6fr_5fr] lg:gap-20' : ''}>
        {story.prose.length > 0 && (
          <div className="max-w-[68ch] space-y-5 text-lg sm:text-xl leading-relaxed text-gray-800 dark:text-gray-100">
            {story.prose.map((p) => <p key={p} className="whitespace-pre-line">{p}</p>)}
          </div>
        )}
        {lists.length > 0 && (
          <div className="space-y-10">
            {lists.map((l) => (
              <div key={l.title}>
                <h3 className="text-xl font-bold text-gray-900 dark:text-white">{l.title}</h3>
                <ul className="mt-3">
                  {l.items.map((item) => (
                    <li key={item} className={`border-t border-gray-200 dark:border-gray-700 py-3 text-base ${muted}`}>
                      <Reason text={item} />
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        )}
      </div>
    </Section>
  );
}

export function PurposeAndTeam({ story }: { story: Story }) {
  if (!hasPurposeOrTeam(story)) return null;
  return (
    <section aria-label="Purpose and team" className={`bg-[var(--bp-deep)] text-white py-14 sm:py-20 ${pad}`}>
      {(story.vision || story.mission) && (
        <div className="grid gap-10 md:grid-cols-2 md:gap-16">
          {[['Vision', story.vision], ['Mission', story.mission]].filter(([, t]) => t).map(([label, t]) => (
            <div key={label}>
              <h2 className="text-2xl font-bold">{label}</h2>
              <p className="mt-3 max-w-[56ch] text-lg sm:text-xl leading-relaxed text-white/85">{t}</p>
            </div>
          ))}
        </div>
      )}
      {story.team.length > 0 && (
        <div className={story.vision || story.mission ? 'mt-12 border-t border-white/20 pt-9' : ''}>
          <h2 className="mb-6 text-2xl font-bold">Team</h2>
          <ul className="flex flex-wrap gap-x-12 gap-y-7">
            {story.team.map((m) => (
              <li key={m.name} className="flex max-w-sm items-center gap-4">
                {m.photo_url && <SmartImg src={m.photo_url} alt="" className="h-16 w-16 shrink-0 rounded-full object-cover" />}
                <div>
                  <p className="text-lg font-bold">{m.name}</p>
                  {m.role && <p className="text-white/75">{m.role}</p>}
                  {m.bio && <p className="mt-1 text-sm text-white/75">{m.bio}</p>}
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}

export function Questions({ story }: { story: Story }) {
  return (
    <Section id="questions" title="Before you get in touch" tone="soft">
      <div className="max-w-4xl border-b border-gray-300 dark:border-gray-700">
        {story.questions.map((f) => (
          <details key={f.q} className="border-t border-gray-300 dark:border-gray-700">
            <summary className="flex min-h-[56px] cursor-pointer items-center py-3 text-lg font-bold text-gray-900 dark:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--bp)] rounded-md">{f.q}</summary>
            <p className={`max-w-[68ch] whitespace-pre-line pb-5 text-base sm:text-lg ${muted}`}>{f.a}</p>
          </details>
        ))}
      </div>
    </Section>
  );
}
