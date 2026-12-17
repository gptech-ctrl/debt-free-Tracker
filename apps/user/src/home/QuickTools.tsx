import { Link } from 'react-router-dom';
import type { Key } from '@dft/i18n';
import { useAuth } from '../auth/AuthProvider';
import { useI18n } from '../lib/i18n';
import styles from './home.module.css';

/** Money tools, one tap from Home. */
export function QuickTools() {
  const { t } = useI18n();
  const { features } = useAuth();
  type Item = { to: string; label: Key; sub: Key; on?: boolean };
  const all: Item[] = [
    { to: '/spend', label: 'sp_h', sub: 'hm_t_spend' },
    { to: '/report', label: 'rp_h', sub: 'hm_t_report' },
    { to: '/tools/rules', label: 'tl_rules', sub: 'hm_t_rules' },
    { to: '/tools/loan', label: 'tl_loan', sub: 'hm_t_loan' },
    { to: '/tools/small', label: 'tl_small', sub: 'hm_t_small' },
    { to: '/tools/hike', label: 'tl_hike', sub: 'hm_t_hike' },
    { to: '/emi', label: 'emi_calc', sub: 'hm_t_emi', on: features.emi },
    { to: '/prepay', label: 'prepay', sub: 'hm_t_prepay', on: features.prepay },
    { to: '/money-date', label: 'md_h', sub: 'hm_t_md' },
    { to: '/learn', label: 'lr_h', sub: 'hm_t_learn' },
  ];
  const items = all.filter((x) => x.on !== false);
  return (
    <section className={styles.tools} aria-labelledby="hm-tools-h" data-testid="home-tools">
      <h2 id="hm-tools-h">{t('hm_tools_h')}</h2>
      <ul>
        {items.map((x) => (
          <li key={x.to}>
            <Link to={x.to}>
              <b>{t(x.label)}</b>
              <span className="small muted">{t(x.sub)}</span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
