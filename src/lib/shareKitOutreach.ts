// Admin side of Spotlight share kits: who has a kit, how to reach them, and
// whether someone has already sent it. Reads are admin-only by RLS.

import { supabase } from './supabase';
import {
  cleanHandle,
  ownerInstagramUrl,
  ownerMailtoHref,
  ownerWhatsappHref,
  safeStorageUrl,
  type OutreachContact,
} from './shareKit';

export type OutreachChannel = 'whatsapp' | 'email' | 'instagram_dm' | 'other';

export interface OutreachRow {
  projectId: string;
  businessId: string;
  name: string;
  username: string | null;
  location: string | null;
  instagramHandle: string | null;
  approvedAt: string | null;
  hasReel: boolean;
  hasStill: boolean;
  whatsappHref: string | null;
  mailtoHref: string | null;
  instagramUrl: string | null;
  lastSent: { channel: OutreachChannel; at: string } | null;
}

interface ProjectRow {
  id: string;
  business_id: string | null;
  instagram_handle: string | null;
  approved_at: string | null;
  businesses: (OutreachContact & { username: string | null }) | null;
}

interface ReelRow {
  project_id: string;
  asset: string;
  storage_url: string | null;
}

interface SentRow {
  business_id: string;
  channel: OutreachChannel;
  sent_at: string;
}

const PAGE = 1000;

// PostgREST caps every read at 1000 rows without saying so, so page with
// .range() and a tiebreaker order.
async function pageAll<T>(query: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>): Promise<T[]> {
  const out: T[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await query(from, from + PAGE - 1);
    if (error) throw new Error(error.message);
    const rows = data ?? [];
    out.push(...rows);
    if (rows.length < PAGE) return out;
  }
}

export function buildOutreachRows(projects: ProjectRow[], reels: ReelRow[], sent: SentRow[]): OutreachRow[] {
  const media = new Map<string, { reel: boolean; still: boolean }>();
  for (const r of reels) {
    if (!safeStorageUrl(r.storage_url)) continue;
    const m = media.get(r.project_id) ?? { reel: false, still: false };
    if (r.asset === 'reel') m.reel = true;
    if (r.asset === 'still') m.still = true;
    media.set(r.project_id, m);
  }
  const latestSent = new Map<string, { channel: OutreachChannel; at: string }>();
  for (const s of sent) {
    const prev = latestSent.get(s.business_id);
    if (!prev || s.sent_at > prev.at) latestSent.set(s.business_id, { channel: s.channel, at: s.sent_at });
  }

  // One row per business: its newest approved Spotlight with media, which is
  // the same one the public kit page shows.
  const byBusiness = new Map<string, OutreachRow>();
  for (const p of projects) {
    const b = p.businesses;
    if (!p.business_id || !b) continue;
    const m = media.get(p.id);
    if (!m || (!m.reel && !m.still)) continue;
    const prev = byBusiness.get(p.business_id);
    if (prev && (prev.approvedAt ?? '') >= (p.approved_at ?? '')) continue;
    const handle = cleanHandle(p.instagram_handle);
    const contact: OutreachContact = { id: p.business_id, name: b.name, phone: b.phone, whatsapp: b.whatsapp, email: b.email, location: b.location };
    byBusiness.set(p.business_id, {
      projectId: p.id,
      businessId: p.business_id,
      name: b.name,
      username: b.username ?? null,
      location: b.location ?? null,
      instagramHandle: handle,
      approvedAt: p.approved_at,
      hasReel: m.reel,
      hasStill: m.still,
      whatsappHref: ownerWhatsappHref(contact),
      mailtoHref: ownerMailtoHref(contact),
      instagramUrl: ownerInstagramUrl(handle),
      lastSent: latestSent.get(p.business_id) ?? null,
    });
  }
  return [...byBusiness.values()].sort((a, b) => (b.approvedAt ?? '').localeCompare(a.approvedAt ?? '') || a.name.localeCompare(b.name));
}

export async function loadOutreachRows(): Promise<OutreachRow[]> {
  const [projects, reels, sent] = await Promise.all([
    pageAll<ProjectRow>((from, to) =>
      supabase
        .from('spotlight_projects')
        .select('id, business_id, instagram_handle, approved_at, businesses(id, name, username, phone, whatsapp, email, location)')
        .eq('status', 'approved')
        .not('business_id', 'is', null)
        .order('approved_at', { ascending: false })
        .order('id', { ascending: true })
        .range(from, to) as unknown as PromiseLike<{ data: ProjectRow[] | null; error: { message: string } | null }>,
    ),
    pageAll<ReelRow>((from, to) =>
      supabase
        .from('spotlight_reels')
        .select('project_id, asset, storage_url')
        .eq('status', 'rendered')
        .order('project_id', { ascending: true })
        .order('asset', { ascending: true })
        .range(from, to) as unknown as PromiseLike<{ data: ReelRow[] | null; error: { message: string } | null }>,
    ),
    pageAll<SentRow>((from, to) =>
      supabase
        .from('spotlight_share_outreach')
        .select('business_id, channel, sent_at')
        .order('sent_at', { ascending: false })
        .order('id', { ascending: true })
        .range(from, to) as unknown as PromiseLike<{ data: SentRow[] | null; error: { message: string } | null }>,
    ),
  ]);
  return buildOutreachRows(projects, reels, sent);
}

export async function markSent(row: Pick<OutreachRow, 'businessId' | 'projectId'>, channel: OutreachChannel): Promise<string | null> {
  const { error } = await supabase
    .from('spotlight_share_outreach')
    .insert({ business_id: row.businessId, project_id: row.projectId, channel });
  return error ? error.message : null;
}
