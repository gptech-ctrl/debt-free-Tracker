import { Link } from 'react-router-dom';
import { Icon } from '@dft/ui';
import { useI18n } from '../lib/i18n';
import { useUnread } from './data';
import styles from './notifications.module.css';

/** Header bell: opens the inbox; a dot with the count when something is unread. */
export function Bell() {
  const { t } = useI18n();
  const n = useUnread().data ?? 0;
  const label = n ? t('nt_bell_n', { n }) : t('nt_title');
  return (
    <Link to="/notifications" className={styles.bell} aria-label={label} title={label}>
      <Icon name="reminders" size={22} />
      {n > 0 && (
        <span className={styles.count} aria-hidden="true">
          {n > 9 ? '9+' : n}
        </span>
      )}
    </Link>
  );
}
