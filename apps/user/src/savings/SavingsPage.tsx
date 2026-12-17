import { useEffect } from 'react';
import { NavLink, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import type { FeatureKey } from '@dft/api';
import { useAuth } from '../auth/AuthProvider';
import { useI18n } from '../lib/i18n';
import { useSavingsSettings } from './data';
import { Loader } from '../lib/Loader';
import { InvestmentsView } from './InvestmentsView';
import { GoalsView } from './GoalsView';
import { RetirementView } from './RetirementView';
import { CompareView } from './CompareView';
import { BudgetView } from './BudgetView';
import styles from '../debts/debts.module.css';

const TABS: readonly {
  key: string;
  path: string;
  flag: FeatureKey;
  label: 'w_invest' | 'w_goals' | 'w_retire' | 'w_compare' | 'w_budget';
}[] = [
  { key: 'invest', path: 'investments', flag: 'invest', label: 'w_invest' },
  { key: 'goals', path: 'goals', flag: 'goals', label: 'w_goals' },
  { key: 'retire', path: 'retirement', flag: 'retire', label: 'w_retire' },
  { key: 'compare', path: 'compare', flag: 'compare', label: 'w_compare' },
  { key: 'budget', path: 'budget', flag: 'budget', label: 'w_budget' },
];

/** Savings tab: sub-views switched off are hidden; reopens the last one used (§6, §12). */
export function SavingsPage() {
  const { features } = useAuth();
  const { data, save, query } = useSavingsSettings();
  const loc = useLocation();
  const on = TABS.filter((x) => features[x.flag]);
  const current = on.find((x) => loc.pathname.startsWith(`/savings/${x.path}`));
  useEffect(() => {
    if (current && data && data.lastTab !== current.key) save({ lastTab: current.key });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [current?.key, !!data]);
  if (!on.length) return <Navigate to="/" replace />;
  const last = on.find((x) => x.key === data?.lastTab) ?? on[0]!;
  const views: Record<string, React.ReactNode> = {
    invest: <InvestmentsView />,
    goals: <GoalsView />,
    retire: <RetirementView />,
    compare: <CompareView />,
    budget: <BudgetView />,
  };
  return (
    <Routes>
      <Route
        index
        element={
          // Reopen the last tab; if settings can't be read, just open the first one.
          data || query.isError ? <Navigate to={last.path} replace /> : <Loader queries={[query]} />
        }
      />
      {on.map((x) => (
        <Route key={x.key} path={x.path} element={views[x.key]} />
      ))}
      <Route path="*" element={<Navigate to="/savings" replace />} />
    </Routes>
  );
}

export function SavingsSubnav() {
  const { t } = useI18n();
  const { features } = useAuth();
  const on = TABS.filter((x) => features[x.flag]);
  if (on.length < 2) return null;
  return (
    <nav className={styles.subnav} aria-label={t('nav_wealth')}>
      {on.map((x) => (
        <NavLink key={x.key} to={`/savings/${x.path}`}>
          {t(x.label)}
        </NavLink>
      ))}
    </nav>
  );
}
