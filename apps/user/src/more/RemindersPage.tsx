import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  fetchReminderSettings,
  removePushSubscription,
  saveReminderSettings,
  savePushSubscription,
  sendTestNotification,
  type ReminderSettings,
} from '@dft/api';
import { buildIcs, startOfDay } from '@dft/core';
import {
  Button,
  ButtonRow,
  ChipGroup,
  Field,
  Note,
  PageTitle,
  Panel,
  Switch,
  useToast,
} from '@dft/ui';
import { useAuth } from '../auth/AuthProvider';
import { useDebts } from '../debts/data';
import { useInvestments } from '../savings/data';
import { useI18n } from '../lib/i18n';
import { Loader } from '../lib/Loader';
import { supabase } from '../lib/supabase';
import { isIOS, isStandalone, pushPermission, subscribePush, unsubscribePush } from '../lib/sw';
import styles from './more.module.css';
import { errorKey } from '../lib/errors';

const vapid = import.meta.env.VITE_VAPID_PUBLIC_KEY as string | undefined;
const localTz = () => {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Kolkata';
  } catch {
    return 'Asia/Kolkata';
  }
};

/** Drawer → Reminders: web push and calendar export (§7.11 item 8, §13). */
export function RemindersPage() {
  const { t } = useI18n();
  const { session } = useAuth();
  const toast = useToast();
  const qc = useQueryClient();
  const uid = session?.user.id;
  const key = ['reminders', uid];
  const remQ = useQuery({
    queryKey: key,
    queryFn: () => fetchReminderSettings(supabase!, uid!),
    enabled: !!uid,
  });
  const s = remQ.data;
  const { data: debts = [] } = useDebts();
  const { data: investments = [] } = useInvestments();
  // Why notifications can't be used here, if they can't: blocked by the user, or not supported.
  const [block, setBlock] = useState<'denied' | 'unsupported' | null>(() =>
    pushPermission() === 'denied' ? 'denied' : null,
  );
  if (!s || !uid || !supabase)
    return (
      <>
        <PageTitle>{t('dr_rem')}</PageTitle>
        <Loader queries={[remQ]} variant="form" />
      </>
    );
  const client = supabase;

  const save = async (next: ReminderSettings, note = true) => {
    qc.setQueryData(key, next);
    try {
      await saveReminderSettings(client, uid, next);
      if (note) toast.show(t('rem_saved'));
    } catch (e) {
      qc.setQueryData(key, s);
      toast.show(t(errorKey(e)));
    }
  };

  const recheck = () => {
    const now = pushPermission();
    setBlock(now === 'denied' ? 'denied' : null);
    if (now === 'denied') toast.show(t('pd_still_blocked'));
  };

  async function togglePush(on: boolean) {
    if (!on) {
      const endpoint = await unsubscribePush();
      if (endpoint) await removePushSubscription(client, endpoint).catch(() => {});
      return save({ ...s!, push: false });
    }
    const r = await subscribePush(vapid);
    if (!r.ok) {
      if (r.reason === 'failed') return toast.show(t('rem_sub_failed'));
      return setBlock(r.reason);
    }
    try {
      await savePushSubscription(client, r.sub, navigator.userAgent);
    } catch (e) {
      return toast.show(t(errorKey(e)));
    }
    await save({ ...s!, push: true, tz: localTz() });
  }

  function exportIcs() {
    const ics = buildIcs(debts, investments, s!.days_before, startOfDay());
    const url = URL.createObjectURL(new Blob([ics], { type: 'text/calendar' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = 'debt-free-reminders.ics';
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  const days = [0, 1, 2, 3] as const;
  return (
    <>
      <PageTitle lead={t('rem_lead')}>{t('dr_rem')}</PageTitle>
      <div className={styles.wrap}>
        <Panel>
          {isIOS() && !isStandalone() && <Note>{t('rem_ios')}</Note>}
          {block && (
            <section aria-labelledby="pd-push-h" className={styles.blocked}>
              <h2 id="pd-push-h">{t(block === 'denied' ? 'pd_push_h' : 'pd_unsup_h')}</h2>
              {block === 'denied' ? (
                <>
                  <p>{t('pd_push_why')}</p>
                  <p>{t('pd_push_how')}</p>
                </>
              ) : (
                <p>{t('pd_unsup_why')}</p>
              )}
              <p className="small muted">{t('pd_push_manual')}</p>
              <ButtonRow>
                <Button variant="primary" onClick={exportIcs}>
                  {t('pd_push_ics')}
                </Button>
                {block === 'denied' && <Button onClick={recheck}>{t('pd_check')}</Button>}
              </ButtonRow>
            </section>
          )}
          <div className={styles.phrow} style={{ justifyContent: 'space-between' }}>
            <span>{t('rem_push')}</span>
            <Switch label={t('rem_push')} checked={s.push} onChange={(on) => void togglePush(on)} />
          </div>
          <div className={styles.stack} style={{ marginTop: 12 }}>
            <ChipGroup
              label={t('rem_days')}
              value={String(s.days_before) as '0' | '1' | '2' | '3'}
              onChange={(v) => void save({ ...s, days_before: Number(v) as 0 | 1 | 2 | 3 })}
              options={days.map((n) => ({
                value: String(n) as '0' | '1' | '2' | '3',
                label: n === 0 ? t('rem_day0') : n === 1 ? t('rem_day1') : t('rem_dayn', { n }),
              }))}
            />
            <Field label={t('rem_time')}>
              <input
                type="time"
                step={1800}
                value={s.time}
                onChange={(e) =>
                  e.target.value && void save({ ...s, time: e.target.value, tz: localTz() })
                }
              />
            </Field>
            <div className={styles.phrow} style={{ justifyContent: 'space-between' }}>
              <span>{t('rem_goals')}</span>
              <Switch
                label={t('rem_goals')}
                checked={s.goals}
                onChange={(on) => void save({ ...s, goals: on })}
              />
            </div>
            {(
              [
                ['payday', 'rem_payday_t'],
                ['morning', 'rem_morning_t'],
                ['money_date', 'rem_md_t'],
              ] as const
            ).map(([k, label]) => (
              <div key={k} className={styles.phrow} style={{ justifyContent: 'space-between' }}>
                <span>{t(label)}</span>
                <Switch
                  label={t(label)}
                  checked={s[k]}
                  onChange={(on) => void save({ ...s, [k]: on })}
                />
              </div>
            ))}
            <div className={styles.phrow} style={{ justifyContent: 'space-between' }}>
              <span>{t('rem_ev_t')}</span>
              <Switch
                label={t('rem_ev_t')}
                checked={s.evening}
                onChange={(on) => void save({ ...s, evening: on, tz: localTz() })}
              />
            </div>
            {s.evening && (
              <ChipGroup
                label={t('rem_ev_time')}
                value={s.evening_time}
                onChange={(v) => void save({ ...s, evening_time: v, tz: localTz() })}
                options={[
                  { value: '19:00', label: t('rem_7pm') },
                  { value: '20:00', label: t('rem_8pm') },
                ]}
              />
            )}
            {(
              [
                ['month_end', 'rem_me_t'],
                ['biz_bills', 'rem_bb_t'],
              ] as const
            ).map(([k, label]) => (
              <div key={k} className={styles.phrow} style={{ justifyContent: 'space-between' }}>
                <span>{t(label)}</span>
                <Switch
                  label={t(label)}
                  checked={s[k]}
                  onChange={(on) => void save({ ...s, [k]: on })}
                />
              </div>
            ))}
            <p className="small muted" style={{ margin: 0 }}>
              {t('rem_habits_note')} {t('rem_bell_note')}
            </p>
            <Field label={t('rem_md_day')}>
              <select
                value={s.money_date_day}
                onChange={(e) => void save({ ...s, money_date_day: Number(e.target.value) })}
              >
                {Array.from({ length: 28 }, (_, i) => (
                  <option key={i + 1} value={i + 1}>
                    {i + 1}
                  </option>
                ))}
              </select>
            </Field>
          </div>
          <ButtonRow>
            <Button
              disabled={!s.push}
              onClick={() =>
                void sendTestNotification(client).then((ok) =>
                  toast.show(t(ok ? 'rem_test_sent' : 'rem_test_failed')),
                )
              }
            >
              {t('rem_test')}
            </Button>
          </ButtonRow>
        </Panel>
        <Panel>
          <h2>{t('rem_ics')}</h2>
          <p className="small muted">{t('rem_ics_p')}</p>
          <Button onClick={exportIcs}>{t('rem_ics')}</Button>
        </Panel>
      </div>
    </>
  );
}
