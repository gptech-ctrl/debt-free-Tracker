import type { FeatureKey, Features } from '@dft/api';
import { GUIDE_IDS, type GuideId } from './search';

/** Where each guide's "Open it" goes, and the feature flag that hides it (§6). */
const GUIDE_INFO: Record<GuideId, { to: string; flag?: FeatureKey }> = {
  home: { to: '/' },
  debts: { to: '/debts' },
  cards: { to: '/debts/cards', flag: 'cards' },
  plan: { to: '/debts/plan', flag: 'payoff' },
  breakdown: { to: '/debts/breakdown', flag: 'breakdown' },
  spend: { to: '/spend' },
  tabs: { to: '/spend?show=tabs' },
  investments: { to: '/savings/investments', flag: 'invest' },
  goals: { to: '/savings/goals', flag: 'goals' },
  retirement: { to: '/savings/retirement', flag: 'retire' },
  budget: { to: '/savings/budget', flag: 'budget' },
  compare: { to: '/savings/compare', flag: 'compare' },
  split: { to: '/split', flag: 'split' },
  business: { to: '/business', flag: 'business' },
  bills: { to: '/business', flag: 'business' },
  bizreports: { to: '/business/reports', flag: 'business' },
  calendar: { to: '/calendar', flag: 'calendar' },
  report: { to: '/report' },
  moneydate: { to: '/money-date' },
  reminders: { to: '/reminders' },
  notifications: { to: '/notifications' },
  data: { to: '/data' },
  tools: { to: '/tools/rules' },
  emi: { to: '/emi' },
  profile: { to: '/profile' },
};

export interface GuideEntry {
  id: GuideId;
  to: string;
}

/** The guides for the features that are switched on, in reading order. */
export function visibleGuides(features: Features): GuideEntry[] {
  return GUIDE_IDS.flatMap((id): GuideEntry[] => {
    const info = GUIDE_INFO[id];
    if (id === 'emi') {
      if (features.emi) return [{ id, to: '/emi' }];
      return features.prepay ? [{ id, to: '/prepay' }] : [];
    }
    return info.flag && !features[info.flag] ? [] : [{ id, to: info.to }];
  });
}

/** Getting started: five steps, each linking to its screen. */
export const START_STEPS: { n: number; to: string; flag?: FeatureKey }[] = [
  { n: 1, to: '/debts' },
  { n: 2, to: '/savings/budget', flag: 'budget' },
  { n: 3, to: '/spend' },
  { n: 4, to: '/savings/investments', flag: 'invest' },
  { n: 5, to: '/reminders' },
];

export const FAQ_COUNT = 26;
/** Shown when a search finds nothing (1-based): card spends, offline, statement date. */
export const COMMON_FAQ = [3, 7, 13];
