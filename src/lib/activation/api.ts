/**
 * Business Activation: the admin screen's reads and writes.
 *
 * Every number comes from the database functions in migration
 * 20261213020000 (staff-checked there). A failed read is returned as an
 * error, never as zeros: an empty dashboard that looks fine is the failure
 * this codebase keeps meeting.
 */
import { supabase } from '../supabase';
import type { Step, TemplateKey } from '../../../supabase/functions/_shared/activation';

export type ContactStatus = 'ready' | 'unverified' | 'missing' | 'suppressed' | 'claimed';
export type CampaignStatus = 'draft' | 'approved' | 'running' | 'paused' | 'finished';

export interface Summary {
  total: number; claimed: number; unclaimed: number; owner_run: number; owner_run_unclaimed: number;
  status: Record<ContactStatus, number>;
  owner_run_status: Record<Exclude<ContactStatus, 'claimed'>, number>;
  channels: { sourced_email: number; listing_email: number; phone: number; whatsapp: number; instagram: number; website: number };
  messages: Record<string, number>;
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
  last_message: { status: string; at: string; channel: string } | null;
  enrollment: { campaign: string; step: number; next_due_at: string } | null;
}

export interface BusinessFilters {
  status?: ContactStatus | ''; owner_run?: boolean; q?: string; location?: string; category?: string;
  channel?: 'email' | 'phone' | 'whatsapp' | 'instagram' | 'none' | '';
}

export interface Timeline {
  contact: BusinessRow | null;
  events: { at: string; kind: string; channel: string | null; detail: Record<string, unknown>; campaign: string | null }[];
  messages: { at: string; status: string; status_at: string; channel: string; step: number | null; template: string | null; error: string | null }[];
  claims: { at: string; status: string }[];
  suppressions: { at: string; reason: string; channel: string | null }[];
}

export interface Campaign {
  id: string; name: string; description: string | null; channel: 'email';
  audience: { owner_run_only?: boolean; categories?: string[]; locations?: string[] };
  steps: Step[]; daily_cap: number; status: CampaignStatus;
  approved_by: string | null; approved_at: string | null; created_at: string; updated_at: string;
}

export interface Audience {
  matches: number; ready: number; ready_free: number; unverified: number; missing: number; suppressed: number;
  enrolled: number; sample: { business_id: string; name: string; location: string | null; email: string }[];
}

export interface SenderStatus {
  emailProvider: boolean; automation: boolean; deliveryWebhook: boolean;
  flags: { activation_outreach: boolean; email_outreach_enabled: boolean };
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
  admin<{ business: { id: string; name: string }; subject: string; text: string; html: string }>({ action: 'preview', businessId, template });
export const sendTest = (businessId: string, template: TemplateKey) =>
  admin<{ to: string; note: string }>({ action: 'test_send', businessId, template });

/** What the screen says about a message status. "sent" is only ever "accepted". */
export const MESSAGE_STATUS_LABEL: Record<string, string> = {
  queued: 'Queued', sent: 'Accepted by mail service', delivered: 'Delivered', opened: 'Opened',
  clicked: 'Claim link opened', failed: 'Failed or bounced', opted_out: 'Opted out',
  replied: 'Replied', claim_started: 'Claim started', claimed: 'Claimed',
};

export const CONTACT_STATUS_LABEL: Record<ContactStatus, string> = {
  ready: 'Ready to contact', unverified: 'No sourced email', missing: 'No contact at all',
  suppressed: 'Opted out', claimed: 'Claimed',
};

export const EVENT_LABEL: Record<string, string> = {
  enrolled: 'Added to campaign', sent: 'Email accepted by mail service', send_failed: 'Send failed',
  delivered: 'Delivered', bounced: 'Bounced', complained: 'Marked as spam', opened: 'Opened',
  clicked: 'Link clicked', claim_link_opened: 'Opened the claim link', unsubscribed: 'Unsubscribed',
  stopped: 'Stopped', completed: 'All steps sent', claim_started: 'Claim filed', claimed: 'Claim approved',
  test_sent: 'Test sent to an admin', campaign_approved: 'Campaign approved', campaign_started: 'Campaign started',
  campaign_paused: 'Campaign paused', campaign_finished: 'Campaign finished',
};

/** Splits "Lagos, Abuja" into a clean list; empty pieces dropped. */
export function parseList(v: string): string[] {
  return v.split(',').map((s) => s.trim()).filter(Boolean).slice(0, 20);
}
