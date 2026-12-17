/** Subscription-ready entitlements (§17). Billing is off in v1, so everything is allowed. */

export interface BillingConfig {
  enabled: boolean;
  /** Feature keys that need a paid plan when billing is on. */
  premium_features: string[];
}

export interface ActiveSubscription {
  status: 'active' | 'past_due' | 'cancelled' | 'trialing';
  /** Feature keys included in the subscription's plan. */
  planFeatures: string[];
  /** ISO timestamp; access lasts until the end of the paid period. */
  currentPeriodEnd?: string | null;
}

/**
 * Can the user use `featureKey`? Always true while billing is disabled or the feature
 * isn't premium. Otherwise needs an active or trialing subscription whose plan includes it.
 */
export function can(
  featureKey: string,
  billing: BillingConfig | null | undefined,
  subscription: ActiveSubscription | null | undefined,
  now: Date = new Date(),
): boolean {
  if (!billing?.enabled) return true;
  if (!billing.premium_features.includes(featureKey)) return true;
  if (!subscription) return false;
  const live =
    subscription.status === 'active' ||
    subscription.status === 'trialing' ||
    (subscription.status === 'cancelled' &&
      !!subscription.currentPeriodEnd &&
      new Date(subscription.currentPeriodEnd) > now);
  return live && subscription.planFeatures.includes(featureKey);
}
