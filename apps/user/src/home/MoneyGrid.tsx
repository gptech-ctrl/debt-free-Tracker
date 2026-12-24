import { Link } from 'react-router-dom';
import type { Key } from '@dft/i18n';
import { Icon, type IconName } from '@dft/ui';
import { useAuth } from '../auth/AuthProvider';
import { useI18n } from '../lib/i18n';
import styles from './home.module.css';

/** Money: the places people open most, one tap from Home. */
export function MoneyGrid() {
  const { t } = useI18n();
  const { features } = useAuth();
  const all: { to: string; icon: IconName; label: Key; on?: boolean }[] = [
    { to: '/debts/cards', icon: 'card', label: 'hm_g_cards', on: features.cards },
    { to: '/debts', icon: 'loan', label: 'hm_g_loans' },
    { to: '/bills', icon: 'receipt', label: 'hm_g_bills' },
    { to: '/savings', icon: 'savings', label: 'hm_g_savings' },
    { to: '/spend#events', icon: 'goal', label: 'hm_g_events' },
    { to: '/report', icon: 'prepay', label: 'hm_g_report' },
    { to: '/calendar', icon: 'calendar', label: 'hm_g_cal', on: features.calendar },
    { to: '/emi', icon: 'emi', label: 'hm_g_emi', on: features.emi },
  ];
  return (
    <section className={styles.money} aria-labelledby="hm-money-h">
      <h2 id="hm-money-h">{t('hm_money')}</h2>
      <ul>
        {all
          .filter((x) => x.on !== false)
          .map((x) => (
            <li key={x.to}>
              <Link to={x.to}>
                <Icon name={x.icon} size={22} />
                <span>{t(x.label)}</span>
              </Link>
            </li>
          ))}
      </ul>
    </section>
  );
}
