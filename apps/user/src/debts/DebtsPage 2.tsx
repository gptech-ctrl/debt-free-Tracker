import { NavLink, Navigate, Route, Routes } from 'react-router-dom';
import { useAuth } from '../auth/AuthProvider';
import { useI18n } from '../lib/i18n';
import { MyDebts } from './MyDebts';
import { PlanView } from './PlanView';
import { BreakdownView } from './BreakdownView';
import { CardsView } from './CardsView';
import styles from './debts.module.css';

/** Debts tab with its sub-views; switched-off views are hidden (§6). */
export function DebtsPage() {
  const { features } = useAuth();
  return (
    <Routes>
      <Route index element={<MyDebts />} />
      {features.payoff && <Route path="plan" element={<PlanView />} />}
      {features.breakdown && <Route path="breakdown" element={<BreakdownView />} />}
      {features.cards && <Route path="cards" element={<CardsView />} />}
      <Route path="*" element={<Navigate to="/debts" replace />} />
    </Routes>
  );
}

export function DebtsSubnav() {
  const { t } = useI18n();
  const { features } = useAuth();
  const items = [
    { to: '/debts', label: t('my_debts'), on: true },
    { to: '/debts/plan', label: t('payoff_plan'), on: features.payoff },
    { to: '/debts/breakdown', label: t('d_breakdown'), on: features.breakdown },
    { to: '/debts/cards', label: t('d_cards'), on: features.cards },
  ].filter((x) => x.on);
  if (items.length < 2) return null;
  return (
    <nav className={styles.subnav} aria-label={t('nav_debts')}>
      {items.map((x) => (
        <NavLink key={x.to} to={x.to} end>
          {x.label}
        </NavLink>
      ))}
    </nav>
  );
}
