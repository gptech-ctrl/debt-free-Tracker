import { NPV_EXAMPLE, isActive, npvCalc } from '@dft/core';
import { formatCompact, formatMoney } from '../lib/money';
import type { NpvSettings } from '@dft/api';
import {
  Button,
  ButtonRow,
  Checkbox,
  Chip,
  DataTable,
  Disclaimer,
  Field,
  KeyValues,
  Note,
  Panel,
  VBars,
  useToast,
  PageTitle,
} from '@dft/ui';
import { useI18n } from '../lib/i18n';
import { Loader } from '../lib/Loader';
import { useDebts } from '../debts/data';
import { useSavingsSettings } from './data';
import { SavingsSubnav } from './SavingsPage';
import { useDraft } from './useDraft';
import styles from './savings.module.css';
import { RouterLink } from '../lib/RouterLink';

type Opt = NpvSettings['options'][number];
const uid = () => Math.random().toString(36).slice(2, 10);
// Stable ids: `stored` is rebuilt on every render and compared by value, so random ids here
// would make it look new each time and re-render forever.
const example = (): Opt[] =>
  NPV_EXAMPLE.map((o, i) => ({ id: `example-${i}`, ...o, flows: [...o.flows] }));

/** Compare options by NPV (§7.9, §11.10). */
export function CompareView() {
  const { t } = useI18n();
  const toast = useToast();
  const { data: debts = [] } = useDebts();
  const { data, save, query } = useSavingsSettings();
  const stored = data && {
    ...data.npv,
    options: data.npv.options.length ? data.npv.options : example(),
  };
  const [N, setN] = useDraft<NpvSettings>(stored, (v) => save({ npv: v }));
  if (!N) return <Loader queries={[query]} variant="form" />;
  const loan = Math.max(
    0,
    ...debts.filter((d) => isActive(d) && d.type === 'loan').map((d) => +(d.rate ?? 0) || 0),
  );
  const chips: [number, string][] = [
    [7, t('cp_fd')],
    [10, '10%'],
    [12, t('cp_eq')],
    ...(loan ? ([[loan, `${t('cp_loan')} ${loan}%`]] as [number, string][]) : []),
  ];
  const R = N.options.map((o) => ({ o, c: npvCalc(o, +N.rate || 0, N.round) }));
  const best = [...R].sort((a, b) => b.c.npv - a.c.npv)[0];
  const same = R.length > 1 && R.every((x) => Math.abs(x.c.profit - R[0]!.c.profit) < 1);
  const upd = (id: string, fn: (o: Opt) => Opt) =>
    setN((s) => ({ ...s, options: s.options.map((o) => (o.id === id ? fn(o) : o)) }));
  const yrs = (v: number | null) => (v === null ? '—' : t('yrs_n', { v: v.toFixed(1) }));

  return (
    <>
      <PageTitle
        back={{ href: '/more', label: t('nav_more') }}
        linkComponent={RouterLink}
        lead={t('cp_lead')}
      >
        {t('cp_h')}
      </PageTitle>
      <SavingsSubnav />
      <div
        className={styles.inputs}
        style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 320px), 1fr))' }}
      >
        <div>
          <Field label={t('cp_rate')} hint={t('cp_rate_h')}>
            <input
              className={styles.bigin}
              type="number"
              min={0}
              max={60}
              step={0.5}
              inputMode="decimal"
              value={N.rate}
              onChange={(e) => setN((s) => ({ ...s, rate: Number(e.target.value) || 0 }))}
            />
          </Field>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 8 }}>
            {chips.map(([v, l]) => (
              <Chip
                key={l}
                pressed={+N.rate === +v}
                onClick={() => setN((s) => ({ ...s, rate: v }))}
              >
                {l}
              </Chip>
            ))}
          </div>
        </div>
        <div>
          <Checkbox
            label={t('cp_round')}
            checked={N.round}
            onChange={(e) => setN((s) => ({ ...s, round: e.target.checked }))}
          />
          <p className="small muted" style={{ margin: 0 }}>
            {t('cp_round_h')}
          </p>
          <ButtonRow>
            <Button
              disabled={N.options.length >= 4}
              onClick={() =>
                setN((s) => ({
                  ...s,
                  options: [
                    ...s.options,
                    {
                      id: uid(),
                      name: `${t('cp_add')} ${s.options.length + 1}`,
                      cost: 0,
                      flows: [0, 0, 0],
                    },
                  ],
                }))
              }
            >
              + {t('cp_add')}
            </Button>
            <Button
              onClick={() => {
                setN((s) => ({ ...s, rate: 10, options: example() }));
                toast.show(t('cp_example_done'));
              }}
            >
              {t('cp_example')}
            </Button>
          </ButtonRow>
        </div>
      </div>
      <div className={styles.cpgrid}>
        {R.map(({ o, c }) => {
          const v =
            c.npv > 0.5
              ? ['accept', 'cp_accept']
              : c.npv < -0.5
                ? ['reject', 'cp_reject']
                : ['indiff', 'cp_indiff'];
          return (
            <Panel key={o.id}>
              <div className={styles.xrow}>
                <input
                  type="text"
                  maxLength={40}
                  aria-label={t('f_name')}
                  style={{ fontWeight: 600 }}
                  value={o.name}
                  onChange={(e) => upd(o.id, (x) => ({ ...x, name: e.target.value }))}
                />
                {N.options.length > 1 && (
                  <Button
                    size="sm"
                    aria-label={t('del')}
                    onClick={() =>
                      setN((s) => ({ ...s, options: s.options.filter((x) => x.id !== o.id) }))
                    }
                  >
                    ×
                  </Button>
                )}
              </div>
              <Field label={t('cp_cost')}>
                <input
                  type="number"
                  min={0}
                  inputMode="numeric"
                  value={o.cost}
                  onChange={(e) => upd(o.id, (x) => ({ ...x, cost: Number(e.target.value) || 0 }))}
                />
              </Field>
              <div className="small" style={{ fontWeight: 500, margin: '12px 0 6px' }}>
                {t('cp_flows')}
              </div>
              {o.flows.map((f, j) => (
                <div key={j} className={styles.xrow} style={{ marginBottom: 6 }}>
                  <span className="small muted" style={{ width: '4.5em', flex: 'none' }}>
                    {t('cp_year')} {j + 1}
                  </span>
                  <input
                    type="number"
                    inputMode="numeric"
                    aria-label={`${t('cp_year')} ${j + 1}`}
                    value={f}
                    onChange={(e) =>
                      upd(o.id, (x) => ({
                        ...x,
                        flows: x.flows.map((y, k) => (k === j ? Number(e.target.value) || 0 : y)),
                      }))
                    }
                  />
                </div>
              ))}
              <div style={{ display: 'flex', gap: 8 }}>
                <Button
                  size="sm"
                  onClick={() => upd(o.id, (x) => ({ ...x, flows: [...x.flows, 0] }))}
                >
                  + {t('cp_year')}
                </Button>
                {o.flows.length > 1 && (
                  <Button
                    size="sm"
                    onClick={() => upd(o.id, (x) => ({ ...x, flows: x.flows.slice(0, -1) }))}
                  >
                    − {t('cp_year')}
                  </Button>
                )}
              </div>
              <div style={{ marginTop: 14 }}>
                <VBars
                  label={o.name}
                  bars={c.rows.map((x) => ({ label: formatCompact(x.inflow), value: x.inflow }))}
                />
              </div>
              <DataTable
                stack={false}
                rows={[...c.rows, null]}
                rowKey={(x, i) => String(i)}
                highlight={(x) => x === null}
                columns={[
                  { key: 'y', header: t('cp_year'), cell: (x) => (x ? x.year : 'Σ') },
                  {
                    key: 'f',
                    header: t('cp_inflow'),
                    align: 'right',
                    cell: (x) => (
                      <span className="num">{formatMoney(x ? x.inflow : c.totalInflow)}</span>
                    ),
                  },
                  {
                    key: 'p',
                    header: '× PVF',
                    align: 'right',
                    cell: (x) => <span className="num">{x ? x.pvf.toFixed(3) : ''}</span>,
                  },
                  {
                    key: 'v',
                    header: 'PV',
                    align: 'right',
                    cell: (x) => (
                      <span className="num">{formatMoney(x ? x.pv : c.presentValue)}</span>
                    ),
                  },
                ]}
              />
              <KeyValues
                items={[
                  [t('cp_pv'), <span className="num">{formatMoney(c.presentValue)}</span>],
                  [t('cp_cost_s'), <span className="num">− {formatMoney(o.cost)}</span>],
                ]}
              />
              <div className={`${styles.npv} ${styles[v[0]!]}`}>
                <span>NPV</span>
                <b className="num">
                  {c.npv > 0 ? '+' : ''}
                  {formatMoney(c.npv)}
                </b>
                <em>{t(v[1] as 'cp_accept')}</em>
              </div>
              <KeyValues
                items={[
                  [t('cp_profit'), <span className="num">{formatMoney(c.profit)}</span>],
                  [
                    'IRR',
                    <span className="num">{c.irr === null ? '—' : `${c.irr.toFixed(1)}%`}</span>,
                  ],
                  [t('cp_pb'), <span className="num">{yrs(c.payback)}</span>],
                  [t('cp_dpb'), <span className="num">{yrs(c.discountedPayback)}</span>],
                ]}
              />
            </Panel>
          );
        })}
      </div>
      {best && (
        <div style={{ marginTop: 22 }} aria-live="polite">
          <Note tone={best.c.npv < 0 ? 'warn' : 'info'}>
            {best.c.npv > 0.5
              ? t('cp_best', { n: best.o.name, v: formatMoney(best.c.npv), r: N.rate })
              : t('cp_none', { r: N.rate })}
            {same && (
              <>
                <br />
                <span className="small">{t('cp_same', { p: formatMoney(R[0]!.c.profit) })}</span>
              </>
            )}
          </Note>
        </div>
      )}
      <details style={{ marginTop: 22 }}>
        <summary style={{ cursor: 'pointer', fontWeight: 600 }}>{t('cp_how')}</summary>
        <ol className="small" style={{ maxWidth: '70ch' }}>
          {(['cp_h1', 'cp_h2', 'cp_h3', 'cp_h4', 'cp_h5'] as const).map((k) => (
            <li key={k}>{t(k)}</li>
          ))}
        </ol>
      </details>
      <Disclaimer>{t('cp_disc')}</Disclaimer>
    </>
  );
}
