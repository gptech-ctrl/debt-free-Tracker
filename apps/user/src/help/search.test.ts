import { describe, expect, it } from 'vitest';
import { guideForPath, searchFaq } from './search';

describe('guideForPath', () => {
  it('maps each screen to its guide', () => {
    expect(guideForPath('/')).toBe('home');
    expect(guideForPath('/debts')).toBe('debts');
    expect(guideForPath('/debts/cards')).toBe('cards');
    expect(guideForPath('/debts/plan')).toBe('plan');
    expect(guideForPath('/savings/goals')).toBe('goals');
    expect(guideForPath('/split/g1')).toBe('split');
    expect(guideForPath('/business/p1/orders')).toBe('business');
    expect(guideForPath('/prepay')).toBe('emi');
    expect(guideForPath('/password')).toBe('profile');
    expect(guideForPath('/tools/loan')).toBe('tools');
    for (const path of ['/bills', '/more', '/sync', '/help']) expect(guideForPath(path)).toBeNull();
  });
  it('v2 screens: shop tabs, business reports, the bell', () => {
    expect(guideForPath('/spend/tabs/t1')).toBe('tabs');
    expect(guideForPath('/spend')).toBe('spend');
    expect(guideForPath('/business/reports')).toBe('bizreports');
    expect(guideForPath('/business/p1/expenses')).toBe('bills');
    expect(guideForPath('/notifications')).toBe('notifications');
  });
  it('has no guide for unknown screens ("?" then opens Help)', () => {
    expect(guideForPath('/somewhere')).toBeNull();
  });
});

describe('searchFaq', () => {
  const items = [
    { q: 'What should I enter as the statement date?', a: 'The day your card statement is made.' },
    { q: 'Can I use it offline?', a: 'Yes, and expenses send later.' },
    { q: 'Is my data private?', a: 'Other users cannot see it.' },
  ];
  it('finds questions by any of their words, ignoring case', () => {
    expect(searchFaq('OFFLINE', items)).toEqual([1]);
    expect(searchFaq('card statement', items)).toEqual([0]);
  });
  it('forgives a one-letter typo', () => {
    expect(searchFaq('statment', items)).toEqual([0]);
    expect(searchFaq('privat', items)).toEqual([2]);
  });
  it('an empty search shows everything; no match gives nothing', () => {
    expect(searchFaq('  ', items)).toEqual([0, 1, 2]);
    expect(searchFaq('bitcoin', items)).toEqual([]);
  });
});
