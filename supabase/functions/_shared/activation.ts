/**
 * Business Activation: the email templates and the rules every campaign shares.
 *
 * Pure, so the same code renders the admin preview, the test send and the
 * real send: what the founder approves is byte-for-byte what a business gets.
 * Imported by the activation-run and activation-admin edge functions and by
 * the admin screen (src/components/admin/growth).
 *
 * Copy rules (founder brief, 12 December 2026, and the house voice):
 *   - say plainly that the profile was built from public information and that
 *     nobody from the business has confirmed it;
 *   - never present a listing as an endorsement or a partnership;
 *   - claiming is free and never depends on payment;
 *   - no promises of sales or growth, no invented numbers;
 *   - every message carries a one-click way to stop.
 */

export const SITE = 'https://www.nowopenafrica.com';
export const INSTAGRAM = 'https://www.instagram.com/nowopenafrica';

export type TemplateKey = 'introduction' | 'reminder' | 'benefits' | 'explore' | 'final';

export const TEMPLATE_KEYS: TemplateKey[] = ['introduction', 'reminder', 'benefits', 'explore', 'final'];

export const TEMPLATE_LABELS: Record<TemplateKey, string> = {
  introduction: 'Introduction',
  reminder: 'Friendly reminder',
  benefits: 'What a claimed profile gives you',
  explore: 'Explore NowOpen and spotlights',
  final: 'Last note',
};

export interface Step { day: number; template: TemplateKey }

export const DEFAULT_STEPS: Step[] = [
  { day: 0, template: 'introduction' },
  { day: 3, template: 'reminder' },
  { day: 7, template: 'benefits' },
  { day: 14, template: 'explore' },
  { day: 30, template: 'final' },
];

/** A sequence the database will accept: 1-8 steps, day 0 first, days rising, known templates. */
export function validateSteps(steps: unknown): { ok: true; steps: Step[] } | { ok: false; reason: string } {
  if (!Array.isArray(steps) || steps.length < 1 || steps.length > 8) {
    return { ok: false, reason: 'A campaign needs between 1 and 8 steps.' };
  }
  const out: Step[] = [];
  for (const [i, s] of steps.entries()) {
    const day = Number((s as Step)?.day);
    const template = (s as Step)?.template;
    if (!Number.isInteger(day) || day < 0 || day > 120) return { ok: false, reason: `Step ${i + 1}: the day must be a whole number from 0 to 120.` };
    if (!TEMPLATE_KEYS.includes(template)) return { ok: false, reason: `Step ${i + 1}: choose a message.` };
    if (i === 0 && day !== 0) return { ok: false, reason: 'The first step must be day 0.' };
    if (i > 0 && day <= out[i - 1].day) return { ok: false, reason: `Step ${i + 1} must come after step ${i}.` };
    out.push({ day, template });
  }
  return { ok: true, steps: out };
}

export interface MessageContext {
  businessName: string;
  category?: string | null;
  location?: string | null;
  /** Site path of the public profile, e.g. /business/adas-kitchen. */
  profilePath: string;
  /** The message token (claimreach_outreach.idempotency_key); null for a test or preview. */
  token: string | null;
  /** Where unsubscribe POSTs go (one-click, RFC 8058); null for a test or preview. */
  oneClickUnsubscribeUrl?: string | null;
}

export interface RenderedEmail {
  subject: string;
  text: string;
  html: string;
  /** For the List-Unsubscribe header; null when there is no real token. */
  listUnsubscribe: string | null;
  claimUrl: string;
  profileUrl: string;
  unsubscribeUrl: string;
}

export function escapeHtml(v: string): string {
  return v.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

/** Names come from the directory. Strip anything that could break a header or a line. */
export function cleanName(v: string | null | undefined): string {
  const s = String(v ?? '').replace(/[\u0000-\u001F\u007F]/g, ' ').replace(/\s+/g, ' ').trim();
  return s.slice(0, 120) || 'your business';
}

/** "Lagos, Nigeria" → "Lagos". The city reads better in a sentence. */
export function cityOf(location: string | null | undefined): string | null {
  const first = String(location ?? '').split(',')[0]?.replace(/\s+/g, ' ').trim();
  return first ? first.slice(0, 60) : null;
}

/** Category as it reads in a sentence: "Fashion & Apparel" → "fashion & apparel"; "Other" → null. */
export function categoryPhrase(category: string | null | undefined): string | null {
  const c = String(category ?? '').replace(/\s+/g, ' ').trim();
  if (!c || /^(other|others|general|misc)/i.test(c)) return null;
  return c.toLowerCase().slice(0, 60);
}

interface Block { p?: string; list?: string[] }
interface Copy { subject: string; blocks: Block[]; primary: 'claim' | 'profile'; showFollow?: boolean }

function copyFor(t: TemplateKey, name: string, city: string | null, cat: string | null): Copy {
  const where = city ? ` in ${city}` : '';
  const what = cat ? `${cat} business` : 'business';
  switch (t) {
    case 'introduction':
      return {
        subject: `${name} is on NowOpen Africa`,
        primary: 'claim',
        showFollow: true,
        blocks: [
          { p: `Your business deserves to be found. We have created a profile for ${name} on NowOpen Africa, so people looking for a ${what}${where} can discover you.` },
          { p: 'NowOpen Africa connects African businesses with customers, advertising opportunities and creative services. We built your profile from information your business has published, and nobody from your business has confirmed it yet.' },
          { p: 'You can claim it, free, to:' },
          { list: [
            'check your details and correct anything that is wrong',
            'add your services, products, photos and opening hours',
            'receive enquiries from customers',
            'decide how your brand is presented',
          ] },
          { p: 'No complicated setup. Your business is already here.' },
        ],
      };
    case 'reminder':
      return {
        subject: `Your NowOpen profile for ${name} is ready to claim`,
        primary: 'claim',
        blocks: [
          { p: `A few days ago we let you know that ${name} has a profile on NowOpen Africa. It is still waiting for you.` },
          { p: 'Claiming takes a couple of minutes and costs nothing. Once it is yours, you control what customers see.' },
        ],
      };
    case 'benefits':
      return {
        subject: `What you can do with ${name}'s NowOpen profile`,
        primary: 'claim',
        blocks: [
          { p: `When you claim ${name} on NowOpen Africa, the profile becomes yours to manage:` },
          { list: [
            'Your information: phone, WhatsApp, address and hours, kept up to date by you',
            'Your work: a portfolio of photos and videos, products and services',
            'Your news: short updates that customers see on your page',
            'Your customers: enquiries come straight to you',
          ] },
          { p: 'It stays free to claim and to manage. Paid tools are optional and only if you want them later.' },
        ],
      };
    case 'explore':
      return {
        subject: `More ways NowOpen can help ${name}`,
        primary: 'profile',
        blocks: [
          { p: `Beyond your profile, NowOpen Africa can help ${name} in two more ways:` },
          { list: [
            'Advertise: find billboards, screens and other real advertising spaces, with indicative prices',
            'Create: get designs, videos and branding made, or make them yourself with free templates',
          ] },
          { p: 'We also feature businesses in our Business Spotlight series, always written together with the business and published only with its approval. If you would like to be considered, just reply to this email.' },
        ],
      };
    case 'final':
      return {
        subject: `A last note about ${name} on NowOpen`,
        primary: 'claim',
        blocks: [
          { p: `This is the last email we will send about claiming ${name} on NowOpen Africa.` },
          { p: 'Your profile stays on NowOpen, and you can claim it whenever you are ready from the profile page. If anything on it is wrong, reply and we will fix it.' },
        ],
      };
  }
}

export function renderEmail(template: TemplateKey, ctx: MessageContext): RenderedEmail {
  const name = cleanName(ctx.businessName);
  const city = cityOf(ctx.location);
  const cat = categoryPhrase(ctx.category);
  const copy = copyFor(template, name, city, cat);

  const profileUrl = `${SITE}${ctx.profilePath}`;
  // A preview or test has no token: its claim button opens the same place a real one would.
  const claimUrl = ctx.token
    ? `${SITE}/claim?ref=${encodeURIComponent(ctx.token)}`
    : `${profileUrl}#draft=claim`;
  const unsubscribeUrl = ctx.token
    ? `${SITE}/unsubscribe?t=${encodeURIComponent(ctx.token)}`
    : `${SITE}/unsubscribe`;
  const listUnsubscribe = ctx.token && ctx.oneClickUnsubscribeUrl
    ? `${ctx.oneClickUnsubscribeUrl}?t=${encodeURIComponent(ctx.token)}`
    : null;

  const primary = copy.primary === 'claim'
    ? { label: 'Claim your business', url: claimUrl }
    : { label: 'View your profile', url: profileUrl };
  const secondary = copy.primary === 'claim'
    ? { label: 'View your profile', url: profileUrl }
    : { label: 'Claim your business', url: claimUrl };

  const why = 'You are receiving this because this address is published as a contact for '
    + `${name}. We will stop at once if you ask.`;

  // Plain text
  const lines: string[] = ['Hello,', ''];
  for (const b of copy.blocks) {
    if (b.p) lines.push(b.p, '');
    if (b.list) { for (const li of b.list) lines.push(`- ${li}`); lines.push(''); }
  }
  lines.push(`${primary.label}: ${primary.url}`);
  lines.push(`${secondary.label}: ${secondary.url}`);
  lines.push(`Discover NowOpen: ${SITE}`, '');
  if (copy.showFollow) lines.push(`Follow us on Instagram: @nowopenafrica (${INSTAGRAM})`, '');
  lines.push('Africa is NowOpen.', 'The NowOpen Africa team', '');
  lines.push(why);
  lines.push(`Stop these emails: ${unsubscribeUrl}`);
  const text = lines.join('\n');

  // HTML: brand ink #111827, one blue #2563eb, no images, readable without CSS.
  const e = escapeHtml;
  const body = copy.blocks.map((b) => {
    if (b.p) return `<p style="margin:0 0 14px">${e(b.p)}</p>`;
    if (b.list) return `<ul style="margin:0 0 14px;padding-left:20px">${b.list.map((li) => `<li style="margin:0 0 6px">${e(li)}</li>`).join('')}</ul>`;
    return '';
  }).join('');
  const html = `<!doctype html><html><body style="margin:0;background:#ffffff">
<div style="max-width:560px;margin:0 auto;padding:24px 20px;font-family:Helvetica,Arial,sans-serif;font-size:16px;line-height:1.55;color:#111827">
<p style="margin:0 0 18px;font-weight:700;color:#2563eb">NowOpen Africa</p>
<p style="margin:0 0 14px">Hello,</p>
${body}
<p style="margin:22px 0 10px"><a href="${e(primary.url)}" style="background:#2563eb;color:#ffffff;padding:12px 20px;border-radius:10px;text-decoration:none;display:inline-block;font-weight:700">${e(primary.label)}</a></p>
<p style="margin:0 0 18px"><a href="${e(secondary.url)}" style="color:#2563eb">${e(secondary.label)}</a> &middot; <a href="${SITE}" style="color:#2563eb">Discover NowOpen</a></p>
${copy.showFollow ? `<p style="margin:0 0 18px">Follow us on Instagram: <a href="${INSTAGRAM}" style="color:#2563eb">@nowopenafrica</a></p>` : ''}
<p style="margin:0 0 4px;font-weight:700">Africa is NowOpen.</p>
<p style="margin:0 0 24px">The NowOpen Africa team</p>
<p style="margin:0;font-size:13px;color:#6b7280">${e(why)} <a href="${e(unsubscribeUrl)}" style="color:#6b7280">Stop these emails</a>.</p>
</div></body></html>`;

  return { subject: copy.subject, text, html, listUnsubscribe, claimUrl, profileUrl, unsubscribeUrl };
}

/** The words a person writes when they want no more messages. Checked before anything else reads a reply. */
export function isStopRequest(text: string | null | undefined): boolean {
  const t = String(text ?? '').trim().toLowerCase();
  if (!t) return false;
  return /^(stop|unsubscribe|remove me|opt out|optout|no more)\b/.test(t)
    || /\b(unsubscribe|stop (emailing|messaging|contacting)|remove (me|us) from)\b/.test(t);
}

/** Readable names for the database's stop reasons. */
export const STOP_REASONS: Record<string, string> = {
  claimed: 'The business was claimed',
  claim_started: 'The business started a claim',
  opt_out: 'They opted out',
  invalid_contact: 'The email bounced',
  complaint: 'They marked it as spam',
  suppressed: 'The address is on the opt-out list',
  contact_lost: 'The email no longer has a recorded source',
  not_listed: 'The listing is no longer public',
  send_failed: 'Sending failed three times',
  campaign_finished: 'The campaign was finished',
  finished: 'All steps were sent',
  wrong_contact: 'Wrong contact',
  removal: 'They asked to be removed',
  legal_request: 'Legal request',
  admin_suppression: 'Suppressed by an admin',
};
