import { useState } from 'react';
import { Link } from 'react-router-dom';
import { openTabsDue, type Fund } from '@dft/core';
import type { TabRecord } from '@dft/api';
import { Button, Meter, Tag } from '@dft/ui';
import { useI18n } from '../lib/i18n';
import { SyncTag } from '../sync/SyncTag';
import { formatMoney } from '../lib/money';
import { useTabLine, useTabs } from './tabsData';
import { TabSheet } from './TabSheets';
import styles from './spend.module.css';

export function DueTag({ due }: { due: number }) {
  const { t } = useI18n();
  if (due < 0) return <Tag tone="ok">{t('tab_owes_you', { x: formatMoney(-due) })}</Tag>;
  return <Tag tone={due > 0 ? 'red' : 'ok'}>{t('tab_due_tag', { x: formatMoney(due) })}</Tag>;
}

function TabCard({ tab }: { tab: TabRecord }) {
  const { t } = useI18n();
  const line = useTabLine();
  const s = tab.summary;
  return (
    <Link to={`/spend/tabs/${tab.id}`} className={styles.tabCard} data-tab={tab.shop}>
      <span className={styles.tabTop}>
        <b className={styles.tabShop}>{tab.shop}</b>
        {tab.closed ? <Tag tone="mute">{t('tab_closed')}</Tag> : <DueTag due={s.due} />}
      </span>
      <span className="small muted">{line(tab)}</span>
      <SyncTag id={tab.id} inLink />
      {s.paid > 0 && (
        <>
          <Meter
            value={s.bought ? Math.min(1, s.paid / s.bought) : 0}
            level="good"
            label={tab.shop}
          />
          <span className={`${styles.tabTop} small`}>
            <span>{t('tab_bought_x', { x: formatMoney(s.bought) })}</span>
            <span style={{ color: 'var(--ok)' }}>
              {t('tab_paid_x', { x: formatMoney(s.paid) })}
            </span>
          </span>
        </>
      )}
    </Link>
  );
}

/** Spending: open tabs, closed tabs folded away, and "+ Open a tab". */
export function TabsSection({ funds }: { funds: readonly Fund[] }) {
  const { t } = useI18n();
  const { data: tabs = [] } = useTabs();
  const [adding, setAdding] = useState(false);
  const open = tabs.filter((x) => !x.closed);
  const closed = tabs.filter((x) => x.closed);
  return (
    <section className={styles.tabs} role="region" aria-labelledby="tabs-h" id="tabs">
      <h2 id="tabs-h">{t('tab_h')}</h2>
      <p className="small muted" style={{ marginTop: 0 }}>
        {t('tab_lead')}
      </p>
      {open.map((x) => (
        <TabCard key={x.id} tab={x} />
      ))}
      {closed.length > 0 && (
        <details className={styles.closedTabs}>
          <summary className="small muted">{t('tab_closed_n', { n: closed.length })}</summary>
          {closed.map((x) => (
            <TabCard key={x.id} tab={x} />
          ))}
        </details>
      )}
      <Button className={styles.wideBtn} onClick={() => setAdding(true)}>
        {t('tab_open_btn')}
      </Button>
      {adding && <TabSheet funds={funds} onClose={() => setAdding(false)} />}
    </section>
  );
}

/** Home: open tabs with money due, biggest first. Hidden when nothing is due. */
export function OpenTabsCard() {
  const { t } = useI18n();
  const line = useTabLine();
  const { data: tabs = [] } = useTabs();
  const live = tabs.filter((x) => !x.closed && x.summary.due > 0);
  if (!live.length) return null;
  const { count } = openTabsDue(live.map((x) => ({ closed: x.closed, due: x.summary.due })));
  const top = [...live].sort((a, b) => b.summary.due - a.summary.due).slice(0, 3);
  return (
    <section className={styles.homeTabs} role="region" aria-labelledby="home-tabs-h">
      <div className={styles.tabTop}>
        <h2 id="home-tabs-h" className={styles.homeTabsH}>
          {t('tab_home_h')}
        </h2>
        <Tag tone="red">{t('tab_open_n', { n: count })}</Tag>
      </div>
      {top.map((x) => (
        <div key={x.id} className={styles.homeTabRow}>
          <span>
            <Link to={`/spend/tabs/${x.id}`}>{x.shop}</Link>
            <span className="small muted" style={{ display: 'block' }}>
              {line(x)}
            </span>
          </span>
          <b className="num" style={{ color: 'var(--red)' }}>
            {formatMoney(x.summary.due)}
          </b>
        </div>
      ))}
      <Link to="/spend#tabs" className="small">
        {t('tab_see_all')}
      </Link>
    </section>
  );
}
