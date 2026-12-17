import { useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { adminAction, avatarUrl, fetchAdminDashboard, fetchAdminUsers } from '@dft/api';
import { formatMonthLong, formatMonthShort, startOfDay, type DebtType } from '@dft/core';
import {
  Avatar,
  Button,
  DEBT_COLORS,
  HBars,
  List,
  PageTitle,
  Panel,
  Row,
  StatTile,
  StatTiles,
  VBars,
  useToast,
} from '@dft/ui';
import { useI18n } from '../lib/i18n';
import { Loader } from '../lib/Loader';
import { formatCompact } from '../lib/money';
import { allowDemo, supabase } from '../lib/supabase';
import { screenLabel } from '../lib/format';
import styles from '../admin.module.css';

const db = () => supabase!;

/** Dashboard (§8.2). */
export function Dashboard() {
  const { t, lang } = useI18n();
  const nav = useNavigate();
  const qc = useQueryClient();
  const toast = useToast();
  const dashQ = useQuery({
    queryKey: ['admin', 'dash'],
    queryFn: () => fetchAdminDashboard(db()),
  });
  const d = dashQ.data;
  const { data: demo = [] } = useQuery({
    queryKey: ['admin', 'users', '', 'demo'],
    queryFn: () => fetchAdminUsers(db(), '', 'demo'),
    enabled: allowDemo,
  });
  if (!d)
    return (
      <>
        <PageTitle>{t('ad_dash')}</PageTitle>
        <Loader queries={[dashQ]} variant="hero" />
      </>
    );

  const runDemo = async (action: 'add_demo' | 'remove_demo') => {
    const r = await adminAction(db(), action);
    toast.show(r.ok ? t('ad_saved') : t(r.error));
    await qc.invalidateQueries({ queryKey: ['admin'] });
  };
  const today = startOfDay();
  const pct = d.users ? Math.round((d.active_7d / d.users) * 100) : 0;
  const ages: [string, number][] = [
    [t('ad_age_u'), d.ages.u25],
    ['25–34', d.ages['25_34']],
    ['35–44', d.ages['35_44']],
    ['45–54', d.ages['45_54']],
    ['55+', d.ages['55p']],
  ];
  const incomes: [string, number][] = [
    ['< ₹25K', d.incomes.u25k],
    ['₹25K–50K', d.incomes['25k_50k']],
    ['₹50K–1L', d.incomes['50k_1l']],
    ['₹1L–2L', d.incomes['1l_2l']],
    ['₹2L+', d.incomes['2lp']],
  ];
  const count = (rows: [string, number][]) =>
    rows.map(([label, value]) => ({ label, value, display: value }));

  return (
    <>
      <div className={styles.toolbar}>
        <PageTitle>{t('ad_dash')}</PageTitle>
        {allowDemo &&
          (demo.length ? (
            <Button size="sm" onClick={() => void runDemo('remove_demo')}>
              {t('ad_demo_rm')}
            </Button>
          ) : (
            <Button size="sm" onClick={() => void runDemo('add_demo')}>
              {t('ad_demo_add')}
            </Button>
          ))}
      </div>
      {allowDemo && !demo.length && <p className="small muted">{t('ad_demo_note')}</p>}
      <StatTiles className={styles.k3}>
        <StatTile label={t('ad_k_users')} sub={`${t('ad_f_admin')}: ${d.admins}`}>
          {d.users}
        </StatTile>
        <StatTile label={t('ad_k_active')} tone="ok" sub={`${pct}%`}>
          {d.active_7d}
        </StatTile>
        <StatTile label={t('ad_k_new')} sub={formatMonthLong(today, lang)}>
          {d.new_month}
        </StatTile>
        <StatTile
          label={t('ad_k_debt')}
          sub={`${t('ad_k_avg')} ${formatCompact(d.debt_users ? d.debt_total / d.debt_users : 0)}`}
        >
          {formatCompact(d.debt_total)}
        </StatTile>
        <StatTile label={t('ad_k_inv')} tone="ok">
          {formatCompact(d.invested)}
        </StatTile>
        <StatTile
          label={t('ad_att')}
          tone={d.need_help ? 'red' : 'ok'}
          sub={`${t('ad_burden')} > 40%`}
        >
          {d.need_help}
        </StatTile>
      </StatTiles>
      <div className={styles.grid}>
        <Panel>
          <h2>{t('ad_logins')}</h2>
          <VBars
            label={t('ad_logins')}
            bars={d.signins_14d.map((x) => ({
              label: x.day.slice(8).replace(/^0/, ''),
              value: x.count,
              title: `${x.day}: ${x.count}`,
            }))}
          />
        </Panel>
        <Panel>
          <h2>{t('ad_signups')}</h2>
          <VBars
            label={t('ad_signups')}
            bars={d.new_by_month.map((x) => ({
              label: formatMonthShort(new Date(`${x.month}-01T00:00:00`), lang).split(' ')[0]!,
              value: x.count,
              color: 'var(--ok)',
            }))}
          />
        </Panel>
        <Panel>
          <h2>{t('ad_usage')}</h2>
          <HBars
            rows={d.usage_top.map((x) => ({
              label: screenLabel(t, x.screen),
              value: x.count,
              display: x.count,
            }))}
          />
        </Panel>
        <Panel>
          <h2>{t('ad_types')}</h2>
          <HBars
            rows={d.debt_by_type.map((x) => ({
              label: t(`t_${x.type}` as Parameters<typeof t>[0]),
              value: Number(x.amount),
              display: formatCompact(Number(x.amount)),
              color: DEBT_COLORS[x.type as DebtType],
            }))}
          />
        </Panel>
        <Panel>
          <h2>{t('ad_age')}</h2>
          <HBars rows={count(ages)} />
        </Panel>
        <Panel>
          <h2>{t('ad_income')}</h2>
          <HBars rows={count(incomes)} />
        </Panel>
        <Panel className={styles.wide}>
          <h2>{t('ad_att')}</h2>
          <p className="small muted">{t('ad_att_p')}</p>
          {d.help_list.length ? (
            <List>
              {d.help_list.map((u, i) => (
                <Row
                  key={u.id}
                  index={i}
                  icon={
                    <Avatar name={u.full_name} src={avatarUrl(db(), u.avatar_path)} size={40} />
                  }
                  title={u.full_name}
                  subtitle={
                    <>
                      {u.burden != null && (
                        <>
                          {t('ad_burden')}{' '}
                          <b style={{ color: u.burden > 0.5 ? 'var(--red)' : 'var(--amber)' }}>
                            {Math.round(u.burden * 100)}%
                          </b>
                        </>
                      )}
                      {u.overdue > 0 && (
                        <span style={{ color: 'var(--red)' }}>
                          {' '}
                          · {u.overdue} {t('ad_overdue')}
                        </span>
                      )}
                    </>
                  }
                  right={<span className="small muted">{u.email}</span>}
                  onClick={() => nav(`/users/${u.id}`)}
                />
              ))}
            </List>
          ) : (
            <p className="muted">{t('ad_none_att')}</p>
          )}
        </Panel>
      </div>
    </>
  );
}
