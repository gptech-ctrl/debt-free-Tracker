import { describe, expect, it } from 'vitest';
import {
  BUDGET_DEFAULTS,
  announcementFromConfig,
  featuresFromConfig,
  rememberMeStorage,
  savingsTabVisible,
  withDefaults,
  type KeyValueStorage,
} from '../src';

const mem = (): KeyValueStorage & { data: Map<string, string> } => {
  const data = new Map<string, string>();
  return {
    data,
    getItem: (k) => data.get(k) ?? null,
    setItem: (k, v) => void data.set(k, v),
    removeItem: (k) => void data.delete(k),
  };
};

describe('settings', () => {
  it('merges stored jsonb over defaults and ignores junk', () => {
    const b = withDefaults(BUDGET_DEFAULTS, {
      income: 85000,
      preset: 'six',
      housing: 12000,
      junk: 1,
      essentials: 'x',
    });
    expect(b).toMatchObject({
      income: 85000,
      preset: 'six',
      housing: 12000,
      essentials: 0,
      withdrawal_rate: 4,
    });
    expect(b).not.toHaveProperty('junk');
    expect(withDefaults(BUDGET_DEFAULTS, null)).toEqual(BUDGET_DEFAULTS);
  });
  it('feature flags default on; Savings hides when all its features are off', () => {
    const f = featuresFromConfig({ split: false, nonsense: false });
    expect(f.split).toBe(false);
    expect(f.registration).toBe(true);
    expect(featuresFromConfig(null).currency).toBe(true);
    expect(savingsTabVisible(f)).toBe(true);
    expect(
      savingsTabVisible(
        featuresFromConfig({
          invest: false,
          goals: false,
          retire: false,
          compare: false,
          budget: false,
        }),
      ),
    ).toBe(false);
  });
  it('announcement text', () => {
    expect(announcementFromConfig({ text: '  Hello  ' })).toBe('Hello');
    expect(announcementFromConfig({ text: 5 })).toBe('');
  });
});

describe('remember me storage', () => {
  it('keeps the session in localStorage by default and moves it to sessionStorage when unticked', () => {
    const local = mem();
    const session = mem();
    const r = rememberMeStorage(local, session);
    r.storage.setItem('sb', 'token1');
    expect(local.data.get('sb')).toBe('token1');
    r.setRememberMe(false);
    r.storage.setItem('sb', 'token2');
    expect(session.data.get('sb')).toBe('token2');
    expect(local.data.has('sb')).toBe(false);
    expect(r.storage.getItem('sb')).toBe('token2');
    r.storage.removeItem('sb');
    expect(session.data.has('sb') || local.data.has('sb')).toBe(false);
  });
});
