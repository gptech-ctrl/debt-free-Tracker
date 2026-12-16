import { describe, expect, it } from 'vitest';
import {
  RECOVERY_ALPHABET,
  generateRecoveryCode,
  hashRecoveryCode,
  maskEmail,
  newSalt,
  normalizeRecoveryCode,
  recoveryCodeFromBytes,
  timingSafeEqualHex,
} from '../src/index.ts';

describe('recovery codes', () => {
  it('alphabet has 32 symbols and no 0/O/1/I', () => {
    expect(RECOVERY_ALPHABET).toHaveLength(32);
    expect(new Set(RECOVERY_ALPHABET).size).toBe(32);
    for (const c of '0O1I') expect(RECOVERY_ALPHABET).not.toContain(c);
  });
  it('formats 12 bytes as XXXX-XXXX-XXXX', () => {
    expect(recoveryCodeFromBytes(new Uint8Array(12))).toBe('AAAA-AAAA-AAAA');
    expect(recoveryCodeFromBytes(new Uint8Array(12).fill(31))).toBe('9999-9999-9999');
    expect(generateRecoveryCode()).toMatch(
      /^[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}$/,
    );
  });
  it('normalises what people type', () => {
    expect(normalizeRecoveryCode(' abcd-efgh jkmn ')).toBe('ABCDEFGHJKMN');
    expect(normalizeRecoveryCode('ABCD-EFGH-JKM')).toBeNull();
    expect(normalizeRecoveryCode('ABCD-EFGH-JKM0')).toBeNull();
  });
  it('hashes deterministically per salt and ignores formatting', async () => {
    const salt = newSalt();
    expect(salt).toMatch(/^[0-9a-f]{32}$/);
    const a = await hashRecoveryCode('ABCD-EFGH-JKMN', salt, 1000);
    const b = await hashRecoveryCode('abcdefghjkmn', salt, 1000);
    const c = await hashRecoveryCode('ABCD-EFGH-JKMN', newSalt(), 1000);
    expect(a).toMatch(/^[0-9a-f]{64}$/);
    expect(timingSafeEqualHex(a, b)).toBe(true);
    expect(timingSafeEqualHex(a, c)).toBe(false);
    await expect(hashRecoveryCode('nope', salt)).rejects.toThrow();
  });
  it('masks emails', () => {
    expect(maskEmail('sunil@example.com')).toBe('s•••@example.com');
    expect(maskEmail('bad')).toBe('•••');
  });
});
