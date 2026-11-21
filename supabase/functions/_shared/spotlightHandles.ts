/**
 * Instagram handles worth checking for what someone typed.
 *
 * The official Instagram API cannot search by name: business_discovery answers
 * only for an exact username. So the public Spotlight page turns a typed name
 * into a few likely usernames and checks each one live. Only accounts that
 * really exist come back, each with its own name, bio and follower count, so
 * the person picks the right business rather than us guessing for them.
 *
 * Kept small on purpose: every candidate is one Graph call against a shared
 * hourly quota.
 */
export const HANDLE_CANDIDATES_MAX = 6;

const VALID = /^[a-z0-9._]{1,30}$/;

export function handleCandidates(raw: string, max = HANDLE_CANDIDATES_MAX): string[] {
  const text = String(raw ?? '').trim();
  if (!text) return [];
  const out: string[] = [];
  const add = (h: string) => {
    const v = h.toLowerCase().replace(/^[._]+|[._]+$/g, '');
    if (v.length >= 3 && VALID.test(v) && !/\.\./.test(v) && !out.includes(v)) out.push(v);
  };

  // Typed as a handle already (one token, handle characters): check it exactly first.
  const bare = text.replace(/^@+/, '');
  if (!/\s/.test(bare) && /^[A-Za-z0-9._]+$/.test(bare)) add(bare);

  const words = text
    .normalize('NFD').replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .split(/[^a-z0-9]+/)
    .filter(Boolean);
  if (!words.length) return out.slice(0, max);

  const joined = words.join('');
  add(joined);
  if (words.length > 1) {
    add(words.join('_'));
    add(words.join('.'));
  }
  // The usual ways a business marks its account as the real one.
  add(`${joined}ng`);
  add(`${joined}_ng`);
  add(`${joined}official`);
  add(`the${joined}`);
  return out.slice(0, max);
}
