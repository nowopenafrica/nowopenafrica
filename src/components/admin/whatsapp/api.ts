/**
 * Data layer for the WhatsApp Command Centre. Reads go straight to the
 * admin-only tables under RLS; anything that touches Meta goes through the
 * `whatsapp-inbox` edge function, so no WhatsApp token is ever in the browser.
 */
import { supabase } from '../../../lib/supabase';

export type ThreadStatus = 'open' | 'pending' | 'resolved';
export type Priority = 'low' | 'normal' | 'high' | 'urgent';
export type Consent = 'unknown' | 'opted_in' | 'opted_out';

export interface Thread {
  phone: string;
  display_name: string | null;
  business_id: string | null;
  status: ThreadStatus;
  priority: Priority;
  assigned_to: string | null;
  tags: string[];
  unread_count: number;
  last_inbound_at: string | null;
  last_outbound_at: string | null;
  last_message_preview: string | null;
  marketing_consent: Consent;
  consent_at: string | null;
  consent_source: string | null;
  businesses?: { name: string | null; username: string | null } | null;
}

export interface InboundRow {
  id: string; body: string | null; message_type: string | null; media_id: string | null;
  media_mime: string | null; received_at: string; reference: string | null;
}
export interface OutboundRow {
  id: string; body: string | null; status: 'sending' | 'sent' | 'failed' | 'refused' | 'opened_on_phone'; error: string | null;
  delivery_status: 'accepted' | 'delivered' | 'read' | 'failed' | null; failure_detail: string | null;
  failure_advice: string | null; ai_drafted: boolean; created_at: string; sent_by: string | null;
}
export interface Note { id: string; body: string; author: string | null; created_at: string }

export type Message =
  | ({ dir: 'in'; at: string } & InboundRow)
  | ({ dir: 'out'; at: string } & OutboundRow);

export interface PublishItem {
  id: string; surface: 'channel' | 'status'; title: string; caption: string | null; media_url: string | null;
  link_url: string | null; scheduled_for: string | null; status: 'draft' | 'ready' | 'published' | 'skipped';
  published_at: string | null; published_url: string | null; notes: string | null; created_at: string;
}
export interface KnowledgeFact { id: string; topic: string; answer: string; active: boolean; updated_at: string }
export interface Settings { channel_name: string | null; channel_url: string | null; ai_mode: 'off' | 'copilot' }
export interface Suggestion { reply: string; intent: string; needsHuman: boolean; reason: string }
export interface Template {
  name: string; status: string; category: string; language: string; quality_score?: { score?: string };
  components?: Array<{ type: string; text?: string; format?: string }>;
}

/** The schema this screen needs. Named so a missing migration says so plainly. */
export const MIGRATION = '20261122010000_whatsapp_command_centre';

export function isMissingSchema(error: { code?: string; message?: string } | null | undefined): boolean {
  if (!error) return false;
  return error.code === '42P01' || error.code === 'PGRST205' || error.code === '42703' || error.code === 'PGRST204'
    || error.code === 'PGRST202' || error.code === '42883'
    || /does not exist|could not find the (table|function)/i.test(error.message ?? '');
}

export function describeError(error: { code?: string; message?: string } | null | undefined): string {
  if (isMissingSchema(error)) return 'The database is missing part of the Command Centre (a migration has not been applied yet).';
  /*
   * Every table and function here is admin-only. "permission denied" reaches
   * the browser when the request carries no signed-in admin session (signed
   * out, session expired, or a local preview), not when something is broken.
   */
  if (error?.code === '42501' || /permission denied/i.test(error?.message ?? '')) {
    return 'Not signed in as an admin, or the session has expired. Sign in again and reload.';
  }
  return error?.message ?? 'Unknown error.';
}

export async function listThreads() {
  return supabase
    .from('whatsapp_threads')
    .select('*, businesses(name, username)')
    .order('last_inbound_at', { ascending: false, nullsFirst: false })
    .limit(500);
}

export async function loadConversation(phone: string): Promise<{ messages: Message[]; notes: Note[]; error: string | null }> {
  const [inb, outb, notes] = await Promise.all([
    supabase.from('whatsapp_inbound')
      .select('id, body, message_type, media_id, media_mime, received_at, reference')
      .eq('from_phone', phone).order('received_at', { ascending: true }).limit(500),
    supabase.from('whatsapp_outbound')
      .select('id, body, status, error, delivery_status, failure_detail, failure_advice, ai_drafted, created_at, sent_by')
      .eq('phone', phone).order('created_at', { ascending: true }).limit(500),
    supabase.from('whatsapp_thread_notes')
      .select('id, body, author, created_at').eq('phone', phone).order('created_at', { ascending: true }),
  ]);
  const err = inb.error ?? outb.error ?? notes.error;
  if (err) return { messages: [], notes: [], error: describeError(err) };
  const messages: Message[] = [
    ...((inb.data ?? []) as InboundRow[]).map((m) => ({ ...m, dir: 'in' as const, at: m.received_at })),
    ...((outb.data ?? []) as OutboundRow[]).map((m) => ({ ...m, dir: 'out' as const, at: m.created_at })),
  ].sort((a, b) => a.at.localeCompare(b.at));
  return { messages, notes: (notes.data ?? []) as Note[], error: null };
}

export async function updateThread(phone: string, patch: Partial<Pick<Thread,
  'status' | 'priority' | 'assigned_to' | 'tags' | 'unread_count' | 'marketing_consent' | 'consent_at' | 'consent_source'>>) {
  return supabase.from('whatsapp_threads').update(patch).eq('phone', phone);
}

export async function addNote(phone: string, body: string, author: string) {
  return supabase.from('whatsapp_thread_notes').insert({ phone, body, author });
}

/** supabase.functions.invoke hides the JSON body of a non-2xx; read it back. */
async function invoke<T>(body: Record<string, unknown>): Promise<{ data: T | null; error: string | null }> {
  const { data, error } = await supabase.functions.invoke('whatsapp-inbox', { body });
  if (error) {
    let detail = error.message;
    const ctx = (error as { context?: Response }).context;
    if (ctx && typeof ctx.json === 'function') {
      try {
        const j = await ctx.json() as { error?: string };
        if (j?.error) detail = j.error;
      } catch { /* keep the generic message */ }
    }
    return { data: null, error: detail };
  }
  const d = data as { ok?: boolean; error?: string } | null;
  if (d && d.ok === false) return { data: null, error: d.error ?? 'Request failed.' };
  return { data: data as T, error: null };
}

export function newSendKey(): string {
  return `ui-${crypto.randomUUID()}`;
}

export const sendReply = (phone: string, body: string, idempotencyKey: string, aiDrafted: boolean) =>
  invoke<{ ok: true; id: string; messageId: string | null }>({ action: 'send', phone, body, idempotencyKey, aiDrafted });

export const suggestReply = (phone: string) =>
  invoke<{ ok: true; suggestion: Suggestion; factsUsed: number }>({ action: 'suggest', phone });

export const fetchTemplates = () => invoke<{ ok: true; templates: Template[] }>({ action: 'templates' });

/** Returns an object URL for an inbound media file. Caller revokes it. */
export async function fetchMedia(mediaId: string): Promise<{ url: string | null; error: string | null }> {
  const { data: s, error: se } = await supabase.auth.getSession();
  const token = se ? null : s.session?.access_token;
  if (!token) return { url: null, error: 'Sign in again.' };
  const base = import.meta.env.VITE_SUPABASE_URL as string;
  const res = await fetch(`${base}/functions/v1/whatsapp-inbox`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      apikey: import.meta.env.VITE_SUPABASE_ANON_KEY as string,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ action: 'media', mediaId }),
  });
  if (!res.ok) {
    const j = await res.json().catch(() => null) as { error?: string } | null;
    return { url: null, error: j?.error ?? `Failed (${res.status}).` };
  }
  return { url: URL.createObjectURL(await res.blob()), error: null };
}

export interface SendResultRow {
  channel: string; delivery_status: string | null; failure_code: number | null;
  failure_detail: string | null; failure_advice: string | null; created_at: string;
}

/**
 * The newest business-initiated WhatsApp send that has a delivery result.
 * `onboarding_manual_sends` is not readable directly (grants revoked); the
 * admin RPC is the only door, as in the Onboarding panel.
 */
export async function latestTemplateSendResult(): Promise<{ row: SendResultRow | null; error: string | null }> {
  const { data, error } = await supabase.rpc('onboarding_manual_sends_list', { p_limit: 200, p_offset: 0 });
  if (error) return { row: null, error: describeError(error) };
  const row = ((data ?? []) as SendResultRow[])
    .filter((r) => r.channel === 'whatsapp' && r.delivery_status)
    .sort((a, b) => b.created_at.localeCompare(a.created_at))[0] ?? null;
  return { row, error: null };
}

export const SERVICE_WINDOW_MS = 24 * 60 * 60 * 1000;
export function windowOpen(lastInboundAt: string | null, now = Date.now()): boolean {
  if (!lastInboundAt) return false;
  const t = Date.parse(lastInboundAt);
  return !Number.isNaN(t) && now < t + SERVICE_WINDOW_MS;
}

export function fmtPhone(digits: string): string {
  return `+${digits}`;
}

export function fmtWhen(iso: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  const sameDay = d.toDateString() === new Date().toDateString();
  return sameDay
    ? d.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })
    : d.toLocaleString(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
}

// ── new chats, imports, broadcasts ───────────────────────────────────────

export type { ParamSpec, TemplateInfo, ImportContact } from '../../../../supabase/functions/_shared/whatsappBulk';
import type { ParamSpec, ImportContact } from '../../../../supabase/functions/_shared/whatsappBulk';

export const startChat = (input: { phone: string; name: string; template: string; language: string; params: ParamSpec[]; idempotencyKey: string }) =>
  invoke<{ ok: true; id: string }>({ action: 'start_chat', ...input });

export const importContacts = (input: {
  rows: Array<ImportContact & { businessId?: string | null }>; consent: 'unknown' | 'opted_in'; consentSource: string; tag: string; fileName: string | null;
}) => invoke<{ ok: true; importId: string; created: number; updated: number; rejected: number; tag: string | null }>({ action: 'import', ...input });

export interface Broadcast {
  id: string; name: string; mode: 'api' | 'phone'; status: 'draft' | 'sending' | 'paused' | 'done' | 'cancelled';
  template_name: string | null; template_language: string | null; template_category: string | null;
  params: ParamSpec[] | null; message: string | null; audience: { tags?: string[]; onlyOptedIn?: boolean };
  total: number; sent: number; failed: number; excluded: Record<string, number>; created_at: string; confirmed_at: string | null;
}
export interface Recipient {
  id: string; phone: string; display_name: string | null; status: 'queued' | 'sending' | 'sent' | 'failed' | 'skipped';
  error: string | null; sent_at: string | null;
}
export type Counts = Record<'queued' | 'sending' | 'sent' | 'failed' | 'skipped', number>;

export const createBroadcast = (input: {
  name: string; mode: 'api' | 'phone'; template?: string; language?: string; params?: ParamSpec[]; message?: string;
  audience: { tags: string[]; onlyOptedIn: boolean };
}) => invoke<{ ok: true; id: string; total: number; excluded: Record<string, number> }>({ action: 'broadcast_create', ...input });

export const startBroadcast = (id: string, confirmTotal: number) => invoke<{ ok: true }>({ action: 'broadcast_start', id, confirmTotal });
export const processBroadcast = (id: string) =>
  invoke<{ ok: true; status: Broadcast['status']; counts: Counts; stoppedBy?: { failure_code: number; failure_detail: string | null; failure_advice: string | null } }>({ action: 'broadcast_process', id });
export const markRecipient = (id: string, recipientId: string, status: 'sent' | 'skipped' | 'queued') =>
  invoke<{ ok: true; status: Broadcast['status']; counts: Counts }>({ action: 'broadcast_mark', id, recipientId, status });
export const setBroadcastState = (id: string, to: 'paused' | 'sending' | 'cancelled') =>
  invoke<{ ok: true; status: Broadcast['status'] }>({ action: 'broadcast_state', id, to });

/**
 * A wa.me link opens the WhatsApp app on THIS device with the message typed.
 * It sends from whichever WhatsApp account that device uses, not from the
 * official Cloud API number, and nothing is sent until the person taps send.
 */
export function waMeLink(phone: string, text: string): string {
  return `https://wa.me/${phone}?text=${encodeURIComponent(text)}`;
}

export function personalise(message: string, name: string | null): string {
  return message.replace(/\{name\}/gi, name?.trim() || 'there');
}

export const EXCLUDED_LABEL: Record<string, string> = {
  opted_out: 'opted out',
  no_marketing_consent: 'no marketing opt-in',
  category_not_allowed: 'template category not allowed',
};

// ── business contact finder ──────────────────────────────────────────────

export interface ContactFinding {
  kind: 'phone' | 'whatsapp' | 'email'; value: string; waId: string | null;
  source: 'listing' | 'instagram' | 'website'; sourceUrl: string | null; foundAt?: string;
}
export interface BusinessHit {
  id: string; name: string; username: string | null; category: string | null; location: string | null;
  is_listable: boolean; claim_status: string | null;
  phone: string | null; whatsapp: string | null; email: string | null; website: string | null; instagram: string | null;
  findings: ContactFinding[]; last_checked_at: string | null; last_outcome: string | null; thread_phone: string | null;
}

export async function searchBusinesses(q: string): Promise<{ rows: BusinessHit[]; error: string | null }> {
  const { data, error } = await supabase.rpc('whatsapp_business_search', { p_q: q, p_limit: 20 });
  if (error) return { rows: [], error: describeError(error) };
  return { rows: (data ?? []) as BusinessHit[], error: null };
}

export const enrichBusiness = (businessId: string) =>
  invoke<{ ok: true; findings: ContactFinding[]; added: number; outcome: string; problems: string[] }>({ action: 'enrich', businessId });

export const SOURCE_LABEL: Record<ContactFinding['source'], string> = {
  listing: 'NowOpen listing', instagram: 'Instagram', website: 'Website',
};

export const submitTemplate = (name: string) =>
  invoke<{ ok: true; name: string; id: string | null; status: string; category: string }>({ action: 'submit_template', name });

export const deleteThread = (phone: string) =>
  invoke<{ ok: true; deletedMessages: number; keptOptOut: boolean }>({ action: 'delete_thread', phone });

/**
 * Hand a message to WhatsApp on this device and record that it was handed
 * over. The window opens first, synchronously, so the browser does not block
 * it as a popup; the record follows.
 */
export async function sendFromPhone(phone: string, body: string, name?: string | null): Promise<{ error: string | null; warning?: string }> {
  window.open(waMeLink(phone, body), '_blank', 'noopener');
  const r = await invoke<{ ok: true; warning?: string }>({ action: 'log_phone_send', phone, body, name: name ?? null, idempotencyKey: newSendKey() });
  return { error: r.error, warning: r.data?.warning };
}
