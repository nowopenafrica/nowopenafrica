import { describe, it, expect } from 'vitest';
import {
  buildBrief, CLI_PROMPT_MAX, desktopUrl, lengthState, parseSessionUrl, phoneUrl, REPO, safeLocalFolder,
  validateBrief, webUrl, type BriefInput,
} from './claudeCodeLauncher';

const base: BriefInput = {
  kind: 'fix', title: 'Chatbot misses barbers', goal: 'Searching "barber in Lagos" finds nothing.',
  planFirst: true, mayDeploy: false,
};

describe('validateBrief', () => {
  it('needs a title and a goal', () => {
    expect(validateBrief(base)).toBeNull();
    expect(validateBrief({ ...base, title: '  ' })).toMatch(/title/);
    expect(validateBrief({ ...base, goal: '' })).toMatch(/want done/);
    expect(validateBrief({ ...base, title: 'x'.repeat(121) })).toMatch(/120/);
  });
});

describe('buildBrief', () => {
  it('carries the task, the house rules and no deploy by default', () => {
    const b = buildBrief({ ...base, where: '/discover', doneMeans: 'Healthy Hair Salon shows up.', areas: ['Discover'] });
    expect(b).toContain('# Chatbot misses barbers');
    expect(b).toContain(`repo ${REPO}`);
    expect(b).toContain('## Where\n/discover');
    expect(b).toContain('## Done means\nHealthy Hair Salon shows up.');
    expect(b).toContain('Area: Discover.');
    expect(b).toContain('Wait for my go-ahead');
    expect(b).toContain('Never run `supabase db push`');
    expect(b).toContain('Do not deploy anything to production');
  });
  it('allows a deploy only when asked, and says to merge production first', () => {
    const b = buildBrief({ ...base, mayDeploy: true });
    expect(b).toContain('npx vercel --prod');
    expect(b).toContain('merge whatever production is running first');
    expect(b).not.toContain('Do not deploy anything');
  });
  it('read-only kinds never plan edits or deploy', () => {
    for (const kind of ['investigate', 'review', 'data'] as const) {
      const b = buildBrief({ ...base, kind, planFirst: true, mayDeploy: true });
      expect(b).not.toContain('Wait for my go-ahead');
      expect(b).toContain('nothing is deployed');
      expect(b).not.toContain('npx vercel --prod');
    }
    expect(buildBrief({ ...base, kind: 'data' })).toContain('Read only');
  });
  it('fits a claude-cli link with room to spare', () => {
    expect(buildBrief({ ...base, where: 'x', doneMeans: 'y' }).length).toBeLessThan(CLI_PROMPT_MAX / 2);
  });
});

describe('links', () => {
  const brief = 'Fix & ship? 100%\nline two';
  it('web link prefills the prompt and the repo', () => {
    const u = new URL(webUrl(brief));
    expect(u.origin + u.pathname).toBe('https://claude.ai/code');
    expect(u.searchParams.get('prompt')).toBe(brief);
    expect(u.searchParams.get('repositories')).toBe(REPO);
  });
  it('phone link carries branch and mode', () => {
    const u = new URL(phoneUrl(brief, { branch: 'production', planFirst: true }));
    expect(u.pathname).toBe('/code/new');
    expect(u.searchParams.get('q')).toBe(brief);
    expect(u.searchParams.get('repo')).toBe(REPO);
    expect(u.searchParams.get('branch')).toBe('production');
    expect(u.searchParams.get('mode')).toBe('plan');
    expect(new URL(phoneUrl(brief)).searchParams.has('branch')).toBe(false);
  });
  it('desktop link uses the folder when it is safe, else the repo', () => {
    const withFolder = desktopUrl(brief, { localFolder: 'C:\\Users\\me\\nowopen' })!;
    expect(withFolder.startsWith('claude-cli://open?q=')).toBe(true);
    expect(decodeURIComponent(withFolder.split('cwd=')[1])).toBe('C:\\Users\\me\\nowopen');
    expect(desktopUrl(brief)).toContain(`repo=${encodeURIComponent(REPO)}`);
  });
  it('desktop link refuses a prompt over 5,000 characters', () => {
    expect(desktopUrl('x'.repeat(CLI_PROMPT_MAX))).not.toBeNull();
    expect(desktopUrl('x'.repeat(CLI_PROMPT_MAX + 1))).toBeNull();
  });
});

describe('safeLocalFolder', () => {
  it('keeps absolute local paths and drops what Claude Code would refuse', () => {
    expect(safeLocalFolder('C:\\work\\nowopen')).toBe('C:\\work\\nowopen');
    expect(safeLocalFolder('/Users/me/nowopen')).toBe('/Users/me/nowopen');
    expect(safeLocalFolder('relative/path')).toBeNull();
    expect(safeLocalFolder('\\\\server\\share')).toBeNull();
    expect(safeLocalFolder('C:\\work\\..\\secret')).toBeNull();
    expect(safeLocalFolder('C:\\work\u0007')).toBeNull();
    expect(safeLocalFolder('')).toBeNull();
  });
});

describe('lengthState', () => {
  it('warns before links break', () => {
    expect(lengthState('x'.repeat(100))).toBe('ok');
    expect(lengthState('x'.repeat(5001))).toBe('long_for_desktop');
    expect(lengthState('x'.repeat(6001))).toBe('long_for_links');
  });
});

describe('parseSessionUrl', () => {
  it('accepts only claude.ai/code session links', () => {
    expect(parseSessionUrl(' https://claude.ai/code/session_01abc ')).toBe('https://claude.ai/code/session_01abc');
    expect(parseSessionUrl('https://evil.example/code/x')).toBeNull();
    expect(parseSessionUrl('http://claude.ai/code/x')).toBeNull();
    expect(parseSessionUrl('https://claude.ai/chat/x')).toBeNull();
    expect(parseSessionUrl('not a url')).toBeNull();
  });
});
