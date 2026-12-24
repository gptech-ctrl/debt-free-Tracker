import { Link } from 'react-router-dom';
import { formatDayMonth, type DueBoard } from '@dft/core';
import { List, Row } from '@dft/ui';
import { useI18n } from '../lib/i18n';
import { formatMoney } from '../lib/money';
import styles from './home.module.css';

/** The next three dues within 15 days. */
export function ComingUp({ board }: { board: DueBoard }) {
  const { t, lang } = useI18n();
  if (!board.coming.length) return null;
  return (
    <section className={styles.dueCard} aria-labelledby="hm-coming-h">
      <div className={styles.dueHead}>
        <h2 id="hm-coming-h">{t('hm_coming')}</h2>
        <Link to="/due" className="small">
          {t('see_all')}
        </Link>
      </div>
      <List>
        {board.coming.slice(0, 3).map((x, i) => (
          <Row
            key={`${x.kind}-${x.id}-${x.key}`}
            index={i}
            title={x.name}
            subtitle={formatDayMonth(x.date, lang)}
            right={<span className="num">{formatMoney(x.amount)}</span>}
          />
        ))}
      </List>
    </section>
  );
}
