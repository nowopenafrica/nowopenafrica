import { createContext, useContext, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { ArrowRight, ChevronRight, Film, Layers, PenTool, Search, Users } from 'lucide-react';

import { useAuth } from '../contexts/AuthContext';
import { supabase } from '../lib/supabase';
import { applySeo } from '../lib/seo';
import { FAMILIES, TYPES, TYPE_BY_SLUG, relatedTypes } from '../lib/atlas/atlas';
import { classify, searchAtlas, type Classification } from '../lib/atlas/classify';
import { INDUSTRIES } from '../lib/atlas/industries';
import { MEDIUM_LABEL, STATUS_LABEL, sizeText, specFacts } from '../lib/atlas/labels';
import { routesFor, templatesFor, type Route as MakeRoute } from '../lib/atlas/routes';
import type { Family, ResolvedType } from '../lib/atlas/types';
import { uploadedTemplatesFor, useLive, view, visibleClassification, visibleTypes, type Live } from '../lib/atlas/live';
import type { DesignTemplate } from '../lib/designTemplates';
import AtlasRequestForm from '../components/atlas/AtlasRequestForm';
import TemplateCard from '../components/create/TemplateCard';

/**
 * /media/atlas — NowOpen Creative Atlas, the customer side (brief §8, §14).
 *
 *   /media/atlas                     describe it, or pick a family   (step 1)
 *   /media/atlas/:family             its categories                   (step 2)
 *   /media/atlas/:family/:category   its creative types               (step 3)
 *   /media/atlas/type/:slug          application, questions,
 *                                    templates, how to proceed        (steps 4–7)
 *
 * Every list on these pages is read from src/lib/atlas; none is written here.
 */

const BASE = '/media/atlas';
const typeHref = (t: ResolvedType, extra = '') => `${BASE}/type/${t.slug}${extra}`;
const familyOf = (t: ResolvedType) => FAMILIES.find((f) => f.id === t.familyId)!;
const categoryOf = (t: ResolvedType) => familyOf(t).categories.find((c) => c.id === t.categoryId)!;
const industryName = (key: string | null) => (key ? INDUSTRIES.find((i) => i.key === key)?.name ?? null : null);

/*
 * What admins changed in the tables (publishing, wording), applied over the
 * bundled Atlas. `null` = show the bundle as shipped (still loading, or the
 * live read failed). See lib/atlas/live.ts.
 */
const LiveCtx = createContext<Live>(null);
const useLiveView = () => {
  const live = useContext(LiveCtx);
  return { live, see: (t: ResolvedType) => view(t, live) };
};

function Crumbs({ items }: { items: { label: string; to?: string }[] }) {
  return (
    <nav aria-label="Breadcrumb" className="mb-5 text-[13px] text-gray-500 dark:text-gray-400">
      <ol className="flex flex-wrap items-center gap-1">
        {items.map((it, i) => (
          <li key={i} className="flex items-center gap-1">
            {i > 0 && <ChevronRight size={13} aria-hidden />}
            {it.to ? <Link to={it.to} className="hover:text-gray-900 hover:underline dark:hover:text-white">{it.label}</Link>
              : <span aria-current="page" className="text-gray-800 dark:text-gray-200">{it.label}</span>}
          </li>
        ))}
      </ol>
    </nav>
  );
}

function TypeCard({ t, industry }: { t: ResolvedType; industry?: string | null }) {
  return (
    <Link
      to={typeHref(t, industry ? `?industry=${industry}` : '')}
      className="group flex flex-col rounded-2xl border border-gray-200 bg-white p-4 transition hover:border-gray-400 hover:shadow-sm dark:border-gray-700 dark:bg-gray-800 dark:hover:border-gray-500"
    >
      <span className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400">{MEDIUM_LABEL[t.medium]}</span>
      <span className="font-coolvetica text-[1.05rem] leading-snug text-gray-900 dark:text-white">{t.name}</span>
      <span className="mt-1 line-clamp-2 text-[13px] leading-snug text-gray-600 dark:text-gray-300">{t.description}</span>
    </Link>
  );
}

/* ── Search, autocomplete and the reading of a request ──────────────────── */

function AtlasSearch({ initial }: { initial: string }) {
  const navigate = useNavigate();
  const { live } = useLiveView();
  const [q, setQ] = useState(initial);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const box = useRef<HTMLDivElement>(null);
  const hits = useMemo(
    () => (q.trim().length >= 2 ? searchAtlas(q, 12).map((t) => view(t, live)).filter((t): t is ResolvedType => !!t).slice(0, 6) : []),
    [q, live],
  );

  useEffect(() => setQ(initial), [initial]);
  useEffect(() => {
    const close = (e: MouseEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, []);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    setOpen(false);
    if (active >= 0 && hits[active]) { navigate(typeHref(hits[active])); return; }
    const text = q.trim();
    if (text.length >= 2) navigate(`${BASE}?q=${encodeURIComponent(text)}`);
  };

  return (
    <div ref={box} className="relative">
      <form onSubmit={submit} role="search">
        <label htmlFor="atlas-q" className="sr-only">Describe what you need</label>
        <div className="flex items-center gap-2 rounded-2xl border border-gray-300 bg-white p-1.5 pl-4 shadow-sm focus-within:border-green-700 focus-within:ring-2 focus-within:ring-green-700/20 dark:border-gray-600 dark:bg-gray-800">
          <Search size={18} className="shrink-0 text-gray-400" aria-hidden />
          <input
            id="atlas-q" value={q} autoComplete="off"
            role="combobox" aria-expanded={open && hits.length > 0} aria-controls="atlas-suggest"
            aria-activedescendant={active >= 0 ? `atlas-s-${active}` : undefined}
            placeholder="e.g. a flyer for my restaurant opening"
            onChange={(e) => { setQ(e.target.value); setOpen(true); setActive(-1); }}
            onFocus={() => setOpen(true)}
            onKeyDown={(e) => {
              if (e.key === 'ArrowDown') { e.preventDefault(); setActive((a) => Math.min(a + 1, hits.length - 1)); }
              if (e.key === 'ArrowUp') { e.preventDefault(); setActive((a) => Math.max(a - 1, -1)); }
              if (e.key === 'Escape') setOpen(false);
            }}
            className="min-h-[44px] min-w-0 flex-1 bg-transparent text-[16px] text-gray-900 placeholder:text-gray-400 focus:outline-none dark:text-white"
          />
          <button type="submit" className="min-h-[44px] shrink-0 rounded-xl bg-green-700 px-4 text-sm font-bold text-white hover:bg-green-800">Find it</button>
        </div>
      </form>
      {open && hits.length > 0 && (
        <ul id="atlas-suggest" role="listbox" className="absolute z-20 mt-2 w-full overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-lg dark:border-gray-700 dark:bg-gray-800">
          {hits.map((t, i) => (
            <li key={t.id} id={`atlas-s-${i}`} role="option" aria-selected={i === active}>
              <Link
                to={typeHref(t)} onClick={() => setOpen(false)}
                className={`flex items-baseline justify-between gap-3 px-4 py-2.5 text-[15px] ${i === active ? 'bg-gray-100 dark:bg-gray-700' : 'hover:bg-gray-50 dark:hover:bg-gray-700'}`}
              >
                <span className="text-gray-900 dark:text-white">{t.name}</span>
                <span className="truncate text-[12px] text-gray-500 dark:text-gray-400">{t.path[1]}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function Reading({ result }: { result: Classification }) {
  const ind = industryName(result.industry);
  const { user } = useAuth();
  const logged = useRef<string | null>(null);

  // A request the Atlas cannot place is recorded for the admin health view
  // (brief §15: "frequently searched unsupported requests"). Only signed-in
  // people can write it, by policy; the row holds the words and the user id.
  useEffect(() => {
    if (result.status !== 'unmatched' || !user || logged.current === result.query) return;
    logged.current = result.query;
    void supabase.from('creative_atlas_search_misses').insert({ query: result.query.slice(0, 200) })
      .then(({ error }) => { if (error) console.warn('atlas: search miss not recorded', error.message); });
  }, [result, user]);

  const panel = 'rounded-2xl border border-gray-200 bg-white p-5 dark:border-gray-700 dark:bg-gray-800';

  if (result.status === 'unmatched') {
    return (
      <section className={panel} aria-live="polite">
        <h2 className="font-coolvetica text-xl text-gray-900 dark:text-white">We could not place that yet</h2>
        <p className="mt-1 text-[15px] text-gray-600 dark:text-gray-300">
          Try the name of the thing you want, such as “business card” or “billboard”, or pick a family below.
          {user ? ' We have noted the request so the catalogue can grow.' : ''}
        </p>
      </section>
    );
  }

  if (result.status === 'ambiguous' && result.options) {
    return (
      <section className={panel} aria-live="polite">
        <h2 className="font-coolvetica text-xl text-gray-900 dark:text-white">{result.question}</h2>
        <div className="mt-4 grid gap-2 sm:grid-cols-2">
          {result.options.map((o) => (
            <Link key={o.slug} to={`${BASE}/type/${o.slug}`} className="flex items-center justify-between gap-3 rounded-xl border border-gray-200 px-4 py-3 hover:border-gray-400 dark:border-gray-700 dark:hover:border-gray-500">
              <span>
                <span className="block text-[15px] font-semibold text-gray-900 dark:text-white">{o.label}</span>
                <span className="block text-[12px] text-gray-500 dark:text-gray-400">{o.path.split(' → ').filter((p) => p !== o.label).join(' → ')}</span>
              </span>
              <ArrowRight size={16} className="shrink-0 text-gray-400" aria-hidden />
            </Link>
          ))}
        </div>
      </section>
    );
  }

  if (result.status === 'package' && result.package) {
    const { campaign, items } = result.package;
    return (
      <section className={panel} aria-live="polite">
        <h2 className="font-coolvetica text-xl text-gray-900 dark:text-white">This sounds like more than one piece</h2>
        <p className="mt-1 text-[15px] text-gray-600 dark:text-gray-300">
          A suggested set{ind ? ` for ${ind.toLowerCase()}` : ''}. Open each piece to brief it; nothing is ordered.
        </p>
        {campaign && (
          <Link to={typeHref(campaign, result.industry ? `?industry=${result.industry}` : '')} className="mt-4 flex items-center justify-between rounded-xl bg-gray-900 px-4 py-3 text-white hover:bg-gray-800 dark:bg-white dark:text-gray-900">
            <span><span className="block text-[12px] opacity-70">The whole campaign</span><span className="font-semibold">{campaign.name}</span></span>
            <ArrowRight size={16} aria-hidden />
          </Link>
        )}
        <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {items.map((t) => <TypeCard key={t.id} t={t} industry={result.industry} />)}
        </div>
      </section>
    );
  }

  const best = result.best!.type;
  const others = result.candidates.slice(1, 5).map((c) => c.type);
  return (
    <section className={panel} aria-live="polite">
      <p className="text-[13px] font-semibold text-gray-500 dark:text-gray-400">We read this as</p>
      <Link to={typeHref(best, result.industry ? `?industry=${result.industry}` : '')} className="mt-2 flex items-center justify-between gap-4 rounded-xl border-2 border-green-700 px-4 py-3 hover:bg-green-50 dark:hover:bg-green-950/30">
        <span>
          <span className="block font-coolvetica text-xl text-gray-900 dark:text-white">{best.name}</span>
          <span className="block text-[13px] text-gray-500 dark:text-gray-400">{best.path.slice(0, 3).join(' → ')}{ind ? ` · for ${ind.toLowerCase()}` : ''}</span>
        </span>
        <ArrowRight size={18} className="shrink-0 text-green-700" aria-hidden />
      </Link>
      {others.length > 0 && (
        <>
          <p className="mt-4 text-[13px] text-gray-500 dark:text-gray-400">Or did you mean</p>
          <div className="mt-2 flex flex-wrap gap-2">
            {others.map((t) => (
              <Link key={t.id} to={typeHref(t)} className="rounded-full border border-gray-300 px-3 py-1.5 text-sm text-gray-700 hover:border-gray-500 dark:border-gray-600 dark:text-gray-200">{t.name}</Link>
            ))}
          </div>
        </>
      )}
    </section>
  );
}

/* ── Step 1: families ───────────────────────────────────────────────────── */

function Home() {
  const [params] = useSearchParams();
  const q = params.get('q') ?? '';
  const live = useContext(LiveCtx);
  const result = useMemo(() => (q.trim().length >= 2 ? visibleClassification(classify(q), live) : null), [q, live]);
  const shown = useMemo(() => visibleTypes(live), [live]);
  // Suggested searches come from the data: the first example of the first
  // type in a handful of families, so they change when the catalogue does.
  const suggestions = useMemo(
    () => FAMILIES.slice(0, 8).map((f) => shown.find((t) => t.familyId === f.id)?.examples[0]).filter((s): s is string => !!s).slice(0, 5),
    [shown],
  );

  return (
    <>
      <header className="mx-auto max-w-2xl text-center">
        <h1 className="font-coolvetica text-[2rem] leading-tight text-gray-900 sm:text-[2.6rem] dark:text-white">What do you want to create?</h1>
        <p className="mt-2 text-[16px] text-gray-600 dark:text-gray-300">Describe it in your own words, or browse {shown.length} kinds of creative work.</p>
        <div className="mt-6 text-left"><AtlasSearch initial={q} /></div>
        {!result && (
          <div className="mt-3 flex flex-wrap justify-center gap-2">
            {suggestions.map((s) => (
              <Link key={s} to={`${BASE}?q=${encodeURIComponent(s)}`} className="rounded-full bg-gray-100 px-3 py-1.5 text-[13px] text-gray-700 hover:bg-gray-200 dark:bg-gray-800 dark:text-gray-300 dark:hover:bg-gray-700">{s}</Link>
            ))}
          </div>
        )}
      </header>

      {result && <div className="mx-auto mt-6 max-w-3xl"><Reading result={result} /></div>}

      <section className="mt-12" aria-labelledby="atlas-families">
        <h2 id="atlas-families" className="font-coolvetica text-xl text-gray-900 dark:text-white">Browse by family</h2>
        <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {FAMILIES.map((f) => (
            <Link key={f.id} to={`${BASE}/${f.slug}`} className="group flex gap-4 rounded-2xl border border-gray-200 bg-white p-4 transition hover:border-gray-400 hover:shadow-sm dark:border-gray-700 dark:bg-gray-800 dark:hover:border-gray-500">
              <span aria-hidden className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-gray-900 font-coolvetica text-lg text-white dark:bg-white dark:text-gray-900">{f.letter}</span>
              <span className="min-w-0">
                <span className="block font-coolvetica text-[1.1rem] text-gray-900 dark:text-white">{f.name}</span>
                <span className="mt-0.5 block line-clamp-2 text-[13px] text-gray-600 dark:text-gray-300">{f.description}</span>
                <span className="mt-1.5 block text-[12px] text-gray-500 dark:text-gray-400">{f.categories.length} categories · {shown.filter((t) => t.familyId === f.id).length} types</span>
              </span>
            </Link>
          ))}
        </div>
      </section>
    </>
  );
}

/* ── Step 2: categories in a family ─────────────────────────────────────── */

function FamilyView({ family }: { family: Family }) {
  const live = useContext(LiveCtx);
  const shown = useMemo(() => visibleTypes(live), [live]);
  return (
    <>
      <Crumbs items={[{ label: 'Creative Atlas', to: BASE }, { label: family.short }]} />
      <h1 className="font-coolvetica text-[2rem] leading-tight text-gray-900 dark:text-white">{family.name}</h1>
      <p className="mt-2 max-w-2xl text-[16px] text-gray-600 dark:text-gray-300">{family.description}</p>
      <div className="mt-8 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {family.categories.map((c) => {
          const n = shown.filter((t) => t.categoryId === c.id).length;
          return (
            <Link key={c.id} to={`${BASE}/${family.slug}/${c.slug}`} className="flex flex-col rounded-2xl border border-gray-200 bg-white p-5 transition hover:border-gray-400 hover:shadow-sm dark:border-gray-700 dark:bg-gray-800 dark:hover:border-gray-500">
              <span className="font-coolvetica text-[1.15rem] text-gray-900 dark:text-white">{c.name}</span>
              <span className="mt-1 line-clamp-2 text-[13px] text-gray-600 dark:text-gray-300">{c.description}</span>
              <span className="mt-3 text-[12px] text-gray-500 dark:text-gray-400">{c.subcategories.map((s) => s.name).join(' · ')}</span>
              <span className="mt-2 text-[12px] font-semibold text-gray-700 dark:text-gray-200">{n} types</span>
            </Link>
          );
        })}
      </div>
    </>
  );
}

/* ── Step 3: creative types in a category ───────────────────────────────── */

function CategoryView({ family, categorySlug }: { family: Family; categorySlug: string }) {
  const { see } = useLiveView();
  const category = family.categories.find((c) => c.slug === categorySlug);
  if (!category) return <NotFound />;
  return (
    <>
      <Crumbs items={[{ label: 'Creative Atlas', to: BASE }, { label: family.short, to: `${BASE}/${family.slug}` }, { label: category.name }]} />
      <h1 className="font-coolvetica text-[2rem] leading-tight text-gray-900 dark:text-white">{category.name}</h1>
      <p className="mt-2 max-w-2xl text-[16px] text-gray-600 dark:text-gray-300">{category.description}</p>
      {category.subcategories.map((s) => (
        <section key={s.id} className="mt-10" aria-labelledby={`sub-${s.slug}`}>
          <h2 id={`sub-${s.slug}`} className="font-coolvetica text-lg text-gray-900 dark:text-white">{s.name}</h2>
          {s.description && <p className="mt-0.5 text-[14px] text-gray-500 dark:text-gray-400">{s.description}</p>}
          <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {s.types.map((ct) => TYPE_BY_SLUG.get(ct.slug)).map((t) => (t && t.status === 'published' ? see(t) : null)).filter((t): t is ResolvedType => !!t)
              .map((t) => <TypeCard key={t.id} t={t} />)}
          </div>
        </section>
      ))}
    </>
  );
}

/* ── Steps 4–7: one creative type ───────────────────────────────────────── */

const ROUTE_ICON: Record<MakeRoute['kind'], typeof PenTool> = { template: Layers, editor: PenTool, video: Film, services: Users };

function Step({ n, title, children, id }: { n: number; title: string; children: React.ReactNode; id?: string }) {
  return (
    <section id={id} className="scroll-mt-24 border-t border-gray-200 pt-8 dark:border-gray-700" aria-labelledby={`step-${n}`}>
      <h2 id={`step-${n}`} className="flex items-center gap-3 font-coolvetica text-[1.35rem] text-gray-900 dark:text-white">
        <span aria-hidden className="flex h-7 w-7 items-center justify-center rounded-full bg-gray-900 text-[13px] text-white dark:bg-white dark:text-gray-900">{n}</span>
        {title}
      </h2>
      <div className="mt-4">{children}</div>
    </section>
  );
}

function TypeView({ type }: { type: ResolvedType }) {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const industry = INDUSTRIES.find((i) => i.key === params.get('industry')) ?? null;
  const [specKey, setSpecKey] = useState<string | null>(type.specs[0]?.key ?? null);
  useEffect(() => setSpecKey(type.specs[0]?.key ?? null), [type]);
  const spec = type.specs.find((s) => s.key === specKey);
  const family = familyOf(type);
  const category = categoryOf(type);
  const { live } = useLiveView();
  const [uploaded, setUploaded] = useState<DesignTemplate[]>([]);
  useEffect(() => {
    let alive = true;
    setUploaded([]);
    void uploadedTemplatesFor(type.id).then((t) => { if (alive) setUploaded(t); });
    return () => { alive = false; };
  }, [type.id]);
  // Code templates first, then uploads an admin linked to this type.
  const templates = useMemo(() => [...templatesFor(type), ...uploaded], [type, uploaded]);
  const routes = useMemo(() => {
    const r = routesFor(type, spec);
    // An uploaded template linked by an admin also makes the template route real.
    return uploaded.length && type.modes.includes('template') && !r.some((x) => x.kind === 'template')
      ? [{ kind: 'template' as const, label: 'Start with a template', detail: 'Pick a design below and make it yours.', href: '#templates' }, ...r]
      : r;
  }, [type, spec, uploaded])
  const related = useMemo(
    () => relatedTypes(type).map((t) => view(t, live)).filter((t): t is ResolvedType => !!t && t.status === 'published').slice(0, 6),
    [type, live],
  );
  const initial = useMemo(
    () => ({ ...(spec ? { size_preset: spec.label } : {}), ...(industry ? { industry: industry.name } : {}) }),
    [spec, industry],
  );

  return (
    <>
      <Crumbs items={[
        { label: 'Creative Atlas', to: BASE },
        { label: family.short, to: `${BASE}/${family.slug}` },
        { label: category.name, to: `${BASE}/${family.slug}/${category.slug}` },
        { label: type.name },
      ]} />

      <header className="max-w-3xl">
        <p className="text-[12px] font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400">{MEDIUM_LABEL[type.medium]} · {type.path[2]}</p>
        <h1 className="mt-1 font-coolvetica text-[2.1rem] leading-tight text-gray-900 dark:text-white">{type.name}</h1>
        <p className="mt-2 text-[16px] leading-relaxed text-gray-700 dark:text-gray-200">{type.description}</p>
        {type.aka.length > 0 && <p className="mt-2 text-[13px] text-gray-500 dark:text-gray-400">Also called: {type.aka.slice(0, 6).join(', ')}</p>}
        {industry && <p className="mt-3 inline-block rounded-full bg-green-50 px-3 py-1 text-[13px] font-semibold text-green-800 dark:bg-green-950/40 dark:text-green-300">For {industry.name.toLowerCase()}</p>}
      </header>

      <div className="mt-10 max-w-3xl space-y-10">
        <Step n={4} title="Where will it be used?">
          {type.uses.length > 0 && (
            <ul className="mb-5 flex flex-wrap gap-2">
              {type.uses.map((u) => <li key={u} className="rounded-full bg-gray-100 px-3 py-1 text-[13px] text-gray-700 dark:bg-gray-800 dark:text-gray-300">{u}</li>)}
            </ul>
          )}
          {type.specs.length > 0 ? (
            <fieldset>
              <legend className="mb-2 text-[14px] font-semibold text-gray-800 dark:text-gray-100">Size and format</legend>
              <div className="grid gap-2 sm:grid-cols-2">
                {type.specs.map((s) => {
                  const on = s.key === specKey;
                  const status = STATUS_LABEL[s.status];
                  return (
                    <label key={s.key} className={`flex cursor-pointer gap-3 rounded-xl border p-3 ${on ? 'border-green-700 ring-2 ring-green-700/20' : 'border-gray-200 hover:border-gray-400 dark:border-gray-700'}`}>
                      <input type="radio" name="atlas-spec" value={s.key} aria-label={`${s.label}, ${status.label}`} className="mt-1 accent-green-700" checked={on} onChange={() => setSpecKey(s.key)} />
                      <span className="min-w-0">
                        <span className="block text-[15px] font-semibold text-gray-900 dark:text-white">{s.label}</span>
                        {sizeText(s) && !s.label.includes(sizeText(s)!) && <span className="block text-[13px] text-gray-600 dark:text-gray-300">{sizeText(s)}</span>}
                        <span className="block text-[12px] text-gray-500 dark:text-gray-400">{specFacts(s).join(' · ')}</span>
                        <span className="mt-1 block text-[12px]" title={status.explain}>
                          <span className="font-semibold text-gray-700 dark:text-gray-200">{status.label}</span>
                          {s.confirmWithSupplier && <span className="text-amber-700 dark:text-amber-400"> · confirm with supplier</span>}
                        </span>
                      </span>
                    </label>
                  );
                })}
              </div>
              {spec && <p className="mt-2 text-[13px] text-gray-500 dark:text-gray-400">{STATUS_LABEL[spec.status].explain}{spec.note ? ` ${spec.note}` : ''}</p>}
            </fieldset>
          ) : (
            <p className="text-[14px] text-gray-600 dark:text-gray-300">
              {type.specRule === 'per-component'
                ? 'This is a set of pieces. Each piece has its own size, agreed in the brief.'
                : 'The size is set by your brief rather than a standard format.'}
            </p>
          )}
          {type.variations.length > 0 && (
            <div className="mt-5">
              <p className="mb-2 text-[14px] font-semibold text-gray-800 dark:text-gray-100">Variations</p>
              <ul className="grid gap-2 sm:grid-cols-2">
                {type.variations.map((v) => (
                  <li key={v.slug} className="rounded-xl bg-gray-50 px-3 py-2 text-[14px] text-gray-800 dark:bg-gray-800 dark:text-gray-200">
                    <span className="font-semibold">{v.name}</span>{v.note && <span className="block text-[12px] text-gray-500 dark:text-gray-400">{v.note}</span>}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </Step>

        <Step n={5} title="Tell us what it needs">
          <AtlasRequestForm key={`${type.id}:${specKey}:${industry?.key ?? ''}`} type={type} initial={initial} size={spec?.label} />
        </Step>

        <Step n={6} title="Templates" id="templates">
          {templates.length > 0 ? (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              {templates.slice(0, 12).map((t) => (
                <TemplateCard key={t.key} template={t} onEdit={(tpl) => navigate(`/media/templates/${tpl.key}`)} />
              ))}
            </div>
          ) : (
            <p className="text-[14px] text-gray-600 dark:text-gray-300">There are no templates for this yet. Use one of the options below.</p>
          )}
        </Step>

        <Step n={7} title="How do you want to make it?">
          <div className="grid gap-3 sm:grid-cols-2">
            {routes.map((r) => {
              const Icon = ROUTE_ICON[r.kind];
              const cls = 'flex items-start gap-3 rounded-2xl border border-gray-200 bg-white p-4 hover:border-gray-400 dark:border-gray-700 dark:bg-gray-800 dark:hover:border-gray-500';
              const body = (
                <>
                  <Icon size={20} className="mt-0.5 shrink-0 text-green-700" aria-hidden />
                  <span>
                    <span className="block text-[15px] font-semibold text-gray-900 dark:text-white">{r.label}</span>
                    <span className="block text-[13px] text-gray-600 dark:text-gray-300">{r.detail}</span>
                  </span>
                </>
              );
              return r.href.startsWith('#')
                ? <a key={r.kind} href={r.href} className={cls}>{body}</a>
                : <Link key={r.kind} to={r.href} className={cls}>{body}</Link>;
            })}
          </div>
          {type.days && (type.modes.includes('custom') || type.modes.includes('production')) && (
            <p className="mt-3 text-[13px] text-gray-500 dark:text-gray-400">Made to a brief, this usually takes {type.days[0]}–{type.days[1]} working days.</p>
          )}
        </Step>

        {related.length > 0 && (
          <section className="border-t border-gray-200 pt-8 dark:border-gray-700" aria-labelledby="atlas-related">
            <h2 id="atlas-related" className="font-coolvetica text-[1.2rem] text-gray-900 dark:text-white">Often needed with it</h2>
            <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {related.map((t) => <TypeCard key={t.id} t={t} industry={industry?.key} />)}
            </div>
          </section>
        )}
      </div>
    </>
  );
}

function NotFound() {
  return (
    <div className="py-16 text-center">
      <h1 className="font-coolvetica text-2xl text-gray-900 dark:text-white">Not in the Atlas</h1>
      <p className="mt-2 text-gray-600 dark:text-gray-300">That page does not exist. <Link to={BASE} className="font-semibold text-green-700 underline">Start from the top</Link>.</p>
    </div>
  );
}

export default function CreativeAtlas() {
  const { family: familySlug, category, slug } = useParams<{ family?: string; category?: string; slug?: string }>();
  const loaded = useLive();
  const live = loaded ?? null;
  const bundled = slug ? TYPE_BY_SLUG.get(slug) : undefined;
  const type = bundled ? view(bundled, live) ?? undefined : undefined;
  const family = familySlug ? FAMILIES.find((f) => f.slug === familySlug) : undefined;

  useEffect(() => {
    if (type) {
      return applySeo({ title: `${type.name} — NowOpen Create`, description: type.description, path: `${BASE}/type/${type.slug}` });
    }
    if (family) {
      const cat = category ? family.categories.find((c) => c.slug === category) : undefined;
      const page = cat ?? family;
      return applySeo({ title: `${page.name} — NowOpen Create`, description: page.description, path: `${BASE}/${family.slug}${cat ? `/${cat.slug}` : ''}` });
    }
    return applySeo({
      title: 'What do you want to create? — NowOpen Create',
      description: `Every kind of creative work, from business cards to billboards: ${TYPES.length} types with real sizes and the questions each one needs.`,
      path: BASE,
    });
  }, [type, family, category]);

  useEffect(() => { window.scrollTo(0, 0); }, [slug, familySlug, category]);

  let body: React.ReactNode;
  if (slug) body = type && type.status === 'published' ? <TypeView type={type} /> : bundled && loaded === undefined ? null : <NotFound />;
  else if (familySlug) body = !family ? <NotFound /> : category ? <CategoryView family={family} categorySlug={category} /> : <FamilyView family={family} />;
  else body = <Home />;

  return (
    <div className="min-h-screen bg-gray-50 dark:bg-gray-900">
      <LiveCtx.Provider value={live}>
        <div className="site-container py-8 sm:py-12">{body}</div>
      </LiveCtx.Provider>
    </div>
  );
}
