import {
  cardUsageLevel,
  dueInfo,
  formatDate,
  formatDayMonth,
  formatDaysLate,
  formatDaysLeft,
  type DebtType,
} from '@dft/core';
import { formatMoney } from '../lib/money';
import type { Key } from '@dft/i18n';
import type { DebtRecord } from '@dft/api';
import { Tag } from '@dft/ui';
import { useI18n } from '../lib/i18n';

export const typeKey = (t: DebtType): Key => `t_${t}` as Key;
export const subKey = (s: string): Key => `sub_${s}` as Key;

/** The type-dependent line under a debt's name (§7.2). */
export function useDebtMeta() {
  const { t, lang } = useI18n();
  return (d: DebtRecord): string => {
    const money = (n: number | null | undefined) => formatMoney(+(n ?? 0));
    switch (d.type) {
      case 'loan':
        return `${t('emi_short')} ${money(d.emi)} · ${+(d.rate ?? 0)}%`;
      case 'gold':
        return `${t('interest_mo')} ${money(d.monthlyInterest)}${d.renewalDate ? ` · ${t('renew')} ${formatDate(new Date(d.renewalDate + 'T00:00'), lang)}` : ''}`;
      case 'card': {
        const u = d.limit ? Math.round((d.balance / d.limit) * 100) : 0;
        return `${u}% ${t('limit_used')}`;
      }
      case 'chitty':
        return `${d.monthsPaid ?? 0}/${d.totalMonths ?? 0} ${t('f_monthsPaid').toLowerCase()}${d.prizeTaken ? ` · ${t('prize_yes')}` : ''}`;
      case 'lent':
        return `${t('to_collect')}${d.dueDate ? ` · ${formatDayMonth(new Date(d.dueDate + 'T00:00'), lang)}` : ''}`;
      default:
        return d.dueDate
          ? `${t('due')} ${formatDayMonth(new Date(d.dueDate + 'T00:00'), lang)}`
          : t(typeKey(d.type));
    }
  };
}

export const cardLevel = (d: DebtRecord) => cardUsageLevel(d.limit ? d.balance / d.limit : 0);

/** Due status as text, never colour alone (§4). */
export function DueText({ d, today }: { d: DebtRecord; today: Date }) {
  const { t, lang } = useI18n();
  const info = dueInfo(d, today);
  if (d.closed) return <Tag tone="ok">{t('paid_off')}</Tag>;
  if (info.status === 'none') return null;
  if (info.status === 'overdue')
    return (
      <span className="od">
        {t('overdue')} · {formatDaysLate(info.daysLate, lang)}
      </span>
    );
  if (info.status === 'paid')
    return (
      <span>
        <span className="pd">{t('paid')}</span> · {t('next_due')} {formatDayMonth(info.due, lang)}
      </span>
    );
  const rel = formatDaysLeft(info.daysLeft, lang);
  return (
    <span>
      {'key' in rel ? t(rel.key) : `${t('due')} ${formatDayMonth(info.due, lang)} · ${rel.text}`}
    </span>
  );
}
