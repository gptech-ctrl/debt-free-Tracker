import { useState } from 'react';
import { debtProgress, formatMonthLong, salaryStreak, startOfDay, type Debt } from '@dft/core';
import { Button, ButtonRow, Checkbox, Panel, StatTile, StatTiles, useToast } from '@dft/ui';
import { useI18n } from '../lib/i18n';
import { formatMoney } from '../lib/money';
import { progressImage, shareImage, type ShareLine } from './share';
import styles from './habits.module.css';

/** Home → Your progress: payments, salary-day streak, debt-free date, with a share image. */
export function ProgressCard({
  debts,
  freeBy,
  sooner,
  salaryDay,
}: {
  debts: readonly Debt[];
  freeBy: Date | null;
  sooner: number | null;
  salaryDay: number | null;
}) {
  const { t, lang } = useI18n();
  const toast = useToast();
  const [amounts, setAmounts] = useState(false);
  const [busy, setBusy] = useState(false);
  const p = debtProgress(debts);
  const streak = salaryDay ? salaryStreak(debts, salaryDay, startOfDay()) : null;
  if (!p.payments && !p.closed) return null;

  async function share() {
    setBusy(true);
    const lines: ShareLine[] = [
      { label: t('pg_payments'), value: String(p.payments) },
      ...(amounts ? [{ label: t('pg_paid'), value: formatMoney(p.paid) }] : []),
      ...(p.closed ? [{ label: t('pg_closed'), value: String(p.closed) }] : []),
      ...(freeBy ? [{ label: t('pg_free'), value: formatMonthLong(freeBy, lang) }] : []),
      ...(streak ? [{ label: t('pg_streak'), value: t('pg_months', { n: streak }) }] : []),
    ].slice(0, 4);
    const blob = await progressImage(t('pg_title'), lines, t('app'));
    const r = blob ? await shareImage(blob, 'debt-free-progress.png', t('pg_title')) : 'failed';
    setBusy(false);
    if (r === 'saved') toast.show(t('pg_saved'));
    if (r === 'failed') toast.show(t('pg_share_failed'));
  }

  return (
    <Panel title={t('pg_h')}>
      <StatTiles>
        <StatTile label={t('pg_payments')}>{p.payments}</StatTile>
        <StatTile label={t('pg_paid')}>{formatMoney(p.paid)}</StatTile>
        {streak !== null && (
          <StatTile label={t('pg_streak')} tone={streak > 0 ? 'ok' : undefined}>
            {t('pg_months', { n: streak })}
          </StatTile>
        )}
        {freeBy && <StatTile label={t('pg_free')}>{formatMonthLong(freeBy, lang)}</StatTile>}
      </StatTiles>
      {sooner !== null && sooner > 0 && (
        <p className={styles.good}>{t('pg_sooner', { n: sooner })}</p>
      )}
      {streak === 0 && <p className="small muted">{t('pg_streak_tip')}</p>}
      {!salaryDay && <p className="small muted">{t('pg_set_salary')}</p>}
      <Checkbox
        label={t('pg_amounts')}
        checked={amounts}
        onChange={(e) => setAmounts(e.target.checked)}
      />
      <ButtonRow>
        <Button onClick={() => void share()} disabled={busy}>
          {t('pg_share')}
        </Button>
      </ButtonRow>
    </Panel>
  );
}
