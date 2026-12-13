/**
 * Business Activation: the messages and the rules every campaign shares.
 *
 * Pure, so the same code renders the admin preview, the test send and the
 * real send: what the founder approves is byte-for-byte what a business gets.
 * Imported by the activation-run and activation-admin edge functions and by
 * the admin screen (src/components/admin/growth).
 *
 * Copy rules (founder brief, 12 December 2026, and the house voice):
 *   - to an unclaimed business, say plainly that the profile was built from
 *     public information and that nobody from the business has confirmed it;
 *   - never present a listing as an endorsement or a partnership;
 *   - claiming is free and never depends on payment;
 *   - no promises of sales or growth, no invented numbers;
 *   - every message carries a way to stop.
 */

export const SITE = 'https://www.nowopenafrica.com';
export const INSTAGRAM = 'https://www.instagram.com/nowopenafrica';
/** The official NowOpen Africa WhatsApp number, international digits. */
export const OFFICIAL_WHATSAPP = '2347046764907';
/** The sentence the opt-in link pre-types. The database opts a person in when THEY send it. */
export const WHATSAPP_OPT_IN_TEXT = 'Hi NowOpen, please send me updates about my business on WhatsApp.';

export function whatsappOptInLink(): string {
  return `https://wa.me/${OFFICIAL_WHATSAPP}?text=${encodeURIComponent(WHATSAPP_OPT_IN_TEXT)}`;
}

// ── Who, how, what ─────────────────────────────────────────────────────────

export type ClaimState = 'unclaimed' | 'claimed' | 'all';
export type Channel = 'email' | 'inapp' | 'whatsapp' | 'sms' | 'social';

export const CHANNELS: Channel[] = ['email', 'inapp', 'whatsapp', 'sms', 'social'];

export const CHANNEL_LABELS: Record<Channel, string> = {
  email: 'Email',
  inapp: 'In-app (owner dashboard)',
  whatsapp: 'WhatsApp',
  sms: 'SMS',
  social: 'Instagram / Facebook / LinkedIn (sent by a person)',
};

export const CLAIM_TEMPLATES = ['introduction', 'reminder', 'benefits', 'explore', 'final'] as const;
export const OWNER_TEMPLATES = ['owner_welcome', 'owner_profile', 'owner_update', 'owner_grow'] as const;
export type ClaimTemplate = typeof CLAIM_TEMPLATES[number];
export type OwnerTemplate = typeof OWNER_TEMPLATES[number];
export type TemplateKey = ClaimTemplate | OwnerTemplate;

export const TEMPLATE_KEYS: TemplateKey[] = [...CLAIM_TEMPLATES, ...OWNER_TEMPLATES];

export const TEMPLATE_LABELS: Record<TemplateKey, string> = {
  introduction: 'Introduction',
  reminder: 'Friendly reminder',
  benefits: 'What a claimed profile gives you',
  explore: 'Explore NowOpen and spotlights',
  final: 'Last note',
  owner_welcome: 'Owner: welcome and first steps',
  owner_profile: 'Owner: finish your profile',
  owner_update: 'Owner: share an update',
  owner_grow: 'Owner: advertise, create, spotlight',
};

/**
 * In a campaign for every business, a claimed business gets the owner version
 * of each step: "Claim your business" never reaches an owner.
 */
export const OWNER_VERSION: Record<ClaimTemplate, OwnerTemplate> = {
  introduction: 'owner_welcome',
  reminder: 'owner_profile',
  benefits: 'owner_profile',
  explore: 'owner_grow',
  final: 'owner_update',
};

export function isOwnerTemplate(t: string): t is OwnerTemplate {
  return (OWNER_TEMPLATES as readonly string[]).includes(t);
}

/** Which messages a campaign may use: owner messages for claimed only; claim messages otherwise. */
export function templatesFor(state: ClaimState): TemplateKey[] {
  return state === 'claimed' ? [...OWNER_TEMPLATES] : [...CLAIM_TEMPLATES];
}

/** Channels a campaign may use. In-app needs an owner account. */
export function channelsFor(state: ClaimState): Channel[] {
  return state === 'unclaimed' ? CHANNELS.filter((c) => c !== 'inapp') : [...CHANNELS];
}

export interface Step { day: number; template: TemplateKey; channels?: Channel[] }

export const DEFAULT_STEPS: Step[] = [
  { day: 0, template: 'introduction', channels: ['email', 'whatsapp'] },
  { day: 3, template: 'reminder', channels: ['email'] },
  { day: 7, template: 'benefits', channels: ['email', 'whatsapp'] },
  { day: 14, template: 'explore', channels: ['email'] },
  { day: 30, template: 'final', channels: ['email'] },
];

export const DEFAULT_OWNER_STEPS: Step[] = [
  { day: 0, template: 'owner_welcome', channels: ['email', 'inapp', 'whatsapp'] },
  { day: 3, template: 'owner_profile', channels: ['inapp', 'email'] },
  { day: 10, template: 'owner_update', channels: ['inapp', 'whatsapp'] },
  { day: 21, template: 'owner_grow', channels: ['email', 'inapp'] },
];

/** "Send to all eligible on WhatsApp": one message, every business WhatsApp lets us reach. */
export const WHATSAPP_ALL_STEPS: Step[] = [
  { day: 0, template: 'introduction', channels: ['whatsapp'] },
];

export function defaultStepsFor(state: ClaimState): Step[] {
  return state === 'claimed' ? DEFAULT_OWNER_STEPS : DEFAULT_STEPS;
}

/** A sequence the database will accept: 1-8 steps, day 0 first, days rising, messages and channels that fit the audience. */
export function validateSteps(steps: unknown, state: ClaimState = 'unclaimed'):
  { ok: true; steps: Step[] } | { ok: false; reason: string } {
  if (!Array.isArray(steps) || steps.length < 1 || steps.length > 8) {
    return { ok: false, reason: 'A campaign needs between 1 and 8 steps.' };
  }
  const allowedT = templatesFor(state);
  const allowedC = channelsFor(state);
  const out: Step[] = [];
  for (const [i, s] of steps.entries()) {
    const day = Number((s as Step)?.day);
    const template = (s as Step)?.template;
    const channels = (s as Step)?.channels ?? ['email'];
    if (!Number.isInteger(day) || day < 0 || day > 120) return { ok: false, reason: `Step ${i + 1}: the day must be a whole number from 0 to 120.` };
    if (!TEMPLATE_KEYS.includes(template)) return { ok: false, reason: `Step ${i + 1}: choose a message.` };
    if (!allowedT.includes(template)) {
      return { ok: false, reason: state === 'claimed'
        ? `Step ${i + 1}: a campaign for claimed businesses uses owner messages.`
        : `Step ${i + 1}: owner messages are only for campaigns that reach claimed businesses.` };
    }
    if (!Array.isArray(channels) || channels.length === 0) return { ok: false, reason: `Step ${i + 1}: choose at least one channel.` };
    for (const c of channels) {
      if (!allowedC.includes(c)) {
        return { ok: false, reason: c === 'inapp'
          ? `Step ${i + 1}: in-app messages need an owner account, so only claimed businesses can get them.`
          : `Step ${i + 1}: unknown channel.` };
      }
    }
    if (i === 0 && day !== 0) return { ok: false, reason: 'The first step must be day 0.' };
    if (i > 0 && day <= out[i - 1].day) return { ok: false, reason: `Step ${i + 1} must come after step ${i}.` };
    out.push({ day, template, channels: [...new Set(channels)] });
  }
  return { ok: true, steps: out };
}

// ── Rendering ──────────────────────────────────────────────────────────────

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
  /** The business is claimed: claim messages become their owner version. */
  claimed?: boolean;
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

/** The template actually used for this business. */
export function effectiveTemplate(t: TemplateKey, claimed: boolean | undefined): TemplateKey {
  return claimed && !isOwnerTemplate(t) ? OWNER_VERSION[t as ClaimTemplate] : t;
}

interface Block { p?: string; list?: string[] }
type Primary = 'claim' | 'profile' | 'dashboard';
interface Copy { subject: string; blocks: Block[]; primary: Primary; showFollow?: boolean; short: string; title: string }

function copyFor(t: TemplateKey, name: string, city: string | null, cat: string | null): Copy {
  const where = city ? ` in ${city}` : '';
  const what = cat ? `${cat} business` : 'business';
  switch (t) {
    case 'introduction':
      return {
        subject: `${name} is on NowOpen Africa`,
        title: `${name} is on NowOpen Africa`,
        short: `${name} has a free profile on NowOpen Africa, built from information your business has published. Claim it to check your details, add photos and get enquiries.`,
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
        title: `${name}'s profile is ready to claim`,
        short: `A reminder that ${name} has a profile on NowOpen Africa. Claiming it is free and takes a couple of minutes.`,
        primary: 'claim',
        blocks: [
          { p: `A few days ago we let you know that ${name} has a profile on NowOpen Africa. It is still waiting for you.` },
          { p: 'Claiming takes a couple of minutes and costs nothing. Once it is yours, you control what customers see.' },
        ],
      };
    case 'benefits':
      return {
        subject: `What you can do with ${name}'s NowOpen profile`,
        title: `What a claimed profile gives ${name}`,
        short: `Claim ${name} on NowOpen Africa to keep your phone, hours and address right, show your work and receive enquiries. Free to claim and manage.`,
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
        title: `More ways NowOpen can help ${name}`,
        short: `NowOpen Africa can also help ${name} find real advertising spaces and get designs and videos made. Have a look.`,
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
        title: `A last note about ${name}`,
        short: `This is our last message about claiming ${name} on NowOpen Africa. Your profile stays, and you can claim it whenever you are ready.`,
        primary: 'claim',
        blocks: [
          { p: `This is the last email we will send about claiming ${name} on NowOpen Africa.` },
          { p: 'Your profile stays on NowOpen, and you can claim it whenever you are ready from the profile page. If anything on it is wrong, reply and we will fix it.' },
        ],
      };
    case 'owner_welcome':
      return {
        subject: `Welcome to NowOpen, ${name}`,
        title: `Welcome to NowOpen, ${name}`,
        short: `Welcome to NowOpen Africa. ${name}'s profile is yours to manage: add photos of your work, your opening hours and a short description so customers can choose you.`,
        primary: 'dashboard',
        showFollow: true,
        blocks: [
          { p: `${name}'s profile on NowOpen Africa is now yours to manage.` },
          { p: 'Three things help customers choose a business:' },
          { list: [
            'photos of your work, products or premises',
            'your opening hours, phone and WhatsApp, kept up to date',
            'a short description of what you do and who you serve',
          ] },
          { p: 'Each takes a few minutes from your dashboard.' },
        ],
      };
    case 'owner_profile':
      return {
        subject: `Finish ${name}'s profile on NowOpen`,
        title: `Finish ${name}'s profile`,
        short: `Profiles with photos, hours and services are easier for customers to trust. Finish ${name}'s profile on NowOpen in a few minutes.`,
        primary: 'dashboard',
        blocks: [
          { p: `Profiles with photos, opening hours and a list of services are easier for customers to trust and to contact.` },
          { p: `Take a few minutes to check ${name}'s profile and fill in anything that is missing.` },
        ],
      };
    case 'owner_update':
      return {
        subject: `Share news from ${name}`,
        title: `Share news from ${name}`,
        short: `Post a short update for ${name} on NowOpen: a new product, an offer or an event. It appears on your profile.`,
        primary: 'dashboard',
        blocks: [
          { p: `You can post short updates for ${name} on NowOpen Africa: a new product, an offer, an event or news.` },
          { p: 'Updates appear on your profile, so people who find you see what is new.' },
        ],
      };
    case 'owner_grow':
      return {
        subject: `More ways NowOpen can help ${name}`,
        title: `More ways NowOpen can help ${name}`,
        short: `From your NowOpen dashboard you can find real advertising spaces and get designs and videos made for ${name}.`,
        primary: 'dashboard',
        blocks: [
          { p: `Beyond your profile, NowOpen Africa can help ${name} in two more ways:` },
          { list: [
            'Advertise: find billboards, screens and other real advertising spaces, with indicative prices',
            'Create: get designs, videos and branding made, or make them yourself with free templates',
          ] },
          { p: 'We also feature businesses in our Business Spotlight series, written together with the business and published only with its approval. If you would like to be considered, just reply.' },
        ],
      };
  }
}

interface Links { claimUrl: string; profileUrl: string; dashboardUrl: string; unsubscribeUrl: string; listUnsubscribe: string | null }

function linksFor(ctx: MessageContext): Links {
  const profileUrl = `${SITE}${ctx.profilePath}`;
  return {
    profileUrl,
    dashboardUrl: `${SITE}/dashboard`,
    // A preview or test has no token: its claim button opens the same place a real one would.
    claimUrl: ctx.token ? `${SITE}/claim?ref=${encodeURIComponent(ctx.token)}` : `${profileUrl}#draft=claim`,
    unsubscribeUrl: ctx.token ? `${SITE}/unsubscribe?t=${encodeURIComponent(ctx.token)}` : `${SITE}/unsubscribe`,
    listUnsubscribe: ctx.token && ctx.oneClickUnsubscribeUrl
      ? `${ctx.oneClickUnsubscribeUrl}?t=${encodeURIComponent(ctx.token)}` : null,
  };
}

function primaryLink(p: Primary, l: Links): { label: string; url: string } {
  if (p === 'claim') return { label: 'Claim your business', url: l.claimUrl };
  if (p === 'dashboard') return { label: 'Open your dashboard', url: l.dashboardUrl };
  return { label: 'View your profile', url: l.profileUrl };
}

export function renderEmail(template: TemplateKey, ctx: MessageContext): RenderedEmail {
  const t = effectiveTemplate(template, ctx.claimed);
  const name = cleanName(ctx.businessName);
  const copy = copyFor(t, name, cityOf(ctx.location), categoryPhrase(ctx.category));
  const l = linksFor(ctx);
  const owner = isOwnerTemplate(t);

  const primary = primaryLink(copy.primary, l);
  const secondary = copy.primary === 'claim'
    ? { label: 'View your profile', url: l.profileUrl }
    : owner ? { label: 'View your profile', url: l.profileUrl } : { label: 'Claim your business', url: l.claimUrl };

  const why = owner
    ? `You are receiving this because you manage ${name} on NowOpen Africa. We will stop at once if you ask.`
    : `You are receiving this because this address is published as a contact for ${name}. We will stop at once if you ask.`;
  const waLine = 'Prefer WhatsApp? Chat with NowOpen there';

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
  lines.push(`${waLine}: ${whatsappOptInLink()}`, '');
  lines.push('Africa is NowOpen.', 'The NowOpen Africa team', '');
  lines.push(why);
  lines.push(`Stop these emails: ${l.unsubscribeUrl}`);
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
${copy.showFollow ? `<p style="margin:0 0 10px">Follow us on Instagram: <a href="${INSTAGRAM}" style="color:#2563eb">@nowopenafrica</a></p>` : ''}
<p style="margin:0 0 18px"><a href="${e(whatsappOptInLink())}" style="color:#2563eb">${waLine}</a></p>
<p style="margin:0 0 4px;font-weight:700">Africa is NowOpen.</p>
<p style="margin:0 0 24px">The NowOpen Africa team</p>
<p style="margin:0;font-size:13px;color:#6b7280">${e(why)} <a href="${e(l.unsubscribeUrl)}" style="color:#6b7280">Stop these emails</a>.</p>
</div></body></html>`;

  return {
    subject: copy.subject, text, html, listUnsubscribe: l.listUnsubscribe,
    claimUrl: l.claimUrl, profileUrl: l.profileUrl, unsubscribeUrl: l.unsubscribeUrl,
  };
}

export interface ShortMessage {
  /** In-app notification title; also a heading for previews. */
  title: string;
  text: string;
  /** The one link the message carries. In-app links are site paths. */
  link: string;
}

/**
 * The same step for a short channel. SMS stays under two segments; WhatsApp,
 * social and in-app read as a person would write them.
 */
export function renderShort(template: TemplateKey, channel: Exclude<Channel, 'email'>, ctx: MessageContext): ShortMessage {
  const t = effectiveTemplate(template, ctx.claimed);
  const name = cleanName(ctx.businessName);
  const copy = copyFor(t, name, cityOf(ctx.location), categoryPhrase(ctx.category));
  const l = linksFor(ctx);
  const p = primaryLink(copy.primary, l);

  switch (channel) {
    case 'inapp':
      return { title: copy.title, text: copy.short, link: p.url.replace(SITE, '') || '/dashboard' };
    case 'sms': {
      const name40 = name.length > 40 ? `${name.slice(0, 39)}…` : name;
      const head = isOwnerTemplate(t)
        ? `NowOpen Africa: ${copy.title.replace(name, name40)}.`
        : `NowOpen Africa: ${name40} has a free profile on NowOpen.`;
      return { title: copy.title, text: `${head} ${p.label}: ${p.url} Stop: ${l.unsubscribeUrl}`, link: p.url };
    }
    case 'whatsapp':
      return {
        title: copy.title,
        text: `Hello from NowOpen Africa.\n\n${copy.short}\n\n${p.label}: ${p.url}\n\nReply STOP and we will not message you again.`,
        link: p.url,
      };
    case 'social':
      return {
        title: copy.title,
        text: `Hello from NowOpen Africa. ${copy.short}\n\n${p.label}: ${p.url}\n\nNot interested? Just say so and we will not message you again.`,
        link: p.url,
      };
  }
}

/** Body parameters for the approved WhatsApp template: {{1}} business name, {{2}} link. */
export function whatsappTemplateParams(template: TemplateKey, ctx: MessageContext): string[] {
  const t = effectiveTemplate(template, ctx.claimed);
  const copy = copyFor(t, cleanName(ctx.businessName), cityOf(ctx.location), categoryPhrase(ctx.category));
  return [cleanName(ctx.businessName), primaryLink(copy.primary, linksFor(ctx)).url];
}

// ── Phones ─────────────────────────────────────────────────────────────────

/** Country dialling code from a business location, for numbers written in local form. Unknown → null, never a guess. */
export function countryCodeFor(location: string | null | undefined): string | null {
  const loc = String(location ?? '');
  const table: [RegExp, string][] = [
    [/nigeria|lagos|abuja|ibadan|kano|port harcourt|enugu|ikeja|lekki|yaba|ikorodu|surulere|benin city|kaduna|owerri|uyo|calabar|abeokuta/i, '234'],
    [/kenya|nairobi|mombasa|kisumu|westlands/i, '254'],
    [/ghana|accra|kumasi|tema|takoradi/i, '233'],
    [/south africa|johannesburg|cape town|durban|pretoria|sandton/i, '27'],
    [/egypt|cairo|giza|alexandria/i, '20'],
    [/tanzania|dar es salaam|dodoma|arusha/i, '255'],
    [/uganda|kampala|entebbe/i, '256'],
    [/rwanda|kigali/i, '250'],
    [/ethiopia|addis/i, '251'],
    [/morocco|casablanca|rabat|marrakech/i, '212'],
  ];
  return table.find(([re]) => re.test(loc))?.[1] ?? null;
}

// ── Replies and reasons ────────────────────────────────────────────────────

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
  not_owner: 'The business is no longer claimed',
  opt_out: 'They opted out',
  invalid_contact: 'The email bounced',
  complaint: 'They marked it as spam',
  suppressed: 'On the opt-out list',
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
