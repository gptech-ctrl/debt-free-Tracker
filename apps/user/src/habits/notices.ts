import { useEffect, useState } from 'react';
import { dueOn, moneyDateDue, startOfDay, toLocalISODate } from '@dft/core';
import { useReminders } from '../notifications/data';
import { useHabits, useSpendBudget, useSpends } from '../spend/data';

/** Whether today is salary day, and whether this month's Money Date is due. */
export function useHabitNotices() {
  const b = useSpendBudget();
  const { data: habits } = useHabits();
  const { data: rem } = useReminders();
  const today = startOfDay();
  return {
    payday:
      !!b?.salaryDay &&
      dueOn(today.getFullYear(), today.getMonth(), b.salaryDay).getTime() === today.getTime(),
    md: !!habits && !!rem && moneyDateDue(habits.money_dates, rem.money_date_day, today),
  };
}

const minutesNow = () => {
  const d = new Date();
  return d.getHours() * 60 + d.getMinutes();
};

/** After the evening reminder time, and no spend or "Nothing today" yet (spec §5.3, same rules
 * as the server's reminder). Answers how to say "Nothing today", or null when not asking. */
export function useEveningAsk() {
  const b = useSpendBudget();
  const { data: sent } = useSpends(b?.salaryDay ?? null);
  const { data: rem, save } = useReminders();
  const [mins, setMins] = useState(minutesNow);
  useEffect(() => {
    const id = setInterval(() => setMins(minutesNow()), 60_000);
    return () => clearInterval(id);
  }, []);
  if (!rem || !sent || !rem.evening) return null;
  const today = toLocalISODate(startOfDay());
  const [h, m] = (rem.evening_time === '19:00' ? '19:00' : '20:00').split(':').map(Number);
  if (mins < h! * 60 + m!) return null;
  if (rem.no_spend_on === today) return null;
  if (sent.some((x) => x.spentOn === today)) return null;
  return () => save({ no_spend_on: today });
}
