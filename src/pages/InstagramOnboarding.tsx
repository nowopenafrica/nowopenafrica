/**
 * NOWOPEN | INSTAGRAM — find your business by name, brand or @handle.
 *
 * One box, two answers:
 *
 *  1. On NowOpen — as you type, public.search_business_suggestions matches
 *     name, @handle/username, phone, location or several words at once. Free:
 *     it reads our own directory, never Meta.
 *  2. On Instagram — on Search, instagram-intake `find` checks a few likely
 *     usernames for what was typed (the Instagram API has no name search,
 *     only exact usernames). Only real Business/Creator accounts come back.
 *     Any that NowOpen does not list yet is queued for the Instagram
 *     Autopilot, which files it into the Review queue within about 15 minutes.
 *     "Add it now" files it straight away.
 *  3. On the web — on Search, instagram-intake `web` searches the open web for
 *     the name, brand, website or handle. Only what the search results show is
 *     kept (own website, handle, published phone/address). New businesses go
 *     to the Review queue: a handle as an Autopilot lead, a website-only
 *     business filed from the site's own details. Cached per query for 7 days.
 *
 * Nothing here publishes a listing. A person reviews every new business; the
 * claim lives on the listing, behind sign-in and an admin review.
 *
 * Quota: the Instagram check is the only call that spends Meta's hourly
 * budget, so it runs on Search (not per keystroke) and the endpoint carries a
 * per-caller limit and a public ceiling (see instagram-intake).
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Instagram, Search, Loader2, ArrowRight, Store, MapPin, ShieldCheck, Clock, CheckCircle2 } from 'lucide-react';

import { supabase } from '../lib/supabase';
import { applySeo } from '../lib/seo';
import { suggestBusinesses, matchLabel, looksLikeNumber, type Suggestion } from '../lib/spotlight/suggest';
import WebResults, { type WebResult } from '../components/search/WebResults';

type LeadStatus = 'listed' | 'filed' | 'queued' | null;

export interface IgAccount {
  handle: string;
  name: string | null;
  biography: string;
  followersCount?: number | null;
  website?: string | null;
  status: LeadStatus;
  listing: { id: string; name: string | null; username: string | null } | null;
}

interface IgResult { accounts: IgAccount[]; checked: string[]; busy: boolean; error: string | null }

const listingHref = (l: { id: string; username: string | null }) => `/business/${l.username ?? l.id}`;
const followers = (n?: number | null) =>
  typeof n === 'number' ? `${n >= 10000 ? `${Math.round(n / 1000)}k` : n.toLocaleString()} followers` : null;

export default function InstagramOnboarding() {
  const [input, setInput] = useState('');
  const [suggestions, setSuggestions] = useState<Suggestion[]>([]);
  const [suggestError, setSuggestError] = useState<string | null>(null);
  const [typing, setTyping] = useState(false);
  const [searched, setSearched] = useState('');
  const [igBusy, setIgBusy] = useState(false);
  const [ig, setIg] = useState<IgResult | null>(null);
  const [filing, setFiling] = useState<string | null>(null);
  const [filed, setFiled] = useState<Record<string, { ok: boolean; message: string }>>({});
  const [webBusy, setWebBusy] = useState(false);
  const [web, setWeb] = useState<{ results: WebResult[]; problem: string | null } | null>(null);
  const seq = useRef(0);
  const webSeq = useRef(0);

  useEffect(() => {
    applySeo({
      title: 'Find your business by name or Instagram handle — NowOpen Africa',
      description:
        'Type your business name, brand or Instagram handle to see whether NowOpen Africa already lists you. '
        + 'If not, we add it from your public Instagram profile for review. Free, no Instagram login.',
      path: '/instagram',
    });
  }, []);

  // Live NowOpen matches as you type (free: our own directory).
  useEffect(() => {
    const q = input.trim();
    if (q.length < 2) { setSuggestions([]); setSuggestError(null); setTyping(false); return; }
    const my = ++seq.current;
    setTyping(true);
    const t = setTimeout(async () => {
      const { rows, error } = await suggestBusinesses(q, 8);
      if (my !== seq.current) return;
      setSuggestions(rows);
      setSuggestError(error);
      setTyping(false);
    }, 250);
    return () => clearTimeout(t);
  }, [input]);

  const search = useCallback(async () => {
    const q = input.trim();
    if (q.length < 2) return;
    setSearched(q);
    setFiled({});
    if (looksLikeNumber(q)) { setIg(null); setWeb(null); return; } // a phone or RC number has no Instagram username to guess
    void searchWeb(q);
    setIgBusy(true);
    setIg(null);
    try {
      const { data, error } = await supabase.functions.invoke('instagram-intake', { body: { action: 'find', q } });
      if (error) throw new Error(error.message);
      if (data?.ok === false) {
        setIg({ accounts: [], checked: [], busy: false, error: String(data.reason ?? 'Instagram could not be checked just now.') });
      } else {
        setIg({ accounts: (data?.accounts ?? []) as IgAccount[], checked: data?.checked ?? [], busy: !!data?.busy, error: null });
      }
    } catch (e) {
      setIg({ accounts: [], checked: [], busy: false, error: `We could not check Instagram just now (${(e as Error).message}).` });
    } finally {
      setIgBusy(false);
    }
  }, [input]); // eslint-disable-line react-hooks/exhaustive-deps

  /** The same query across the open web. Slow (up to a minute), so it runs beside the Instagram check. */
  const searchWeb = useCallback(async (q: string) => {
    const my = ++webSeq.current;
    setWebBusy(true);
    setWeb(null);
    try {
      const { data, error } = await supabase.functions.invoke('instagram-intake', { body: { action: 'web', q } });
      if (my !== webSeq.current) return;
      if (error) throw new Error(error.message);
      setWeb({ results: (data?.results ?? []) as WebResult[], problem: data?.ok === false ? String(data?.reason ?? 'The web could not be searched just now.') : (data?.problem ?? null) });
    } catch (e) {
      if (my !== webSeq.current) return;
      setWeb({ results: [], problem: `We could not search the web just now (${(e as Error).message}).` });
    } finally {
      if (my === webSeq.current) setWebBusy(false);
    }
  }, []);

  /** File one account into the Review queue now, rather than waiting for the Autopilot. */
  const addNow = useCallback(async (handle: string) => {
    setFiling(handle);
    try {
      const { data, error } = await supabase.functions.invoke('instagram-intake', { body: { handle } });
      if (error) throw new Error(error.message);
      const message = data?.outcome === 'already_filed'
        ? 'Already in our review queue.'
        : data?.outcome === 'already_listed'
          ? 'Already on NowOpen.'
          : String(data?.reason ?? (data?.ok ? 'Sent for review.' : 'That did not work.'));
      setFiled((f) => ({ ...f, [handle]: { ok: !!data?.ok, message } }));
    } catch (e) {
      setFiled((f) => ({ ...f, [handle]: { ok: false, message: `We could not do that just now (${(e as Error).message}).` } }));
    } finally {
      setFiling(null);
    }
  }, []);

  const q = input.trim();
  const showSuggestions = q.length >= 2;

  return (
    <div className="max-w-3xl mx-auto px-4 py-10">
      <div className="flex items-center gap-2.5 mb-2">
        <Instagram size={22} className="text-pink-600" />
        <h1 className="text-2xl font-extrabold text-gray-900 dark:text-white">Find your business</h1>
      </div>
      <p className="text-sm text-gray-600 dark:text-gray-300 mb-6">
        Type your business name, brand, website or Instagram handle. We check NowOpen Africa, Instagram and
        the wider web, and add your business for review if we do not list it yet.
      </p>

      <form className="flex gap-2 flex-wrap" onSubmit={(e) => { e.preventDefault(); void search(); }}>
        <div className="flex-1 min-w-[220px] flex items-center rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 px-3">
          <Search size={15} className="text-gray-400" />
          <input
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Business name, brand, website or @handle"
            aria-label="Business name, brand or Instagram handle"
            className="flex-1 bg-transparent px-2 py-3 text-sm outline-none"
          />
          {typing && <Loader2 size={14} className="animate-spin text-gray-400" />}
        </div>
        <button
          type="submit"
          disabled={igBusy || q.length < 2}
          className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-5 py-3 text-sm font-bold text-white hover:bg-blue-700 disabled:opacity-40 disabled:cursor-not-allowed min-h-[44px]"
        >
          {igBusy ? <Loader2 size={16} className="animate-spin" /> : <Search size={16} />}
          {igBusy ? 'Checking Instagram…' : 'Search'}
        </button>
      </form>
      <p className="mt-2 text-[11px] text-gray-500">
        No Instagram login needed, and nothing is posted to your account.
      </p>

      {/* On NowOpen */}
      {showSuggestions && (
        <section className="mt-6" aria-live="polite">
          <h2 className="text-xs font-bold uppercase tracking-wide text-gray-500 mb-2">On NowOpen</h2>
          {suggestError ? (
            <p className="text-sm text-amber-700 dark:text-amber-300">We could not search NowOpen just now. Please try again.</p>
          ) : suggestions.length === 0 ? (
            !typing && <p className="text-sm text-gray-600 dark:text-gray-300">No NowOpen listing matches “{q}” yet.</p>
          ) : (
            <div className="space-y-2">
              {suggestions.map((s) => (
                <div key={s.id} className="rounded-2xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 p-4 flex items-start gap-3 flex-wrap">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <Store size={15} className="text-gray-400 shrink-0" />
                      <span className="font-bold text-gray-900 dark:text-white">{s.name}</span>
                      {matchLabel(s) && (
                        <span className="rounded bg-gray-100 dark:bg-gray-700 px-1.5 py-0.5 text-[10px] font-semibold text-gray-600 dark:text-gray-300">{matchLabel(s)}</span>
                      )}
                    </div>
                    <p className="mt-1 text-[12px] text-gray-500 flex items-center gap-1.5 flex-wrap">
                      {s.location && <span className="inline-flex items-center gap-1"><MapPin size={11} /> {s.location}</span>}
                    </p>
                    {(s.claim_status ?? '').toLowerCase() === 'claimed' && (
                      <p className="mt-1 text-[11px] text-gray-500 inline-flex items-center gap-1"><ShieldCheck size={12} /> Someone has already claimed this listing.</p>
                    )}
                  </div>
                  <Link to={listingHref(s)} className="inline-flex items-center gap-2 rounded-xl border border-gray-300 dark:border-gray-600 px-4 py-2.5 text-[12px] font-semibold min-h-[44px]">
                    Open the listing <ArrowRight size={14} />
                  </Link>
                </div>
              ))}
            </div>
          )}
          {!searched && !typing && !suggestError && (
            <p className="mt-2 text-[12px] text-gray-500">Press Search to check Instagram and the web too.</p>
          )}
        </section>
      )}

      {/* On Instagram */}
      {(igBusy || ig) && (
        <section className="mt-6" aria-live="polite">
          <h2 className="text-xs font-bold uppercase tracking-wide text-gray-500 mb-2">On Instagram</h2>
          {igBusy && <p className="text-sm text-gray-600 dark:text-gray-300">Checking Instagram for “{searched}”…</p>}
          {ig?.error && <p className="text-sm text-amber-700 dark:text-amber-300">{ig.error}</p>}
          {ig && !ig.error && ig.accounts.length === 0 && (
            <div className="rounded-2xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 p-4 text-sm">
              <p className="text-gray-900 dark:text-white font-semibold">
                {ig.busy ? 'Instagram is busy just now.' : `We did not find a public Instagram business account for “${searched}”.`}
              </p>
              <p className="mt-1 text-[12px] text-gray-600 dark:text-gray-300">
                {ig.busy
                  ? 'Please try again in a few minutes.'
                  : 'Try your exact @handle. Only public Business or Creator accounts can be read.'}
              </p>
              <Link to="/add-business" className="mt-2 inline-flex items-center gap-1.5 underline text-[12px]">Add your business yourself <ArrowRight size={13} /></Link>
            </div>
          )}
          {ig && ig.accounts.length > 0 && (
            <div className="space-y-2">
              {ig.accounts.map((a) => {
                const done = filed[a.handle];
                const fl = followers(a.followersCount);
                return (
                  <div key={a.handle} className="rounded-2xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 p-4">
                    <div className="flex items-start gap-3 flex-wrap">
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <Instagram size={15} className="text-pink-600 shrink-0" />
                          <span className="font-bold text-gray-900 dark:text-white">{a.name}</span>
                          <a href={`https://www.instagram.com/${a.handle}/`} target="_blank" rel="noopener noreferrer" className="text-[12px] text-gray-500 underline">@{a.handle}</a>
                        </div>
                        {(a.biography || fl) && (
                          <p className="mt-1 text-[12px] text-gray-500 line-clamp-2">
                            {fl}{a.biography && fl ? ' · ' : ''}{a.biography}
                          </p>
                        )}
                      </div>
                      {a.status === 'listed' && a.listing && (
                        <Link to={listingHref(a.listing)} className="inline-flex items-center gap-2 rounded-xl border border-gray-300 dark:border-gray-600 px-4 py-2.5 text-[12px] font-semibold min-h-[44px]">
                          On NowOpen: open it <ArrowRight size={14} />
                        </Link>
                      )}
                      {a.status !== 'listed' && a.status !== 'filed' && !done && (
                        <button
                          onClick={() => void addNow(a.handle)}
                          disabled={filing !== null}
                          className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-4 py-2.5 text-[12px] font-bold text-white hover:bg-blue-700 disabled:opacity-40 min-h-[44px]"
                        >
                          {filing === a.handle ? <Loader2 size={14} className="animate-spin" /> : <Instagram size={14} />}
                          {filing === a.handle ? 'Reading Instagram…' : 'This is mine: add it now'}
                        </button>
                      )}
                    </div>
                    <p className="mt-2 text-[11px] text-gray-500 inline-flex items-center gap-1.5">
                      {done ? (
                        <span className={done.ok ? 'text-emerald-700 dark:text-emerald-300 inline-flex items-center gap-1' : 'text-amber-700 dark:text-amber-300'}>
                          {done.ok && <CheckCircle2 size={12} />} {done.message}
                        </span>
                      ) : a.status === 'filed' ? (
                        <><Clock size={12} /> Already in our review queue. A person checks it before it goes live.</>
                      ) : a.status === 'queued' ? (
                        <><Clock size={12} /> Not on NowOpen yet. We will add it to our review queue within about 15 minutes; a person checks it before it goes live.</>
                      ) : a.status === 'listed' ? (
                        <><CheckCircle2 size={12} /> This account is on a NowOpen listing.</>
                      ) : null}
                    </p>
                  </div>
                );
              })}
              <p className="text-[11px] text-gray-500">
                Instagram can’t be searched by name, so we checked {ig.checked.length} likely usernames. Not listed here?
                Search your exact @handle, or <Link to="/add-business" className="underline">add your business yourself</Link>.
              </p>
            </div>
          )}
        </section>
      )}

      {/* On the web */}
      <WebResults
        busy={webBusy}
        query={searched}
        results={web?.results ?? null}
        problem={web?.problem ?? null}
        action={(r) => {
          if (r.status || !r.instagram) return null;
          const h = r.instagram;
          const done = filed[h];
          if (done) return <span className={`text-[12px] ${done.ok ? 'text-emerald-700 dark:text-emerald-300' : 'text-amber-700 dark:text-amber-300'}`}>{done.message}</span>;
          return (
            <button
              onClick={() => void addNow(h)}
              disabled={filing !== null}
              className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-4 py-2.5 text-[12px] font-bold text-white hover:bg-blue-700 disabled:opacity-40 min-h-[44px]"
            >
              {filing === h ? <Loader2 size={14} className="animate-spin" /> : <Instagram size={14} />}
              {filing === h ? 'Reading Instagram…' : 'This is mine: add it now'}
            </button>
          );
        }}
      />
    </div>
  );
}
