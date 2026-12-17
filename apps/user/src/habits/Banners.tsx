import { Link } from 'react-router-dom';
import { dueOn, moneyDateDue, startOfDay } from '@dft/core';
import { useQuery } from '@tanstack/react-query';
import { fetchReminderSettings } from '@dft/api';
import { useAuth } from '../auth/AuthProvider';
import { useI18n } from '../lib/i18n';
import { supabase } from '../lib/supabase';
import { useHabits, useSpendBudget } from '../spend/data';
import styles from './habits.module.css';

/** Home: "Salary day!" on salary day, and the Money Date once it's due this month. */
export function HabitBanners() {
  const { t } = useI18n();
  const uid = useAuth().session?.user.id;
  const b = useSpendBudget();
  const { data: habits } = useHabits();
  const { data: rem } = useQuery({
    queryKey: ['reminders', uid],
    queryFn: () => fetchReminderSettings(supabase!, uid!),
    enabled: !!uid && !!supabase,
  });
  const today = startOfDay();
  const payday =
    !!b?.salaryDay &&
    dueOn(today.getFullYear(), today.getMonth(), b.salaryDay).getTime() === today.getTime();
  const md = !!habits && !!rem && moneyDateDue(habits.money_dates, rem.money_date_day, today);
  if (!payday && !md) return null;
  return (
    <>
      {payday && (
        <div className={styles.banner} role="status">
          <span>
            <b>{t('hb_payday')}</b> {t('hb_payday_p')}
          </span>
          <Link to="/debts">{t('hb_payday_go')}</Link>
        </div>
      )}
      {md && (
        <div className={styles.banner} role="status">
          <span>
            <b>{t('md_h')}</b> {t('hb_md_p')}
          </span>
          <Link to="/money-date">{t('hb_md_go')}</Link>
        </div>
      )}
    </>
  );
}
