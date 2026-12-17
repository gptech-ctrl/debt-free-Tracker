import { describe, expect, it } from 'vitest';
import { cardMinimum, cardsSummary, cardUsageLevel, minimumOnlyInterest } from '../src';

describe('credit cards', () => {
  it('usage levels at the boundaries', () => {
    expect(cardUsageLevel(0.3)).toBe('good');
    expect(cardUsageLevel(0.31)).toBe('caution');
    expect(cardUsageLevel(0.7)).toBe('caution');
    expect(cardUsageLevel(0.71)).toBe('high');
  });
  it('minimum = max(stated, 200, 5%) capped at the bill', () => {
    expect(cardMinimum(48200, 2410)).toBe(2410);
    expect(cardMinimum(48200, 1000)).toBe(2410);
    expect(cardMinimum(1000, 0)).toBe(200);
    expect(cardMinimum(150, null)).toBe(150);
  });
  it('interest if only the minimum is paid', () => {
    expect(minimumOnlyInterest(48200, 2410, 42)).toBeCloseTo(1602.65, 2);
  });
  it('summarises open cards', () => {
    const s = cardsSummary([
      { id: 'a', type: 'card', name: 'A', balance: 48200, limit: 150000, rate: 42 },
      { id: 'b', type: 'card', name: 'B', balance: 5000, limit: 50000, closed: true },
      { id: 'c', type: 'loan', name: 'L', balance: 9 },
    ]);
    expect(s.cards).toHaveLength(1);
    expect(s.available).toBe(101800);
    expect(s.level).toBe('caution');
  });
});
