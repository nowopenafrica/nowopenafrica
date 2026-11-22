/**
 * Research for a new spotlight, through functions that already run in
 * production: extract-instagram (Meta business_discovery, admin-gated) and
 * extract-page (one page, robots.txt honoured). Nothing here scrapes.
 *
 * Each stage reports its own failure and the rest carry on, so an Instagram
 * outage still leaves the website and the listing.
 */
import { buildInstagramCandidate, type InstagramProfile } from '../instagramCandidate';
import { supabase } from '../supabase';
import { LISTING_SELECT, ownWordsFacts, profileUrlFor, type IgResult, type ListingRow, type PageResult } from './facts';
import type { GalleryRow } from './media';
import { withFindings, type ContactFindingRow } from './contactFindings';

export interface Research {
  handle: string;
  instagram: IgResult | null;
  website: PageResult | null;
  listing: ListingRow | null;
  gallery: GalleryRow[];
  problems: string[];
  /** Contacts the WhatsApp contact finder already recorded for the listing (server research only). */
  findings?: ContactFindingRow[];
}

const hostOf = (u: string) => {
  try { return new URL(/^https?:/i.test(u) ? u : `https://${u}`).hostname.replace(/^www\./, ''); } catch { return ''; }
};

export async function loadListing(id: string): Promise<{ listing: ListingRow | null; error: string | null }> {
  const { data, error } = await supabase.from('businesses').select(LISTING_SELECT).eq('id', id).maybeSingle();
  return { listing: (data as unknown as ListingRow | null) ?? null, error: error?.message ?? null };
}

export async function loadGallery(businessId: string): Promise<{ rows: GalleryRow[]; error: string | null }> {
  const { data, error } = await supabase.from('business_gallery')
    .select('id,image_url,content_status,source_type').eq('business_id', businessId)
    .order('created_at', { ascending: false }).range(0, 59);
  return { rows: (data ?? []) as GalleryRow[], error: error?.message ?? null };
}

/**
 * The same server research the public page and the Autopilot use: the
 * listing (exact handle match), the Instagram profile and recent posts, the
 * website AND its Contact page. Staff are not limited. Null when it fails, so
 * the older path below still runs.
 */
async function serverResearch(handle: string | null, opts: { website?: string | null; businessId?: string | null }): Promise<Research | null> {
  const { data, error } = await supabase.functions.invoke('spotlight-public', {
    body: { action: 'research', handle: handle || undefined, website: opts.website || undefined, businessId: opts.businessId || undefined },
  });
  if (error || !data?.ok) return null;
  const problems: string[] = [...((data.problems ?? []) as string[])];
  let listing = (data.listing ?? null) as ListingRow | null;
  if (listing?.id) {
    const full = await loadListing(listing.id);
    if (full.listing) listing = full.listing;
  }
  let gallery: GalleryRow[] = [];
  if (listing) {
    const g = await loadGallery(listing.id);
    if (g.error) problems.push(`Listing photos: ${g.error}`);
    gallery = g.rows;
  }
  const ig = (data.instagram ?? null) as IgResult | null;
  return {
    handle: ig?.handle ?? handle ?? '', instagram: ig, website: (data.website ?? null) as PageResult | null, listing, gallery, problems,
    findings: (data.findings ?? []) as ContactFindingRow[],
  };
}

export async function research(handle: string, opts: { website?: string | null; businessId?: string | null } = {}): Promise<Research> {
  const viaServer = await serverResearch(handle, opts);
  if (viaServer && (viaServer.instagram || viaServer.listing || viaServer.website)) return viaServer;
  const problems: string[] = [];

  let instagram: IgResult | null = null;
  {
    const { data, error } = await supabase.functions.invoke('extract-instagram', { body: { handle, mediaLimit: 25, liveMedia: true } });
    if (error) problems.push(`Instagram: ${error.message}`);
    else if (!data?.ok) problems.push(`Instagram: ${data?.reason ?? 'the account could not be read'}`);
    else instagram = data as IgResult;
  }

  let website: PageResult | null = null;
  const site = (opts.website || instagram?.profile?.website || '').trim();
  if (site && !/instagram\.com|facebook\.com|tiktok\.com|x\.com|twitter\.com|linktr\.ee/i.test(site)) {
    const { data, error } = await supabase.functions.invoke('extract-page', { body: { url: site } });
    if (error) problems.push(`Website: ${error.message}`);
    else if (!data?.ok) problems.push(`Website: ${data?.reason ?? 'the page could not be read'}`);
    else website = data as PageResult;
  }

  let listing: ListingRow | null = null;
  const tryId = opts.businessId || instagram?.duplicate?.id || null;
  if (tryId) {
    const r = await loadListing(tryId);
    if (r.error) problems.push(`Listing: ${r.error}`);
    listing = r.listing;
  }
  if (!listing) {
    const { data, error } = await supabase.from('businesses').select(LISTING_SELECT)
      .ilike('social_links->>instagram', `%${handle}%`).range(0, 0);
    if (error) problems.push(`Listing match by Instagram failed: ${error.message}. A listing may exist that was not found.`);
    listing = ((data ?? [])[0] as unknown as ListingRow | undefined) ?? null;
  }
  const host = site ? hostOf(site) : '';
  if (!listing && host && host.includes('.')) {
    const { data, error } = await supabase.from('businesses').select(LISTING_SELECT).ilike('website', `%${host}%`).range(0, 0);
    if (error) problems.push(`Listing match by website failed: ${error.message}.`);
    listing = ((data ?? [])[0] as unknown as ListingRow | undefined) ?? null;
  }

  let gallery: GalleryRow[] = [];
  if (listing) {
    const g = await loadGallery(listing.id);
    if (g.error) problems.push(`Listing photos: ${g.error}`);
    gallery = g.rows;
  }

  return { handle, instagram, website, listing, gallery, problems };
}

/**
 * No live listing: file the business into the Review queue so a person can
 * approve a profile for the QR code to point at. Facts only, pending, never
 * published from here. Returns what happened, in words.
 */
export async function fileCandidateIfNeeded(r: Research): Promise<{ filed: boolean; message: string }> {
  if (profileUrlFor(r.listing)) return { filed: false, message: 'A live listing exists.' };
  if (r.listing) return { filed: false, message: 'A listing exists but is not live. Make it listable before sending this spotlight.' };
  if (!r.instagram?.ok || !r.instagram.profile) return { filed: false, message: 'Nothing to file: Instagram could not be read.' };

  const url = r.instagram.url ?? `https://www.instagram.com/${r.handle}/`;
  const { data: existing, error: exErr } = await supabase.from('radar_candidates')
    .select('id,status').eq('source_key', 'manual_extraction').eq('source_record_id', url).maybeSingle();
  if (exErr) return { filed: false, message: `Could not check the Review queue: ${exErr.message}` };
  if (existing) return { filed: false, message: `Already in the Review queue (${(existing as { status: string }).status}).` };

  const p = r.instagram.profile;
  const profile: InstagramProfile = {
    name: p.name, biography: p.biography, website: p.website,
    followersCount: p.followersCount ?? null, mediaCount: p.mediaCount ?? null,
    profilePictureUrl: null, retrievedAt: new Date().toISOString(),
  };
  const row = buildInstagramCandidate(r.handle, profile, { authoredConfirmed: false });
  if (!row) return { filed: false, message: 'The Instagram profile has no business name, so nothing was filed.' };
  const { error } = await supabase.from('radar_candidates').insert({
    ...row, decision_reason: `${row.decision_reason} Filed by Spotlight Studio so the spotlight has a profile to link to.`.trim(),
  });
  if (error) return { filed: false, message: `Could not file it in the Review queue: ${error.message}` };
  return { filed: true, message: 'Filed in the Review queue. Approve it there to create the listing this spotlight links to.' };
}

/** The next issue number: one more than the highest used. */
export async function nextIssue(): Promise<number | null> {
  const { data, error } = await supabase.from('spotlight_projects').select('design').order('created_at', { ascending: false }).range(0, 199);
  if (error) return null;
  let max = 0;
  for (const r of (data ?? []) as Array<{ design: { issue?: number } | null }>) max = Math.max(max, Number(r.design?.issue ?? 0) || 0);
  return max + 1;
}

/**
 * Contact details for an existing spotlight: re-read the business and fill
 * only what is empty. Used automatically when a spotlight opens with no
 * contact details, and by "Fetch contact details" in Facts.
 */
export async function freshFacts(p: { instagramHandle: string | null; websiteUrl: string | null; businessId: string | null }) {
  const r = await serverResearch(p.instagramHandle, { website: p.websiteUrl, businessId: p.businessId });
  if (!r) return { facts: null, problems: ['The business could not be read just now.'] };
  return { facts: withFindings(ownWordsFacts({ instagram: r.instagram, website: r.website, listing: r.listing }), r.findings).facts, problems: r.problems };
}
