import { describe, expect, it } from 'vitest';
import {
  formatCompact,
  formatDaysLate,
  formatDaysLeft,
  formatDuration,
  formatMoney,
  formatMonthLong,
  netWorth,
  parseIdentifier,
  swapCurrencySymbol,
} from '../src';

describe('formatting', () => {
  it('INR uses Indian grouping and a real minus sign', () => {
    expect(formatMoney(123456)).toBe('₹1,23,456');
    expect(formatMoney(-500.4)).toBe('−₹500');
    expect(formatMoney(1234567, 'USD')).toBe('$1,234,567');
    expect(formatMoney(2500, 'AED')).toBe('AED 2,500');
  });
  it('compact forms', () => {
    expect(formatCompact(12500000)).toBe('₹1.25Cr');
    expect(formatCompact(1250000)).toBe('₹12.5L');
    expect(formatCompact(45000)).toBe('₹45K');
    expect(formatCompact(999)).toBe('₹999');
    expect(formatCompact(2500000, 'USD')).toBe('$2.5M');
    expect(formatCompact(1500, 'GBP')).toBe('£1.5K');
  });
  it('swaps ₹ in labels for other currencies', () => {
    expect(swapCurrencySymbol('Amount (₹)', 'AED')).toBe('Amount (AED)');
    expect(swapCurrencySymbol('Amount (₹)', 'INR')).toBe('Amount (₹)');
  });
  it('durations in both languages', () => {
    expect(formatDuration(64)).toBe('5 yrs 4 mo');
    expect(formatDuration(12)).toBe('1 yr');
    expect(formatDuration(0)).toBe('0 mo');
    expect(formatDuration(64, 'ml')).toBe('5 വർഷം 4 മാസം');
  });
  it('days late / left', () => {
    expect(formatDaysLate(1)).toBe('1 day late');
    expect(formatDaysLate(3, 'ml')).toBe('3 ദിവസം വൈകി');
    expect(formatDaysLeft(0)).toEqual({ key: 'today' });
    expect(formatDaysLeft(1)).toEqual({ key: 'tomorrow' });
    expect(formatDaysLeft(5)).toEqual({ text: 'in 5 days' });
  });
  it('month names', () => {
    expect(formatMonthLong(new Date(2026, 11, 1))).toBe('December 2026');
  });
});

describe('identifiers', () => {
  it('accepts email or mobile', () => {
    expect(parseIdentifier(' Anu@Example.com ')).toEqual({
      kind: 'email',
      value: 'anu@example.com',
    });
    expect(parseIdentifier('+91 98765 43210')).toEqual({ kind: 'phone', value: '9876543210' });
    expect(parseIdentifier('12345')).toBeNull();
  });
});

describe('net worth', () => {
  it('saved and invested + money to collect − total owed', () => {
    const today = new Date(2026, 11, 7);
    const n = netWorth(
      {
        debts: [
          { id: 'l', type: 'loan', name: 'L', balance: 100000 },
          { id: 'x', type: 'lent', name: 'Ravi', balance: 5000 },
        ],
        investments: [
          {
            id: 'f',
            kind: 'fd',
            name: 'FD',
            amount: 50000,
            freq: 'once',
            startDate: '2026-12-07',
            ret: 7,
          },
        ],
        goals: [{ id: 'g', name: 'Trip', target: 25000, monthly: 3000, startMonth: '2026-12' }],
      },
      today,
    );
    expect(n).toMatchObject({
      totalOwed: 100000,
      toCollect: 5000,
      savedInvested: 53000,
      tabsDue: 0,
      netWorth: -42000,
    });
  });
});
