import { useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { openTabsDue } from '@dft/core';
import { Button, Note } from '@dft/ui';
import { useAuth } from '../auth/AuthProvider';
import { useCardBillsDue } from '../debts/cardBills';
import { EveningBanner, MoneyDateBanner, PaydayBanner } from '../habits/Banners';
import { useEveningAsk, useHabitNotices } from '../habits/notices';
import habits from '../habits/habits.module.css';
import { useI18n } from '../lib/i18n';
import { formatMoney } from '../lib/money';
import { useOnline } from '../lib/online';
import { useSample } from '../lib/sample';
import { useTabs } from '../spend/tabsData';
import { CardBills } from './CardBills';
import styles from './home.module.css';

/** Home's notices, most urgent first: one shows, "+N more" opens the rest. */
export function NoticeStrip({ sample }: { sample: boolean }) {
  const { t } = useI18n();
  const { announcement } = useAuth();
  const cardsDue = useCardBillsDue();
  const ask = useEveningAsk();
  const { payday, md } = useHabitNotices();
  const { data: tabs = [] } = useTabs();
  const samples = useSample();
  const online = useOnline();
  const [all, setAll] = useState(false);
  const owed = openTabsDue(tabs.map((x) => ({ closed: x.closed, due: x.summary.due })));
  const list: [string, ReactNode][] = [];
  const add = (show: unknown, id: string, node: ReactNode) => show && list.push([id, node]);
  add(announcement, 'ann', <Note tone="announcement">{announcement}</Note>);
  add(cardsDue.length, 'cards', <CardBills />);
  add(ask, 'evening', ask && <EveningBanner nothing={ask} />);
  add(payday, 'payday', <PaydayBanner />);
  add(md, 'md', <MoneyDateBanner />);
  add(
    owed.total > 0,
    'tabs',
    <div className={habits.banner} role="status">
      <span>{t('hm_tabs_due', { x: formatMoney(owed.total) })}</span>
      <Link to="/spend#tabs">{t('tab_see_all')}</Link>
    </div>,
  );
  add(
    sample,
    'sample',
    <Note
      action={
        <Button size="sm" disabled={!online} onClick={() => void samples.clear()}>
          {t('clear_sample')}
        </Button>
      }
    >
      {t('sample_note')}
    </Note>,
  );
  if (!list.length) return null;
  return (
    <div className={styles.notices}>
      {(all ? list : list.slice(0, 1)).map(([id, node]) => (
        <div key={id}>{node}</div>
      ))}
      {list.length > 1 && (
        <button
          type="button"
          className={styles.more}
          aria-expanded={all}
          onClick={() => setAll(!all)}
        >
          {all ? t('hm_less') : t('hm_more_n', { n: list.length - 1 })}
        </button>
      )}
    </div>
  );
}
