/**
 * Facts with their sources. A tick means "a person checked this"; only
 * ticked facts reach the writer or the layout.
 */
import { useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import { AlertTriangle, CheckCircle2, Circle, ExternalLink, Link2, Loader2, RefreshCw } from 'lucide-react';
import {
  confirmFromSource, sameName, setFact, setListFact, toggleConfirmed,
} from '../../../lib/spotlight/facts';
import {
  FACT_LABEL, SOURCE_LABEL, TEXT_FACT_KEYS, type SpotlightFacts, type TextFactKey,
} from '../../../lib/spotlight/types';
import { refreshContacts } from './contactRefresh';
import type { WorkspaceContext } from './SpotlightWorkspace';
import { area, btnSmall, card, hint, input, panelTitle } from './ui';

const SOURCE_TONE: Record<string, string> = {
  instagram: 'bg-pink-50 text-pink-700 dark:bg-pink-900/30 dark:text-pink-200',
  website: 'bg-sky-50 text-sky-700 dark:bg-sky-900/30 dark:text-sky-200',
  listing: 'bg-blue-50 text-blue-700 dark:bg-blue-900/30 dark:text-blue-200',
  admin: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-200',
  caption: 'bg-amber-50 text-amber-800 dark:bg-amber-900/30 dark:text-amber-200',
};

export default function FactsPanel({ ctx }: { ctx: WorkspaceContext }) {
  const { project: p, update, listing, profileUrl } = ctx;
  const facts = p.facts;
  const set = (next: SpotlightFacts, coalesce?: string) => update({ facts: next }, { coalesce });
  const mismatch = listing && p.design.igName && !sameName(p.design.igName, listing.name);
  const unconfirmed = Object.values(facts).filter((f) => f && !f.confirmed).length;
  const [fetching, setFetching] = useState(false);
  const fetchContacts = async () => {
    setFetching(true);
    const r = await refreshContacts(p, update);
    setFetching(false);
    if (r.filled.length) toast.success(`Added: ${r.filled.join(', ')}.`);
    else toast(r.problems.length ? `Nothing new found. ${r.problems.join(' ')}` : 'Nothing new found: every field they publish is already here.', { icon: 'ℹ️', duration: 7000 });
  };

  return (
    <div className="space-y-3">
      <div className={card}>
        <div className="flex items-center justify-between gap-2">
          <h3 className={panelTitle}>Listing</h3>
          {profileUrl && <a href={profileUrl} target="_blank" rel="noreferrer" className={`${btnSmall}`}><ExternalLink className="w-3.5 h-3.5" /> Profile</a>}
        </div>
        {listing ? (
          <p className={`${hint} mt-1`}>
            Linked to <strong className="text-gray-800 dark:text-gray-100">{listing.name}</strong> · {listing.claim_status === 'claimed' ? 'claimed by its owner' : 'not claimed yet'}
            {!profileUrl && ' · not live, so there is no profile to link to yet'}
          </p>
        ) : (
          <p className={`${hint} mt-1`}>
            No NowOpen listing yet.{p.design.candidateFiled ? ' It was filed in the Review queue; approve it there, then link it below.' : ''}
          </p>
        )}
        <LinkListing ctx={ctx} />
        {mismatch && (
          <div className="mt-3 flex gap-2 rounded-lg bg-amber-50 dark:bg-amber-900/20 p-2.5 text-xs text-amber-900 dark:text-amber-100">
            <AlertTriangle className="w-4 h-4 flex-none" />
            <span>Instagram calls this account “{p.design.igName}”, the listing is “{listing?.name}”. Check they are the same business before going further.</span>
          </div>
        )}
      </div>

      <div className={card}>
        <div className="flex items-center justify-between gap-2 mb-2">
          <h3 className={panelTitle}>Facts</h3>
          <span className={hint}>{unconfirmed ? `${unconfirmed} not confirmed` : 'All confirmed'}</span>
        </div>
        <div className="mb-2">
          <button type="button" className={btnSmall} disabled={fetching} onClick={() => void fetchContacts()}>
            {fetching ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5" />} Fetch contact details
          </button>
          <span className={`${hint} ml-2`}>Fills empty fields from their listing, Instagram and website; never overwrites.{p.status === 'approved' || p.status === 'exported' ? ' Adding anything sends an approved spotlight back to draft.' : ''}</span>
        </div>
        <p className={`${hint} mb-3`}>Tick a fact once you have checked it. Unticked facts are not printed and are not given to the writer.</p>
        <div className="flex flex-wrap gap-2 mb-3">
          {(['listing', 'website', 'caption'] as const).filter((s) => Object.values(facts).some((f) => f && f.source === s && !f.confirmed)).map((s) => (
            <button key={s} type="button" className={btnSmall} onClick={() => set(confirmFromSource(facts, s))}>Confirm all from {SOURCE_LABEL[s].toLowerCase()}</button>
          ))}
        </div>
        <div className="space-y-3">
          {TEXT_FACT_KEYS.map((k) => <FactRow key={k} k={k} facts={facts} onChange={set} />)}
          {(['services', 'products'] as const).map((k) => {
            const f = facts[k];
            return (
              <div key={k}>
                <FactHead label={FACT_LABEL[k]} source={f?.source} sourceUrl={f?.sourceUrl} confirmed={!!f?.confirmed}
                  onToggle={f ? () => set(toggleConfirmed(facts, k)) : undefined} />
                <ListBox value={f?.value ?? []} onCommit={(lines) => set(setListFact(facts, k, lines, true), `fact-${k}`)} />
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

function FactHead({ label, source, sourceUrl, confirmed, onToggle }: {
  label: string; source?: string; sourceUrl?: string | null; confirmed: boolean; onToggle?: () => void;
}) {
  return (
    <div className="flex items-center gap-2 mb-1">
      <button type="button" onClick={onToggle} disabled={!onToggle} aria-label={confirmed ? `Untick ${label}` : `Confirm ${label}`}
        className="flex-none disabled:opacity-30">
        {confirmed ? <CheckCircle2 className="w-5 h-5 text-emerald-600" /> : <Circle className="w-5 h-5 text-gray-400" />}
      </button>
      <span className="text-xs font-semibold text-gray-700 dark:text-gray-200">{label}</span>
      {source && (
        sourceUrl
          ? <a href={sourceUrl} target="_blank" rel="noreferrer" className={`text-[10px] font-semibold px-1.5 py-0.5 rounded ${SOURCE_TONE[source]}`}>{SOURCE_LABEL[source as keyof typeof SOURCE_LABEL]}</a>
          : <span className={`text-[10px] font-semibold px-1.5 py-0.5 rounded ${SOURCE_TONE[source]}`}>{SOURCE_LABEL[source as keyof typeof SOURCE_LABEL]}</span>
      )}
    </div>
  );
}

function FactRow({ k, facts, onChange }: { k: TextFactKey; facts: SpotlightFacts; onChange: (f: SpotlightFacts, c?: string) => void }) {
  const f = facts[k];
  const long = k === 'bio' || k === 'address' || k === 'hours';
  return (
    <div>
      <FactHead label={FACT_LABEL[k]} source={f?.source} sourceUrl={f?.sourceUrl} confirmed={!!f?.confirmed}
        onToggle={f ? () => onChange(toggleConfirmed(facts, k)) : undefined} />
      {long ? (
        <textarea className={area} rows={k === 'bio' ? 4 : 2} value={f?.value ?? ''} placeholder="Not found — type it if you know it"
          onChange={(e) => onChange(setFact(facts, k, e.target.value, true), `fact-${k}`)} />
      ) : (
        <input className={input} value={f?.value ?? ''} placeholder="Not found — type it if you know it"
          onChange={(e) => onChange(setFact(facts, k, e.target.value, true), `fact-${k}`)} />
      )}
    </div>
  );
}

/** Lines are kept as typed while editing (Enter makes a new line) and saved on leaving the box. */
function ListBox({ value, onCommit }: { value: string[]; onCommit: (lines: string[]) => void }) {
  const joined = value.join('\n');
  const [text, setText] = useState(joined);
  const [focused, setFocused] = useState(false);
  useEffect(() => { if (!focused) setText(joined); }, [joined, focused]);
  return (
    <textarea className={area} rows={3} placeholder="One per line" value={text}
      onFocus={() => setFocused(true)}
      onChange={(e) => setText(e.target.value)}
      onBlur={() => { setFocused(false); if (text !== joined) onCommit(text.split('\n')); }} />
  );
}

function LinkListing({ ctx }: { ctx: WorkspaceContext }) {
  const [text, setText] = useState('');
  const [open, setOpen] = useState(false);
  const { project: p, update, reloadListing } = ctx;
  const apply = async () => {
    const m = text.trim().match(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i);
    if (!m) return;
    update({ businessId: m[0] });
    setOpen(false);
    setTimeout(() => { void reloadListing(); }, 0);
  };
  if (!open) {
    return (
      <button type="button" className={`${btnSmall} mt-3`} onClick={() => setOpen(true)}>
        <Link2 className="w-3.5 h-3.5" /> {p.businessId ? 'Link a different listing' : 'Link a listing'}
      </button>
    );
  }
  return (
    <div className="mt-3 flex gap-2">
      <input className={input} placeholder="Listing id (from Businesses or the admin URL)" value={text} onChange={(e) => setText(e.target.value)} />
      <button type="button" className={btnSmall} onClick={() => void apply()}>Link</button>
    </div>
  );
}
