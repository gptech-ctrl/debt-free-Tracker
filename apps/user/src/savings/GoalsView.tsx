import {
  addMonthsStart,
  bucketAmounts,
  formatMonthShort,
  goalSchedule,
  monthsBetween,
  presetSplit,
  startOfDay,
} from '@dft/core';
import { formatMoney } from '../lib/money';
import type { Key } from '@dft/i18n';
import {
  Button,
  Disclaimer,
  EmptyState,
  GOAL_CATEGORY_COLORS,
  Meter,
  Note,
  StatTile,
  StatTiles,
  Tag,
} from '@dft/ui';
import { useI18n } from '../lib/i18n';
import { Loader } from '../lib/Loader';
import { useSheets } from '../debts/sheets';
import { useGoals, useSavingsSettings } from './data';
import { SavingsSubnav } from './SavingsPage';
import dstyles from '../debts/debts.module.css';
import styles from './savings.module.css';

/** Savings goals (§7.7). */
export function GoalsView() {
  const { t, lang } = useI18n();
  const listQ = useGoals();
  const goals = listQ.data ?? [];
  const { data: settings } = useSavingsSettings();
  const { open } = useSheets();
  const today = startOfDay();
  if (!listQ.data) return <Loader queries={[listQ]} variant="list" />;
  const add = () => open({ kind: 'goalAdd' });
  if (!goals.length)
    return (
      <>
        <SavingsSubnav />
        <EmptyState
          level={1}
          title={t('no_goals')}
          actions={
            <Button variant="primary" onClick={add}>
              {t('add_goal')}
            </Button>
          }
        >
          {t('no_goals_p')}
        </EmptyState>
      </>
    );
  const S = goals.map((g) => ({
    g,
    s: goalSchedule(g, today),
    color: GOAL_CATEGORY_COLORS[g.row.category] ?? '#666',
  }));
  const act = S.filter((o) => !o.g.done);
  const mon = act.reduce((a, o) => a + o.g.monthly, 0);
  const saved = S.reduce((a, o) => a + o.s.savedNow, 0);
  const tgt = S.reduce((a, o) => a + o.g.target, 0);
  const b = settings?.budget;
  const bud = b ? bucketAmounts(b.income, presetSplit(b.preset, b.custom)).goals : 0;

  // Timeline on a shared month axis.
  const t0 = new Date(Math.min(+today, ...act.map((o) => +o.s.start)));
  const t0m = new Date(t0.getFullYear(), t0.getMonth(), 1);
  const t1 = new Date(
    Math.max(
      ...act.map((o) => +(o.s.readyBy ?? addMonthsStart(o.s.start, 24))),
      +addMonthsStart(today, 6),
    ),
  );
  const span = Math.max(6, Math.min(180, monthsBetween(t0m, t1) + 1));
  const pos = (d: Date) => Math.max(0, Math.min(100, (monthsBetween(t0m, d) / span) * 100));
  const years: Date[] = [];
  for (let i = 1; i < span; i++) {
    const d = addMonthsStart(t0m, i);
    if (d.getMonth() === 0) years.push(d);
  }

  return (
    <>
      <SavingsSubnav />
      <div className={dstyles.bar}>
        <h1 style={{ fontSize: 'clamp(30px,4vw,40px)', margin: 0 }}>{t('goals_h')}</h1>
        <Button variant="primary" onClick={add}>
          {t('add_goal')}
        </Button>
      </div>
      <p className="muted" style={{ margin: '4px 0 18px', maxWidth: '64ch' }}>
        {t('goals_lead')}
      </p>
      <StatTiles>
        <StatTile label={t('gs_monthly')} value={mon} format={(n) => formatMoney(n)} index={0}>
          <span>
            {act.length} {t('goals_n')}
          </span>
        </StatTile>
        <StatTile
          label={t('gs_saved')}
          value={saved}
          format={(n) => formatMoney(n)}
          tone="ok"
          index={1}
        >
          <span>{tgt ? Math.round((saved / tgt) * 100) : 0}%</span>
        </StatTile>
        <StatTile label={t('gs_target')} value={tgt} format={(n) => formatMoney(n)} index={2} />
      </StatTiles>
      {bud > 0 && (
        <Note tone={mon > bud ? 'warn' : 'info'}>
          {t('budget_vs', { g: formatMoney(mon), b: formatMoney(bud) })}
        </Note>
      )}
      {act.length > 0 && (
        <div className={styles.tl} role="img" aria-label={t('goals_h')}>
          <div className={styles.tlaxis}>
            {years.map((d) => (
              <span key={+d} style={{ left: `${pos(d)}%` }}>
                {d.getFullYear()}
              </span>
            ))}
          </div>
          {act.map(({ g, s, color }) => (
            <div key={g.id} className={styles.tlrow}>
              <span className={styles.tln}>{g.name}</span>
              <div className={styles.tltrack}>
                <i className={styles.tltoday} style={{ left: `${pos(today)}%` }} />
                <b
                  style={{
                    left: `${pos(s.start)}%`,
                    width: `${Math.max(1.5, pos(s.readyBy ?? t1) - pos(s.start) + 100 / span)}%`,
                    background: `color-mix(in srgb, ${color} 26%, transparent)`,
                  }}
                >
                  <em
                    style={{
                      width: `${(g.target ? Math.min(1, s.savedNow / g.target) : 0) * 100}%`,
                      background: color,
                    }}
                  />
                </b>
                {s.needBy && (
                  <u style={{ left: `${pos(s.needBy) + 100 / span}%` }} title={t('gf_need')} />
                )}
              </div>
            </div>
          ))}
        </div>
      )}
      <div className={styles.ggrid}>
        {S.map(({ g, s, color }) => (
          <button
            key={g.id}
            type="button"
            className={styles.gcard}
            onClick={() => open({ kind: 'goal', id: g.id })}
          >
            <div className={styles.gtop}>
              <span className={styles.gdot} style={{ background: color }} />
              <span className="small muted">
                {t(`c_${g.row.category}` as Key)}
                {g.row.note && ` · ${g.row.note}`}
              </span>
              {g.done ? <Tag tone="ok">{t('achieved')}</Tag> : g.bank ? <Tag>3%</Tag> : null}
            </div>
            <b style={{ fontSize: 18 }}>{g.name}</b>
            <div>
              <b className="num">{formatMoney(s.savedNow)}</b>{' '}
              <span className="muted num">/ {formatMoney(g.target)}</span>
            </div>
            <Meter
              value={g.target ? Math.min(1, s.savedNow / g.target) : 0}
              color={color}
              label={t('gs_saved')}
            />
            <div className="small muted">
              {s.payments === Infinity || !s.readyBy
                ? t('never_reach')
                : `${formatMoney(g.monthly)}${t('per_month')} · ${s.payments} ${t('payments').toLowerCase()} · ${t('g_ready')} ${formatMonthShort(s.readyBy, lang)}`}
              {s.interest > 0 && ` · +${formatMoney(s.interest)} ${t('interest_part')}`}
            </div>
            {s.late && !g.done && s.readyBy && (
              <p className="small" style={{ color: 'var(--red)', margin: 0 }}>
                {t('late_by', {
                  d: formatMonthShort(s.readyBy, lang),
                  need: formatMoney(s.required ?? 0),
                })}
              </p>
            )}
          </button>
        ))}
      </div>
      <Disclaimer>{t('g_assume')}</Disclaimer>
    </>
  );
}
