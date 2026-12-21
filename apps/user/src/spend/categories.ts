import { SPEND_CATEGORIES, fundCategory, type Fund, type Jar } from '@dft/core';
import { BUCKET_COLORS, type IconName } from '@dft/ui';
import { useI18n } from '../lib/i18n';

export const JAR_COLORS: Record<Jar, string> = {
  needs: BUCKET_COLORS.ess,
  wants: BUCKET_COLORS.fun,
  savings: BUCKET_COLORS.inv,
};

/** Line icon for each built-in category (UI_UX_SPEC Q4); funds use the savings icon. */
export const CATEGORY_ICON: Record<(typeof SPEND_CATEGORIES)[number]['key'], IconName> = {
  rent: 'c_rent',
  groceries: 'c_groceries',
  petrol: 'c_petrol',
  bills: 'c_bills',
  health: 'c_health',
  tea: 'c_tea',
  eat_out: 'c_eat_out',
  shopping: 'c_shopping',
  fun: 'c_fun',
  saved: 'c_saved',
  other: 'c_other',
};

/** Name of a category: built-in key or one of the user's funds. */
export function useCategoryName(funds: readonly Fund[]) {
  const { t } = useI18n();
  return (c: string) => {
    if (c.startsWith('fund:'))
      return funds.find((f) => fundCategory(f.id) === c)?.name ?? t('sp_fund');
    return SPEND_CATEGORIES.some((x) => x.key === c) ? t(`spc_${c}` as 'spc_tea') : c;
  };
}
