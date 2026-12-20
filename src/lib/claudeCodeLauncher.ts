// Claude Code launcher (2026-12-20): turns a few fields into a well-formed
// brief and the links that open it in Claude's own apps.
//
// Nothing here talks to Anthropic. Each link opens Claude Code with the brief
// filled in but NOT sent; the founder presses Enter in Claude, signed in with
// their own Claude plan. That is the only sanctioned way to use a Claude
// subscription from here: the subscription is not an API licence, and NowOpen
// never holds a Claude login.
//
// Link formats are from the Claude Code docs (fetched 2026-12-20):
//   web     https://claude.ai/code?prompt=…&repositories=owner/repo
//   phone   https://claude.ai/code/new?q=…&repo=owner/repo&branch=…&mode=plan|code
//   desktop claude-cli://open?q=…&cwd=… (or &repo=), q at most 5,000 characters

export const REPO = 'nowopenafrica/nowopenafrica';
/** claude-cli:// refuses a longer q. */
export const CLI_PROMPT_MAX = 5000;
/** Past this, a link may be cut by a browser or proxy; copy the brief instead. */
export const URL_PROMPT_SOFT_MAX = 6000;

export type BriefKind = 'fix' | 'feature' | 'investigate' | 'review' | 'copy' | 'data';

export const KINDS: Array<{ id: BriefKind; label: string; hint: string; goalLabel: string }> = [
  { id: 'fix', label: 'Fix something broken', hint: 'A bug, an error, a page that misbehaves.', goalLabel: 'What is wrong, and what should happen instead?' },
  { id: 'feature', label: 'Build or improve a feature', hint: 'New capability or a better version of one.', goalLabel: 'What should it do, and for whom?' },
  { id: 'investigate', label: 'Investigate a question', hint: 'Find out why, how or whether. No code changes.', goalLabel: 'What do you want to know?' },
  { id: 'review', label: 'Review or audit', hint: 'Security, performance, quality, honesty of the UI.', goalLabel: 'What should be reviewed, and what worries you?' },
  { id: 'copy', label: 'Change wording', hint: 'Text on a page, an email, a notification.', goalLabel: 'Which words, and what should they say?' },
  { id: 'data', label: 'Question about live data', hint: 'Read-only answers from the database.', goalLabel: 'What do you want to know from the data?' },
];

export const AREAS = [
  'Discover', 'Business profiles & claims', 'Create / Studio', 'Promote & adverts', 'NowOpen Pay',
  'AI gateway', 'Admin dashboard', 'Messaging (WhatsApp, email)', 'Database', 'Edge functions', 'Mobile app',
] as const;

export interface BriefInput {
  kind: BriefKind;
  title: string;
  goal: string;
  where?: string;
  doneMeans?: string;
  areas?: string[];
  /** Investigate and propose first; edit only after a go-ahead. */
  planFirst: boolean;
  /** Allowed to deploy to production at the end (otherwise: never). */
  mayDeploy: boolean;
}

/** The house rules every session gets. Short: AGENTS.md in the repo holds the rest. */
export const STANDING_RULES = [
  'Read AGENTS.md and docs/HANDOVER.md before changing anything.',
  'Never run `supabase db push`. Write a migration, apply it on its own with `supabase db query --linked -f`, and record it in supabase_migrations.schema_migrations. Check the ledger for a free version number first.',
  'Never invent prices, availability, addresses, audience figures or contact details, and never show sample data as if it were real.',
  'Destructure `error` from every Supabase call and handle it. Dates use the local day (src/lib/dates.ts), never UTC.',
  'Never commit secrets (.env, keys, tokens).',
  'Run `npm run verify` and `npm run build` before you say it is done, and tell me plainly what failed.',
];

const DEPLOY_RULE_NO = 'Do not deploy anything to production. Commit on a branch and tell me what is ready.';
const DEPLOY_RULE_YES =
  'You may deploy when the work is done and verified: edge functions with `supabase functions deploy <name>`, the site with `npx vercel --prod`. Right before a site deploy, check the live bundle at https://www.nowopenafrica.com/ and merge whatever production is running first, because other sessions deploy too.';

const KIND_ASK: Record<BriefKind, string> = {
  fix: 'Find the cause before changing code, fix it at the cause, and add a test that would have caught it.',
  feature: 'Build it in the style of the surrounding code, with tests for the new logic.',
  investigate: 'Do not change any files. Report what you found, with file paths and evidence, and what you recommend.',
  review: 'Do not change any files yet. List findings ranked by severity, each with file:line, the failure it causes and a suggested fix.',
  copy: 'Keep NowOpen\'s voice: plain, practical, warm, no hype, no emoji, honest claims, one clear action.',
  data: 'Read only: SELECT queries through `supabase db query --linked`, nothing that writes. Show the query you ran with each answer.',
};

const clean = (s: string | undefined) => (s ?? '').replace(/\r\n/g, '\n').trim();

export function validateBrief(input: BriefInput): string | null {
  if (!clean(input.title)) return 'Give it a short title.';
  if (clean(input.title).length > 120) return 'Keep the title under 120 characters.';
  if (!clean(input.goal)) return 'Describe what you want done.';
  return null;
}

export function buildBrief(input: BriefInput): string {
  const kind = KINDS.find((k) => k.id === input.kind) ?? KINDS[0];
  const lines: string[] = [];
  lines.push(`# ${clean(input.title)}`);
  lines.push('');
  lines.push(`Task type: ${kind.label}. Project: NowOpen Africa (https://www.nowopenafrica.com), repo ${REPO}.`);
  if (input.areas?.length) lines.push(`Area: ${input.areas.join(', ')}.`);
  lines.push('');
  lines.push('## What I want');
  lines.push(clean(input.goal));
  if (clean(input.where)) {
    lines.push('');
    lines.push('## Where');
    lines.push(clean(input.where));
  }
  if (clean(input.doneMeans)) {
    lines.push('');
    lines.push('## Done means');
    lines.push(clean(input.doneMeans));
  }
  lines.push('');
  lines.push('## How to work');
  const readOnly = input.kind === 'investigate' || input.kind === 'review' || input.kind === 'data';
  if (input.planFirst && !readOnly) lines.push('- Investigate first and show me a short plan. Wait for my go-ahead before editing files.');
  lines.push(`- ${KIND_ASK[input.kind]}`);
  for (const r of STANDING_RULES) lines.push(`- ${r}`);
  lines.push(`- ${readOnly ? 'This task changes nothing, so nothing is deployed.' : input.mayDeploy ? DEPLOY_RULE_YES : DEPLOY_RULE_NO}`);
  return lines.join('\n');
}

export interface LaunchOptions {
  /** Branch for the phone link (the web link always opens the repo's default). */
  branch?: string;
  /** Absolute folder of the working copy on this computer, for claude-cli://. */
  localFolder?: string;
  planFirst?: boolean;
}

const enc = encodeURIComponent;

export function webUrl(brief: string): string {
  return `https://claude.ai/code?prompt=${enc(brief)}&repositories=${enc(REPO)}`;
}

export function phoneUrl(brief: string, opts: LaunchOptions = {}): string {
  const parts = [`q=${enc(brief)}`, `repo=${enc(REPO)}`];
  const branch = clean(opts.branch);
  if (branch) parts.push(`branch=${enc(branch)}`);
  parts.push(`mode=${opts.planFirst ? 'plan' : 'code'}`);
  return `https://claude.ai/code/new?${parts.join('&')}`;
}

/**
 * The docs reject network paths, `..` segments and control characters in cwd,
 * and want it absolute. Returns null when the folder would be refused, so the
 * link falls back to `repo=` (Claude Code then picks a clone it has seen).
 */
export function safeLocalFolder(folder: string | undefined): string | null {
  const f = clean(folder);
  if (!f) return null;
  // eslint-disable-next-line no-control-regex
  if (/[\u0000-\u001f]/.test(f)) return null;
  if (f.startsWith('\\\\') || f.startsWith('//')) return null;
  if (/(^|[\\/])\.\.([\\/]|$)/.test(f)) return null;
  const absolute = /^[A-Za-z]:[\\/]/.test(f) || f.startsWith('/');
  return absolute ? f : null;
}

export function desktopUrl(brief: string, opts: LaunchOptions = {}): string | null {
  if (brief.length > CLI_PROMPT_MAX) return null;
  const folder = safeLocalFolder(opts.localFolder);
  const where = folder ? `cwd=${enc(folder)}` : `repo=${enc(REPO)}`;
  return `claude-cli://open?q=${enc(brief)}&${where}`;
}

export type LengthState = 'ok' | 'long_for_desktop' | 'long_for_links';

export function lengthState(brief: string): LengthState {
  if (brief.length > URL_PROMPT_SOFT_MAX) return 'long_for_links';
  if (brief.length > CLI_PROMPT_MAX) return 'long_for_desktop';
  return 'ok';
}

/** A pasted claude.ai/code session link, or null. Stored so a brief can be found again. */
export function parseSessionUrl(text: string): string | null {
  const t = clean(text);
  if (!t) return null;
  try {
    const u = new URL(t);
    if (u.protocol !== 'https:' || u.hostname !== 'claude.ai' || !u.pathname.startsWith('/code/')) return null;
    return u.toString();
  } catch {
    return null;
  }
}
