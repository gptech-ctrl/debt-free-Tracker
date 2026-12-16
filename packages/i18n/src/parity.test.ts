import { describe, expect, it } from 'vitest';
import { en, interpolate, ml, t } from './index';
import added from './added-keys.json';

describe('i18n parity', () => {
  it('en and ml have the same keys', () => {
    expect(Object.keys(ml).sort()).toEqual(Object.keys(en).sort());
  });
  it('no English string is empty (Malayalam may drop a word, as the prototype does for "across")', () => {
    for (const [k, v] of Object.entries(en)) expect(v.trim(), k).not.toBe('');
  });
  it('placeholders match between languages', () => {
    const ph = (s: string) => (s.match(/\{\w+\}/g) ?? []).sort();
    for (const k of Object.keys(en) as (keyof typeof en)[]) expect(ph(ml[k]), k).toEqual(ph(en[k]));
  });
  it('added keys exist', () => {
    for (const k of added) expect(k in en, k).toBe(true);
  });
});

describe('t', () => {
  it('fills placeholders', () => {
    expect(t('en', 'err_rate_limit', { n: 10 })).toBe(
      'Too many attempts. Try again in 10 minutes.',
    );
    expect(interpolate('{a} {b}', { a: 1 })).toBe('1 {b}');
  });
  it('returns Malayalam', () => {
    expect(t('ml', 'au_signin')).toBe(ml.au_signin);
  });
});
