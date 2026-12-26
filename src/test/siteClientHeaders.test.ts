import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { functionErrorMessage } from '../lib/functionError';

/*
 * The site's client used to add `x-application-name` to every call. Nothing
 * read it, and every edge function whose CORS list did not name it was blocked
 * by the browser before the request left ("Failed to send a request to the
 * Edge Function"). It broke "Draft my profile" and Promote's two sync buttons.
 */
describe('the site client', () => {
  it('adds no header of its own, so no edge function can be blocked for not listing it', () => {
    const client = readFileSync('src/lib/supabase.ts', 'utf8');
    expect(client).not.toMatch(/^\s*headers\s*:/m);
    expect(client).not.toMatch(/['"]x-[a-z0-9-]+['"]\s*:/i);
  });
});

describe('functionErrorMessage', () => {
  const refused = (body: string) => Object.assign(
    new Error('Edge Function returned a non-2xx status code'),
    { context: new Response(body, { status: 402 }) },
  );

  it("gives the function's own words", async () => {
    expect(await functionErrorMessage(refused('{"error":"This needs 1 credit."}'), 'x')).toBe('This needs 1 credit.');
  });

  it('falls back when the reply is not readable', async () => {
    expect(await functionErrorMessage(refused('<html>'), 'Could not draft that.')).toBe('Could not draft that.');
  });

  it('says it could not reach the service when the request never arrived', async () => {
    const e = Object.assign(new Error('Failed to send a request to the Edge Function'), { name: 'FunctionsFetchError', context: new TypeError('Failed to fetch') });
    expect(await functionErrorMessage(e, 'x')).toMatch(/could not reach/i);
  });

  it('keeps an ordinary error', async () => {
    expect(await functionErrorMessage(new Error('No draft came back'), 'x')).toBe('No draft came back');
  });
});
