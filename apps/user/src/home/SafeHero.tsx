import { Link } from 'react-router-dom';
import { formatDayMonth } from '@dft/core';
import { useI18n } from '../lib/i18n';
import { formatMoney } from '../lib/money';
import { useSafeToSpend, useSpendBudget } from '../spend/data';
import spend from '../spend/spend.module.css';
import styles from './home.module.css';

/** Home's first card: today's amount, how much of the cycle's money is left, + Expense. */
export function SafeHero() {
  const { t, lang } = useI18n();
  const b = useSpendBudget();
  const s = useSafeToSpend();
  if (b && !(b.income > 0))
    return (
      <div className={spend.safe} data-testid="safe-card">
        <div className="small">{t('sp_safe_h')}</div>
        <p>{t('hm_need_income')}</p>
        <Link className={spend.safeLink} to="/savings/budget">
          {t('hm_set_income')}
        </Link>
      </div>
    );
  if (!s) return null;
  const free = s.budget.needs + s.budget.wants;
  const part = free > 0 ? Math.min(1, Math.max(0, s.left / free)) : 0;
  return (
    <div className={spend.safe} data-testid="safe-card">
      <div className={styles.safeTop}>
        <div>
          <div className="small">{t('sp_safe_h')}</div>
          <b className={`num ${spend.safeNum}`}>{formatMoney(s.today)}</b>
        </div>
        <Link
          className={`${spend.safeLink} ${styles.safeAdd}`}
          to="/spend"
          aria-label={t('sp_add')}
        >
          + {t('hm_expense')}
        </Link>
      </div>
      <div className={styles.safeBar} aria-hidden="true">
        <i style={{ width: `${part * 100}%` }} />
      </div>
      <div className={`small ${styles.safeFacts}`}>
        <span>{t('hm_left', { x: formatMoney(s.left) })}</span>
        <span>
          {t('hm_to_salary', { n: s.cycle.daysLeft, d: formatDayMonth(s.cycle.end, lang) })}
        </span>
      </div>
      {s.billsDue > 0 && (
        <div className="small">{t('sp_safe_bills', { x: formatMoney(s.billsDue) })}</div>
      )}
    </div>
  );
}
