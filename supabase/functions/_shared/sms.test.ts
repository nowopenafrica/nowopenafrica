import { describe, expect, it } from 'vitest';
import { readSmsResponse, smsConfig, smsRequest } from './sms';

const env = (m: Record<string, string>) => (k: string) => m[k];

describe('smsConfig', () => {
  it('names exactly what is missing', () => {
    expect(smsConfig(env({}))).toEqual({ error: 'No SMS provider is configured (SMS_PROVIDER).' });
    expect('error' in smsConfig(env({ SMS_PROVIDER: 'termii', SMS_API_KEY: 'k' }))).toBe(true);
    expect('error' in smsConfig(env({ SMS_PROVIDER: 'africastalking', SMS_API_KEY: 'k' }))).toBe(true);
    expect('error' in smsConfig(env({ SMS_PROVIDER: 'twilio', SMS_API_KEY: 'k' }))).toBe(true);
    expect(smsConfig(env({ SMS_PROVIDER: 'Termii', SMS_API_KEY: 'k', SMS_SENDER_ID: 'NowOpen' })))
      .toEqual({ provider: 'termii', apiKey: 'k', senderId: 'NowOpen', username: null });
  });
});

describe('smsRequest and readSmsResponse', () => {
  const termii = { provider: 'termii' as const, apiKey: 'k', senderId: 'NowOpen', username: null };
  const at = { provider: 'africastalking' as const, apiKey: 'k', senderId: null, username: 'nowopen' };

  it('builds a Termii request and reads its answer', () => {
    const r = smsRequest(termii, '2348030000000', 'hi');
    expect(r.url).toContain('termii.com');
    expect(JSON.parse(String(r.init.body))).toMatchObject({ to: '2348030000000', from: 'NowOpen', sms: 'hi' });
    expect(readSmsResponse(termii, true, { message_id: '123', message: 'Successfully Sent' })).toEqual({ ok: true, id: '123' });
    expect(readSmsResponse(termii, false, { message: 'Insufficient balance' })).toEqual({ ok: false, error: 'termii: Insufficient balance' });
  });

  it("builds an Africa's Talking request and reads its answer", () => {
    const r = smsRequest(at, '254700000000', 'hi');
    expect(r.url).toContain('africastalking.com');
    expect(String(r.init.body)).toContain('to=%2B254700000000');
    expect(readSmsResponse(at, true, { SMSMessageData: { Recipients: [{ statusCode: 101, status: 'Success', messageId: 'ATX' }] } }))
      .toEqual({ ok: true, id: 'ATX' });
    expect(readSmsResponse(at, true, { SMSMessageData: { Recipients: [{ statusCode: 403, status: 'InvalidPhoneNumber' }] } }))
      .toEqual({ ok: false, error: 'africastalking: InvalidPhoneNumber' });
  });
});
