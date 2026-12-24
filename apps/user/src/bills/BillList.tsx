import { useState } from 'react';
import {
  daysBetween,
  formatDayMonth,
  formatDaysLate,
  formatDaysLeft,
  parseLocalISODate,
  startOfDay,
  toLocalISODate,
} from '@dft/core';
import type { ProjectRecord } from '@dft/api';
import { Button, EmptyState, List, PageTitle, Row, Section, TypeIcon } from '@dft/ui';
import { useI18n } from '../lib/i18n';
import { Loader } from '../lib/Loader';
import { formatMoney } from '../lib/money';
import { SyncTag } from '../sync/SyncTag';
import { EVERY, useBills, type Bill } from './data';
import { BillSheet, PayBillSheet } from './BillSheet';
import styles from '../home/home.module.css';
import { RouterLink } from '../lib/RouterLink';

/**
 * The Edit and Mark paid sheets for a list of bills. Held by the list, not the row: a refetch
 * can move a bill to another group, and its open sheet must stay.
 */
export function useBillSheet(bills: readonly Bill[], project?: ProjectRecord) {
  const [sheet, open] = useState<{ id: string; kind: 'edit' | 'pay' } | null>(null);
  const bill = bills.find((b) => b.id === sheet?.id);
  const Sheet = sheet?.kind === 'pay' ? PayBillSheet : BillSheet;
  return {
    open: (id: string, kind: 'edit' | 'pay') => open({ id, kind }),
    element: bill && <Sheet bill={bill} project={project} onClose={() => open(null)} />,
  };
}

/** A bill with its next due date and Mark paid; tap to edit. Read-only in a closed project. */
export function BillRow({
  bill,
  project,
  index,
  onOpen,
}: {
  bill: Bill;
  project?: ProjectRecord;
  index: number;
  onOpen: (id: string, kind: 'edit' | 'pay') => void;
}) {
  const { t, lang } = useI18n();
  const due = parseLocalISODate(bill.due);
  const days = daysBetween(startOfDay(), due);
  const left = formatDaysLeft(days, lang);
  return (
    <Row
      index={index}
      icon={<TypeIcon kind={bill.kind === 'rent' ? 'rent' : 'bills'} />}
      title={bill.name}
      subtitle={
        <>
          {days < 0 ? (
            <span className="od">
              {t('overdue')} · {formatDaysLate(-days, lang)}
            </span>
          ) : (
            `${formatDayMonth(due, lang)} · ${'key' in left ? t(left.key) : left.text}`
          )}
          {` · ${t(EVERY[bill.every_months])}`}
          {bill.details && ` · ${bill.details}`}
        </>
      }
      right={
        <span className={styles.right}>
          <span className="num">{formatMoney(bill.amount)}</span>
          <SyncTag id={bill.id} />
          {!project?.closed && (
            <Button size="sm" onClick={() => onOpen(bill.id, 'pay')}>
              {t('mark_paid')}
            </Button>
          )}
        </span>
      }
      onClick={project?.closed ? undefined : () => onOpen(bill.id, 'edit')}
    />
  );
}

/** Bills as overdue, due within 30 days, and later. */
function byDue(bills: readonly Bill[]) {
  const today = startOfDay();
  const iso = toLocalISODate(today);
  const soon = toLocalISODate(
    new Date(today.getFullYear(), today.getMonth(), today.getDate() + 30),
  );
  return [
    { key: 'overdue', rows: bills.filter((b) => b.due < iso) },
    { key: 'rd_coming', rows: bills.filter((b) => b.due >= iso && b.due <= soon) },
    { key: 'rd_later', rows: bills.filter((b) => b.due > soon) },
  ].filter((g) => g.rows.length);
}

/** Rent and utility bills: a project's (its Expenses tab), or my own. */
export function BillList({ project }: { project?: ProjectRecord }) {
  const { t } = useI18n();
  const q = useBills(project?.id ?? null);
  const [adding, setAdding] = useState(false);
  const sheet = useBillSheet(q.data ?? [], project);
  if (!q.data) return <Loader queries={[q]} variant="list" />;
  if (project?.closed && !q.data.length) return null;
  const add = !project?.closed && (
    <Button variant={project ? undefined : 'primary'} onClick={() => setAdding(true)}>
      {t('rb_add')}
    </Button>
  );
  return (
    <Section title={project && t('rb_h')} action={q.data.length > 0 && add}>
      {q.data.length ? (
        // My own page is grouped by when each is due; a project keeps one list.
        (project ? [{ key: '', rows: q.data }] : byDue(q.data)).map((g) => (
          <div key={g.key}>
            {g.key && <h2 className={styles.billGroup}>{t(g.key as 'overdue')}</h2>}
            <List>
              {g.rows.map((b, i) => (
                <BillRow key={b.id} bill={b} project={project} index={i} onOpen={sheet.open} />
              ))}
            </List>
          </div>
        ))
      ) : (
        <EmptyState title={t('rb_none')} actions={add}>
          {t('rb_none_p')}
        </EmptyState>
      )}
      {sheet.element}
      {adding && <BillSheet project={project} onClose={() => setAdding(false)} />}
    </Section>
  );
}

/** More › Rent & bills. */
export function BillsPage() {
  const { t } = useI18n();
  const groups = byDue(useBills(null).data ?? []);
  const sum = (key: string) =>
    (groups.find((g) => g.key === key)?.rows ?? []).reduce((n, b) => n + b.amount, 0);
  const late = groups.find((g) => g.key === 'overdue')?.rows.length ?? 0;
  return (
    <>
      <PageTitle
        back={{ href: '/more', label: t('nav_more') }}
        linkComponent={RouterLink}
        lead={t('rb_lead')}
        big={groups.length ? formatMoney(sum('overdue') + sum('rd_coming')) : undefined}
        sub={
          groups.length
            ? `${t('rd_due_30')}${late ? ` · ${t('rd_late_x', { n: late, x: formatMoney(sum('overdue')) })}` : ''}`
            : undefined
        }
      >
        {t('rb_h')}
      </PageTitle>
      <BillList />
    </>
  );
}
