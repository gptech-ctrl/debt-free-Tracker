import { describe, expect, it } from 'vitest';
import { can } from '../src';

const on = { enabled: true, premium_features: ['retire'] };
const sub = { status: 'active' as const, planFeatures: ['retire'] };

describe('can()', () => {
  it('allows everything while billing is off (v1)', () => {
    expect(can('retire', { enabled: false, premium_features: ['retire'] }, null)).toBe(true);
    expect(can('retire', null, null)).toBe(true);
  });
  it('non-premium features stay free when billing is on', () => {
    expect(can('debts', on, null)).toBe(true);
  });
  it('premium features need a live subscription that includes them', () => {
    expect(can('retire', on, null)).toBe(false);
    expect(can('retire', on, sub)).toBe(true);
    expect(can('retire', on, { ...sub, planFeatures: [] })).toBe(false);
    expect(can('retire', on, { ...sub, status: 'past_due' })).toBe(false);
  });
  it('a cancelled plan works until the paid period ends', () => {
    const now = new Date('2026-12-07T00:00:00Z');
    expect(
      can(
        'retire',
        on,
        { ...sub, status: 'cancelled', currentPeriodEnd: '2026-12-31T00:00:00Z' },
        now,
      ),
    ).toBe(true);
    expect(
      can(
        'retire',
        on,
        { ...sub, status: 'cancelled', currentPeriodEnd: '2026-12-01T00:00:00Z' },
        now,
      ),
    ).toBe(false);
  });
});
