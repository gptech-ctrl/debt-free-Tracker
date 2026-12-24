import { useState } from 'react';
import { Link, Route, Routes, useNavigate, useParams } from 'react-router-dom';
import { expenseShares, formatDate, simplifyDebts, startOfDay } from '@dft/core';
import { formatMoney } from '../lib/money';
import { trackedDebt, type GroupRecord } from '@dft/api';
import type { Key } from '@dft/i18n';
import {
  Button,
  ChipGroup,
  ButtonRow,
  Chip,
  Columns,
  Disclaimer,
  EmptyState,
  List,
  Panel,
  Row,
  StatTile,
  StatTiles,
  TypeIcon,
  useToast,
  PageTitle,
} from '@dft/ui';
import { useI18n } from '../lib/i18n';
import { Loader } from '../lib/Loader';
import { copyOrShow } from '../lib/copy';
import { useSheets } from '../debts/sheets';
import { useSplitGroups } from './data';
import dstyles from '../debts/debts.module.css';
import sstyles from '../savings/savings.module.css';
import bstyles from '../business/business.module.css';
import styles from './split.module.css';
import { errorKey } from '../lib/errors';
import { newId } from '../sync/ids';
import { useSync } from '../sync/SyncProvider';
import { SyncTag } from '../sync/SyncTag';
import { RouterLink } from '../lib/RouterLink';

export function useMemberName() {
  const { t } = useI18n();
  return (g: GroupRecord, id: string) =>
    id === g.me ? t('you') : (g.members.find((m) => m.id === id)?.display_name ?? '?');
}

function BalanceText({ v }: { v: number }) {
  const { t } = useI18n();
  if (Math.abs(v) < 0.5) return <span className="muted">{t('settled')}</span>;
  return v > 0 ? (
    <span style={{ color: 'var(--ok)' }}>
      {t('owed_you')} <b className="num">{formatMoney(v)}</b>
    </span>
  ) : (
    <span style={{ color: 'var(--red)' }}>
      {t('you_owe')} <b className="num">{formatMoney(-v)}</b>
    </span>
  );
}

export function SplitPage() {
  return (
    <Routes>
      <Route index element={<GroupsList />} />
      <Route path=":id" element={<GroupDetail />} />
    </Routes>
  );
}

function GroupsList() {
  const { t } = useI18n();
  const listQ = useSplitGroups();
  const groups = listQ.data ?? [];
  const { open } = useSheets();
  const nav = useNavigate();
  const name = useMemberName();
  const [view, setView] = useState<'groups' | 'people'>('groups');
  if (!listQ.data) return <Loader queries={[listQ]} variant="list" />;
  const tot = groups.reduce(
    (a, g) => {
      const v = g.me ? (g.balances[g.me] ?? 0) : 0;
      if (v > 0) a.o += v;
      else a.w -= v;
      return a;
    },
    { o: 0, w: 0 },
  );
  // Who pays whom, as far as it involves me.
  const people = groups.flatMap((g) =>
    simplifyDebts(g.balances)
      .filter((x) => x.from === g.me || x.to === g.me)
      .map((x) => ({ g, ...x, owesMe: x.to === g.me })),
  );
  const net = tot.o - tot.w;
  return (
    <>
      <PageTitle
        lead={groups.length ? t(net < 0 ? 'you_owe' : 'owed_you') : t('split_lead')}
        big={groups.length ? formatMoney(Math.abs(net)) : undefined}
        sub={
          groups.length
            ? `${t('total_owed_you')} ${formatMoney(tot.o)} · ${t('total_you_owe')} ${formatMoney(tot.w)}`
            : undefined
        }
      >
        {t('split_h')}
      </PageTitle>
      <div className={dstyles.bar}>
        <Button variant="primary" onClick={() => open({ kind: 'groupNew' })}>
          {t('new_group')}
        </Button>
      </div>
      {groups.length ? (
        <>
          <ChipGroup
            variant="segmented"
            label={t('rd_view')}
            value={view}
            onChange={setView}
            options={[
              { value: 'groups', label: t('rd_groups') },
              { value: 'people', label: t('rd_people') },
            ]}
          />
          {view === 'people' &&
            (people.length ? (
              <List>
                {people.map((x, i) => (
                  <Row
                    key={`${x.g.id}-${x.from}-${x.to}`}
                    index={i}
                    icon={<TypeIcon kind="split" />}
                    title={t(x.owesMe ? 'rd_owes_you' : 'rd_you_owe_x', {
                      name: name(x.g, x.owesMe ? x.from : x.to),
                    })}
                    subtitle={x.g.name}
                    right={<span className="num">{formatMoney(x.amount)}</span>}
                    action={
                      !x.g.locked && (
                        <Button
                          size="sm"
                          onClick={() => open({ kind: 'settle', group: x.g.id, pre: x })}
                        >
                          {t(x.owesMe ? 'received' : 'paid')}
                        </Button>
                      )
                    }
                    onClick={() => nav(`/split/${x.g.id}`)}
                  />
                ))}
              </List>
            ) : (
              <p className="muted">{t('all_settled')}</p>
            ))}
          {view === 'groups' && (
            <div className={sstyles.ggrid}>
              {groups.map((g) => (
                <button
                  key={g.id}
                  type="button"
                  className={sstyles.gcard}
                  onClick={() => nav(`/split/${g.id}`)}
                >
                  <div className={sstyles.gtop}>
                    <TypeIcon kind="split" />
                    <div>
                      <b style={{ fontSize: 18 }}>{g.name}</b>
                      <div className="small muted">
                        {g.members.length} {t('people_n')} · {g.expenses.length} {t('expenses_n')}
                      </div>
                      <SyncTag id={g.id} inLink />
                    </div>
                  </div>
                  <div className="small muted">
                    {t('total_spent')}{' '}
                    <b className="num">
                      {formatMoney(g.expenses.reduce((s, e) => s + Number(e.amount), 0))}
                    </b>
                  </div>
                  <div style={{ fontSize: 15 }}>
                    <BalanceText v={g.me ? (g.balances[g.me] ?? 0) : 0} />
                  </div>
                </button>
              ))}
            </div>
          )}
        </>
      ) : (
        <EmptyState
          title={t('no_groups')}
          actions={
            <Button variant="primary" onClick={() => open({ kind: 'groupNew' })}>
              {t('new_group')}
            </Button>
          }
        >
          {t('no_groups_p')}
        </EmptyState>
      )}
      <Disclaimer>{t('split_disc_shared')}</Disclaimer>
    </>
  );
}

function GroupDetail() {
  const { id } = useParams();
  const { t, lang, locale } = useI18n();
  const listQ = useSplitGroups();
  const groups = listQ.data ?? [];
  const { open } = useSheets();
  const toast = useToast();
  const sync = useSync();
  const name = useMemberName();
  if (!listQ.data) return <Loader queries={[listQ]} variant="list" />;
  const g = groups.find((x) => x.id === id);
  if (!g)
    return (
      <EmptyState
        level={1}
        title={t('no_groups')}
        actions={<Link to="/split">‹ {t('all_groups')}</Link>}
      />
    );
  const ids = g.members.map((m) => m.id);
  const b = g.balances;
  const sug = simplifyDebts(b);
  const spent = g.expenses.reduce((s, e) => s + Number(e.amount), 0);
  const mine = g.me
    ? g.expenses.reduce(
        (s, e) =>
          s +
          (expenseShares(
            { amount: Number(e.amount), split: { mode: e.mode, parts: e.parts } },
            ids,
          )[g.me!] ?? 0),
        0,
      )
    : 0;
  const maxAbs = Math.max(1, ...Object.values(b).map(Math.abs));
  const items = [
    ...g.expenses.map((e) => ({ k: 'e' as const, d: e.spent_on, e })),
    ...g.settlements.map((s) => ({ k: 's' as const, d: s.paid_on, s })),
  ].sort((a, c) => c.d.localeCompare(a.d));

  async function copy() {
    const text = [
      g!.name,
      '',
      ...g!.members.map(
        (m) => `${name(g!, m.id)}: ${(b[m.id] ?? 0) > 0 ? '+' : ''}${formatMoney(b[m.id] ?? 0)}`,
      ),
      '',
      `${t('suggested')}:`,
      ...(sug.length
        ? sug.map((s) => `${name(g!, s.from)} → ${name(g!, s.to)}: ${formatMoney(s.amount)}`)
        : [t('all_settled')]),
    ].join('\n');
    if (await copyOrShow(text)) toast.show(t('copied'));
  }
  async function track(s: { from: string; to: string; amount: number }) {
    const id = newId();
    const row = trackedDebt(g!, s, name(g!, s.from === g!.me ? s.to : s.from), startOfDay());
    try {
      // Shows in Debts at once and syncs in the background.
      await sync.enqueue(
        'debt.add',
        { id, row },
        { rows: [id], creates: [id], label: { area: 'debt', title: row.name, amount: s.amount } },
      );
      toast.show(t('added_debts'));
    } catch (e) {
      toast.show(t(errorKey(e)));
    }
  }

  return (
    <>
      <PageTitle back={{ href: '/split', label: t('all_groups') }} linkComponent={RouterLink}>
        {g.name}
      </PageTitle>
      <div className={dstyles.bar}>
        {!g.locked && (
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
            <Button variant="primary" onClick={() => open({ kind: 'expAdd', group: g.id })}>
              {t('add_exp')}
            </Button>
            <Button onClick={() => open({ kind: 'settle', group: g.id })}>{t('settle_up')}</Button>
          </div>
        )}
      </div>
      {g.locked && <p className={bstyles.banner}>{t('split_locked')}</p>}
      <div className={dstyles.chips} style={{ margin: '8px 0 16px' }}>
        {g.members.map((m) => (
          <span key={m.id} className={styles.member}>
            {name(g, m.id)}
            {!m.user_id && m.invite_email && <small className="muted"> · {t('invited')}</small>}
          </span>
        ))}
        {!g.locked && (
          <Chip pressed={false} onClick={() => open({ kind: 'groupEdit', group: g.id })}>
            {t('edit')}
          </Chip>
        )}
      </div>
      <StatTiles>
        <StatTile label={t('your_balance')}>
          <b style={{ fontSize: 22 }}>
            <BalanceText v={g.me ? (b[g.me] ?? 0) : 0} />
          </b>
        </StatTile>
        <StatTile label={t('total_spent')} value={spent} format={(n) => formatMoney(n)}>
          <span>
            {t('your_share')} {formatMoney(mine)}
          </span>
        </StatTile>
      </StatTiles>
      <Columns>
        <Panel title={t('balances')}>
          {g.members.map((m) => {
            const v = b[m.id] ?? 0;
            return (
              <div key={m.id} className={styles.brow}>
                <span className={styles.bname}>{name(g, m.id)}</span>
                <div className={styles.btrack} aria-hidden="true">
                  <div
                    className={styles.bbar}
                    style={{
                      [v >= 0 ? 'left' : 'right']: '50%',
                      width: `${(Math.abs(v) / maxAbs) * 50}%`,
                      background: v >= 0 ? 'var(--ok)' : 'var(--red)',
                    }}
                  />
                  <i />
                </div>
                <span
                  className="num"
                  style={{
                    color: Math.abs(v) < 0.5 ? 'var(--mute)' : v > 0 ? 'var(--ok)' : 'var(--red)',
                  }}
                >
                  {v > 0 ? '+' : ''}
                  {formatMoney(v)}
                </span>
              </div>
            );
          })}
          <h3 style={{ fontSize: 18, margin: '16px 0 6px' }}>{t('suggested')}</h3>
          {sug.length ? (
            sug.map((s) => (
              <div key={`${s.from}-${s.to}`} className={styles.sug}>
                <div className={styles.sugTop}>
                  <span>
                    <b>{name(g, s.from)}</b> → <b>{name(g, s.to)}</b>
                  </span>
                  <b className="num">{formatMoney(s.amount)}</b>
                </div>
                {!g.locked && (
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 6 }}>
                    <Button size="sm" onClick={() => open({ kind: 'settle', group: g.id, pre: s })}>
                      {t('record_pay')}
                    </Button>
                    {(s.from === g.me || s.to === g.me) && (
                      <Button size="sm" onClick={() => void track(s)}>
                        {t('to_debts')}
                      </Button>
                    )}
                  </div>
                )}
              </div>
            ))
          ) : (
            <p className="muted">{t('all_settled')}</p>
          )}
          <ButtonRow>
            <Button size="sm" onClick={() => void copy()}>
              {t('copy_group')}
            </Button>
          </ButtonRow>
        </Panel>
        <div>
          <h2 style={{ fontSize: 22, marginBottom: 4 }}>{t('activity')}</h2>
          <List>
            {items.length ? (
              items.map((o, i) => {
                if (o.k === 's')
                  return (
                    <Row
                      key={o.s.id}
                      index={i}
                      icon={<TypeIcon kind="lent" />}
                      title={`${name(g, o.s.from_member)} → ${name(g, o.s.to_member)}`}
                      subtitle={`${t('payment_rec')} · ${formatDate(new Date(o.s.paid_on + 'T00:00'), lang)}`}
                      right={
                        <>
                          <span className="num">{formatMoney(Number(o.s.amount))}</span>
                          <SyncTag id={o.s.id} />
                        </>
                      }
                      onClick={
                        g.locked
                          ? undefined
                          : () => open({ kind: 'settle', group: g.id, id: o.s.id })
                      }
                    />
                  );
                const e = o.e;
                const amount = Number(e.amount);
                const sh = expenseShares({ amount, split: { mode: e.mode, parts: e.parts } }, ids);
                const me = g.me ? (sh[g.me] ?? 0) : 0;
                const dt = new Date(e.spent_on + 'T00:00');
                const right =
                  e.paid_by === g.me ? (
                    amount - me > 0.5 ? (
                      <span className={dstyles.amt} style={{ color: 'var(--ok)' }}>
                        <small>{t('you_lent')}</small>
                        <span className="num">{formatMoney(amount - me)}</span>
                      </span>
                    ) : (
                      <span className={dstyles.amt}>
                        <small className="muted">{t('your_share')}</small>
                        <span className="num">{formatMoney(me)}</span>
                      </span>
                    )
                  ) : me > 0 ? (
                    <span className={dstyles.amt} style={{ color: 'var(--red)' }}>
                      <small>{t('you_borrowed')}</small>
                      <span className="num">{formatMoney(me)}</span>
                    </span>
                  ) : (
                    <small className="muted">{t('not_involved')}</small>
                  );
                return (
                  <Row
                    key={e.id}
                    index={i}
                    icon={
                      <span className={styles.dateBlock} aria-hidden="true">
                        <span>{dt.getDate()}</span>
                        <span>
                          {new Intl.DateTimeFormat(locale, { month: 'short' }).format(dt)}
                        </span>
                      </span>
                    }
                    title={e.title}
                    subtitle={`${name(g, e.paid_by)} ${t('paid_l')} ${formatMoney(amount)} · ${t(`sc_${e.category}` as Key)}${e.note ? ` · ${e.note}` : ''}`}
                    right={
                      <>
                        {right}
                        <SyncTag id={e.id} />
                      </>
                    }
                    onClick={
                      g.locked ? undefined : () => open({ kind: 'exp', group: g.id, id: e.id })
                    }
                  />
                );
              })
            ) : (
              <p className="muted">{t('no_exp')}</p>
            )}
          </List>
        </div>
      </Columns>
    </>
  );
}
