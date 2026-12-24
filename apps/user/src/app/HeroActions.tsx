import { Icon } from '@dft/ui';
import { useI18n } from '../lib/i18n';
import { Bell } from '../notifications/Bell';
import styles from './HeroActions.module.css';

/** Phones: help, bell and add on every screen's hero, where the old header had them. */
export function HeroActions({ onHelp, onAdd }: { onHelp: () => void; onAdd: () => void }) {
  const { t } = useI18n();
  return (
    <div className={styles.actions}>
      <button type="button" aria-label={t('hp_btn')} onClick={onHelp} data-tour="help">
        <Icon name="help" size={22} />
      </button>
      <Bell />
      <button
        type="button"
        aria-label={t('add')}
        aria-haspopup="dialog"
        onClick={onAdd}
        data-tour="add"
      >
        <Icon name="plus" size={22} strokeWidth={2.2} />
      </button>
    </div>
  );
}
