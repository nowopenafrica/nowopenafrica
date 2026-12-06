// Spotlight share kits and the "Follow @nowopenafrica" prompt.
//
// The growth idea is borrowed reach: every business NowOpen features already
// has a finished 9:16 Spotlight video and a 4:5 still in the public
// social-media bucket. Handing those to the owner, with one line asking them
// to post it and tag us, puts NowOpen in front of that business's own
// followers. Nothing here sends a message: the admin list builds drafts that a
// person opens and sends from their own WhatsApp or mail app.

import { supabase } from './supabase';
import { SITE_URL } from './seo';
import { whatsappHref } from './phone';

export const NOWOPEN_INSTAGRAM_HANDLE = 'nowopenafrica';
export const NOWOPEN_INSTAGRAM_URL = `https://www.instagram.com/${NOWOPEN_INSTAGRAM_HANDLE}/`;

export interface ShareKit {
  projectId: string;
  title: string | null;
  instagramHandle: string | null;
  approvedAt: string | null;
  reelUrl: string | null;
  stillUrl: string | null;
}

interface ShareKitRow {
  project_id: string;
  title: string | null;
  instagram_handle: string | null;
  approved_at: string | null;
  reel_url: string | null;
  still_url: string | null;
}

export function toShareKit(row: ShareKitRow | null | undefined): ShareKit | null {
  if (!row || !row.project_id) return null;
  return {
    projectId: row.project_id,
    title: row.title,
    instagramHandle: cleanHandle(row.instagram_handle),
    approvedAt: row.approved_at,
    reelUrl: safeStorageUrl(row.reel_url),
    stillUrl: safeStorageUrl(row.still_url),
  };
}

/** A kit is worth showing only when there is something to post. */
export function hasShareableMedia(kit: ShareKit | null): kit is ShareKit {
  return Boolean(kit && (kit.reelUrl || kit.stillUrl));
}

export type ShareKitRead =
  | { state: 'ok'; kit: ShareKit | null }
  | { state: 'error'; message: string };

export async function fetchShareKit(businessId: string): Promise<ShareKitRead> {
  try {
    const { data, error } = await supabase.rpc('spotlight_share_kit', { p_business: businessId });
    if (error) return { state: 'error', message: error.message };
    const rows = (Array.isArray(data) ? data : data ? [data] : []) as ShareKitRow[];
    return { state: 'ok', kit: toShareKit(rows[0]) };
  } catch (e) {
    return { state: 'error', message: (e as Error)?.message ?? 'Request failed' };
  }
}

/** Instagram handles arrive as "@name", "name", or a profile URL. */
export function cleanHandle(raw: string | null | undefined): string | null {
  if (!raw) return null;
  let h = raw.trim();
  const fromUrl = h.match(/instagram\.com\/([A-Za-z0-9._]+)/i);
  if (fromUrl) h = fromUrl[1];
  h = h.replace(/^@+/, '').replace(/\/+$/, '');
  return /^[A-Za-z0-9._]{1,30}$/.test(h) ? h : null;
}

// The kit only ever links to our own public bucket. A URL from anywhere else
// would turn the public kit page into a way to show arbitrary files under the
// NowOpen name, so it is dropped rather than shown.
const STORAGE_PREFIX = '/storage/v1/object/public/social-media/';

export function safeStorageUrl(url: string | null | undefined): string | null {
  if (!url) return null;
  try {
    const u = new URL(url);
    if (u.protocol !== 'https:') return null;
    if (!u.hostname.endsWith('.supabase.co')) return null;
    if (!u.pathname.startsWith(STORAGE_PREFIX)) return null;
    return u.toString();
  } catch {
    return null;
  }
}

/** Supabase serves Content-Disposition: attachment when ?download= is set. */
export function downloadUrl(url: string, fileName: string): string {
  const u = new URL(url);
  u.searchParams.set('download', fileName);
  return u.toString();
}

export function slugForFile(name: string): string {
  const s = name
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);
  return s || 'business';
}

export function kitPath(businessId: string): string {
  return `/featured/${businessId}`;
}

export function kitUrl(businessId: string, source: 'whatsapp' | 'email' | 'copy' = 'copy'): string {
  return `${SITE_URL}${kitPath(businessId)}?utm_source=${source}&utm_medium=share_kit&utm_campaign=spotlight_share`;
}

export function profileUrl(business: { id: string; username?: string | null }): string {
  return business.username ? `${SITE_URL}/${business.username}` : `${SITE_URL}/businesses/${business.id}`;
}

/** Story text the owner can paste over the video. Plain, no hype, one action. */
export function storyCaption(businessName: string): string {
  return `We're featured on @${NOWOPEN_INSTAGRAM_HANDLE}. Find ${businessName} on NowOpen Africa.`;
}

/** Feed or Reel caption for the owner's own post. */
export function postCaption(businessName: string, profile: string): string {
  return [
    `${businessName} is featured on NowOpen Africa.`,
    `See our profile, opening hours and how to reach us: ${profile.replace(/^https?:\/\/(www\.)?/, '')}`,
    '',
    `Thank you @${NOWOPEN_INSTAGRAM_HANDLE}.`,
    '',
    '#NowOpenAfrica #AfricaIsNowOpen',
  ].join('\n');
}

/** The owner message. Drafted here, sent only by a person. */
export function ownerMessage(businessName: string, link: string): string {
  return [
    `Hello ${businessName},`,
    '',
    'NowOpen Africa featured your business in our Spotlight. Your Spotlight video is ready for you to post:',
    link,
    '',
    `Post it to your Instagram Story or feed and tag @${NOWOPEN_INSTAGRAM_HANDLE}, and we will share it again from our page.`,
    '',
    'NowOpen Africa',
  ].join('\n');
}

export function ownerEmailSubject(businessName: string): string {
  return `${businessName}: your NowOpen Africa Spotlight is ready to share`;
}

export interface OutreachContact {
  id: string;
  name: string;
  phone?: string | null;
  whatsapp?: string | null;
  email?: string | null;
  location?: string | null;
}

/**
 * wa.me draft for the owner, or null when the number can't be given a country
 * code with confidence (whatsappNumber never guesses one).
 */
export function ownerWhatsappHref(b: OutreachContact): string | null {
  const number = (b.whatsapp || b.phone || '').trim();
  if (!number) return null;
  return whatsappHref(number, b.location ?? undefined, ownerMessage(b.name, kitUrl(b.id, 'whatsapp')));
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function ownerMailtoHref(b: OutreachContact): string | null {
  const email = (b.email || '').trim();
  if (!EMAIL_RE.test(email)) return null;
  const subject = encodeURIComponent(ownerEmailSubject(b.name));
  const body = encodeURIComponent(ownerMessage(b.name, kitUrl(b.id, 'email')));
  return `mailto:${email}?subject=${subject}&body=${body}`;
}

/** Instagram DM draft: the handle's profile, with the message to paste. */
export function ownerInstagramUrl(handle: string | null): string | null {
  const h = cleanHandle(handle);
  return h ? `https://www.instagram.com/${h}/` : null;
}
