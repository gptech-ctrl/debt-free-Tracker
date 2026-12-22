import { useState } from 'react';
import {
  daysBetween,
  formatDayMonth,
  formatDaysLate,
  formatDaysLeft,
  parseLocalISODate,
  startOfDay,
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

/** A bill with its next due date and Mark paid; tap to edit. Read-only in a closed project. */
export function BillRow({
  bill,
  project,
  index,
}: {
  bill: Bill;
  project?: ProjectRecord;
  index: number;
}) {
  const { t, lang } = useI18n();
  const [sheet, setSheet] = useState<'edit' | 'pay' | null>(null);
  const due = parseLocalISODate(bill.due);
  const days = daysBetween(startOfDay(), due);
  const left = formatDaysLeft(days, lang);
  const props = { bill, project, onClose: () => setSheet(null) };
  return (
    <>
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
              <Button size="sm" onClick={() => setSheet('pay')}>
                {t('mark_paid')}
              </Button>
            )}
          </span>
        }
        onClick={project?.closed ? undefined : () => setSheet('edit')}
      />
      {sheet === 'edit' && <BillSheet {...props} />}
      {sheet === 'pay' && <PayBillSheet {...props} />}
    </>
  );
}

/** Rent and utility bills: a project's (its Expenses tab), or my own. */
export function BillList({ project }: { project?: ProjectRecord }) {
  const { t } = useI18n();
  const q = useBills(project?.id ?? null);
  const [adding, setAdding] = useState(false);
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
        <List>
          {q.data.map((b, i) => (
            <BillRow key={b.id} bill={b} project={project} index={i} />
          ))}
        </List>
      ) : (
        <EmptyState title={t('rb_none')} actions={add}>
          {t('rb_none_p')}
        </EmptyState>
      )}
      {adding && <BillSheet project={project} onClose={() => setAdding(false)} />}
    </Section>
  );
}

/** More › Rent & bills. */
export function BillsPage() {
  const { t } = useI18n();
  return (
    <>
      <PageTitle lead={t('rb_lead')}>{t('rb_h')}</PageTitle>
      <BillList />
    </>
  );
}
