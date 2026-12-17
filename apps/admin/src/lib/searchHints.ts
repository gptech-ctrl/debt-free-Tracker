/** Mistyped email domains people often search with, and what they meant. */
const DOMAIN_FIXES: Record<string, string> = {
  'gmial.com': 'gmail.com',
  'gmal.com': 'gmail.com',
  'gnail.com': 'gmail.com',
  'gamil.com': 'gmail.com',
  'gmail.con': 'gmail.com',
  'gmail.co': 'gmail.com',
  'yaho.com': 'yahoo.com',
  'yahoo.con': 'yahoo.com',
  'hotmial.com': 'hotmail.com',
  'hotmal.com': 'hotmail.com',
  'outlok.com': 'outlook.com',
  'outlook.con': 'outlook.com',
};

export type SearchTip = 'name' | 'email' | 'mobile' | 'clear';

/**
 * For a Users search that found nobody: a corrected search to try (email typo fixed, mobile
 * number without spaces, dashes or +91), and other ways to search. Never a dead end.
 */
export function searchHints(q: string): { fixed?: string; tips: SearchTip[] } {
  const raw = q.toLowerCase();
  let s = raw.trim().replace(/\s+/g, ' ');
  const compact = s.replace(/[\s\-().]/g, '');
  const isNumber = /^\+?\d+$/.test(compact);
  if (isNumber) {
    s = compact.replace(/^\+/, '');
    if (s.length === 12 && s.startsWith('91')) s = s.slice(2);
    else if (s.length === 11 && s.startsWith('0')) s = s.slice(1);
  } else if (s.includes('@')) {
    const [user, domain = ''] = s.split('@');
    s = `${user}@${DOMAIN_FIXES[domain] ?? domain}`;
  }
  const tips: SearchTip[] = isNumber
    ? ['name', 'email', 'clear']
    : s.includes('@')
      ? ['name', 'mobile', 'clear']
      : ['email', 'mobile', 'clear'];
  return s && s !== raw ? { fixed: s, tips } : { tips };
}
