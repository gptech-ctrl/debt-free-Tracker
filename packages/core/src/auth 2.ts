/** Sign-in helpers: mobile normalisation, email check and password strength (§10). */

/** Strip formatting, +91 and a leading 0 to get a 10-digit Indian mobile. */
export function normalizePhone(s: string | null | undefined): string {
  let d = String(s ?? '').replace(/\D/g, '');
  if (d.length === 12 && d.startsWith('91')) d = d.slice(2);
  if (d.length === 11 && d.startsWith('0')) d = d.slice(1);
  return d;
}

/** Valid Indian mobile: 10 digits starting 6–9. */
export const isValidPhone = (d: string): boolean => /^[6-9]\d{9}$/.test(d);
export const isValidEmail = (e: string): boolean => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(e);

/** Email or mobile entered in one field. */
export function parseIdentifier(
  input: string,
): { kind: 'email'; value: string } | { kind: 'phone'; value: string } | null {
  const v = String(input ?? '')
    .trim()
    .toLowerCase();
  if (isValidEmail(v)) return { kind: 'email', value: v };
  const p = normalizePhone(v);
  return isValidPhone(p) ? { kind: 'phone', value: p } : null;
}

export const COMMON_PASSWORDS: readonly string[] = [
  'password',
  '12345678',
  '123456789',
  'qwerty123',
  'iloveyou',
  'admin123',
  'welcome1',
  'password1',
  '11111111',
  'abc12345',
  'india123',
  'kerala123',
];

export type PasswordCheck = 'len' | 'case' | 'num' | 'sym' | 'common';
/** 0 Too weak · 1 Weak · 2 Fair · 3 Good · 4 Strong. */
export type PasswordScore = 0 | 1 | 2 | 3 | 4;
export const PASSWORD_LABEL_KEYS = ['pw_0', 'pw_1', 'pw_2', 'pw_3', 'pw_4'] as const;
/** Minimum score accepted for a new password. */
export const MIN_PASSWORD_SCORE = 3;

export function passwordScore(p: string): {
  score: PasswordScore;
  checks: Record<PasswordCheck, boolean>;
} {
  const checks: Record<PasswordCheck, boolean> = {
    len: p.length >= 8,
    case: /[a-z]/.test(p) && /[A-Z]/.test(p),
    num: /\d/.test(p),
    sym: /[^A-Za-z0-9]/.test(p),
    common: p.length > 0 && !COMMON_PASSWORDS.includes(p.toLowerCase()),
  };
  let s = [checks.len, checks.case, checks.num, checks.sym].filter(Boolean).length;
  if (p.length >= 12) s++;
  if (!checks.len || !checks.common) s = Math.min(s, 1);
  return { score: Math.min(4, s) as PasswordScore, checks };
}

/** Error key for a new password and its confirmation, or null if acceptable. */
export function checkNewPassword(
  pw: string,
  confirm: string,
): 'err_pw_weak' | 'err_pw_match' | null {
  if (passwordScore(pw).score < MIN_PASSWORD_SCORE) return 'err_pw_weak';
  if (pw !== confirm) return 'err_pw_match';
  return null;
}

/** s•••@example.com (§10.3). */
export function maskEmail(email: string): string {
  const [user = '', domain = ''] = String(email).split('@');
  if (!domain) return '•••';
  return `${user.slice(0, 1)}•••@${domain}`;
}
