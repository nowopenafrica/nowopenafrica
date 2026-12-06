/**
 * "On the web": businesses a web search found for what someone typed, as the
 * server checked them against NowOpen (see supabase/functions/_shared/webFind.ts).
 * Shared by /instagram and /spotlight; each page supplies its own action button.
 */
import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Globe, Instagram, MapPin, Phone, Clock, CheckCircle2, ArrowRight, Loader2 } from 'lucide-react';

export type WebStatus = 'listed' | 'filed' | 'queued' | null;

export interface WebResult {
  name: string;
  website: string | null;
  instagram: string | null;
  phone: string | null;
  address: string | null;
  city: string | null;
  country: string | null;
  summary: string | null;
  sources: string[];
  status: WebStatus;
  listing: { id: string; name: string | null; username: string | null } | null;
  note: string | null;
}

const hostLabel = (url: string) => { try { return new URL(url).hostname.replace(/^www\./, ''); } catch { return url; } };
const listingHref = (l: { id: string; username: string | null }) => `/business/${l.username ?? l.id}`;

export default function WebResults({ busy, query, results, problem, action }: {
  busy: boolean;
  query: string;
  results: WebResult[] | null;
  problem: string | null;
  /** The page's own button for a result that is not on NowOpen yet. */
  action?: (r: WebResult) => ReactNode;
}) {
  if (!busy && !results && !problem) return null;
  return (
    <section className="mt-6" aria-live="polite">
      <h2 className="text-xs font-bold uppercase tracking-wide text-gray-500 mb-2 flex items-center gap-1.5">
        On the web {busy && <Loader2 size={13} className="animate-spin" />}
      </h2>
      {busy && <p className="text-sm text-gray-600 dark:text-gray-300">Searching the web for “{query}”. This can take up to a minute…</p>}
      {!busy && problem && <p className="text-sm text-amber-700 dark:text-amber-300">{problem}</p>}
      {!busy && !problem && results && results.length === 0 && (
        <p className="text-sm text-gray-600 dark:text-gray-300">The web search did not find a business it could confirm for “{query}”.</p>
      )}
      {!busy && results && results.length > 0 && (
        <div className="space-y-2">
          {results.map((r) => (
            <div key={`${r.website ?? ''}|${r.instagram ?? ''}|${r.name}`} className="rounded-2xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 p-4">
              <div className="flex items-start gap-3 flex-wrap">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <Globe size={15} className="text-blue-600 shrink-0" />
                    <span className="font-bold text-gray-900 dark:text-white">{r.name}</span>
                  </div>
                  <p className="mt-1 text-[12px] text-gray-500 flex items-center gap-x-3 gap-y-1 flex-wrap">
                    {r.website && <a href={r.website} target="_blank" rel="noopener noreferrer" className="underline inline-flex items-center gap-1"><Globe size={11} /> {hostLabel(r.website)}</a>}
                    {r.instagram && <a href={`https://www.instagram.com/${r.instagram}/`} target="_blank" rel="noopener noreferrer" className="underline inline-flex items-center gap-1"><Instagram size={11} /> @{r.instagram}</a>}
                    {(r.city || r.address) && <span className="inline-flex items-center gap-1"><MapPin size={11} /> {[r.address, r.city].filter(Boolean).join(', ')}</span>}
                    {r.phone && <span className="inline-flex items-center gap-1"><Phone size={11} /> {r.phone}</span>}
                  </p>
                  {r.summary && <p className="mt-1 text-[12px] text-gray-500 line-clamp-2">{r.summary}</p>}
                </div>
                {r.status === 'listed' && r.listing ? (
                  <Link to={listingHref(r.listing)} className="inline-flex items-center gap-2 rounded-xl border border-gray-300 dark:border-gray-600 px-4 py-2.5 text-[12px] font-semibold min-h-[44px]">
                    On NowOpen: open it <ArrowRight size={14} />
                  </Link>
                ) : action ? action(r) : null}
              </div>
              {(r.status || r.note) && (
                <p className="mt-2 text-[11px] text-gray-500 inline-flex items-center gap-1.5">
                  {r.status === 'listed' ? <CheckCircle2 size={12} /> : r.status ? <Clock size={12} /> : null}
                  {r.status === 'queued'
                    ? 'Not on NowOpen yet. We will add it to our review queue within about 15 minutes; a person checks it before it goes live.'
                    : r.status === 'filed'
                      ? 'In our review queue. A person checks it before it goes live.'
                      : r.note}
                </p>
              )}
            </div>
          ))}
          <p className="text-[11px] text-gray-500">
            Found with a web search; we keep only what the search results show, and a person checks every new business before it is published.
          </p>
        </div>
      )}
    </section>
  );
}
