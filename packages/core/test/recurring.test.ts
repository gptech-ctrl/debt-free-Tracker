import { describe, expect, it } from 'vitest';
import { billDue } from '../src/index.ts';

describe('billDue', () => {
  it('31 Jan monthly: the last day of shorter months, then the 31st again', () => {
    expect([0, 1, 2, 3].map((n) => billDue('2027-01-31', 1, n))).toEqual([
      '2027-01-31',
      '2027-02-28',
      '2027-03-31',
      '2027-04-30',
    ]);
  });
  it('every 2 months and quarterly, over the year end', () => {
    expect(billDue('2026-11-05', 2, 1)).toBe('2027-01-05');
    expect(billDue('2026-11-30', 3, 1)).toBe('2027-02-28');
  });
  it('29 Feb yearly: 28 Feb until the next leap year', () => {
    expect(billDue('2028-02-29', 12, 1)).toBe('2029-02-28');
    expect(billDue('2028-02-29', 12, 4)).toBe('2032-02-29');
  });
});
