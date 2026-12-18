/** Category colours (spec §5.1). The CSS variables in tokens.css hold the same values. */
import type { Bucket, DebtType, InvestmentGroup } from '@dft/core';

export const DEBT_COLORS: Record<DebtType, string> = {
  loan: '#1d2bd8',
  gold: '#b07a00',
  card: '#7a3fb8',
  chitty: '#0b8b88',
  paylater: '#d4561b',
  lent: '#2f8a4e',
  borrowed: '#6b6f80',
};

export const GROUP_COLORS: Record<InvestmentGroup | 'goal' | 'split' | 'business', string> = {
  invest: '#1b7447',
  savings: '#0b8b88',
  insure: '#7a3fb8',
  goal: '#b07a00',
  split: '#0b6e99',
  business: '#7a2e1f',
};

export const BUCKET_COLORS: Record<Bucket, string> = {
  ess: '#1d2bd8',
  fun: '#c2185b',
  debt: '#d4561b',
  goals: '#b07a00',
  inv: '#1b7447',
};

export const GOAL_CATEGORY_COLORS = {
  travel: '#0b8b88',
  house: '#1d2bd8',
  education: '#7a3fb8',
  wedding: '#c2185b',
  festival: '#d4561b',
  birthday: '#e0457b',
  emergency: '#c4261c',
  vehicle: '#4b5563',
  gadget: '#2563eb',
  medical: '#0f766e',
  renovation: '#92400e',
  gold: '#b07a00',
  pilgrimage: '#6d28d9',
  child: '#15803d',
  parents: '#9a3412',
  yearly: '#475569',
  business: '#0369a1',
  charity: '#be185d',
  pet: '#a16207',
  other: '#6b6f80',
} as const;
export type GoalCategory = keyof typeof GOAL_CATEGORY_COLORS;

/** CSS colour for a usage level: good → ok, caution → amber, high → red. */
export const levelColor = (level: 'good' | 'caution' | 'high'): string =>
  level === 'high' ? 'var(--red)' : level === 'caution' ? 'var(--amber)' : 'var(--ok)';

/** Text colour (white or black) with the better WCAG contrast on a #rrggbb background. */
export function readableOn(hex: string): string {
  const m = /^#([0-9a-f]{6})$/i.exec(hex);
  if (!m) return '#fff';
  const n = parseInt(m[1]!, 16);
  const lin = (c: number) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  const L = 0.2126 * lin((n >> 16) & 255) + 0.7152 * lin((n >> 8) & 255) + 0.0722 * lin(n & 255);
  const dark = 0;
  return 1.05 / (L + 0.05) >= (L + 0.05) / (dark + 0.05) ? '#fff' : '#000';
}
