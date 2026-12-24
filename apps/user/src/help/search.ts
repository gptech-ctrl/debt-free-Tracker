/** Screen → its guide in Help (first match wins). */
const SCREEN_GUIDES: [RegExp, GuideId][] = [
  [/^\/debts\/cards/, 'cards'],
  [/^\/debts\/plan/, 'plan'],
  [/^\/debts\/breakdown/, 'breakdown'],
  [/^\/debts/, 'debts'],
  [/^\/savings\/goals/, 'goals'],
  [/^\/savings\/retirement/, 'retirement'],
  [/^\/savings\/budget/, 'budget'],
  [/^\/savings\/compare/, 'compare'],
  [/^\/savings/, 'investments'],
  [/^\/split/, 'split'],
  [/^\/business\/reports/, 'bizreports'],
  [/^\/business\/[^/]+\/expenses/, 'bills'],
  [/^\/business/, 'business'],
  [/^\/calendar/, 'calendar'],
  [/^\/spend\/tabs/, 'tabs'],
  [/^\/spend/, 'spend'],
  [/^\/report/, 'report'],
  [/^\/money-date/, 'moneydate'],
  [/^\/reminders/, 'reminders'],
  [/^\/notifications/, 'notifications'],
  [/^\/data/, 'data'],
  [/^\/(emi|prepay)/, 'emi'],
  [/^\/(profile|password)/, 'profile'],
  [/^\/tools/, 'tools'],
];

export const GUIDE_IDS = [
  'home',
  'debts',
  'cards',
  'plan',
  'breakdown',
  'spend',
  'tabs',
  'investments',
  'goals',
  'retirement',
  'budget',
  'compare',
  'split',
  'business',
  'bills',
  'bizreports',
  'calendar',
  'report',
  'moneydate',
  'reminders',
  'notifications',
  'data',
  'tools',
  'emi',
  'profile',
] as const;
export type GuideId = (typeof GUIDE_IDS)[number];

/** The guide for a screen, or null when it has none ("?" then opens Help itself). */
export function guideForPath(path: string): GuideId | null {
  if (path === '/' || path === '/due') return 'home';
  return SCREEN_GUIDES.find(([re]) => re.test(path))?.[1] ?? null;
}

const words = (s: string) =>
  s
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean);

/** At most one letter added, dropped or changed. */
function nearlySame(a: string, b: string): boolean {
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  let j = 0;
  let edits = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) {
      i++;
      j++;
      continue;
    }
    if (++edits > 1) return false;
    if (a.length > b.length) i++;
    else if (b.length > a.length) j++;
    else {
      i++;
      j++;
    }
  }
  return edits + (a.length - i) + (b.length - j) <= 1;
}

/** FAQ entries (by index) that contain every searched word, forgiving a one-letter typo. */
export function searchFaq(query: string, items: readonly { q: string; a: string }[]): number[] {
  const want = words(query);
  return items.flatMap((it, i) => {
    const have = words(`${it.q} ${it.a}`);
    const hit = want.every((w) =>
      have.some((h) => h.includes(w) || (w.length >= 4 && nearlySame(w, h))),
    );
    return hit ? [i] : [];
  });
}
