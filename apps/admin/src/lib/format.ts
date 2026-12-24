import { daysBetween, startOfDay } from '@dft/core';
import type { Key, Vars } from '@dft/i18n';

type T = (k: Key, v?: Vars) => string;

/** "Today", "Yesterday", "n days ago", "Never" (§8.3). */
export function relDay(t: T, iso: string | null | undefined, today = startOfDay()): string {
  if (!iso) return t('ad_never');
  const n = daysBetween(startOfDay(new Date(iso)), today);
  return n <= 0 ? t('ad_today') : n === 1 ? t('ad_yesterday') : t('ad_days_ago', { n });
}

/** Screen key (§16) → its label, as the prototype's VLAB. */
const SCREEN: Record<string, Key> = {
  home: 'nav_home',
  debts: 'my_debts',
  plan: 'payoff_plan',
  breakdown: 'd_breakdown',
  cards: 'd_cards',
  invest: 'w_invest',
  goals: 'w_goals',
  retire: 'w_retire',
  compare: 'w_compare',
  budget: 'w_budget',
  split: 'nav_split',
  calendar: 'nav_cal',
  profile: 'pr_h',
  password: 'pr_cpw',
  emi: 'emi_calc',
  prepay: 'prepay',
  data: 'data',
  reminders: 'dr_rem',
  business: 'f_business',
  spend: 'sp_h',
  report: 'rp_h',
  money_date: 'md_h',
  bills: 'rb_h',
  notifications: 'nt_title',
  learn: 'lr_h',
  tools: 'hm_tools_h',
};
export const screenLabel = (t: T, s: string): string => (SCREEN[s] ? t(SCREEN[s]) : s);
