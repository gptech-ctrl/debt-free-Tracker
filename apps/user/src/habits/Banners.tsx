import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { dueOn, moneyDateDue, startOfDay, toLocalISODate } from '@dft/core';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { fetchReminderSettings, saveReminderSettings } from '@dft/api';
import { useToast } from '@dft/ui';
import { errorKey } from '../lib/errors';
import { useOutbox } from '../lib/outbox';
import { useAuth } from '../auth/AuthProvider';
import { useI18n } from '../lib/i18n';
import { supabase } from '../lib/supabase';
import { useHabits, useSpendBudget, useSpends } from '../spend/data';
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

const minutesNow = () => {
  const d = new Date();
  return d.getHours() * 60 + d.getMinutes();
};

/** Home, after the evening reminder time: "Did you spend anything today?" unless a spend is in
 * for today or "Nothing today" was tapped (spec §5.3, same rules as the server's reminder). */
export function EveningBanner() {
  const { t } = useI18n();
  const toast = useToast();
  const qc = useQueryClient();
  const uid = useAuth().session?.user.id;
  const b = useSpendBudget();
  const { data: sent } = useSpends(b?.salaryDay ?? null);
  const queued = useOutbox(uid);
  const key = ['reminders', uid];
  const { data: rem } = useQuery({
    queryKey: key,
    queryFn: () => fetchReminderSettings(supabase!, uid!),
    enabled: !!uid && !!supabase,
  });
  const [mins, setMins] = useState(minutesNow);
  useEffect(() => {
    const id = setInterval(() => setMins(minutesNow()), 60_000);
    return () => clearInterval(id);
  }, []);
  if (!rem || !sent || !uid || !supabase || !rem.evening) return null;
  const today = toLocalISODate(startOfDay());
  const [h, m] = (rem.evening_time === '19:00' ? '19:00' : '20:00').split(':').map(Number);
  if (mins < h! * 60 + m!) return null;
  if (rem.no_spend_on === today) return null;
  if ([...sent, ...queued].some((x) => x.spentOn === today)) return null;
  const client = supabase;
  async function nothing() {
    const next = { ...rem!, no_spend_on: today };
    qc.setQueryData(key, next);
    try {
      await saveReminderSettings(client, uid!, next);
      toast.show(t('ev_none_toast'));
    } catch (e) {
      qc.setQueryData(key, rem);
      toast.show(t(errorKey(e)));
    }
  }
  return (
    <div className={`${styles.banner} ${styles.evening}`} role="status">
      <span>
        <b>{t('ev_h')}</b> {t('ev_p')}
      </span>
      <span className={styles.evActs}>
        <Link to="/spend?add=today">+ {t('ev_add')}</Link>
        <button type="button" className={styles.evNone} onClick={() => void nothing()}>
          {t('ev_none')}
        </button>
      </span>
    </div>
  );
}
