/**
 * Recovery codes (§10.1 step 3): 12 characters shown once as XXXX-XXXX-XXXX, from an alphabet
 * without 0/O/1/I. Stored as a salted PBKDF2-SHA-256 hash. Runs in browsers, Node and Deno
 * (uses the global Web Crypto API), so the Edge Function shares this code.
 */

/** 32 symbols, so a random byte & 31 picks one without bias. */
export const RECOVERY_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const RECOVERY_LENGTH = 12;
export const RECOVERY_ITERATIONS = 100_000;

/** Turn 12 random bytes into a formatted code. Pass crypto.getRandomValues(new Uint8Array(12)). */
export function recoveryCodeFromBytes(bytes: Uint8Array): string {
  if (bytes.length < RECOVERY_LENGTH) throw new Error('Need 12 random bytes');
  let s = '';
  for (let i = 0; i < RECOVERY_LENGTH; i++) s += RECOVERY_ALPHABET[bytes[i]! & 31];
  return formatRecoveryCode(s);
}

export function generateRecoveryCode(): string {
  return recoveryCodeFromBytes(crypto.getRandomValues(new Uint8Array(RECOVERY_LENGTH)));
}

export const formatRecoveryCode = (s: string): string =>
  [s.slice(0, 4), s.slice(4, 8), s.slice(8, 12)].join('-');

/**
 * Canonical form of what the user typed: upper case, with spaces and dashes removed.
 * Returns null unless it is exactly 12 characters from the alphabet.
 */
export function normalizeRecoveryCode(input: string): string | null {
  const s = String(input ?? '')
    .toUpperCase()
    .replace(/[\s-]/g, '');
  if (s.length !== RECOVERY_LENGTH) return null;
  for (const ch of s) if (!RECOVERY_ALPHABET.includes(ch)) return null;
  return s;
}

const toHex = (b: ArrayBuffer | Uint8Array): string =>
  [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('');

export function newSalt(): string {
  return toHex(crypto.getRandomValues(new Uint8Array(16)));
}

/** PBKDF2-SHA-256 of the normalised code; hex. */
export async function hashRecoveryCode(
  code: string,
  saltHex: string,
  iterations = RECOVERY_ITERATIONS,
): Promise<string> {
  const norm = normalizeRecoveryCode(code);
  if (!norm) throw new Error('Invalid recovery code');
  const salt = new Uint8Array(saltHex.match(/../g)!.map((h) => parseInt(h, 16)));
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(norm),
    'PBKDF2',
    false,
    ['deriveBits'],
  );
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', hash: 'SHA-256', salt, iterations },
    key,
    256,
  );
  return toHex(bits);
}

/** Compare two hex strings in time independent of where they differ. */
export function timingSafeEqualHex(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

/** s•••@example.com (§10.3). */
export function maskEmail(email: string): string {
  const [user = '', domain = ''] = String(email).split('@');
  if (!domain) return '•••';
  return `${user.slice(0, 1)}•••@${domain}`;
}
