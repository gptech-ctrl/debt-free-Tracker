import { useEffect, useRef, useState } from 'react';
import {
  Link,
  NavLink,
  Route,
  Routes,
  useLocation,
  useNavigate,
  useParams,
  useSearchParams,
} from 'react-router-dom';
import { formatDate, formatDayMonth, startOfDay, toLocalISODate } from '@dft/core';
import {
  markSeen,
  usesPercent,
  type BillRecord,
  type OrderRecord,
  type ProjectRecord,
} from '@dft/api';
import type { Key } from '@dft/i18n';
import {
  Button,
  ButtonRow,
  ChipGroup,
  Columns,
  EmptyState,
  Fab,
  FabMenu,
  Field,
  List,
  Panel,
  Row,
  StatTile,
  SplitBar,
  StatTiles,
  Switch,
  Tag,
  TypeIcon,
  useToast,
  PageTitle,
} from '@dft/ui';
import { useI18n } from '../lib/i18n';
import { BillList } from '../bills/BillList';
import { Loader } from '../lib/Loader';
import { formatMoney } from '../lib/money';
import { supabase } from '../lib/supabase';
import { SyncTag } from '../sync/SyncTag';
import { useSync } from '../sync/SyncProvider';
import { partnerName, useBizActions, useIncomes, useProjects, useRefreshBiz } from './data';
import { BizSheetsProvider } from './sheets';
import { InvoiceBuilder, InvoiceView } from './InvoiceBuilder';
import { whatsappUrl } from './share';
import { copyOrShow } from '../lib/copy';
import { useActivityText, useBizSheets, useYou } from './hooks';
import dstyles from '../debts/debts.module.css';
import { Reports } from './Reports';
import styles from './business.module.css';
import { RouterLink } from '../lib/RouterLink';

export function BusinessPage() {
  return (
    <BizSheetsProvider>
      <Routes>
        <Route index element={<Home />} />
        <Route path="reports" element={<Reports />} />
        <Route path=":id/*" element={<Project />} />
      </Routes>
    </BizSheetsProvider>
  );
}

const myLine = (p: ProjectRecord) => (p.me ? p.summary.partners[p.me] : undefined);

// ---------------------------------------------------------------- home
function Home() {
  const { t } = useI18n();
  const q = useProjects();
  const { open } = useBizSheets();
  const nav = useNavigate();
  if (!q.data) return <Loader queries={[q]} variant="list" />;
  const list = q.data;
  const active = list.filter((p) => !p.closed);
  const closed = list.filter((p) => p.closed);
  let profit = 0;
  let owed = 0;
  let owe = 0;
  let pending = 0;
  let toPay = 0;
  let toPayCount = 0;
  for (const p of list) {
    const l = myLine(p);
    if (l) {
      profit += p.summary.profitShare[p.me!] ?? 0;
      if (l.balance > 0) owed += l.balance;
      else owe -= l.balance;
    }
    pending += p.summary.pending;
    if (!p.closed) {
      toPay += p.summary.toPay;
      toPayCount += p.summary.toPayCount;
    }
  }
  const newBtn = (
    <Button variant="primary" onClick={() => open({ k: 'project' })}>
      {t('bz_new')}
    </Button>
  );
  const card = (p: ProjectRecord) => {
    const l = myLine(p);
    const others = p.partners.filter((m) => m.id !== p.me).map((m) => m.display_name);
    const s = p.summary;
    const pct =
      s.expenses > 0 ? Math.min(100, (s.received / s.expenses) * 100) : s.received > 0 ? 100 : 0;
    return (
      <button
        key={p.id}
        type="button"
        className={styles.card}
        onClick={() => nav(`/business/${p.id}`)}
      >
        <div className={styles.ctop}>
          <TypeIcon kind="business" />
          <div style={{ minWidth: 0, flex: 1 }}>
            <b style={{ fontSize: 18 }}>{p.row.name}</b>
            <div className="small muted">
              {others.length ? t('bz_with', { names: others.join(', ') }) : t('bz_solo')}
            </div>
          </div>
          {p.unseen > 0 && <span className={styles.dot}>{t('bz_new_n', { n: p.unseen })}</span>}
        </div>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          {p.row.is_sample && <Tag tone="mute">{t('bz_sample')}</Tag>}
          {p.closed && <Tag tone="mute">{t('bz_closed')}</Tag>}
          <SyncTag id={p.id} inLink />
        </div>
        <div className="small muted">
          {t('bz_spent', { amt: formatMoney(s.expenses) })} ·{' '}
          {t('bz_recv', { amt: formatMoney(s.received) })}
        </div>
        <div className={styles.bar} aria-hidden="true">
          <i style={{ width: `${pct}%` }} />
        </div>
        <div>
          {t('bz_profit_recv')}{' '}
          <b className="num" style={{ color: s.profit < 0 ? 'var(--red)' : 'var(--ok)' }}>
            {formatMoney(s.profit)}
          </b>
        </div>
        {s.toPay > 0 && (
          <div className={`small ${styles.toPayLine}`}>
            {t('bl_card_left', { x: formatMoney(s.toPay) })}
          </div>
        )}
        {l && Math.abs(l.balance) >= 0.5 && (
          <div className="small" style={{ color: l.balance > 0 ? 'var(--ok)' : 'var(--red)' }}>
            {l.balance > 0
              ? t('bz_line_get', { amt: formatMoney(l.balance) })
              : t('bz_line_owe', { amt: formatMoney(-l.balance) })}
          </div>
        )}
      </button>
    );
  };
  return (
    <>
      <PageTitle lead={t('bz_lead')}>{t('bz_title')}</PageTitle>
      <div className={dstyles.bar}>
        {list.length > 0 && (
          <span className={styles.homeActs}>
            <Link to="/business/reports" className={styles.reportsLink}>
              {t('br_btn')}
            </Link>
            {newBtn}
          </span>
        )}
      </div>
      {list.length ? (
        <>
          <StatTiles>
            <StatTile label={t('bz_k_active')} index={0}>
              <b style={{ fontSize: 26 }} className="num">
                {active.length}
              </b>
            </StatTile>
            <StatTile
              label={t('bz_k_profit')}
              value={profit}
              format={(n) => formatMoney(n)}
              tone={profit < 0 ? 'red' : 'ok'}
              index={1}
            />
            {(owed > 0 || !owe) && (
              <StatTile
                label={t('bz_k_owed')}
                value={owed}
                format={(n) => formatMoney(n)}
                index={2}
              />
            )}
            {owe > 0 && (
              <StatTile
                label={t('bz_k_owe')}
                value={owe}
                format={(n) => formatMoney(n)}
                tone="red"
                index={2}
              />
            )}
            <StatTile
              label={t('bz_k_pending')}
              value={pending}
              format={(n) => formatMoney(n)}
              index={3}
            />
            <div data-testid="bz-k-topay">
              <StatTile
                label={t('bl_k_topay')}
                value={toPay}
                format={(n) => formatMoney(n)}
                tone={toPay > 0 ? 'red' : undefined}
                sub={t(toPayCount === 1 ? 'bl_across_1' : 'bl_across_n', { n: toPayCount })}
                index={4}
              />
            </div>
          </StatTiles>
          <div className={styles.grid}>{active.map(card)}</div>
          {closed.length > 0 && (
            <>
              <h2 style={{ fontSize: 22 }}>{t('bz_closed_h')}</h2>
              <div className={styles.grid}>{closed.map(card)}</div>
            </>
          )}
        </>
      ) : (
        <EmptyState title={t('bz_empty_h')} actions={newBtn}>
          {t('bz_empty_p')}
        </EmptyState>
      )}
    </>
  );
}

// ---------------------------------------------------------------- project frame
function Project() {
  const { id } = useParams();
  const { t } = useI18n();
  const { pathname } = useLocation();
  const { open } = useBizSheets();
  const q = useProjects();
  const refresh = useRefreshBiz();
  const p = q.data?.find((x) => x.id === id);
  const seen = p?.me && p.unseen > 0;
  useEffect(() => {
    if (!id || !seen || !supabase) return;
    void markSeen(supabase, id)
      .then(refresh)
      .catch(() => undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once per visit with news
  }, [id, seen]);
  if (!q.data) return <Loader queries={[q]} variant="list" />;
  if (!p)
    return (
      <EmptyState
        level={1}
        title={t('bz_not_found')}
        actions={<Link to="/business">‹ {t('bz_all')}</Link>}
      >
        {t('bz_not_found_p')}
      </EmptyState>
    );
  const base = `/business/${p.id}`;
  const tabs: [string, Key][] = [
    [base, 'bz_t_overview'],
    [`${base}/expenses`, 'bz_t_expenses'],
    [`${base}/products`, 'bz_products'],
    [`${base}/orders`, 'bz_t_orders'],
    [`${base}/settle`, 'bz_t_settle'],
    [`${base}/reports`, 'br_btn'],
    [`${base}/settings`, 'bz_t_settings'],
  ];
  const tab = pathname.slice(base.length);
  const fab =
    tab === '' ? (
      <FabMenu
        label={t('bz_fab_menu')}
        items={[
          {
            id: 'expense',
            icon: 'receipt',
            label: t('bz_add_exp'),
            onSelect: () => open({ k: 'expense', p: p.id }),
          },
          {
            id: 'order',
            icon: 'bag',
            label: t('bz_add_order'),
            onSelect: () => open({ k: 'order', p: p.id }),
          },
        ]}
      />
    ) : tab === '/expenses' ? (
      <Fab label={t('bz_add_exp')} onClick={() => open({ k: 'expense', p: p.id })} />
    ) : tab === '/orders' ? (
      <Fab label={t('bz_add_order')} onClick={() => open({ k: 'order', p: p.id })} />
    ) : tab === '/products' ? (
      <Fab label={t('bz_add_product')} onClick={() => open({ k: 'product', p: p.id })} />
    ) : null;
  return (
    <>
      <PageTitle back={{ href: '/business', label: t('bz_all') }} linkComponent={RouterLink}>
        {p.row.name}
      </PageTitle>
      <div className={dstyles.bar}>
        <div style={{ display: 'flex', gap: 6 }}>
          {p.row.is_sample && <Tag tone="mute">{t('bz_sample')}</Tag>}
          {p.closed && <Tag tone="mute">{t('bz_closed')}</Tag>}
        </div>
      </div>
      <nav className={dstyles.subnav} aria-label={p.row.name} style={{ marginTop: 10 }}>
        {tabs.map(([to, k]) => (
          <NavLink key={to} to={to} end>
            {t(k)}
          </NavLink>
        ))}
      </nav>
      {p.closed && (
        <p className={styles.banner}>{t(p.locked ? 'bz_locked_banner' : 'bz_closed_banner')}</p>
      )}
      <Routes>
        <Route index element={<Overview p={p} />} />
        <Route
          path="expenses"
          element={
            <>
              <Expenses p={p} />
              <BillList project={p} />
            </>
          }
        />
        <Route path="products" element={<Products p={p} />} />
        <Route path="orders" element={<Orders p={p} />} />
        <Route path="settle" element={<Settle p={p} />} />
        <Route path="reports" element={<Reports projectId={p.id} />} />
        <Route path="settings" element={<Settings p={p} />} />
        <Route path="invoice/:orderId" element={<InvoiceBuilder p={p} />} />
        <Route path="doc/:docId" element={<InvoiceView p={p} />} />
      </Routes>
      {!p.closed && fab}
    </>
  );
}

// ---------------------------------------------------------------- overview
function Overview({ p }: { p: ProjectRecord }) {
  const { t } = useI18n();
  const you = useYou();
  const nav = useNavigate();
  const [view, setView] = useState<'received' | 'billed'>('received');
  const s = p.summary;
  const inAmt = view === 'received' ? s.received : s.billed;
  const profit = view === 'received' ? s.profit : s.projected;
  const gst = view === 'received' ? s.gstDue : s.gstDueBilled;
  const pctMode = usesPercent({
    mode: p.row.split_mode as 'equal',
    restMode: p.row.rest_mode as 'equal',
  });
  const total = Math.round(p.partners.reduce((a, m) => a + Number(m.share_pct), 0) * 100) / 100;
  const waiting = p.orders.filter((o) => o.status !== 'cancelled' && o.due > 0);
  const top = [...p.expenses]
    .filter((e) => !e.is_personal)
    .sort((a, b) => Number(b.amount) - Number(a.amount))[0];
  return (
    <>
      {p.isOwner && pctMode && Math.abs(total - 100) > 0.001 && (
        <p className={styles.banner} role="status">
          {t('bz_share_warn', { n: total })}
        </p>
      )}
      <Columns>
        <Panel>
          <div className={styles.otop}>
            <h2 style={{ margin: 0 }}>{t('bz_pl')}</h2>
            <ChipGroup
              label={t('bz_pl')}
              value={view}
              onChange={setView}
              options={[
                { value: 'received', label: t('bz_v_received') },
                { value: 'billed', label: t('bz_v_billed') },
              ]}
            />
          </div>
          <div className={styles.kv}>
            <span>{t(view === 'received' ? 'bz_money_in_r' : 'bz_money_in_b')}</span>
            <b className="num" style={{ color: 'var(--ok)' }}>
              {formatMoney(inAmt)}
            </b>
          </div>
          <div className={styles.kv}>
            <span>{t('bz_money_out')}</span>
            <b className="num" style={{ color: 'var(--red)' }}>
              − {formatMoney(s.expenses)}
            </b>
          </div>
          <div className={styles.kv}>
            <b>{t(profit < 0 ? 'bz_loss' : 'bz_profit')}</b>
            <b
              className={`num ${styles.big}`}
              data-testid="bz-profit"
              style={{ color: profit < 0 ? 'var(--red)' : 'var(--ok)' }}
            >
              {formatMoney(Math.abs(profit))}
            </b>
          </div>
          {gst !== 0 && (
            <div className={styles.kv} data-testid="bz-gst-due">
              <span>{t(gst < 0 ? 'bz_gst_claim_h' : 'bz_gst_due_h')}</span>
              <b className="num">{formatMoney(Math.abs(gst))}</b>
            </div>
          )}
          {view === 'received' && s.pending > 0 && (
            <p className="small muted" style={{ margin: '8px 0 0' }}>
              {t('bz_if_pending', { amt: formatMoney(s.pending), total: formatMoney(s.projected) })}
            </p>
          )}
        </Panel>
        <Panel title={t('bz_partners')}>
          {p.partners.map((m) => {
            const l = s.partners[m.id];
            if (!l) return null;
            const v = l.balance;
            return (
              <div key={m.id} className={styles.kv}>
                <div>
                  <div>
                    {partnerName(p, m.id, you)}
                    {pctMode && ` · ${Number(m.share_pct)}%`}
                  </div>
                  <div className="small muted">
                    {t('bz_paid_coll', {
                      paid: formatMoney(l.paid),
                      coll: formatMoney(l.collected),
                    })}
                  </div>
                </div>
                <div style={{ textAlign: 'right' }}>
                  <b
                    className="num"
                    style={{
                      color: Math.abs(v) < 0.5 ? 'var(--mute)' : v > 0 ? 'var(--ok)' : 'var(--red)',
                    }}
                  >
                    {v > 0.5 ? '+ ' : v < -0.5 ? '− ' : ''}
                    {formatMoney(Math.abs(v))}
                  </b>
                  <div className="small muted">
                    {Math.abs(v) < 0.5 ? t('settled') : t(v > 0 ? 'bz_gets' : 'bz_owes')}
                  </div>
                </div>
              </div>
            );
          })}
          {s.transfers.length > 0 && (
            <ButtonRow>
              <Button variant="primary" onClick={() => nav(`/business/${p.id}/settle`)}>
                {t('bz_see_settle')}
              </Button>
            </ButtonRow>
          )}
        </Panel>
      </Columns>
      {s.expenses > 0 && <BillsPanel p={p} />}
      {waiting.length > 0 && (
        <Panel title={t('bz_waiting')} style={{ marginTop: 16 }}>
          {waiting.map((o) => {
            const inv = o.invoices.find((i) => i.kind === 'invoice' && !i.replaced_by && i.number);
            return (
              <div key={o.id} className={styles.kv}>
                <span>
                  {o.customer_name}
                  {inv ? ` · ${inv.number}` : ''}
                </span>
                <b className={`num ${styles.due}`}>{formatMoney(o.due)}</b>
              </div>
            );
          })}
        </Panel>
      )}
      {top && s.expenses > 0 && (
        <p className="small muted" style={{ textAlign: 'center', marginTop: 16 }}>
          {t('bz_top_exp', {
            name: top.title,
            amt: formatMoney(Number(top.amount)),
            pct: Math.round((Number(top.amount) / s.expenses) * 100),
          })}
        </p>
      )}
    </>
  );
}

/** Bills paid vs still to pay, and what that means for settle up. */
function BillsPanel({ p }: { p: ProjectRecord }) {
  const { t } = useI18n();
  const nav = useNavigate();
  const s = p.summary;
  const txt = t('bl_bar_txt', { paid: formatMoney(s.billsPaid), left: formatMoney(s.toPay) });
  return (
    <Panel title={t('bl_bar_h')} style={{ marginTop: 16 }}>
      <div className={styles.kv} data-testid="bz-to-pay">
        <span>{t('bl_k_topay')}</span>
        <b className="num" style={{ color: s.toPay > 0 ? 'var(--red)' : 'var(--ok)' }}>
          {formatMoney(s.toPay)}
        </b>
      </div>
      <SplitBar
        label={t('bl_bar_label', { paid: formatMoney(s.billsPaid), left: formatMoney(s.toPay) })}
        parts={[
          { value: s.billsPaid, color: 'var(--ok)' },
          { value: s.toPay, color: 'var(--amber)' },
        ]}
      />
      <p className="small" style={{ margin: '8px 0 0' }}>
        {txt}
      </p>
      {s.toPay > 0 && (
        <>
          <p className={`small ${styles.billNote}`}>
            <b>{t('bl_settle_h')}</b>
            <br />
            {t('bl_settle_note', { x: formatMoney(s.toPay) })}
          </p>
          <ButtonRow>
            <Button size="sm" onClick={() => nav(`/business/${p.id}/expenses?show=topay`)}>
              {t('bl_see_topay')}
            </Button>
          </ButtonRow>
        </>
      )}
    </Panel>
  );
}

// ---------------------------------------------------------------- expenses
function Expenses({ p }: { p: ProjectRecord }) {
  const { t, lang } = useI18n();
  const you = useYou();
  const { open } = useBizSheets();
  const [params] = useSearchParams();
  const [show, setShow] = useState<'all' | 'topay' | 'paid'>(
    params.get('show') === 'topay' ? 'topay' : 'all',
  );
  const add = (className?: string) =>
    !p.closed && (
      <Button
        variant="primary"
        className={className}
        onClick={() => open({ k: 'expense', p: p.id })}
      >
        {t('bz_add_exp')}
      </Button>
    );
  if (!p.expenses.length)
    return (
      <EmptyState title={t('bz_no_exp')} actions={add() || undefined}>
        {t('bz_no_exp_p')}
      </EmptyState>
    );
  const toPay = p.expenses.filter((e) => e.status !== 'paid');
  const paid = p.expenses.filter((e) => e.status === 'paid');
  const list = show === 'topay' ? toPay : show === 'paid' ? paid : p.expenses;
  const day = (s: string) => formatDayMonth(new Date(s + 'T00:00'), lang);
  const who = (ids: readonly string[]) =>
    [...new Set(ids)].map((x) => partnerName(p, x, you)).join(', ');
  const sub = (e: BillRecord) => {
    const cat = t(`bz_c_${e.category}` as Key) + (e.note ? ` · ${e.note}` : '');
    if (e.status === 'unpaid')
      return [e.supplier || cat, e.due_date ? t('bl_due_d', { d: day(e.due_date) }) : null]
        .filter(Boolean)
        .join(' · ');
    if (e.status === 'part')
      return t('bl_part_by', {
        x: formatMoney(e.paid),
        who: who(e.pays.map((x) => x.paid_by)),
      });
    return `${e.supplier || cat} · ${t('bl_paid_by', { who: who(e.pays.map((x) => x.paid_by)) })} · ${formatDate(new Date(e.spent_on + 'T00:00'), lang)}`;
  };
  return (
    <>
      <div className={dstyles.bar} style={{ marginBottom: 12 }}>
        <span className="muted">{t('bz_spent', { amt: formatMoney(p.summary.expenses) })}</span>
        {add(styles.topAdd)}
      </div>
      <ChipGroup
        label={t('bl_show')}
        value={show}
        onChange={setShow}
        options={[
          { value: 'all', label: t('bl_all_n', { n: p.expenses.length }) },
          { value: 'topay', label: t('bl_topay_n', { n: toPay.length }) },
          { value: 'paid', label: t('bl_paid_n', { n: paid.length }) },
        ]}
      />
      <Columns>
        <List>
          {list.length === 0 && <p className="muted">{t('bl_none_topay')}</p>}
          {list.map((e, i) => (
            <div key={e.id} data-bill={e.title} className={styles.billRow}>
              <Row
                index={i}
                icon={<TypeIcon kind="business" />}
                title={
                  <>
                    {e.title}
                    {e.is_personal && (
                      <>
                        {' '}
                        <Tag tone="mute">{t('bz_personal_tag')}</Tag>
                      </>
                    )}
                    {e.receipt_path && <span aria-label={t('bz_view_receipt')}> 📎</span>}
                  </>
                }
                subtitle={sub(e)}
                right={
                  <span className={styles.billRight}>
                    <span className="num">{formatMoney(Number(e.amount))}</span>
                    <SyncTag id={e.id} />
                    {e.status === 'paid' ? (
                      <Tag tone="ok">{t('bl_tag_paid')}</Tag>
                    ) : (
                      <button
                        type="button"
                        className={e.status === 'part' ? styles.payPart : styles.payNone}
                        disabled={p.closed}
                        onClick={() => open({ k: 'billPay', p: p.id, id: e.id })}
                      >
                        {e.status === 'part'
                          ? t('bl_tag_left', { x: formatMoney(e.left) })
                          : t('bl_tag_unpaid')}
                      </button>
                    )}
                  </span>
                }
                onClick={p.closed ? undefined : () => open({ k: 'expense', p: p.id, id: e.id })}
              />
            </div>
          ))}
        </List>
        <div style={{ display: 'grid', gap: 16, alignContent: 'start' }}>
          <Panel title={t('bz_by_cat')}>
            {p.summary.byCategory.map((c) => (
              <div key={c.category} className={styles.kv}>
                <span>{t(`bz_c_${c.category}` as Key)}</span>
                <span className="num">{formatMoney(c.amount)}</span>
              </div>
            ))}
          </Panel>
          <Panel title={t('bz_by_partner')}>
            {p.partners.map((m) => (
              <div key={m.id} className={styles.kv}>
                <span>{partnerName(p, m.id, you)}</span>
                <span className="num">{formatMoney(p.summary.partners[m.id]?.paid ?? 0)}</span>
              </div>
            ))}
          </Panel>
        </div>
      </Columns>
    </>
  );
}

// ---------------------------------------------------------------- orders
function OrderCard({ p, o }: { p: ProjectRecord; o: OrderRecord }) {
  const { t, lang } = useI18n();
  const you = useYou();
  const { open } = useBizSheets();
  const cancelled = o.status === 'cancelled';
  const tone = o.status === 'delivered' ? 'ok' : cancelled ? 'mute' : 'blue';
  const headId = `bz-o-${o.id}`;
  const nav = useNavigate();
  const toast = useToast();
  const docs = o.invoices.filter((d) => !d.replaced_by);
  const sync = useSync();
  const b = p.business;
  const remindText = t('bz_wa_remind', {
    name: o.customer_name,
    amt: formatMoney(o.due),
    biz: b.name || p.row.name,
    upi: b.upi.on && b.upi.id ? t('bz_wa_upi', { id: b.upi.id }) : '',
  });
  const wa = whatsappUrl(o.customer_phone, remindText);
  return (
    <article className={styles.order} aria-labelledby={headId}>
      <div className={styles.otop}>
        <div>
          <b id={headId} style={{ fontSize: 17 }}>
            {o.customer_name}
          </b>
          <div className="small muted">
            {o.lines.map((l) => t('bz_lines', { qty: Number(l.qty), name: l.name })).join(', ')}
          </div>
        </div>
        <span style={{ display: 'flex', gap: 6, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
          {!cancelled && o.paid > 0 && o.due > 0 && <Tag tone="red">{t('bl_part_paid')}</Tag>}
          <Tag tone={tone}>{t(`bz_s_${o.status}` as Key)}</Tag>
          <SyncTag id={o.id} />
        </span>
      </div>
      {o.delivery_date && !cancelled && o.status !== 'delivered' && (
        <div className="small">
          {t('bz_deliver_by', { date: formatDate(new Date(o.delivery_date + 'T00:00'), lang) })}
        </div>
      )}
      {!cancelled && (
        <>
          <div className={styles.bar} aria-hidden="true">
            <i
              style={{ width: `${o.payable > 0 ? Math.min(100, (o.paid / o.payable) * 100) : 0}%` }}
            />
          </div>
          <div className={`small ${styles.ogot}`}>
            <span className="muted">
              {t('bz_recv_of', { paid: formatMoney(o.paid), total: formatMoney(o.payable) })}
            </span>
            {o.due > 0 ? (
              <b className={styles.due}>{t('bz_due', { amt: formatMoney(o.due) })}</b>
            ) : (
              <Tag tone="ok">{t('bz_paid')}</Tag>
            )}
          </div>
        </>
      )}
      {cancelled && o.paid > 0 && (
        <div className="small" style={{ color: 'var(--red)' }}>
          {t('bz_cancel_recv', { amt: formatMoney(o.paid) })}
        </div>
      )}
      {o.payments.length > 0 && (
        <div>
          {o.payments.map((x) => (
            <div key={x.id} className={styles.payRow}>
              <button
                type="button"
                className={styles.pay}
                disabled={p.closed}
                onClick={() => open({ k: 'payment', p: p.id, order: o.id, id: x.id })}
              >
                <span className="small">
                  {formatDate(new Date(x.paid_on + 'T00:00'), lang)} ·{' '}
                  {partnerName(p, x.received_by, you)}
                </span>
                <span className="num small">{formatMoney(Number(x.amount))}</span>
              </button>
              {!p.closed && (
                <Button
                  size="sm"
                  aria-label={t('bz_rcpt_for_btn', { amt: formatMoney(Number(x.amount)) })}
                  onClick={() =>
                    nav(`/business/${p.id}/invoice/${o.id}?kind=receipt&payment=${x.id}`)
                  }
                >
                  {t('bz_receipt_btn')}
                </Button>
              )}
            </div>
          ))}
        </div>
      )}
      {docs.length > 0 && (
        <div className={styles.docs} aria-label={t('bz_saved_list')}>
          {docs.map((d) => (
            <Link key={d.id} to={`/business/${p.id}/doc/${d.id}`}>
              {d.kind === 'receipt' ? '🧾' : '📄'}{' '}
              {d.number ?? t(sync.stateOf(d.id) ? 'inv_no_pending' : 'bz_no_number')}
            </Link>
          ))}
        </div>
      )}
      {!p.closed && (
        <div className={styles.actions}>
          {!cancelled && o.due > 0 && (
            <Button
              size="sm"
              variant="primary"
              onClick={() => open({ k: 'payment', p: p.id, order: o.id })}
            >
              {t('bz_record_pay')}
            </Button>
          )}
          {!cancelled && (
            <Button size="sm" onClick={() => nav(`/business/${p.id}/invoice/${o.id}`)}>
              {t('bz_invoice')}
            </Button>
          )}
          {!cancelled && o.due === 0 && o.paid > 0 && (
            <Button size="sm" onClick={() => nav(`/business/${p.id}/invoice/${o.id}?kind=receipt`)}>
              {t('bz_receipt_btn')}
            </Button>
          )}
          <Button size="sm" onClick={() => open({ k: 'order', p: p.id, id: o.id })}>
            {t('edit')}
          </Button>
        </div>
      )}
      {!cancelled && o.due > 0 && (
        <div className={styles.actions}>
          {wa ? (
            <a className={styles.waLink} href={wa} target="_blank" rel="noopener noreferrer">
              {t('bz_remind')}
            </a>
          ) : (
            <Button
              size="sm"
              onClick={() =>
                void copyOrShow(remindText).then((ok) => ok && toast.show(t('bz_no_phone')))
              }
            >
              {t('bz_remind')}
            </Button>
          )}
        </div>
      )}
    </article>
  );
}

function Orders({ p }: { p: ProjectRecord }) {
  const { t } = useI18n();
  const { open } = useBizSheets();
  const s = p.summary;
  const openO = p.orders
    .filter((o) => o.status === 'to_make' || o.status === 'ready')
    .sort((a, b) => (a.delivery_date ?? '9999').localeCompare(b.delivery_date ?? '9999'));
  const rest = p.orders.filter((o) => !openO.includes(o));
  const addOrder = !p.closed && (
    <Button
      variant="primary"
      className={styles.topAdd}
      onClick={() => open({ k: 'order', p: p.id })}
    >
      {t('bz_add_order')}
    </Button>
  );
  return (
    <>
      <StatTiles compact>
        <StatTile
          label={t('bz_billed')}
          value={s.billed}
          format={(n) => formatMoney(n)}
          index={0}
        />
        <StatTile
          label={t('bz_received')}
          value={s.received}
          format={(n) => formatMoney(n)}
          tone="ok"
          index={1}
        />
      </StatTiles>
      <div className={dstyles.bar} style={{ margin: '16px 0 10px' }}>
        <h2 style={{ fontSize: 22, margin: 0 }}>{t('bz_t_orders')}</h2>
        {addOrder}
      </div>
      {!p.products.length && !p.closed && (
        <p className="small muted">
          {t('bz_products_first')}{' '}
          <Link to={`/business/${p.id}/products`}>{t('bz_go_products')}</Link>
        </p>
      )}
      {p.orders.length ? (
        <div className={styles.orders}>
          {[...openO, ...rest].map((o) => (
            <OrderCard key={o.id} p={p} o={o} />
          ))}
        </div>
      ) : (
        <EmptyState title={t('bz_no_orders')}>{t('bz_no_orders_p')}</EmptyState>
      )}
    </>
  );
}

// ---------------------------------------------------------------- products
function Products({ p }: { p: ProjectRecord }) {
  const { t } = useI18n();
  const { open } = useBizSheets();
  const add = (className?: string) =>
    !p.closed && (
      <Button
        variant="primary"
        className={className}
        onClick={() => open({ k: 'product', p: p.id })}
      >
        {t('bz_add_product')}
      </Button>
    );
  return (
    <>
      <div className={dstyles.bar} style={{ margin: '6px 0 10px' }}>
        <h2 style={{ fontSize: 22, margin: 0 }}>{t('bz_products')}</h2>
        {p.products.length > 0 && add(styles.topAdd)}
      </div>
      {p.products.length ? (
        <div className={styles.orders}>
          {p.products.map((x) => {
            const st = p.stats[x.id];
            const price = formatMoney(Number(x.price));
            return (
              <button
                key={x.id}
                type="button"
                className={styles.product}
                disabled={p.closed}
                onClick={() => open({ k: 'product', p: p.id, id: x.id })}
              >
                <span className={styles.productTop}>
                  <b>{x.name}</b>
                  {st?.margin != null && (
                    <Tag tone="ok">{t('bz_margin', { n: Math.round(st.margin * 100) })}</Tag>
                  )}
                </span>
                {x.spec && <span className={styles.spec}>{x.spec}</span>}
                <span className="small muted">
                  {x.unit_cost != null
                    ? t('bz_sell_cost', {
                        price,
                        cost: formatMoney(Number(x.unit_cost)),
                        n: st?.sold ?? 0,
                      })
                    : t('bz_sell', { price, n: st?.sold ?? 0 })}
                </span>
              </button>
            );
          })}
        </div>
      ) : (
        <EmptyState title={t('bz_no_products_t')} actions={add() || undefined}>
          {t('bz_no_products')}
        </EmptyState>
      )}
    </>
  );
}

// ---------------------------------------------------------------- my profit as income (§6.6)
function IncomePanel({ p }: { p: ProjectRecord }) {
  const { t, lang } = useI18n();
  const act = useBizActions();
  const incQ = useIncomes();
  const share = Math.round((p.summary.profitShare[p.me ?? ''] ?? 0) * 100) / 100;
  const cur = incQ.data?.find((x) => x.bpt_project_id === p.id);
  const add = () => void act.saveIncome(p, cur, share, toLocalISODate(startOfDay()));
  if (!incQ.data) return null;
  return (
    <Panel title={share > 0 ? t('bz_inc_h', { amt: formatMoney(share) }) : undefined}>
      {share <= 0 && !cur ? (
        <p className="small muted" style={{ margin: 0 }}>
          {t('bz_inc_none')}
        </p>
      ) : cur ? (
        <>
          <p style={{ marginTop: 0 }}>
            {t('bz_inc_added', {
              amt: formatMoney(Number(cur.amount)),
              date: formatDate(new Date(cur.received_on + 'T00:00'), lang),
            })}
          </p>
          <div className={styles.actions}>
            {share > 0 && Math.abs(share - Number(cur.amount)) >= 0.01 && (
              <Button size="sm" variant="primary" onClick={add}>
                {t('bz_inc_update', { amt: formatMoney(share) })}
              </Button>
            )}
            <Button size="sm" onClick={() => void act.removeIncome(p, cur)}>
              {t('bz_inc_remove')}
            </Button>
          </div>
        </>
      ) : (
        <>
          <Button variant="primary" onClick={add}>
            {t('bz_inc_add')}
          </Button>
          <p className="small muted">{t('bz_inc_hint')}</p>
        </>
      )}
    </Panel>
  );
}

// ---------------------------------------------------------------- settle up
function Settle({ p }: { p: ProjectRecord }) {
  const { t, lang } = useI18n();
  const you = useYou();
  const { open } = useBizSheets();
  const sync = useSync();
  const s = p.summary;
  const nm = (id: string) => p.partners.find((m) => m.id === id)?.display_name ?? '?';
  const line = (x: { from: string; to: string; amount: number }) =>
    x.from === p.me
      ? t('bz_you_pay', { to: nm(x.to), amt: formatMoney(x.amount) })
      : x.to === p.me
        ? t('bz_pays_you', { from: nm(x.from), amt: formatMoney(x.amount) })
        : t('bz_pays', { from: nm(x.from), to: nm(x.to), amt: formatMoney(x.amount) });
  // A copy still waiting to sync has only my partner row: its shares and income aren't right yet.
  if (sync.list().some((o) => o.kind === 'biz.project.copy' && o.creates.includes(p.id)))
    return <p className="muted">{t('sync_tag')}</p>;
  return (
    <Columns>
      <div style={{ display: 'grid', gap: 16, alignContent: 'start' }}>
        <Panel title={t('bz_square')}>
          {s.transfers.length ? (
            s.transfers.map((x) => (
              <div key={`${x.from}-${x.to}`} className={styles.kv} style={{ alignItems: 'center' }}>
                <b>{line(x)}</b>
                {!p.closed && (
                  <Button size="sm" onClick={() => open({ k: 'payout', p: p.id, pre: x })}>
                    {t('bz_record_payout')}
                  </Button>
                )}
              </div>
            ))
          ) : (
            <p className="muted">{t('bz_all_settled')}</p>
          )}
          {s.pending > 0 && (
            <p className="small muted">{t('bz_settle_note', { amt: formatMoney(s.pending) })}</p>
          )}
          {s.toPay > 0 && (
            <p className="small muted">{t('bl_settle_note', { x: formatMoney(s.toPay) })}</p>
          )}
        </Panel>
        <IncomePanel p={p} />
        <Capital p={p} />
        <Panel title={t('bz_payouts')}>
          {p.payouts.length ? (
            p.payouts.map((x) => (
              <button
                key={x.id}
                type="button"
                className={styles.pay}
                disabled={p.closed}
                onClick={() => open({ k: 'payout', p: p.id, id: x.id })}
              >
                <span className="small">
                  {partnerName(p, x.from_partner, you)} → {partnerName(p, x.to_partner, you)} ·{' '}
                  {formatDate(new Date(x.paid_on + 'T00:00'), lang)}
                </span>
                <span className="num small">{formatMoney(Number(x.amount))}</span>
              </button>
            ))
          ) : (
            <p className="small muted">—</p>
          )}
        </Panel>
      </div>
      <Panel title={t('bz_how')}>
        {p.partners.map((m) => {
          const l = s.partners[m.id];
          if (!l) return null;
          const rows: [Key, number][] = [
            ['bz_l_paid', l.paid],
            ['bz_l_share', l.share],
            ['bz_l_coll', -l.collected],
            ['bz_l_sent', l.sent],
            ['bz_l_recv', -l.received],
          ];
          return (
            <div key={m.id} style={{ marginBottom: 14 }}>
              <b>{partnerName(p, m.id, you)}</b>
              {rows
                .filter(([, v]) => Math.abs(v) >= 0.005)
                .map(([k, v]) => (
                  <div key={k} className={styles.kv} style={{ padding: '6px 0' }}>
                    <span className="small">{t(k)}</span>
                    <span className="num small">
                      {v < 0 ? '− ' : '+ '}
                      {formatMoney(Math.abs(v))}
                    </span>
                  </div>
                ))}
              <div className={styles.kv} style={{ padding: '6px 0' }}>
                <b className="small">
                  {Math.abs(l.balance) < 0.5
                    ? t('bz_l_even')
                    : t(l.balance > 0 ? 'bz_l_get' : 'bz_l_pay')}
                </b>
                <b className="num small">{formatMoney(Math.abs(l.balance))}</b>
              </div>
            </div>
          );
        })}
      </Panel>
    </Columns>
  );
}

// ---------------------------------------------------------------- settings
/** Deleting a project takes everything with it, so the owner types its name first. */
function DeleteProject({ p }: { p: ProjectRecord }) {
  const { t } = useI18n();
  const act = useBizActions();
  const nav = useNavigate();
  const [typed, setTyped] = useState('');
  const [busy, setBusy] = useState(false);
  const nameRef = useRef<HTMLInputElement>(null);
  // Opened by Delete project: the name field is the next thing to do.
  useEffect(() => nameRef.current?.focus(), []);
  const same = typed.trim().toLowerCase() === p.row.name.trim().toLowerCase();
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (!same || busy) return;
        setBusy(true);
        void act.deleteProject(p).then((ok) => {
          setBusy(false);
          if (ok) nav('/business');
        });
      }}
    >
      <h3 className={styles.label}>{t('bz_delete_h')}</h3>
      <p className="small muted">{t('bz_delete_p')}</p>
      <Field label={t('bz_name')}>
        <input
          ref={nameRef}
          type="text"
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
          maxLength={80}
          value={typed}
          onChange={(e) => setTyped(e.target.value)}
        />
      </Field>
      <ButtonRow>
        <Button variant="danger" type="submit" disabled={!same || busy}>
          {t('bz_delete')}
        </Button>
      </ButtonRow>
    </form>
  );
}

/** Money partners put in or took out. It never changes who owes whom. */
function Capital({ p }: { p: ProjectRecord }) {
  const { t, lang } = useI18n();
  const you = useYou();
  const { open } = useBizSheets();
  return (
    <div data-capital>
      <Panel title={t('bz_capital_h')}>
        {(p.capital ?? []).map((x) => (
          <button
            key={x.id}
            type="button"
            className={styles.pay}
            disabled={p.closed}
            onClick={() => open({ k: 'capital', p: p.id, id: x.id })}
          >
            <span className="small">
              {t(x.kind === 'drawing' ? 'bz_k_drawing' : 'bz_k_capital')} ·{' '}
              {partnerName(p, x.partner_id, you)} ·{' '}
              {formatDate(new Date(x.entry_date + 'T00:00'), lang)}
            </span>
            <span className="num small">{formatMoney(Number(x.amount))}</span>
          </button>
        ))}
        {!p.closed && (
          <ButtonRow>
            <Button size="sm" onClick={() => open({ k: 'capital', p: p.id })}>
              {t('bz_capital_add')}
            </Button>
          </ButtonRow>
        )}
      </Panel>
    </div>
  );
}

function Settings({ p }: { p: ProjectRecord }) {
  const { t, lang } = useI18n();
  const you = useYou();
  const { open } = useBizSheets();
  const act = useBizActions();
  const nav = useNavigate();
  const text = useActivityText();
  const [deleting, setDeleting] = useState(false);
  const rule =
    p.row.split_mode === 'fixed'
      ? `${t('bz_r_fixed')} (${t(p.row.rest_mode === 'percent' ? 'bz_r_percent' : 'bz_r_equal')})`
      : t(p.row.split_mode === 'percent' ? 'bz_r_percent' : 'bz_r_equal');
  return (
    <Columns>
      <div style={{ display: 'grid', gap: 16, alignContent: 'start' }}>
        <Panel title={t('bz_details')}>
          <div className={styles.kv}>
            <span>{t('bz_start')}</span>
            <span>{formatDate(new Date(p.row.start_date + 'T00:00'), lang)}</span>
          </div>
          {p.row.end_date && (
            <div className={styles.kv}>
              <span>{t('bz_end')}</span>
              <span>{formatDate(new Date(p.row.end_date + 'T00:00'), lang)}</span>
            </div>
          )}
          <div className={styles.kv}>
            <span>{t('bz_rule')}</span>
            <span>{rule}</span>
          </div>
          {!p.closed && (
            <ButtonRow>
              <Button onClick={() => open({ k: 'project', id: p.id })}>{t('bz_proj_edit')}</Button>
            </ButtonRow>
          )}
        </Panel>
        {p.partners.some((m) => m.id === p.me && m.role === 'owner') && (
          <Panel title={t('bz_gst')}>
            <div className={styles.switchRow}>
              <span className="small muted">{t('bz_gst_help')}</span>
              <Switch
                checked={!!p.row.gst_on}
                disabled={p.closed}
                onChange={(on) => void act.setGst(p, on)}
                label={t('bz_gst')}
              />
            </div>
          </Panel>
        )}
        <Panel title={t('bz_partners')}>
          {p.partners.map((m) => (
            <div key={m.id} className={styles.kv}>
              <span>
                {partnerName(p, m.id, you)}
                {usesPercent({
                  mode: p.row.split_mode as 'equal',
                  restMode: p.row.rest_mode as 'equal',
                }) && ` · ${Number(m.share_pct)}%`}
                {!m.user_id && m.invite_email && (
                  <span className="small muted" style={{ display: 'block' }}>
                    {t('bz_waiting_for', { who: m.invite_email })}
                  </span>
                )}
              </span>
              <Tag tone={m.role === 'owner' ? 'blue' : m.user_id ? 'ok' : 'mute'}>
                {t(
                  m.role === 'owner'
                    ? 'bz_owner'
                    : m.user_id
                      ? 'bz_joined'
                      : m.invite_email
                        ? 'bz_pending_inv'
                        : 'bz_not_invited',
                )}
              </Tag>
            </div>
          ))}
          <p className="small muted">
            <b>{t('bz_can_do')}</b> {t('bz_can_do_p')}
          </p>
        </Panel>
        <Panel>
          <ButtonRow>
            <Button
              onClick={() =>
                void act
                  .copyProject(p, t('bz_copy_name', { name: p.row.name }).slice(0, 80))
                  .then((id) => id && nav(`/business/${id}/settings`))
              }
            >
              {t('bz_copy')}
            </Button>
            {p.isOwner &&
              (p.closed ? (
                <Button onClick={() => void act.setStatus(p, 'active')}>{t('bz_reopen')}</Button>
              ) : (
                <Button onClick={() => open({ k: 'close', p: p.id })}>{t('bz_close')}</Button>
              ))}
            {p.isOwner && !deleting && (
              <Button onClick={() => setDeleting(true)}>{t('bz_delete')}</Button>
            )}
          </ButtonRow>
          <p className="small muted">{t('bz_copy_p')}</p>
          {p.isOwner && deleting && <DeleteProject p={p} />}
        </Panel>
      </div>
      <Panel title={t('bz_activity')}>
        {p.activity.length ? (
          p.activity.slice(0, 20).map((a) => (
            <div key={a.id} className={styles.kv}>
              <span className="small">{text(p, a)}</span>
              <span className="small muted" style={{ whiteSpace: 'nowrap' }}>
                {formatDate(new Date(a.created_at), lang)}
              </span>
            </div>
          ))
        ) : (
          <p className="small muted">{t('bz_no_activity')}</p>
        )}
      </Panel>
    </Columns>
  );
}
