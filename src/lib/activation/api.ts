/**
 * Business Activation: the admin screen's reads and writes.
 *
 * Every number comes from the database functions in migrations
 * 20261213020000 and 20261213030000 (staff-checked there). A failed read is returned as an
 * error, never as zeros: an empty dashboard that looks fine is the failure
 * this codebase keeps meeting.
 */
import { supabase } from '../supabase';
import type { Channel, ClaimState, Step, TemplateKey } from '../../../supabase/functions/_shared/activation';

export type ContactStatus = 'ready' | 'unverified' | 'missing' | 'suppressed' | 'claimed';
export type CampaignStatus = 'draft' | 'approved' | 'running' | 'paused' | 'finished';
export type WaStatus = 'opted_in' | 'window' | 'not_opted_in' | 'opted_out' | 'none';
export interface WaCounts { details: number; opted_in: number; window: number; not_opted_in: number; opted_out: number }

export interface Summary {
  total: number; claimed: number; unclaimed: number; owner_run: number; owner_run_unclaimed: number;
  status: Record<ContactStatus, number>;
  owner_run_status: Record<Exclude<ContactStatus, 'claimed'>, number>;
  channels: {
    sourced_email: number; listing_email: number; phone: number; whatsapp: number; instagram: number; website: number;
    sms_phone: number; social: number;
  };
  owners: { email: number; inapp: number };
  whatsapp: WaCounts;
  messages: Record<string, number>;
  messages_by_channel: Record<string, number>;
  tasks_open: number;
  businesses_contacted: number;
  enrollments: Record<string, number>;
  claims: Record<string, number>;
  claims_after_outreach: number;
  suppressions: number;
  flags: Record<string, boolean>;
}

export interface BusinessRow {
  business_id: string; name: string; username: string | null; category: string | null; location: string | null;
  owner_run: boolean; claim_status: string; contact_status: ContactStatus;
  email: string | null; email_origin: 'listing' | 'finding' | null; email_source_url: string | null;
  email_seen_at: string | null; email_verified: boolean; listing_email: string | null;
  has_phone: boolean; has_whatsapp: boolean; has_instagram: boolean; has_website: boolean; suppressed: boolean;
  owner_email: string | null; wa_status: WaStatus; has_sms: boolean; has_social: boolean; any_suppressed: boolean;
  last_message: { status: string; at: string; channel: string } | null;
  enrollment: { campaign: string; step: number; next_due_at: string } | null;
}

export interface BusinessFilters {
  status?: ContactStatus | ''; owner_run?: boolean; q?: string; location?: string; category?: string;
  channel?: 'email' | 'phone' | 'whatsapp' | 'instagram' | 'none' | 'whatsapp_eligible' | 'sms' | 'social' | '';
}

export interface Timeline {
  contact: BusinessRow | null;
  events: { at: string; kind: string; channel: string | null; detail: Record<string, unknown>; campaign: string | null }[];
  messages: { at: string; status: string; status_at: string; channel: string; step: number | null; template: string | null; error: string | null }[];
  claims: { at: string; status: string }[];
  suppressions: { at: string; reason: string; channel: string | null }[];
}

export interface Campaign {
  id: string; name: string; description: string | null; channel: string;
  audience: { owner_run_only?: boolean; categories?: string[]; locations?: string[]; claim_state?: ClaimState };
  steps: Step[]; daily_cap: number; status: CampaignStatus;
  approved_by: string | null; approved_at: string | null; created_at: string; updated_at: string;
}

export interface Audience {
  channels: Channel[]; matches: number; claimed: number;
  /** Not opted out and reachable on at least one of the campaign's channels. */
  reachable: number;
  /** Reachable and not already in another running campaign. */
  ready_free: number;
  unreachable: number; suppressed: number; enrolled: number;
  by_channel: Record<Channel, number>;
  whatsapp: WaCounts;
  sample: { business_id: string; name: string; location: string | null; claimed: boolean; channels: Channel[] }[];
}

export interface SenderStatus {
  emailProvider: boolean; automation: boolean; deliveryWebhook: boolean;
  whatsapp: { connected: boolean; template: string | null };
  sms: { provider: string | null; problem: string | null };
  flags: {
    activation_outreach: boolean; email_outreach_enabled: boolean;
    activation_channel_whatsapp: boolean; activation_channel_sms: boolean;
  };
}

/** A social message a person sends by hand (Instagram, Facebook and LinkedIn APIs cannot start a conversation). */
export interface SocialTask {
  id: string; token: string; template: string; step: number | null; created_at: string;
  business_id: string; business_name: string; username: string | null; category: string | null; location: string | null;
  social_links: unknown; claimed: boolean; campaign: string | null; path: string;
}

export interface ShortVersion { title: string; text: string; link: string }
export interface Preview {
  business: { id: string; name: string; claimed: boolean };
  subject: string; text: string; html: string;
  short: { inapp: ShortVersion | null; whatsapp: ShortVersion; sms: ShortVersion; social: ShortVersion };
}

type Result<T> = { data: T | null; error: string | null };

async function rpc<T>(fn: string, args?: Record<string, unknown>): Promise<Result<T>> {
  const { data, error } = await supabase.rpc(fn, args);
  return error ? { data: null, error: error.message } : { data: data as T, error: null };
}

export const loadSummary = () => rpc<Summary>('activation_summary');

export function loadBusinesses(filters: BusinessFilters, limit = 50, offset = 0) {
  const f: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(filters)) if (v !== '' && v !== undefined && v !== null) f[k] = v;
  return rpc<{ total: number; rows: BusinessRow[] }>('activation_business_list', { p_filters: f, p_limit: limit, p_offset: offset });
}

export const loadTimeline = (businessId: string) => rpc<Timeline>('activation_business_timeline', { p_business: businessId });
export const loadAudience = (campaignId: string) => rpc<Audience>('activation_campaign_audience', { p_campaign: campaignId });
export const campaignAction = (campaignId: string, action: 'approve' | 'start' | 'pause' | 'finish' | 'enroll') =>
  rpc<{ ok: boolean; enrolled: number }>('activation_campaign_action', { p_campaign: campaignId, p_action: action });

export async function loadCampaigns(): Promise<Result<Campaign[]>> {
  const { data, error } = await supabase.from('activation_campaigns')
    .select('id,name,description,channel,audience,steps,daily_cap,status,approved_by,approved_at,created_at,updated_at')
    .order('created_at', { ascending: false });
  return error ? { data: null, error: error.message } : { data: (data ?? []) as Campaign[], error: null };
}

export async function saveCampaign(c: Pick<Campaign, 'name' | 'description' | 'audience' | 'steps' | 'daily_cap'> & { id?: string }): Promise<Result<Campaign>> {
  const row = { name: c.name, description: c.description, audience: c.audience, steps: c.steps, daily_cap: c.daily_cap };
  const q = c.id
    ? supabase.from('activation_campaigns').update(row).eq('id', c.id).select().single()
    : supabase.from('activation_campaigns').insert(row).select().single();
  const { data, error } = await q;
  return error ? { data: null, error: error.message } : { data: data as Campaign, error: null };
}

/** supabase.functions.invoke hides the JSON body of a non-2xx; read the reason back. */
async function admin<T>(body: Record<string, unknown>): Promise<Result<T>> {
  const { data, error } = await supabase.functions.invoke('activation-admin', { body });
  if (error) {
    let detail = error.message;
    const ctx = (error as { context?: Response }).context;
    if (ctx && typeof ctx.json === 'function') {
      try {
        const j = await ctx.json() as { reason?: string };
        if (j?.reason) detail = j.reason;
      } catch { /* keep the generic message */ }
    }
    return { data: null, error: detail };
  }
  const d = data as { ok?: boolean; reason?: string } | null;
  if (d && d.ok === false) return { data: null, error: d.reason ?? 'Request failed.' };
  return { data: data as T, error: null };
}

export const loadSenderStatus = () => admin<SenderStatus>({ action: 'status' });
export const previewMessage = (businessId: string, template: TemplateKey) =>
  admin<Preview>({ action: 'preview', businessId, template });
export const sendTest = (businessId: string, template: TemplateKey, channel: 'email' | 'inapp' = 'email') =>
  admin<{ to: string; note: string }>({ action: 'test_send', businessId, template, channel });

export const loadTasks = (limit = 100) => rpc<SocialTask[]>('activation_tasks', { p_limit: limit });
export const taskDone = (outreachId: string, sent: boolean, note?: string) =>
  rpc<{ ok: boolean }>('activation_task_done', { p_outreach: outreachId, p_sent: sent, p_note: note ?? null });

/** Owner side: the business's own WhatsApp updates opt-in (owner-checked in the database). */
export interface WhatsAppOptIn { phone: string | null; consent: 'unknown' | 'opted_in' | 'opted_out'; suggested: string | null }
export const loadWhatsAppOptIn = (businessId: string) => rpc<WhatsAppOptIn>('activation_whatsapp_status', { p_business: businessId });
export const whatsAppOptIn = (businessId: string, phoneDigits: string) =>
  rpc<unknown>('activation_whatsapp_opt_in', { p_business: businessId, p_phone: phoneDigits });
export const whatsAppOptOut = (businessId: string) => rpc<unknown>('activation_whatsapp_opt_out', { p_business: businessId });

/** What the screen says about a message status. "sent" is only ever "accepted". */
export const MESSAGE_STATUS_LABEL: Record<string, string> = {
  queued: 'Queued', sent: 'Accepted by the provider', do_not_contact: 'Withdrawn', delivered: 'Delivered', opened: 'Opened',
  clicked: 'Claim link opened', failed: 'Failed or bounced', opted_out: 'Opted out',
  replied: 'Replied', claim_started: 'Claim started', claimed: 'Claimed',
};

export const CONTACT_STATUS_LABEL: Record<ContactStatus, string> = {
  ready: 'Ready to contact', unverified: 'No sourced email', missing: 'No contact at all',
  suppressed: 'Opted out', claimed: 'Claimed',
};

export const EVENT_LABEL: Record<string, string> = {
  enrolled: 'Added to campaign', sent: 'Accepted by the provider', send_failed: 'Send failed',
  delivered: 'Delivered', bounced: 'Bounced', complained: 'Marked as spam', opened: 'Opened',
  clicked: 'Link clicked', claim_link_opened: 'Opened the claim link', unsubscribed: 'Unsubscribed',
  stopped: 'Stopped', completed: 'All steps sent', claim_started: 'Claim filed', claimed: 'Claim approved',
  test_sent: 'Test sent to an admin', campaign_approved: 'Campaign approved', campaign_started: 'Campaign started',
  campaign_paused: 'Campaign paused', campaign_finished: 'Campaign finished',
  step_skipped: 'Step skipped (no channel switched on)', task_created: 'Message to send by hand',
  task_done: 'Sent by hand', task_skipped: 'Not sent by hand',
  whatsapp_opt_in: 'Opted in to WhatsApp', whatsapp_opt_out: 'Opted out of WhatsApp',
};

export const WA_STATUS_LABEL: Record<WaStatus, string> = {
  opted_in: 'Opted in', window: 'Wrote in last 24 h', not_opted_in: 'Not opted in',
  opted_out: 'Opted out', none: 'No WhatsApp',
};

/** Splits "Lagos, Abuja" into a clean list; empty pieces dropped. */
export function parseList(v: string): string[] {
  return v.split(',').map((s) => s.trim()).filter(Boolean).slice(0, 20);
}

const SOCIAL_BASE: Record<string, { label: string; base: string }> = {
  instagram: { label: 'Instagram', base: 'https://www.instagram.com/' },
  facebook: { label: 'Facebook', base: 'https://www.facebook.com/' },
  linkedin: { label: 'LinkedIn', base: 'https://www.linkedin.com/company/' },
  twitter: { label: 'X', base: 'https://x.com/' },
  x: { label: 'X', base: 'https://x.com/' },
  tiktok: { label: 'TikTok', base: 'https://www.tiktok.com/@' },
};

/**
 * Profile links a person can open to send a message by hand. businesses.social_links
 * holds either full URLs or bare handles ("@mamaput", "hilton_addis_ababa").
 * Only http(s) URLs and plain handles are kept: anything else would be a link to nowhere.
 */
export function socialProfileLinks(value: unknown): { network: string; label: string; url: string }[] {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return [];
  const out: { network: string; label: string; url: string }[] = [];
  for (const [key, raw] of Object.entries(value as Record<string, unknown>)) {
    if (typeof raw !== 'string') continue;
    const v = raw.trim();
    const net = SOCIAL_BASE[key.toLowerCase()];
    if (/^https?:\/\/\S+$/i.test(v)) {
      out.push({ network: key, label: net?.label ?? key, url: v });
    } else if (net && /^@?[A-Za-z0-9._-]{1,100}$/.test(v)) {
      out.push({ network: key, label: net.label, url: net.base + v.replace(/^@/, '') });
    }
  }
  return out;
}
