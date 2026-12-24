import { useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  adminAction,
  avatarUrl,
  debtFromRow,
  fetchAdminUserDetail,
  goalFromRow,
  investmentFromRow,
  type AdminAction,
  type DebtPaymentRow,
  type DebtRow,
  type GoalRow,
  type InvestmentRow,
} from '@dft/api';
import {
  ageOn,
  baseMinimum,
  dueInfo,
  formatDate,
  formatMonthShort,
  goalSchedule,
  grows,
  investmentTotals,
  investmentValue,
  isActive,
  isDebitCard,
  isLump,
  owedDebts,
  startOfDay,
} from '@dft/core';
import {
  Avatar,
  Button,
  ButtonRow,
  ConfirmButton,
  DataTable,
  HBars,
  KeyValues,
  Panel,
  Sheet,
  StatTile,
  StatTiles,
  Tag,
  useToast,
} from '@dft/ui';
import { useAuth } from '../auth/AuthProvider';
import { useI18n } from '../lib/i18n';
import { Loader } from '../lib/Loader';
import { formatCompact, formatMoney } from '../lib/money';
import { relDay, screenLabel } from '../lib/format';
import { supabase } from '../lib/supabase';
import styles from '../admin.module.css';

type K = Parameters<ReturnType<typeof useI18n>['t']>[0];

/** One user's data, read-only, with admin actions (§8.4). Every view is audited server-side. */
export function UserDetail() {
  const { id = '' } = useParams();
  const { t, lang } = useI18n();
  const { profile: me } = useAuth();
  const nav = useNavigate();
  const qc = useQueryClient();
  const toast = useToast();
  const [temp, setTemp] = useState<string | null>(null);
  const detailQ = useQuery({
    queryKey: ['admin', 'user', id],
    queryFn: () => fetchAdminUserDetail(supabase!, id),
    staleTime: 0,
  });
  const data = detailQ.data;
  const back = (
    <Button size="sm" onClick={() => nav('/users')} style={{ marginBottom: 12 }}>
      ‹ {t('ad_back_users')}
    </Button>
  );
  if (detailQ.isPending || detailQ.isError)
    return (
      <>
        {back}
        <Loader queries={[detailQ]} />
      </>
    );
  if (!data)
    return (
      <>
        {back}
        <p className="muted">{t('ad_nodata')}</p>
      </>
    );

  const today = startOfDay();
  const p = data.profile;
  const debts = data.debts
    .map((d) => debtFromRow(d as unknown as DebtRow, d.payments as unknown as DebtPaymentRow[]))
    .filter((d) => !isDebitCard(d));
  const owed = owedDebts(debts).filter(isActive);
  const overdue = owed.filter((d) => dueInfo(d, today).status === 'overdue').length;
  const emis = owed.filter((d) => !isLump(d.type)).reduce((s, d) => s + baseMinimum(d), 0);
  const income = Number(p.monthly_income) || 0;
  const burden = income > 0 ? emis / income : null;
  const inv = data.investments.map((x) =>
    investmentFromRow(
      x as unknown as InvestmentRow,
      x.paid.map((due_date) => ({ investment_id: String(x.id), due_date })) as never,
    ),
  );
  const goals = data.goals.map((g) => goalFromRow(g as unknown as GoalRow));
  const scheds = goals.map((g) => goalSchedule(g, today));
  const saved = scheds.reduce((s, q) => s + q.savedNow, 0);
  const age = ageOn(p.dob, today);
  const isMe = p.id === me?.id;

  async function act(action: AdminAction, extra: Record<string, unknown> = {}) {
    const r = await adminAction(supabase!, action, p.id, extra);
    if (!r.ok) return toast.show(t(r.error));
    if (action === 'temp_password' && r.password) setTemp(r.password);
    else toast.show(t('ad_saved'));
    if (action === 'delete') {
      await qc.invalidateQueries({ queryKey: ['admin'] });
      return nav('/users', { replace: true });
    }
    await qc.invalidateQueries({ queryKey: ['admin'] });
  }

  const status = (d: (typeof owed)[number]) => {
    const s = dueInfo(d, today).status;
    return s === 'none' ? (
      '—'
    ) : (
      <span
        style={{ color: s === 'overdue' ? 'var(--red)' : s === 'paid' ? 'var(--ok)' : undefined }}
      >
        {t(s)}
      </span>
    );
  };

  return (
    <>
      {back}
      <Panel>
        <div className={styles.phrow}>
          <Avatar name={p.full_name} src={avatarUrl(supabase!, p.avatar_path)} size={72} />
          <div style={{ minWidth: 0, flex: 1 }}>
            <h1>{p.full_name}</h1>
            <div className="small muted" style={{ overflowWrap: 'anywhere' }}>
              {p.email}
              {p.phone && ` · +91 ${p.phone}`}
              {age !== null && ` · ${age} ${t('au_years')}`}
              {income > 0 && ` · ${formatMoney(income)}${t('per_mo_s')}`}
            </div>
            <div className={styles.tags}>
              <Tag>{t(p.role === 'admin' ? 'role_admin' : 'role_user')}</Tag>
              {p.disabled && <Tag tone="red">{t('us_disabled')}</Tag>}
              {p.is_demo && <Tag tone="mute">{t('ad_demo')}</Tag>}
            </div>
          </div>
        </div>
        <ButtonRow>
          {!p.is_demo && (
            <Button size="sm" onClick={() => void act('send_reset')}>
              {t('us_reset')}
            </Button>
          )}
          {!isMe && (
            <>
              <Button size="sm" onClick={() => void act('temp_password')}>
                {t('us_temp_h')}
              </Button>
              <Button
                size="sm"
                onClick={() =>
                  void act('set_role', { role: p.role === 'admin' ? 'user' : 'admin' })
                }
              >
                {t(p.role === 'admin' ? 'us_rm_admin' : 'us_make_admin')}
              </Button>
              <Button size="sm" onClick={() => void act(p.disabled ? 'enable' : 'disable')}>
                {t(p.disabled ? 'us_enable' : 'us_disable')}
              </Button>
              <ConfirmButton
                size="sm"
                confirmLabel={t('del_sure')}
                onConfirm={() => void act('delete')}
              >
                {t('del')}
              </ConfirmButton>
            </>
          )}
        </ButtonRow>
      </Panel>
      <p className="small muted" role="note">
        {t('ad_readonly')}
      </p>
      <StatTiles>
        <StatTile
          label={t('ad_c_owes')}
          sub={
            <>
              {owed.length} {t('debts_n')}
              {overdue > 0 && (
                <span style={{ color: 'var(--red)' }}>
                  {' '}
                  · {overdue} {t('ad_overdue')}
                </span>
              )}
            </>
          }
        >
          {formatMoney(owed.reduce((s, d) => s + d.balance, 0))}
        </StatTile>
        <StatTile
          label={t('ad_emis')}
          sub={
            burden !== null && (
              <>
                {t('ad_burden')}{' '}
                <b style={{ color: burden > 0.4 ? 'var(--red)' : 'var(--ok)' }}>
                  {Math.round(burden * 100)}%
                </b>
              </>
            )
          }
        >
          {formatMoney(emis)}
        </StatTile>
        <StatTile label={t('ad_inv_val')} tone="ok" sub={`${inv.length} ${t('ad_items')}`}>
          {formatMoney(investmentTotals(inv, today).value)}
        </StatTile>
        <StatTile
          label={t('ad_goals_saved')}
          sub={`${goals.length} ${t('ad_goals_w')} · ${data.split_groups} ${t('groups_n')}`}
        >
          {formatMoney(saved)}
        </StatTile>
      </StatTiles>
      <div className={styles.grid}>
        <Panel className={styles.wide}>
          <h2>{t('nav_debts')}</h2>
          {owed.length ? (
            <DataTable
              rowKey={(d) => d.id}
              rows={owed}
              columns={[
                { key: 'n', header: t('f_name'), cell: (d) => d.name },
                {
                  key: 't',
                  header: t('f_sub'),
                  stackLabel: t('f_sub'),
                  cell: (d) => t(`t_${d.type}` as K),
                },
                {
                  key: 'b',
                  header: t('s_bal'),
                  stackLabel: t('s_bal'),
                  cell: (d) => <span className="num">{formatMoney(d.balance)}</span>,
                },
                {
                  key: 'r',
                  header: t('bd_rate'),
                  stackLabel: t('bd_rate'),
                  cell: (d) => `${d.rate ?? 0}%`,
                },
                { key: 's', header: t('status'), stackLabel: t('status'), cell: status },
              ]}
            />
          ) : (
            <p className="muted">{t('ad_nodata')}</p>
          )}
        </Panel>
        <Panel>
          <h2>{t('w_invest')}</h2>
          {inv.length ? (
            <DataTable
              rowKey={(x) => x.id}
              rows={inv}
              columns={[
                {
                  key: 'n',
                  header: t('f_name'),
                  cell: (x) => (
                    <>
                      {x.name}
                      <div className="small muted">{t(`k_${x.kind}` as K)}</div>
                    </>
                  ),
                },
                {
                  key: 'a',
                  header: t('freq_l'),
                  stackLabel: t('freq_l'),
                  cell: (x) => `${formatMoney(x.amount)} · ${t(`fq_${x.freq}` as K)}`,
                },
                {
                  key: 'v',
                  header: t('s_value'),
                  stackLabel: t('s_value'),
                  cell: (x) =>
                    grows(x)
                      ? formatMoney(investmentValue(x, today, today))
                      : x.cover
                        ? formatCompact(x.cover)
                        : '—',
                },
              ]}
            />
          ) : (
            <p className="muted">{t('ad_nodata')}</p>
          )}
        </Panel>
        <Panel>
          <h2>{t('w_goals')}</h2>
          {goals.length ? (
            <DataTable
              rowKey={(r) => r.g.id}
              rows={goals.map((g, i) => ({ g, q: scheds[i]! }))}
              columns={[
                { key: 'n', header: t('gf_name'), cell: ({ g }) => g.name },
                {
                  key: 's',
                  header: t('gs_saved'),
                  stackLabel: t('gs_saved'),
                  cell: ({ g, q }) => `${formatMoney(q.savedNow)} / ${formatMoney(g.target)}`,
                },
                {
                  key: 'r',
                  header: t('g_ready'),
                  stackLabel: t('g_ready'),
                  cell: ({ q }) => (q.readyBy ? formatMonthShort(q.readyBy, lang) : '—'),
                },
              ]}
            />
          ) : (
            <p className="muted">{t('ad_nodata')}</p>
          )}
        </Panel>
        <Panel>
          <h2>{t('ad_activity')}</h2>
          <KeyValues
            items={[
              [t('ad_signins'), data.activity.sign_ins],
              [t('ad_last'), relDay(t, p.last_login_at)],
              [t('ad_c_last'), relDay(t, p.last_active_at)],
              [t('ad_c_joined'), formatDate(new Date(p.created_at), lang)],
            ]}
          />
          <h3>{t('ad_used')}</h3>
          <HBars
            rows={data.activity.top_features.map((f) => ({
              label: screenLabel(t, f.screen),
              value: f.count,
              display: f.count,
            }))}
          />
        </Panel>
      </div>
      <Sheet
        open={!!temp}
        onClose={() => setTemp(null)}
        title={t('us_temp_h')}
        closeLabel={t('close')}
      >
        <div className={styles.temp} data-testid="temp-password">
          {temp}
        </div>
        <ButtonRow>
          <Button
            onClick={() =>
              void navigator.clipboard?.writeText(temp ?? '').then(() => toast.show(t('copied')))
            }
          >
            {t('copy')}
          </Button>
          <Button variant="primary" onClick={() => setTemp(null)}>
            {t('rc_done')}
          </Button>
        </ButtonRow>
      </Sheet>
    </>
  );
}
