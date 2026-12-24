import { dueBoard, startOfDay } from '@dft/core';
import { Avatar, Button, EmptyState, Hero } from '@dft/ui';
import { Link } from 'react-router-dom';
import { usePhoto } from '../sync/usePhoto';
import { useAuth } from '../auth/AuthProvider';
import { useBills } from '../bills/data';
import { useDebts } from '../debts/data';
import { useSheets } from '../debts/sheets';
import { useI18n } from '../lib/i18n';
import { Loader } from '../lib/Loader';
import { NeedsNet } from '../lib/NeedsNet';
import { useOnline } from '../lib/online';
import { useSample } from '../lib/sample';
import { useGoals, useInvestments } from '../savings/data';
import { ComingUp } from './ComingUp';
import { DebtFreeCard } from './DebtFreeCard';
import { MoneyGrid } from './MoneyGrid';
import { MonthGlance } from './MonthlySpend';
import { NoticeStrip } from './NoticeStrip';
import { OverdueCard } from './OverdueCard';
import { QuickTools } from './QuickTools';
import { SafeHero } from './SafeHero';
import styles from './home.module.css';

/** Home: safe to spend, money, a notice, overdue, coming up, the month, the debt-free card. */
export function Home() {
  const { t } = useI18n();
  const { features, profile } = useAuth();
  const listQ = useDebts();
  const { data: invs = [] } = useInvestments();
  const { data: goals = [] } = useGoals();
  const { data: bills = [] } = useBills(null);
  const { open } = useSheets();
  const sample = useSample();
  const online = useOnline();
  const photo = usePhoto(profile);

  if (!listQ.data) return <Loader queries={[listQ]} variant="hero" />;
  const all = listQ.data;
  const board = dueBoard({
    debts: all,
    bills,
    investments: features.invest ? invs : [],
    today: startOfDay(),
  });
  const hour = new Date().getHours();
  const name = (profile?.fullName ?? '').trim();
  const first = name.split(/\s+/)[0] ?? '';
  const top = (hasSample: boolean) => (
    <>
      <Hero
        start={
          <div className={styles.hello}>
            <Link to="/more" className={styles.avatar}>
              <Avatar name={name} src={photo} size={40} />
              <span className="sr-only">{t('dr_menu')}</span>
            </Link>
            {first && (
              <p className={styles.greet}>
                {t(hour < 12 ? 'hm_morning' : hour < 17 ? 'hm_afternoon' : 'hm_evening', {
                  name: first,
                })}
              </p>
            )}
          </div>
        }
      >
        <SafeHero />
      </Hero>
      <MoneyGrid />
      <NoticeStrip sample={hasSample} />
    </>
  );
  const dues = (
    <>
      <OverdueCard board={board} />
      <ComingUp board={board} />
    </>
  );

  if (!all.length)
    return (
      <>
        {top(false)}
        {(board.overdue.length > 0 || board.coming.length > 0) && dues}
        <EmptyState
          level={1}
          title={t('empty_t')}
          actions={
            <>
              <Button variant="primary" onClick={() => open({ kind: 'add' })}>
                {t('add_first')}
              </Button>
              <Button disabled={!online} onClick={() => void sample.load()}>
                {t('load_sample')}
              </Button>
              <NeedsNet />
            </>
          }
        >
          {t('empty_p')}
        </EmptyState>
        <MonthGlance />
        <QuickTools />
      </>
    );

  const hasSample =
    all.some((d) => d.isSample) || invs.some((x) => x.isSample) || goals.some((g) => g.isSample);
  return (
    <>
      {top(hasSample)}
      {dues}
      <MonthGlance />
      <DebtFreeCard />
    </>
  );
}
