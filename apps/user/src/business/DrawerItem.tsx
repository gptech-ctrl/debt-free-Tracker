import { DrawerItem } from '@dft/ui';
import { useI18n } from '../lib/i18n';
import { useProjects } from './data';
import styles from './business.module.css';

/** "Business tracker" in the menu, with a dot counting partners' changes not yet seen (§6.7). */
export function BusinessDrawerItem({ onClick }: { onClick: () => void }) {
  const { t } = useI18n();
  const { data } = useProjects({ live: false });
  const n = (data ?? []).reduce((a, p) => a + p.unseen, 0);
  return (
    <DrawerItem
      icon="business"
      label={t('f_business')}
      sub={t('mo_biz_s')}
      chevron
      right={n > 0 ? <span className={styles.dot}>{t('bz_new_n', { n })}</span> : undefined}
      onClick={onClick}
    />
  );
}
