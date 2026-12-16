import { describe, expect, it } from 'vitest';
import {
  addMonthsClamped,
  ageOn,
  daysBetween,
  dueOn,
  monthsBetween,
  parseDate,
  parseLocalISODate,
  parseMonth,
  toLocalISODate,
} from '../src';

describe('dates', () => {
  it('round-trips local dates without shifting a day', () => {
    expect(toLocalISODate(parseLocalISODate('2026-03-01'))).toBe('2026-03-01');
  });
  it('rejects malformed input', () => {
    expect(() => parseLocalISODate('2026-03')).toThrow();
    expect(parseDate('')).toBeNull();
    expect(parseMonth('2026-07')).toEqual(new Date(2026, 6, 1));
  });
  it('clamps the due day to the month length', () => {
    expect(toLocalISODate(dueOn(2026, 1, 31))).toBe('2026-02-28');
    expect(toLocalISODate(dueOn(2028, 1, 31))).toBe('2028-02-29');
    expect(toLocalISODate(dueOn(2026, 12, 5))).toBe('2027-01-05'); // month overflow
  });
  it('adds months with clamping', () => {
    expect(toLocalISODate(addMonthsClamped(new Date(2026, 0, 31), 1))).toBe('2026-02-28');
  });
  it('counts months and days', () => {
    expect(monthsBetween(new Date(2025, 11, 1), new Date(2030, 5, 1))).toBe(54);
    expect(daysBetween(new Date(2026, 2, 28), new Date(2026, 3, 2))).toBe(5);
  });
  it('computes age', () => {
    expect(ageOn('1994-12-08', new Date(2026, 11, 7))).toBe(31);
    expect(ageOn('1994-12-07', new Date(2026, 11, 7))).toBe(32);
  });
});
