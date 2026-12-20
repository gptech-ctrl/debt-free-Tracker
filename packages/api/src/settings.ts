/** Typed shapes for the jsonb settings and app_config values (§9.3, §12, §17). */
import type { Fund, Preset, Split } from '@dft/core';

export interface BudgetSettings {
  income: number;
  preset: Preset;
  custom: Split;
  /** Rent / home-loan EMI override; null pre-fills from home loans. */
  housing: number | null;
  essentials: number;
  emergency: number;
  invested_now: number;
  real_return: number;
  withdrawal_rate: number;
  /** Day of the month the salary comes (1–31); null until set. */
  salary_day: number | null;
  /** Small monthly funds inside a jar, e.g. Petrol ₹500. */
  funds: Fund[];
}

export interface RetirementSettings {
  age: number;
  ret_age: number;
  life: number;
  exp: number;
  infl: number;
  pre: number;
  post: number;
  step: number;
  other: number;
  use_inv: boolean;
  /** False until the user edits age; until then it follows the date of birth. */
  age_set: boolean;
}

export interface NpvSettings {
  rate: number;
  round: boolean;
  options: { id: string; name: string; cost: number; flows: number[] }[];
}

export interface ReminderSettings {
  push: boolean;
  days_before: 0 | 1 | 2 | 3;
  time: string;
  tz: string;
  /** Goal deposit reminders on the 1st (optional, §13.1). */
  goals: boolean;
  /** Salary day: pay EMIs and the extra first. */
  payday: boolean;
  /** Morning: how much is safe to spend today. */
  morning: boolean;
  /** Monthly Money Date on money_date_day (1–28). */
  money_date: boolean;
  money_date_day: number;
  /** v2: evening "did you spend today?" at evening_time (19:00 or 20:00). */
  evening: boolean;
  evening_time: '19:00' | '20:00';
  /** v2: month-end summary of what's still to clear. */
  month_end: boolean;
  /** v2: business bills due, to linked partners. */
  biz_bills: boolean;
  /** v2: the day "Nothing today" was tapped (YYYY-MM-DD), or null. */
  no_spend_on: string | null;
}

export const BUDGET_DEFAULTS: BudgetSettings = {
  income: 0,
  preset: 'jars',
  custom: { ess: 50, fun: 5, debt: 20, goals: 10, inv: 15 },
  housing: null,
  essentials: 0,
  emergency: 0,
  invested_now: 0,
  real_return: 5,
  withdrawal_rate: 4,
  salary_day: null,
  funds: [],
};

export const RETIREMENT_SETTINGS_DEFAULTS: RetirementSettings = {
  age: 30,
  ret_age: 60,
  life: 85,
  exp: 45000,
  infl: 6,
  pre: 10,
  post: 7,
  step: 10,
  other: 0,
  use_inv: true,
  age_set: false,
};

export const NPV_DEFAULTS: NpvSettings = { rate: 10, round: true, options: [] };

export const REMINDER_DEFAULTS: ReminderSettings = {
  push: false,
  days_before: 1,
  time: '08:00',
  tz: 'Asia/Kolkata',
  goals: false,
  payday: true,
  morning: false,
  money_date: true,
  money_date_day: 28,
  evening: true,
  evening_time: '20:00',
  month_end: true,
  biz_bills: true,
  no_spend_on: null,
};

const isObj = (v: unknown): v is Record<string, unknown> =>
  !!v && typeof v === 'object' && !Array.isArray(v);

/** Merge a stored jsonb value over defaults, ignoring unknown keys and wrong types. */
export function withDefaults<T extends object>(defaults: T, stored: unknown): T {
  if (!isObj(stored)) return { ...defaults };
  const out = { ...defaults } as Record<string, unknown>;
  for (const [k, def] of Object.entries(defaults)) {
    const v = stored[k];
    if (v === undefined) continue;
    if (def === null || v === null || typeof v === typeof def)
      out[k] = isObj(def) && isObj(v) ? { ...def, ...v } : v;
  }
  return out as T;
}

// ---------------------------------------------------------------- feature flags
export const FEATURE_KEYS = [
  'registration',
  'otp',
  'payoff',
  'breakdown',
  'cards',
  'invest',
  'goals',
  'retire',
  'compare',
  'budget',
  'split',
  'business',
  'calendar',
  'emi',
  'prepay',
  'currency',
] as const;
export type FeatureKey = (typeof FEATURE_KEYS)[number];
export type Features = Record<FeatureKey, boolean>;

/** Every flag defaults to on (§12). */
export function featuresFromConfig(value: unknown): Features {
  const out = Object.fromEntries(FEATURE_KEYS.map((k) => [k, true])) as Features;
  if (isObj(value))
    for (const k of FEATURE_KEYS) if (typeof value[k] === 'boolean') out[k] = value[k] as boolean;
  return out;
}

export const SAVINGS_FEATURES: readonly FeatureKey[] = [
  'invest',
  'goals',
  'retire',
  'compare',
  'budget',
];
/** The Savings tab hides when all of its sub-features are off. */
export const savingsTabVisible = (f: Features): boolean => SAVINGS_FEATURES.some((k) => f[k]);

export function announcementFromConfig(value: unknown): string {
  return isObj(value) && typeof value.text === 'string' ? value.text.trim() : '';
}
