/**
 * SMS for Business Activation. Pure request builders and response readers, so
 * the provider decision is one environment variable:
 *
 *   SMS_PROVIDER   termii | africastalking
 *   SMS_API_KEY    the provider's key
 *   SMS_SENDER_ID  approved sender name (Termii requires one; optional for Africa's Talking)
 *   SMS_USERNAME   Africa's Talking account username
 *
 * Nothing here decides who may be texted: activation_reserve does, and an
 * opt-out on any channel stops SMS too.
 */

export type SmsProvider = 'termii' | 'africastalking';

export interface SmsConfig { provider: SmsProvider; apiKey: string; senderId: string | null; username: string | null }

export function smsConfig(env: (k: string) => string | undefined): SmsConfig | { error: string } {
  const provider = (env('SMS_PROVIDER') ?? '').trim().toLowerCase();
  const apiKey = (env('SMS_API_KEY') ?? '').trim();
  const senderId = (env('SMS_SENDER_ID') ?? '').trim() || null;
  const username = (env('SMS_USERNAME') ?? '').trim() || null;
  if (!provider) return { error: 'No SMS provider is configured (SMS_PROVIDER).' };
  if (provider !== 'termii' && provider !== 'africastalking') return { error: `Unknown SMS provider "${provider}".` };
  if (!apiKey) return { error: 'SMS_API_KEY is not set.' };
  if (provider === 'termii' && !senderId) return { error: 'Termii needs an approved sender ID (SMS_SENDER_ID).' };
  if (provider === 'africastalking' && !username) return { error: "Africa's Talking needs SMS_USERNAME." };
  return { provider, apiKey, senderId, username };
}

/** `to` is international digits without "+", e.g. 2348030000000. */
export function smsRequest(cfg: SmsConfig, to: string, text: string): { url: string; init: RequestInit } {
  if (cfg.provider === 'termii') {
    return {
      url: 'https://api.ng.termii.com/api/sms/send',
      init: {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          api_key: cfg.apiKey, to, from: cfg.senderId, sms: text, type: 'plain', channel: 'generic',
        }),
      },
    };
  }
  const form = new URLSearchParams({ username: cfg.username ?? '', to: `+${to}`, message: text });
  if (cfg.senderId) form.set('from', cfg.senderId);
  return {
    url: 'https://api.africastalking.com/version1/messaging',
    init: {
      method: 'POST',
      headers: { apiKey: cfg.apiKey, Accept: 'application/json', 'Content-Type': 'application/x-www-form-urlencoded' },
      body: form.toString(),
    },
  };
}

/** Accepted by the provider (never "delivered": that needs the provider's delivery report). */
export function readSmsResponse(cfg: SmsConfig, httpOk: boolean, body: unknown): { ok: true; id: string | null } | { ok: false; error: string } {
  const b = (body ?? {}) as Record<string, unknown>;
  if (cfg.provider === 'termii') {
    const id = typeof b.message_id === 'string' ? b.message_id : (typeof b.message_id === 'number' ? String(b.message_id) : null);
    if (httpOk && id) return { ok: true, id };
    return { ok: false, error: `termii: ${String(b.message ?? 'refused').slice(0, 300)}` };
  }
  const rec = ((b.SMSMessageData as { Recipients?: Array<Record<string, unknown>> } | undefined)?.Recipients ?? [])[0];
  const code = Number(rec?.statusCode);
  if (httpOk && rec && [100, 101, 102].includes(code)) {
    return { ok: true, id: typeof rec.messageId === 'string' ? rec.messageId : null };
  }
  const why = rec?.status ?? (b.SMSMessageData as { Message?: string } | undefined)?.Message ?? 'refused';
  return { ok: false, error: `africastalking: ${String(why).slice(0, 300)}` };
}
