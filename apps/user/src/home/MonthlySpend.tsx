import { monthlySpend, startOfDay } from '@dft/core';
import { Panel, VBars } from '@dft/ui';
import { useI18n } from '../lib/i18n';
import { formatCompact, formatMoney } from '../lib/money';
import { useSpendBudget, useSpends } from '../spend/data';
import styles from './home.module.css';

/** Home: what was spent in each of the last six salary months. Hidden until there is a spend. */
export function MonthlySpend() {
  const { t, locale } = useI18n();
  const b = useSpendBudget();
  const { data: spends } = useSpends(b?.salaryDay ?? null);
  if (!b || !spends) return null;
  const fmt = new Intl.DateTimeFormat(locale, { month: 'short' });
  const months = monthlySpend(spends, startOfDay(), b.salaryDay).map((m) => ({
    name: fmt.format(m.month),
    total: m.total,
  }));
  if (!months.some((m) => m.total)) return null;
  return (
    <Panel>
      <div className={styles.spentHead}>
        <h2>{t('hm_spent_h')}</h2>
        <span className="small muted">{t('hm_spent_sub')}</span>
      </div>
      <VBars
        label={`${t('hm_spent_h')}: ${months.map((m) => `${m.name} ${formatMoney(m.total)}`).join(', ')}`}
        bars={months.map((m, i) => ({
          label: m.name,
          value: m.total,
          display: formatCompact(m.total),
          color: i === months.length - 1 ? 'var(--fill)' : 'var(--field-line)',
        }))}
      />
    </Panel>
  );
}
