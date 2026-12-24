import { describe, expect, it } from 'vitest';
import { screenForPath } from '../src';

describe('screenForPath', () => {
  it('maps routes to the §16 screen keys', () => {
    expect(screenForPath('/')).toBe('home');
    expect(screenForPath('/spend')).toBe('spend');
    expect(screenForPath('/money-date')).toBe('money_date');
    expect(screenForPath('/debts')).toBe('debts');
    expect(screenForPath('/debts/plan')).toBe('plan');
    expect(screenForPath('/debts/cards/')).toBe('cards');
    expect(screenForPath('/savings/investments')).toBe('invest');
    expect(screenForPath('/savings/retirement')).toBe('retire');
    expect(screenForPath('/split/abc')).toBe('split');
    expect(screenForPath('/reminders')).toBe('reminders');
    expect(screenForPath('/business/abc/orders')).toBe('business');
  });
  it('ignores routes that are not screens', () => {
    expect(screenForPath('/savings')).toBeNull();
    expect(screenForPath('/signin')).toBeNull();
  });
});
