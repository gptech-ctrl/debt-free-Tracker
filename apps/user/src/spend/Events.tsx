import { useState } from 'react';
import { Link } from 'react-router-dom';
import { budgetLevel } from '@dft/core';
import type { EventRecord } from '@dft/api';
import { Button, Meter, Tag } from '@dft/ui';
import { useI18n } from '../lib/i18n';
import { SyncTag } from '../sync/SyncTag';
import { formatMoney } from '../lib/money';
import { useEventLine, useEvents } from './eventsData';
import { EventSheet } from './EventSheet';
import styles from './spend.module.css';

export function EventCard({ e }: { e: EventRecord }) {
  const { t } = useI18n();
  const line = useEventLine();
  const hasBudget = e.budget != null && e.budget > 0;
  const ratio = hasBudget ? e.spent / e.budget! : 0;
  const over = hasBudget && e.spent > e.budget!;
  return (
    <Link to={`/spend/events/${e.id}`} className={styles.tabCard} data-event={e.name}>
      <span className={styles.tabTop}>
        <b className={styles.tabShop}>{e.name}</b>
        {e.closed ? (
          <Tag tone="mute">{t('evn_closed')}</Tag>
        ) : (
          <b className="num">{formatMoney(e.spent)}</b>
        )}
      </span>
      <span className="small muted">{line(e)}</span>
      <SyncTag id={e.id} inLink />
      {hasBudget && (
        <>
          <Meter value={Math.min(1, ratio)} level={budgetLevel(ratio)} label={e.name} />
          <span className={`${styles.tabTop} small`}>
            <span>{t('evn_budget_x', { x: formatMoney(e.budget!) })}</span>
            <span style={{ color: over ? 'var(--red)' : undefined }}>
              {over
                ? t('evn_over', { x: formatMoney(e.spent - e.budget!) })
                : t('evn_left', { x: formatMoney(e.budget! - e.spent) })}
            </span>
          </span>
        </>
      )}
    </Link>
  );
}

/** Spending: open events, closed ones folded away, and "+ New event". */
export function EventsSection() {
  const { t } = useI18n();
  const { events } = useEvents();
  const [adding, setAdding] = useState(false);
  const open = events.filter((x) => !x.closed);
  const closed = events.filter((x) => x.closed);
  return (
    <section className={styles.tabs} role="region" aria-labelledby="events-h" id="events">
      <h2 id="events-h">{t('evn_h')}</h2>
      <p className="small muted" style={{ marginTop: 0 }}>
        {events.length ? t('evn_lead') : t('evn_none')}
      </p>
      {open.map((x) => (
        <EventCard key={x.id} e={x} />
      ))}
      {closed.length > 0 && (
        <details className={styles.closedTabs}>
          <summary className="small muted">
            {closed.length === 1 ? t('evn_closed_1') : t('evn_closed_n', { n: closed.length })}
          </summary>
          {closed.map((x) => (
            <EventCard key={x.id} e={x} />
          ))}
        </details>
      )}
      <Button className={styles.wideBtn} onClick={() => setAdding(true)}>
        {t('evn_new')}
      </Button>
      {adding && <EventSheet onClose={() => setAdding(false)} />}
    </section>
  );
}
