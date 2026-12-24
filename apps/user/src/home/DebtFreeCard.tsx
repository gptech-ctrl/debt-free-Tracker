import { Link } from 'react-router-dom';
import {
  comparePlan,
  debtFreeMonth,
  debtProgress,
  formatMonthLong,
  owedDebts,
  startOfDay,
} from '@dft/core';
import { Meter } from '@dft/ui';
import { useDebts, usePlanSettings } from '../debts/data';
import { useI18n } from '../lib/i18n';
import { formatMoney } from '../lib/money';
import styles from './home.module.css';

/** The month you can be debt-free, what is left and the share paid. Opens Debts. */
export function DebtFreeCard() {
  const { t, lang } = useI18n();
  const { data: debts = [] } = useDebts();
  const { settings } = usePlanSettings();
  const today = startOfDay();
  const fm = debtFreeMonth(
    comparePlan(debts, settings.extra, settings.strategy, today).plan,
    today,
  );
  const prog = debtProgress(debts);
  const pct =
    prog.paid + prog.owed > 0 ? Math.round((prog.paid / (prog.paid + prog.owed)) * 100) : 0;
  const left = owedDebts(debts).reduce((s, d) => s + d.balance, 0);
  return (
    <Link to="/debts" className={styles.hero} data-tour="debtfree">
      <span className={styles.lbl}>{fm ? t('free_by') : ''}</span>
      <h1 className={styles.big} style={fm ? undefined : { color: 'var(--red)' }}>
        {fm ? formatMonthLong(fm, lang) : t('free_never')}
      </h1>
      <span className={styles.heroSub}>{t('hm_owed_left', { x: formatMoney(left) })}</span>
      <Meter value={pct / 100} label={t('hm_pct', { n: pct })} />
      <span className={styles.pct}>{t('hm_pct', { n: pct })}</span>
      <span className="small">{t('hm_see_plan')}</span>
    </Link>
  );
}
