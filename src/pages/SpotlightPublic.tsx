/**
 * Business Spotlight — the public page (/spotlight).
 *
 * A signed-in person finds a business by its NowOpen name, its @handle or its
 * website, and sees it as a NowOpen spotlight in every format, made only from
 * what the business publishes about itself. Everyone signed in can export and
 * download it; anyone can also send it to the NowOpen team as a feature request. Daily limits per account are applied by the server.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import toast from 'react-hot-toast';
import { Download, Loader2, Play, Search, Send, ShieldCheck, Sparkles, Square } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { supabase } from '../lib/supabase';
import { generateQr } from '../lib/studio';
import { looksLikeNumber, matchLabel, suggestBusinesses, type Suggestion } from '../lib/spotlight/suggest';
import {
  handleFromInput, ownWordsFacts, profileUrlFor, type IgResult, type ListingRow, type PageResult,
} from '../lib/spotlight/facts';
import { FORMAT_ORDER, SPOTLIGHT_FORMATS, type FormatKey } from '../lib/spotlight/formats';
import { matchLiveSources, playableVideos, type LiveSource } from '../lib/spotlight/liveInstagram';
import { bestInstagramPost, linkedVideo, pickListingHero, type GalleryRow } from '../lib/spotlight/media';
import { brandLogo, coverStill } from '../lib/spotlight/instagramAssets';
import { DEFAULT_DESIGN, readProject, type SpotlightProject } from '../lib/spotlight/types';
import { guardCopy, parseWriterOutput, rulesCopy, writerBrief } from '../lib/spotlight/writer';
import { urlForMedia } from '../lib/spotlight/store';
import { withFindings, type ContactFindingRow } from '../lib/spotlight/contactFindings';
import SpotlightCanvas, { SpotlightPreview } from '../components/admin/spotlight/SpotlightCanvas';
import ExportPanel from '../components/admin/spotlight/ExportPanel';
import WebResults, { type WebResult } from '../components/search/WebResults';
import type { WorkspaceContext } from '../components/admin/spotlight/SpotlightWorkspace';

type Hit = Suggestion;
interface IgAccount { handle: string; name: string | null; biography: string; followersCount: number | null; profilePictureUrl: string | null; website: string | null; status?: 'listed' | 'filed' | 'queued' | null }

const compact = (n: number | null) => n == null ? '' : n >= 1_000_000 ? `${(n / 1_000_000).toFixed(1).replace(/\.0$/, '')}M` : n >= 1_000 ? `${(n / 1_000).toFixed(1).replace(/\.0$/, '')}K` : String(n);

const input = 'w-full rounded-xl border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-900 px-4 py-3 text-base text-gray-900 dark:text-white min-h-[48px]';
const btn = 'inline-flex items-center justify-center gap-2 rounded-xl px-5 min-h-[48px] text-sm font-semibold transition disabled:opacity-50';

/** What the box holds: a handle, a website, or a name to search. */
function readQuery(q: string): { kind: 'handle' | 'website' | 'name'; value: string } {
  const t = q.trim();
  if (/^@|instagram\.com\//i.test(t)) return { kind: 'handle', value: handleFromInput(t) ?? '' };
  if (/^(https?:\/\/)?[a-z0-9-]+(\.[a-z0-9-]+)+(\/\S*)?$/i.test(t) && !/\s/.test(t)) return { kind: 'website', value: t };
  return { kind: 'name', value: t };
}

export default function SpotlightPublic() {
  const { user } = useAuth();
  const [query, setQuery] = useState('');
  const [hits, setHits] = useState<Hit[]>([]);
  const [searching, setSearching] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [project, setProject] = useState<SpotlightProject | null>(null);
  const [listing, setListing] = useState<ListingRow | null>(null);
  const [owner, setOwner] = useState(false);
  const [problems, setProblems] = useState<string[]>([]);
  const [liveSources, setLiveSources] = useState<Record<string, LiveSource>>({});
  const [liveAlternates, setLiveAlternates] = useState<LiveSource[]>([]);
  const [qr, setQr] = useState<string | null>(null);
  const [format, setFormat] = useState<FormatKey>('portrait');
  const [playing, setPlaying] = useState(false);
  const [requested, setRequested] = useState(false);
  const [width, setWidth] = useState(560);
  const [left, setLeft] = useState<number | null>(null);
  const [ig, setIg] = useState<{ q: string; accounts: IgAccount[]; note: string | null } | null>(null);
  const [igSearching, setIgSearching] = useState(false);
  const [madeFor, setMadeFor] = useState<string | null>(null);
  const igCache = useRef(new Map<string, { accounts: IgAccount[]; note: string | null }>());
  const [web, setWeb] = useState<{ q: string; results: WebResult[]; problem: string | null } | null>(null);
  const [webBusy, setWebBusy] = useState(false);
  const stage = useRef<HTMLDivElement>(null);
  const nodes = useRef<Record<string, HTMLElement | null>>({});
  const parsed = readQuery(query);

  useEffect(() => { document.title = 'Business Spotlight — NowOpen Africa'; }, []);

  // Name search across live NowOpen listings.
  useEffect(() => {
    // One box for everything on NowOpen: name, @handle, phone, RC number, location, or several words.
    const text = query.trim();
    if (parsed.kind === 'website' || text.length < 2) { setHits([]); return; }
    let alive = true;
    const t = setTimeout(async () => {
      setSearching(true);
      const r = await suggestBusinesses(text, 8);
      if (!alive) return;
      setSearching(false);
      setHits(r.rows);
    }, 250);
    return () => { alive = false; clearTimeout(t); };
  }, [parsed.kind, query]);

  // Instagram, live: it cannot be searched by name, so the server checks the likely usernames and returns real accounts only.
  useEffect(() => {
    const q = parsed.value.trim();
    if (!user || parsed.kind !== 'name' || q.length < 3 || looksLikeNumber(q)) { setIg(null); return; }
    const key = q.toLowerCase();
    const hit = igCache.current.get(key);
    if (hit) { setIg({ q: key, ...hit }); return; }
    let alive = true;
    const t = setTimeout(async () => {
      setIgSearching(true);
      const { data, error } = await supabase.functions.invoke('spotlight-public', { body: { action: 'find', q } });
      if (!alive) return;
      setIgSearching(false);
      if (error || !data?.ok) { setIg({ q: key, accounts: [], note: data?.reason ?? 'Instagram could not be searched just now.' }); return; }
      const res = { accounts: (data.accounts ?? []) as IgAccount[], note: data.busy ? 'Instagram is busy right now; try again in a few minutes, or type the exact @handle.' : null };
      igCache.current.set(key, res);
      setIg({ q: key, ...res });
    }, 800);
    return () => { alive = false; clearTimeout(t); };
  }, [user, parsed.kind, parsed.value]);

  const profileUrl = useMemo(() => profileUrlFor(listing), [listing]);
  useEffect(() => {
    let alive = true;
    if (!profileUrl) { setQr(null); return; }
    void generateQr(profileUrl, { size: 640, dark: '#111827' }).then((d) => { if (alive) setQr(d); }).catch(() => { if (alive) setQr(null); });
    return () => { alive = false; };
  }, [profileUrl]);

  useEffect(() => {
    const el = stage.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(([e]) => setWidth(Math.max(240, Math.floor(e.contentRect.width))));
    ro.observe(el);
    return () => ro.disconnect();
  }, [project === null]); // eslint-disable-line react-hooks/exhaustive-deps

  const generate = useCallback(async (target: { handle?: string; website?: string; businessId?: string }) => {
    setBusy('Reading what the business publishes about itself…');
    setProject(null); setProblems([]); setRequested(false); setPlaying(false);
    const { data, error } = await supabase.functions.invoke('spotlight-public', { body: { action: 'research', ...target } });
    if (error || !data?.ok) { setBusy(null); toast.error(data?.reason ?? error?.message ?? 'The business could not be read.'); return; }
    if (typeof data.left === 'number') setLeft(data.left);
    // Not on NowOpen yet: the server added it to the review queue.
    const filed = data.filed as { status: string; message: string } | null;
    if (filed?.status === 'filed') toast.success(filed.message, { duration: 7000 });
    else if (filed?.status === 'already_filed') toast(filed.message, { icon: 'ℹ️' });
    const ig = (data.instagram ?? null) as IgResult | null;
    const site = (data.website ?? null) as PageResult | null;
    const lst = (data.listing ?? null) as ListingRow | null;
    // Same contacts Spotlight Studio gets: the business's own words, then any contacts already recorded for its listing.
    const facts = withFindings(ownWordsFacts({ instagram: ig, website: site, listing: lst }), data.findings as ContactFindingRow[] | undefined).facts;
    if (!facts.name) { setBusy(null); setProblems(data.problems ?? []); toast.error('Not enough was found to make a spotlight. Try the business’s NowOpen name, its @handle or its website.'); return; }

    setBusy('Writing the feature… (up to a minute when the AI is busy)');
    let copy = rulesCopy(facts);
    const w = await supabase.functions.invoke('spotlight-public', { body: { action: 'write', facts: writerBrief(facts) } });
    if (!w.error && w.data?.ok) {
      const p = parseWriterOutput(String(w.data.text ?? ''));
      if (p.ok) copy = { ...copy, ...p.copy };
    }
    copy = guardCopy(copy, facts).copy;

    // The business's own media: its best recent Instagram post (shown from Instagram) and the owner's listing photo.
    const media = [];
    if (lst) {
      const { data: g, error: gErr } = await supabase.from('business_gallery').select('id,image_url,content_status,source_type').eq('business_id', lst.id).range(0, 59);
      const hero = pickListingHero(gErr ? [] : (g ?? []) as GalleryRow[], lst);
      if (hero) media.push(hero);
    }
    const logo = await brandLogo(lst?.logo_url, ig?.profile?.profilePictureUrl);
    if (logo) media.push(logo);
    const posts = ig?.profile?.media ?? [];
    const best = bestInstagramPost(posts as Array<{ permalink: string | null; mediaType?: string | null; likeCount?: number | null; commentsCount?: number | null; mediaUrl?: string | null }>);
    const bestVideo = best?.permalink ? linkedVideo(best.permalink) : null;
    if (bestVideo) media.push({ ...bestVideo, note: 'Their best recent Instagram post' });

    const p: SpotlightProject = {
      ...readProject({ id: crypto.randomUUID(), status: 'draft', title: facts.name.value }),
      businessId: lst?.id ?? null, instagramHandle: ig?.handle ?? null, websiteUrl: site?.url ?? null,
      facts, copy, media, design: { ...DEFAULT_DESIGN, showClaimCta: !!lst && lst.claim_status !== 'claimed' },
    };
    const live = matchLiveSources(media, posts as Parameters<typeof matchLiveSources>[1]);
    setLiveSources(live);
    setLiveAlternates(playableVideos(posts as Parameters<typeof playableVideos>[0]));
    // The image files and PDF cannot hold a playing video: use the post's own cover frame as their still.
    p.media = await coverStill(p.media, live);
    setListing(lst); setOwner(!!data.owner); setProblems(data.problems ?? []); setProject(p); setBusy(null);
    setMadeFor(query);
  }, [query]);

  const igAccounts = ig && ig.q === parsed.value.trim().toLowerCase() ? ig.accounts : [];

  // The open web, on request: slow (up to a minute) and on a small daily allowance, so never per keystroke.
  const searchWeb = async () => {
    const q = parsed.value.trim();
    if (q.length < 2) return;
    setWebBusy(true);
    setWeb(null);
    const { data, error } = await supabase.functions.invoke('spotlight-public', { body: { action: 'web', q } });
    setWebBusy(false);
    if (typeof data?.left === 'number') setLeft(data.left);
    if (error || !data) { setWeb({ q: q.toLowerCase(), results: [], problem: 'The web could not be searched just now.' }); return; }
    setWeb({ q: q.toLowerCase(), results: (data.results ?? []) as WebResult[], problem: data.ok === false ? String(data.reason ?? 'The web could not be searched just now.') : (data.problem ?? null) });
  };
  const webShown = web && web.q === parsed.value.trim().toLowerCase() ? web : null;
  const go = () => {
    if (!user) return;
    if (parsed.kind === 'handle' && parsed.value) void generate({ handle: parsed.value });
    else if (parsed.kind === 'website') void generate({ website: parsed.value });
    else if (hits[0]) void generate({ businessId: hits[0].id });
    else if (igAccounts[0]) void generate({ handle: igAccounts[0].handle });
    else toast.error(igSearching ? 'Still searching Instagram…' : 'Pick a business from the list, or enter an @handle or a website.');
  };

  const request = async () => {
    if (!project) return;
    setBusy('Sending to the NowOpen team…');
    const { data, error } = await supabase.functions.invoke('spotlight-public', { body: { action: 'request', spotlight: project } });
    setBusy(null);
    if (error || !data?.ok) { toast.error(data?.reason ?? error?.message ?? 'The request could not be sent.'); return; }
    setRequested(true);
    toast.success('Sent. The NowOpen team reviews every feature before it is published.');
  };

  const ctx: WorkspaceContext | null = project ? {
    project, update: () => undefined, listing, profileUrl, claimed: listing?.claim_status === 'claimed', qr,
    urlFor: urlForMedia, nodeFor: (f, page = 0) => nodes.current[f === 'pdf' ? `pdf-${page}` : f] ?? null,
    flushSave: async () => true, reloadListing: async () => undefined, onDeleted: () => undefined, liveSources, liveAlternates,
  } : null;
  const spec = SPOTLIGHT_FORMATS[format];
  const showResults = (parsed.kind === 'name' || parsed.kind === 'handle') && !busy && (!project || query !== madeFor);
  const hasVideo = !!project?.media.some((m) => m.kind === 'video');

  return (
    <div className="max-w-6xl mx-auto px-4 py-10">
      <div className="max-w-2xl">
        <div className="flex items-center gap-2 text-blue-600 dark:text-blue-400 text-xs font-bold uppercase tracking-widest"><Sparkles className="w-4 h-4" /> Business Spotlight</div>
        <h1 className="text-3xl sm:text-4xl font-bold text-gray-900 dark:text-white mt-2">See a business the way NowOpen Africa features it</h1>
        <p className="text-gray-600 dark:text-gray-300 mt-3">
          Find any business by its name, its Instagram @handle or its website, whether it is on NowOpen yet or not. The spotlight is made only from what the business publishes about itself.
        </p>
      </div>

      <div className="mt-6 max-w-2xl relative">
        <div className="flex gap-2">
          <div className="relative flex-1">
            <Search className="w-5 h-5 absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
            <input className={`${input} pl-10`} placeholder="Business name, @handle, phone, RC number, location or website" value={query} onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter' && user && !busy) go(); }} aria-label="Business name, Instagram handle or website" />
          </div>
          {user ? (
            <button type="button" className={`${btn} bg-blue-600 text-white hover:bg-blue-700`} disabled={!!busy || !query.trim()} onClick={go}>
              {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />} Create spotlight
            </button>
          ) : (
            <Link to="/login?next=/spotlight" className={`${btn} bg-blue-600 text-white hover:bg-blue-700`}>Sign in to create</Link>
          )}
        </div>
        <p className="text-xs text-gray-500 mt-2">
          {parsed.kind === 'handle' ? `Instagram account @${parsed.value}` : parsed.kind === 'website' ? 'Website' : user ? 'Searching NowOpen and Instagram' : 'Searching NowOpen listings by name. Sign in to search Instagram too'}
          {searching ? ' …' : ''}
          {left !== null && left < 100 ? ` · ${left} more today` : ''}
        </p>
        {showResults && hits.length > 0 && (
          <div className="mt-3">
            <p className="text-xs font-semibold uppercase tracking-wide text-gray-500 mb-1">On NowOpen</p>
            <ul className="rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 divide-y divide-gray-100 dark:divide-gray-800 overflow-hidden">
              {hits.map((h) => (
                <li key={h.id}>
                  <button type="button" disabled={!user || !!busy} onClick={() => void generate({ businessId: h.id })}
                    className="w-full text-left px-4 py-3 hover:bg-blue-50 dark:hover:bg-gray-800 disabled:opacity-60">
                    <span className="font-semibold text-gray-900 dark:text-white">{h.name}</span>
                    {h.location && <span className="text-gray-500 text-sm"> · {h.location}</span>}
                    {matchLabel(h) && <span className="ml-2 text-[11px] px-2 py-0.5 rounded-full bg-blue-50 text-blue-700 dark:bg-blue-900/30 dark:text-blue-200">{matchLabel(h)}</span>}
                    {h.claim_status === 'claimed' && <span className="ml-2 inline-flex items-center gap-1 text-xs text-emerald-700"><ShieldCheck className="w-3.5 h-3.5" /> Claimed</span>}
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}
        {showResults && user && parsed.kind === 'name' && !looksLikeNumber(query) && parsed.value.trim().length >= 3 && (
          <div className="mt-3">
            <p className="text-xs font-semibold uppercase tracking-wide text-gray-500 mb-1 flex items-center gap-1.5">
              On Instagram {igSearching && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
            </p>
            {igAccounts.length > 0 ? (
              <ul className="rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 divide-y divide-gray-100 dark:divide-gray-800 overflow-hidden">
                {igAccounts.map((acc) => (
                  <li key={acc.handle}>
                    <button type="button" disabled={!!busy} onClick={() => void generate({ handle: acc.handle })}
                      className="w-full text-left px-4 py-3 hover:bg-blue-50 dark:hover:bg-gray-800 disabled:opacity-60 flex items-start gap-3">
                      {acc.profilePictureUrl
                        ? <img src={acc.profilePictureUrl} alt="" referrerPolicy="no-referrer" className="w-10 h-10 rounded-full object-cover shrink-0 bg-gray-100" />
                        : <span className="w-10 h-10 rounded-full bg-gray-100 dark:bg-gray-800 shrink-0" />}
                      <span className="min-w-0">
                        <span className="font-semibold text-gray-900 dark:text-white">@{acc.handle}</span>
                        {acc.name && <span className="text-gray-600 dark:text-gray-300 text-sm"> · {acc.name}</span>}
                        {acc.followersCount != null && <span className="text-gray-500 text-xs"> · {compact(acc.followersCount)} followers</span>}
                        {acc.biography && <span className="block text-xs text-gray-500 mt-0.5 line-clamp-2">{acc.biography}</span>}
                        {acc.status === 'queued' && <span className="block text-[11px] text-blue-700 dark:text-blue-300 mt-0.5">Not on NowOpen yet: added to our review queue automatically</span>}
                        {acc.status === 'filed' && <span className="block text-[11px] text-gray-500 mt-0.5">Waiting in our review queue</span>}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            ) : !igSearching && ig && ig.q === parsed.value.trim().toLowerCase() ? (
              <p className="text-xs text-gray-500">{ig.note ?? 'No Instagram business account found under the usual usernames for this name. Type the exact @handle to look it up.'}</p>
            ) : null}
          </div>
        )}
        {showResults && user && !looksLikeNumber(query) && parsed.value.trim().length >= 2 && (
          <>
            {!webBusy && !webShown && (
              <button type="button" onClick={() => void searchWeb()}
                className="mt-3 inline-flex items-center gap-2 rounded-xl border border-gray-300 dark:border-gray-600 px-4 py-2.5 text-sm font-semibold min-h-[44px] hover:bg-gray-50 dark:hover:bg-gray-800">
                <Search className="w-4 h-4" /> Search the web for “{parsed.value.trim()}”
              </button>
            )}
            <WebResults
              busy={webBusy}
              query={parsed.value.trim()}
              results={webShown?.results ?? null}
              problem={webShown?.problem ?? null}
              action={(r) => (r.website || r.instagram) ? (
                <button type="button" disabled={!!busy} onClick={() => void generate(r.instagram ? { handle: r.instagram } : { website: r.website! })}
                  className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-4 py-2.5 text-[12px] font-bold text-white hover:bg-blue-700 disabled:opacity-40 min-h-[44px]">
                  <Sparkles className="w-3.5 h-3.5" /> Make its spotlight
                </button>
              ) : null}
            />
          </>
        )}
        {busy && <p className="text-sm text-gray-600 dark:text-gray-300 mt-3 flex items-center gap-2"><Loader2 className="w-4 h-4 animate-spin" /> {busy}</p>}
        {problems.length > 0 && <ul className="mt-3 text-xs text-amber-800 dark:text-amber-200 list-disc pl-5">{problems.map((m) => <li key={m}>{m}</li>)}</ul>}
      </div>

      {project && ctx && (
        <div className="mt-8 grid gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2 mb-3">
              {FORMAT_ORDER.map((f) => (
                <button key={f} type="button" onClick={() => setFormat(f)}
                  className={`px-3 min-h-[36px] rounded-full text-xs font-semibold border ${format === f ? 'bg-blue-600 border-blue-600 text-white' : 'border-gray-300 dark:border-gray-600 text-gray-700 dark:text-gray-200'}`}>
                  {SPOTLIGHT_FORMATS[f].label}
                </button>
              ))}
              {hasVideo && (
                <button type="button" onClick={() => setPlaying((v) => !v)} className="inline-flex items-center gap-1.5 px-3 min-h-[36px] rounded-full text-xs font-semibold border border-gray-300 dark:border-gray-600 text-gray-700 dark:text-gray-200">
                  {playing ? <Square className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />} {playing ? 'Stop' : 'Play preview'}
                </button>
              )}
              <span className="text-xs text-gray-500 ml-auto">{spec.width}×{spec.height}</span>
            </div>
            <div ref={stage} className="w-full flex justify-center rounded-2xl bg-gray-100 dark:bg-gray-900/60 p-4">
              <SpotlightPreview project={project} format={format} qr={qr} profileUrl={profileUrl} claimed={listing?.claim_status === 'claimed'}
                urlFor={urlForMedia} live playing={playing} liveSources={liveSources} maxWidth={Math.max(200, width - 32)} maxHeight={760} />
            </div>
          </div>

          <aside className="space-y-4">
            {owner && (
              <div className="rounded-xl border border-emerald-200 bg-emerald-50 dark:bg-emerald-900/20 dark:border-emerald-900 p-4 text-sm text-emerald-900 dark:text-emerald-100">
                <p className="font-semibold flex items-center gap-1.5"><ShieldCheck className="w-4 h-4" /> This is your business</p>
                <p className="mt-1">Download your spotlight in every format and share it.</p>
              </div>
            )}
            <div>
              <h2 className="font-bold text-gray-900 dark:text-white mb-2 flex items-center gap-1.5"><Download className="w-4 h-4" /> Export and download</h2>
              <ExportPanel ctx={ctx} publicMode />
            </div>
            {!owner && (
              <div className="rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 p-4">
                <h2 className="font-bold text-gray-900 dark:text-white">Want NowOpen Africa to feature it?</h2>
                <p className="text-sm text-gray-600 dark:text-gray-300 mt-1">Send it to the NowOpen team. Every feature is checked before it is published on our channels.</p>
                <button type="button" className={`${btn} w-full mt-3 bg-blue-600 text-white hover:bg-blue-700`} disabled={!!busy || requested} onClick={() => void request()}>
                  <Send className="w-4 h-4" /> {requested ? 'Sent to the NowOpen team' : 'Request a NowOpen feature'}
                </button>
                {listing && listing.claim_status !== 'claimed' && profileUrl && (
                  <p className="text-sm text-gray-600 dark:text-gray-300 mt-4">
                    Is this your business? <a href={profileUrl} className="font-semibold text-blue-600 hover:underline">Claim it free</a> to keep your details up to date.
                  </p>
                )}
                {!listing && <p className="text-xs text-gray-500 mt-4">This business is not on NowOpen yet, so there is no profile for the QR code. <Link to="/add-business" className="text-blue-600 hover:underline">Add it</Link>.</p>}
              </div>
            )}
          </aside>
        </div>
      )}

      {project && (
        <div aria-hidden style={{ position: 'fixed', left: -30000, top: 0, pointerEvents: 'none' }}>
          {FORMAT_ORDER.flatMap((f) => (f === 'pdf' ? [0, 1] : [0]).map((pg) => {
            const key = f === 'pdf' ? `pdf-${pg}` : f;
            return (
              <div key={key} ref={(el) => { nodes.current[key] = el?.firstElementChild as HTMLElement | null; }}>
                <SpotlightCanvas project={project} format={f} page={pg} qr={qr} profileUrl={profileUrl} claimed={listing?.claim_status === 'claimed'} urlFor={urlForMedia} />
              </div>
            );
          }))}
        </div>
      )}
    </div>
  );
}
