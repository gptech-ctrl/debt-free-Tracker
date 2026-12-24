import { DEBT_TYPES, debtRate, isActive } from '@dft/core';
import { formatMoney } from '../lib/money';
import { Columns, DEBT_COLORS, DataTable, HBars, Panel, PageTitle } from '@dft/ui';
import { useI18n } from '../lib/i18n';
import { Loader } from '../lib/Loader';
import { useDebts } from './data';
import { DebtsSubnav } from './DebtsPage';
import { DebtsEmpty } from './MyDebts';
import { typeKey } from './text';

/** Where the debt is: by type, by lender, and monthly interest (§7.2). */
export function BreakdownView() {
  const { t } = useI18n();
  const listQ = useDebts();
  const debts = listQ.data ?? [];
  if (!listQ.data) return <Loader queries={[listQ]} variant="list" />;
  const owed = debts.filter((d) => isActive(d) && d.type !== 'lent');
  if (!owed.length) return <DebtsEmpty />;
  const total = owed.reduce((s, d) => s + d.balance, 0) || 1;
  const byType = DEBT_TYPES.filter((ty) => ty !== 'lent')
    .map((ty) => ({ ty, v: owed.filter((d) => d.type === ty).reduce((s, d) => s + d.balance, 0) }))
    .filter((r) => r.v > 0)
    .sort((a, b) => b.v - a.v);
  const lm = new Map<string, number>();
  for (const d of owed) {
    const k = (d.lender || d.name).trim();
    lm.set(k, (lm.get(k) ?? 0) + d.balance);
  }
  const byLender = [...lm].sort((a, b) => b[1] - a[1]).slice(0, 8);
  const ints = owed
    .map((d) => ({ d, i: d.balance * debtRate(d) }))
    .filter((x) => x.i > 0.5)
    .sort((a, b) => b.i - a.i);
  const totalInt = ints.reduce((s, x) => s + x.i, 0);
  type R = (typeof ints)[number] | { total: true };

  return (
    <>
      <PageTitle lead={t('bd_lead')}>{t('breakdown')}</PageTitle>
      <DebtsSubnav />
      <Columns ratio="1-1">
        <div>
          <Panel>
            <HBars
              rows={byType.map((r) => ({
                label: t(typeKey(r.ty)),
                value: r.v,
                color: DEBT_COLORS[r.ty],
                display: (
                  <>
                    {formatMoney(r.v)}{' '}
                    <span className="muted">{Math.round((r.v / total) * 100)}%</span>
                  </>
                ),
              }))}
            />
          </Panel>
          <h2 style={{ fontSize: 22, margin: '22px 0 8px' }}>{t('bd_lender')}</h2>
          <Panel>
            <HBars
              rows={byLender.map(([k, v]) => ({
                label: k,
                value: v,
                display: formatMoney(v),
                color: 'var(--blue)',
              }))}
            />
          </Panel>
        </div>
        <Panel title={t('bd_int_h')}>
          <p className="small muted" style={{ margin: '0 0 8px' }}>
            {t('bd_int_p')}
          </p>
          <DataTable<R>
            rows={[...ints, { total: true }]}
            rowKey={(x) => ('total' in x ? 'total' : x.d.id)}
            highlight={(x) => 'total' in x}
            columns={[
              {
                key: 'n',
                header: t('f_name'),
                cell: (x) =>
                  'total' in x ? (
                    t('bd_total_int')
                  ) : (
                    <>
                      {x.d.name}
                      <div className="small muted">{formatMoney(x.d.balance)}</div>
                    </>
                  ),
              },
              {
                key: 'r',
                header: t('bd_rate'),
                stackLabel: t('bd_rate'),
                align: 'right',
                cell: (x) =>
                  'total' in x ? '' : <span className="num">{+(x.d.rate ?? 0) || 0}%</span>,
              },
              {
                key: 'i',
                header: t('bd_int'),
                stackLabel: t('bd_int'),
                align: 'right',
                cell: (x) =>
                  'total' in x ? (
                    <span className="num">{formatMoney(totalInt)}</span>
                  ) : (
                    <span
                      className="num"
                      style={+(x.d.rate ?? 0) >= 24 ? { color: 'var(--red)' } : undefined}
                    >
                      {formatMoney(x.i)}
                    </span>
                  ),
              },
            ]}
          />
        </Panel>
      </Columns>
    </>
  );
}
