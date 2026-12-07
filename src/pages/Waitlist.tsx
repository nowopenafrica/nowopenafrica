import { useState } from 'react';
import { Link } from 'react-router-dom';
import toast from 'react-hot-toast';
import { supabase } from '../lib/supabase';
import {
  Editable, PageContentProvider, useEditableSeo,
} from '../components/editor/PageContent';
import { CheckCircle, Mail, Rocket, BadgeCheck, Gift, Users, ArrowRight, Sparkles } from 'lucide-react';

const BUSINESS_TYPES = [
  'Business owner — I want to be discovered',
  'Advertiser — I want to book ad placements',
  'Placement owner — I have ad space to sell',
  'Creative professional — I offer media services',
  'Agency — I manage campaigns for clients',
  'Other',
];

const COUNTRIES = [
  'Nigeria', 'Kenya', 'Ghana', 'South Africa', 'Egypt', 'Ethiopia', 'Tanzania',
  'Uganda', 'Rwanda', 'Senegal', "Côte d'Ivoire", 'Morocco', 'Cameroon',
  'Zambia', 'Zimbabwe', 'Botswana', 'Namibia', 'Mozambique', 'DR Congo',
  'Algeria', 'Tunisia', 'Other',
];

const perks = [
  {
    key: 'pricing',
    icon: Gift,
    title: 'Founding member pricing',
    text: 'Lock in launch pricing for 12 months on any plan.',
  },
  {
    key: 'badge',
    icon: BadgeCheck,
    // Was "Free verified badge". The badge is earned by verifying, so the
    // perk is the place in the queue and the waived fee, not the badge.
    title: 'Priority verification',
    text: 'Founding businesses go to the front of the verification queue, free of charge.',
  },
  {
    key: 'early',
    icon: Rocket,
    title: 'Early access',
    text: 'Invites go out in order of signup, market by market.',
  },
];

export default function Waitlist() {
  return (
    <PageContentProvider page="waitlist">
      <WaitlistContent />
    </PageContentProvider>
  );
}

function WaitlistContent() {
  const [form, setForm] = useState({ name: '', email: '', business_type: '', country: '' });
  const [submitting, setSubmitting] = useState(false);
  const [done, setDone] = useState(false);

  // The pitch copy is editable. The form fields, countries and business
  // types stay coded — the selector options are data, not copy.
  useEditableSeo({
    titleSlot: 'waitlist.seo.title',
    descriptionSlot: 'waitlist.seo.description',
    title: 'Join the Waitlist — NowOpen Africa',
    description:
      'Get early access to NowOpen Africa in your market. Founding members lock in launch pricing, priority verification and early invites.',
    path: '/waitlist',
    image: '/og-image.png',
  });

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const base = {
        name: form.name.trim(),
        email: form.email.trim().toLowerCase(),
        business_type: form.business_type,
        country: form.country,
        source: 'website',
      };
      let { error } = await supabase.from('waitlist').insert([base]);

      // Some deployments have a legacy waitlist table with extra NOT NULL
      // columns this form never collected (full_name, phone), which rejected
      // every signup with a not-null violation. Retry once filling those
      // legacy columns so signups succeed there too. On a clean schema the
      // first insert already succeeds, so this never runs.
      if (error && /not-null|null value|full_name|phone|user_type/i.test(error.message)) {
        ({ error } = await supabase.from('waitlist').insert([{
          ...base, full_name: base.name, phone: '', user_type: base.business_type || 'business',
        }]));
      }

      if (error) {
        // 23505 = unique violation → they're already on the list
        if (error.code === '23505') {
          setDone(true);
          toast.success("You're already on the list!");
          return;
        }
        throw error;
      }
      setDone(true);
      toast.success('Welcome to the waitlist!');
    } catch (err: any) {
      console.error('Waitlist signup failed:', err);
      toast.error('Could not join the waitlist just now. Please try again in a moment.');
    } finally {
      setSubmitting(false);
    }
  };

  if (done) {
    return (
      <div className="min-h-screen flex items-center justify-center px-4" style={{ background: 'linear-gradient(135deg, #1e3a5f 0%, #4c1d95 20%, #831843 40%, #9a3412 60%, #92400e 80%, #166534 100%)' }}>
        <div className="bg-white dark:bg-gray-800 rounded-2xl shadow-2xl max-w-lg w-full p-10 text-center space-y-5">
          <div className="w-16 h-16 mx-auto bg-green-100 dark:bg-green-900/30 rounded-full flex items-center justify-center">
            <CheckCircle size={32} className="text-green-600 dark:text-green-400" />
          </div>
          <h1 className="text-2xl font-bold text-gray-900 dark:text-white">You're on the list! 🎉</h1>
          <p className="text-gray-600 dark:text-gray-400">
            We'll email <span className="font-medium text-gray-900 dark:text-white">{form.email}</span> your
            invite as we open up{form.country ? ` in ${form.country}` : ''}. Founding members
            are invited first, market by market.
          </p>
          <div className="pt-2 flex flex-col sm:flex-row gap-3 justify-center">
            <Link
              to="/"
              className="inline-flex items-center justify-center px-6 min-h-[44px] bg-blue-600 text-white font-medium rounded-lg hover:bg-blue-700 transition"
            >
              Explore the Platform
            </Link>
            <Link
              to="/pricing"
              className="inline-flex items-center justify-center px-6 min-h-[44px] bg-gray-100 dark:bg-gray-700 text-gray-800 dark:text-gray-100 font-medium rounded-lg hover:bg-gray-200 dark:hover:bg-gray-600 transition"
            >
              See Pricing
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gray-50 dark:bg-gray-900">
      <section className="text-white" style={{ background: 'linear-gradient(135deg, #1e3a5f 0%, #4c1d95 20%, #831843 40%, #9a3412 60%, #92400e 80%, #166534 100%)' }}>
        <div className="site-container py-16 grid grid-cols-1 lg:grid-cols-2 gap-12 items-center">
          {/* Pitch — centered on mobile/tablet where it stacks above the form
              as its own block; reverts to the original left-aligned look
              once it sits beside the form at lg: (2-column layout). */}
          <div className="space-y-6 text-center lg:text-left">
            <div className="inline-flex items-center gap-2 px-4 py-2 bg-white/10 backdrop-blur-sm rounded-full text-sm font-medium">
              <Sparkles size={16} className="text-yellow-300" />
              <Editable slot="waitlist.hero.pill" as="span">Invite-only early access</Editable>
            </div>
            <h1 className="text-3xl md:text-5xl font-bold leading-tight">
              <Editable slot="waitlist.hero.title" as="span">Be first when Africa's business growth ecosystem goes live</Editable>
            </h1>
            <p className="text-blue-100 text-base md:text-lg">
              <Editable slot="waitlist.hero.lead" as="span">
                NowOpen Africa connects businesses, advertising placements and creative
                professionals across 20+ African markets. Join the waitlist and we'll send
                your invite as we open your market.
              </Editable>
            </p>
            <div className="flex items-center justify-center lg:justify-start gap-3 text-sm text-blue-100">
              <Users size={18} className="flex-shrink-0" />
              <Editable slot="waitlist.hero.note" as="span">Businesses, advertisers and creators across Africa are joining the line.</Editable>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-2">
              {perks.map(({ key, icon: PerkIcon, title, text }) => (
                <div key={title} className="bg-white/10 backdrop-blur-sm rounded-xl p-4">
                  <PerkIcon size={20} className="text-yellow-300 mb-2 mx-auto lg:mx-0" />
                  <h3 className="font-semibold text-sm mb-1">
                    <Editable slot={`waitlist.perk.${key}.title`} as="span">{title}</Editable>
                  </h3>
                  <p className="text-xs text-blue-100">
                    <Editable slot={`waitlist.perk.${key}.body`} as="span">{text}</Editable>
                  </p>
                </div>
              ))}
            </div>
          </div>

          {/* Form */}
          <div className="bg-white dark:bg-gray-800 rounded-2xl shadow-2xl p-8 text-gray-900 dark:text-white">
            <h2 className="text-xl font-bold mb-1 text-center sm:text-left">
              <Editable slot="waitlist.form.title" as="span">Africa is NowOpen</Editable>
            </h2>
            <p className="text-sm text-gray-600 dark:text-gray-400 mb-6 text-center sm:text-left">
              <Editable slot="waitlist.form.sub" as="span">Takes 30 seconds. No payment needed.</Editable>
            </p>
            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label htmlFor="waitlist-name" className="block text-xs font-medium text-gray-700 dark:text-gray-300 mb-1">Full name</label>
                <input
                  id="waitlist-name"
                  name="name"
                  autoComplete="name"
                  type="text"
                  required
                  value={form.name}
                  onChange={e => setForm({ ...form, name: e.target.value })}
                  placeholder="Amina Okafor"
                  className="w-full px-4 min-h-[44px] border border-gray-300 dark:border-gray-600 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent text-sm bg-white dark:bg-gray-800"
                />
              </div>
              <div>
                <label htmlFor="waitlist-email" className="block text-xs font-medium text-gray-700 dark:text-gray-300 mb-1">Email address</label>
                <div className="relative">
                  <Mail className="absolute left-3 top-3.5 text-gray-400" size={18} />
                  <input
                    id="waitlist-email"
                    name="email"
                    autoComplete="email"
                    type="email"
                    required
                    value={form.email}
                    onChange={e => setForm({ ...form, email: e.target.value })}
                    placeholder="you@business.com"
                    className="w-full pl-10 pr-4 min-h-[44px] border border-gray-300 dark:border-gray-600 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent text-sm bg-white dark:bg-gray-800"
                  />
                </div>
              </div>
              <div>
                <label htmlFor="waitlist-type" className="block text-xs font-medium text-gray-700 dark:text-gray-300 mb-1">I am a…</label>
                <select
                  id="waitlist-type"
                  name="business_type"
                  required
                  value={form.business_type}
                  onChange={e => setForm({ ...form, business_type: e.target.value })}
                  className="w-full px-4 min-h-[44px] border border-gray-300 dark:border-gray-600 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent text-sm bg-white dark:bg-gray-800"
                >
                  <option value="" disabled>Select what describes you best</option>
                  {BUSINESS_TYPES.map(t => <option key={t} value={t}>{t}</option>)}
                </select>
              </div>
              <div>
                <label htmlFor="waitlist-country" className="block text-xs font-medium text-gray-700 dark:text-gray-300 mb-1">Country</label>
                <select
                  id="waitlist-country"
                  name="country"
                  autoComplete="country-name"
                  required
                  value={form.country}
                  onChange={e => setForm({ ...form, country: e.target.value })}
                  className="w-full px-4 min-h-[44px] border border-gray-300 dark:border-gray-600 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent text-sm bg-white dark:bg-gray-800"
                >
                  <option value="" disabled>Select your country</option>
                  {COUNTRIES.map(c => <option key={c} value={c}>{c}</option>)}
                </select>
              </div>
              <button
                type="submit"
                disabled={submitting}
                className="w-full flex items-center justify-center gap-2 px-6 py-3.5 bg-blue-600 text-white font-semibold rounded-lg hover:bg-blue-700 transition disabled:opacity-50"
              >
                {submitting ? 'Joining…' : 'Get My Invite'}
                {!submitting && <ArrowRight size={18} />}
              </button>
              <p className="text-xs text-gray-500 dark:text-gray-400 text-center">
                We'll only email you about your invite and launch news. No spam, ever.
              </p>
            </form>
          </div>
        </div>
      </section>

      {/* How it works */}
      <section className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-16">
        <h2 className="text-2xl md:text-3xl font-bold text-gray-900 dark:text-white text-center mb-10">
          <Editable slot="waitlist.steps.heading" as="span">How the invite rollout works</Editable>
        </h2>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          {[
            { key: '1', step: '1', title: 'Join the list', text: 'Tell us who you are and where you operate — that decides your rollout wave.' },
            { key: '2', step: '2', title: 'Get your invite', text: 'We open market by market, starting with Nigeria, Kenya, Ghana, South Africa and Egypt.' },
            { key: '3', step: '3', title: 'Launch day setup', text: 'Claim your profile, get verified free, and start listing, booking or selling from day one.' },
          ].map(s => (
            <div key={s.step} className="bg-white dark:bg-gray-800 rounded-xl border border-gray-100 dark:border-gray-800 shadow-sm p-6 text-center sm:text-left">
              <div className="w-10 h-10 bg-blue-600 text-white rounded-full flex items-center justify-center font-bold mb-4 mx-auto sm:mx-0">
                {s.step}
              </div>
              <h3 className="font-semibold text-gray-900 dark:text-white mb-2">
                <Editable slot={`waitlist.steps.${s.key}.title`} as="span">{s.title}</Editable>
              </h3>
              <p className="text-sm text-gray-600 dark:text-gray-400">
                <Editable slot={`waitlist.steps.${s.key}.body`} as="span">{s.text}</Editable>
              </p>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
