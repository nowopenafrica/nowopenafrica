import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import toast from 'react-hot-toast';
import { Search, Radar, MessageSquarePlus, UserPlus, Phone, Mail, MessageCircle, Loader2 } from 'lucide-react';
import { hint, input } from '../spotlight/ui';
import {
  enrichBusiness, fmtWhen, importContacts, searchBusinesses, SOURCE_LABEL,
  type BusinessHit, type ContactFinding,
} from './api';
import { gatherFindings, type RawContact } from '../../../../supabase/functions/_shared/contactFinder';

/** Listing fields and stored findings as one deduplicated list. */
function contactsOf(b: BusinessHit): ContactFinding[] {
  const raw: RawContact[] = [
    { kind: 'whatsapp', value: b.whatsapp, source: 'listing' },
    { kind: 'phone', value: b.phone, source: 'listing' },
    { kind: 'email', value: b.email, source: 'listing' },
    ...b.findings.map((f) => ({ kind: f.kind, value: f.value, source: f.source, sourceUrl: f.sourceUrl })),
  ];
  return gatherFindings(raw);
}

const KIND_ICON = { whatsapp: MessageCircle, phone: Phone, email: Mail } as const;

/** Listings store "@shop", "shop" or "https://instagram.com/shop/"; show "@shop". */
function igHandle(raw: string | null): string | null {
  if (!raw) return null;
  const h = raw.trim().replace(/^https?:\/\/(www\.)?instagram\.com\//i, '').replace(/^@/, '').split(/[/?#]/)[0];
  return h ? `@${h}` : null;
}

/**
 * Type a business name, handle or city: matching businesses appear with
 * every contact NowOpen knows for them. "Find contacts" reads the listing,
 * Instagram and website right now; the sweep does the same automatically
 * every 15 minutes for businesses with no number.
 */
export default function BusinessContactSearch({ onChat, compact = false }: {
  onChat: (c: { waId: string; name: string; businessId: string }) => void; compact?: boolean;
}) {
  const [q, setQ] = useState('');
  const [rows, setRows] = useState<BusinessHit[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const seq = useRef(0);

  const run = async (term: string) => {
    const mine = ++seq.current;
    if (term.trim().length < 2) { setRows([]); setError(null); return; }
    setLoading(true);
    const r = await searchBusinesses(term.trim());
    // A slower earlier search must not overwrite a newer one.
    if (mine !== seq.current) return;
    setLoading(false);
    setError(r.error);
    setRows(r.rows);
  };

  useEffect(() => {
    const t = window.setTimeout(() => void run(q), 300);
    return () => window.clearTimeout(t);
  }, [q]);

  const find = async (b: BusinessHit) => {
    setBusyId(b.id);
    const r = await enrichBusiness(b.id);
    setBusyId(null);
    if (r.error || !r.data) { toast.error(r.error ?? 'Lookup failed.'); return; }
    const n = r.data.findings.length;
    if (n) toast.success(`${n} contact${n === 1 ? '' : 's'} found${r.data.added ? ` (${r.data.added} new)` : ''}.`);
    else toast(r.data.problems[0] ?? 'Nothing published that NowOpen could read.');
    await run(q);
  };

  const add = async (b: BusinessHit, waId: string) => {
    const r = await importContacts({
      rows: [{ waId, name: b.name, tags: ['business'], businessId: b.id }],
      consent: 'unknown', consentSource: '', tag: '', fileName: null,
    });
    if (r.error) toast.error(r.error); else toast.success(`${b.name} added to contacts, tagged #business.`);
  };

  return (
    <div className="space-y-3">
      <div className="relative">
        <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
        <input className={`${input} pl-9`} value={q} onChange={(e) => setQ(e.target.value)}
          placeholder="Find a business by name, @instagram or city" aria-label="Find a business" />
        {loading && <Loader2 className="w-4 h-4 absolute right-3 top-1/2 -translate-y-1/2 animate-spin text-gray-400" />}
      </div>
      {error && <p className="text-sm text-red-600">{error}</p>}
      {!loading && q.trim().length >= 2 && !rows.length && !error && <p className={hint}>No business on NowOpen matches “{q.trim()}”.</p>}

      <ul className={`space-y-2 ${compact ? 'max-h-72' : 'max-h-[60vh]'} overflow-y-auto`}>
        {rows.map((b) => {
          const contacts = contactsOf(b);
          return (
            <li key={b.id} className="rounded-lg border border-gray-200 dark:border-gray-700 p-3">
              <div className="flex flex-wrap items-start gap-2">
                <div className="min-w-0 flex-1">
                  <div className="font-semibold text-sm text-gray-900 dark:text-white">
                    {b.username ? <Link to={`/${b.username}`} target="_blank" className="hover:underline">{b.name}</Link> : b.name}
                    {b.claim_status === 'claimed' && <span className="ml-2 text-[10px] font-bold uppercase text-green-600">claimed</span>}
                    {!b.is_listable && <span className="ml-2 text-[10px] font-bold uppercase text-gray-400">hidden</span>}
                  </div>
                  <div className={hint}>{[b.category, b.location, igHandle(b.instagram)].filter(Boolean).join(' · ')}</div>
                </div>
                <button type="button" onClick={() => void find(b)} disabled={busyId !== null}
                  className="min-h-[36px] px-3 rounded-lg border text-xs inline-flex items-center gap-1 disabled:opacity-50">
                  {busyId === b.id ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Radar className="w-3.5 h-3.5" />}
                  {busyId === b.id ? 'Reading listing, Instagram, website…' : 'Find contacts'}
                </button>
              </div>

              {contacts.length > 0 ? (
                <ul className="mt-2 space-y-1">
                  {contacts.map((c) => {
                    const Icon = KIND_ICON[c.kind];
                    return (
                      <li key={`${c.kind}-${c.value}`} className="flex flex-wrap items-center gap-2 text-sm">
                        <Icon className={`w-3.5 h-3.5 ${c.kind === 'whatsapp' ? 'text-green-600' : 'text-gray-500'}`} />
                        <span className="text-gray-900 dark:text-gray-100">{c.value}</span>
                        <span className={hint}>
                          {c.kind === 'whatsapp' ? 'WhatsApp' : c.kind === 'phone' ? (c.waId ? 'phone · WhatsApp not confirmed' : 'local number · needs country code') : 'email'}
                          {' · '}{c.sourceUrl ? <a href={c.sourceUrl} target="_blank" rel="noreferrer" className="underline">{SOURCE_LABEL[c.source]}</a> : SOURCE_LABEL[c.source]}
                        </span>
                        {c.kind !== 'email' && c.waId && (
                          <span className="ml-auto flex gap-1">
                            <button type="button" onClick={() => onChat({ waId: c.waId!, name: b.name, businessId: b.id })}
                              className="min-h-[32px] px-2 rounded-lg bg-green-600 text-white text-xs inline-flex items-center gap-1">
                              <MessageSquarePlus className="w-3 h-3" /> Chat
                            </button>
                            <button type="button" onClick={() => void add(b, c.waId!)}
                              className="min-h-[32px] px-2 rounded-lg border text-xs inline-flex items-center gap-1">
                              <UserPlus className="w-3 h-3" /> Add
                            </button>
                          </span>
                        )}
                        {c.kind === 'email' && <a href={`mailto:${c.value}`} className="ml-auto text-xs text-blue-600">Email</a>}
                      </li>
                    );
                  })}
                </ul>
              ) : (
                <p className={`${hint} mt-2`}>
                  No contact known yet.{b.website || b.instagram ? ' Press Find contacts to read its Instagram and website now.' : ' It has no website or Instagram to read.'}
                </p>
              )}
              {b.last_checked_at && (
                <p className={`${hint} mt-1`}>
                  Last looked up {fmtWhen(b.last_checked_at)}: {b.last_outcome === 'found' ? 'contacts found' : b.last_outcome === 'rate_limited' ? 'Instagram was busy, will retry' : b.last_outcome === 'error' ? 'lookup failed' : 'nothing published'}
                </p>
              )}
              {b.thread_phone && <p className={`${hint} mt-1`}>Already in your WhatsApp contacts (+{b.thread_phone}).</p>}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
