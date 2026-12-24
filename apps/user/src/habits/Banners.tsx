import { Link } from 'react-router-dom';
import { useToast } from '@dft/ui';
import { useI18n } from '../lib/i18n';
import styles from './habits.module.css';

export function PaydayBanner() {
  const { t } = useI18n();
  return (
    <div className={styles.banner} role="status">
      <span>
        <b>{t('hb_payday')}</b> {t('hb_payday_p')}
      </span>
      <Link to="/debts">{t('hb_payday_go')}</Link>
    </div>
  );
}

export function MoneyDateBanner() {
  const { t } = useI18n();
  return (
    <div className={styles.banner} role="status">
      <span>
        <b>{t('md_h')}</b> {t('hb_md_p')}
      </span>
      <Link to="/money-date">{t('hb_md_go')}</Link>
    </div>
  );
}

/** "Did you spend anything today?" */
export function EveningBanner({ nothing }: { nothing: () => Promise<unknown> }) {
  const { t } = useI18n();
  const toast = useToast();
  async function none() {
    if (await nothing()) toast.show(t('ev_none_toast'));
  }
  return (
    <div className={`${styles.banner} ${styles.evening}`} role="status">
      <span>
        <b>{t('ev_h')}</b> {t('ev_p')}
      </span>
      <span className={styles.evActs}>
        <Link to="/spend?add=today">+ {t('ev_add')}</Link>
        <button type="button" className={styles.evNone} onClick={() => void none()}>
          {t('ev_none')}
        </button>
      </span>
    </div>
  );
}
