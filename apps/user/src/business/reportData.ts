/** Business reports: project records → report input, people across projects, CSV and file names. */
import { personKey, toCsv, type BizReport, type Period, type ReportProjectInput } from '@dft/core';
import type { ProjectRecord } from '@dft/api';

type Partner = ProjectRecord['partners'][number];

const ownKey = (m: Partner) =>
  personKey({
    userId: m.user_id,
    phone: m.invite_phone,
    email: m.invite_email,
    name: m.display_name,
  });
/** The phone, email and name keys a partner can be recognised by. */
function aliasKeys(m: Partner): string[] {
  const out: string[] = [];
  const blank = { userId: null, phone: null, email: null, name: '' };
  if ((m.invite_phone ?? '').replace(/\D/g, ''))
    out.push(personKey({ ...blank, phone: m.invite_phone }));
  if ((m.invite_email ?? '').trim()) out.push(personKey({ ...blank, email: m.invite_email }));
  if (m.display_name.trim()) out.push(personKey({ ...blank, name: m.display_name }));
  return out;
}

/**
 * Who each partner is across projects (spec §6). A linked account wins; a placeholder (no
 * account) in another project is the same person when its phone, email or name matches that
 * account. A name shared by two different linked people matches neither.
 */
export function personKeyer(projects: readonly ProjectRecord[]): (m: Partner) => string {
  const alias = new Map<string, string | null>();
  for (const p of projects)
    for (const m of p.partners) {
      if (!m.user_id) continue;
      const u = ownKey(m);
      for (const k of aliasKeys(m)) {
        const had = alias.get(k);
        alias.set(k, had === undefined || had === u ? u : null);
      }
    }
  return (m) => {
    if (m.user_id) return ownKey(m);
    for (const k of aliasKeys(m)) {
      const u = alias.get(k);
      if (u) return u;
    }
    return ownKey(m);
  };
}

export function reportInputs(projects: readonly ProjectRecord[]): ReportProjectInput[] {
  const keyOf = personKeyer(projects);
  return projects.map((p) => {
    const dateOf = new Map(p.expenses.map((e) => [e.id, e.spent_on]));
    return {
      id: p.id,
      name: p.row.name,
      closed: p.closed,
      rule: p.core.rule,
      partners: p.partners.map((m) => {
        const c = p.core.partners.find((x) => x.id === m.id);
        return {
          id: m.id,
          sharePct: c?.sharePct ?? (Number(m.share_pct) || 0),
          fixedFee: c?.fixedFee ?? (Number(m.fixed_fee) || 0),
          key: keyOf(m),
          name: m.display_name.trim(),
        };
      }),
      expenses: p.core.expenses.map((e) => ({ ...e, date: dateOf.get(e.id) ?? '' })),
      payments: p.payments.map((x) => {
        const amount = Number(x.amount) || 0;
        const o = p.orders.find((y) => y.id === x.order_id);
        const tax = o?.invoice && o.payable > 0 ? (amount * o.invoice.tax) / o.payable : 0;
        return { amount, date: x.paid_on, ...(tax ? { tax: Math.round(tax * 100) / 100 } : {}) };
      }),
      orders: p.orders.map((o) => ({
        total: o.total,
        ...(o.invoice?.tax ? { tax: o.invoice.tax } : {}),
        date: o.order_date,
        cancelled: o.status === 'cancelled',
      })),
    };
  });
}

/** Everyone who is a partner in any project, once each (matched by personKey), A–Z. */
export function reportPeople(projects: readonly ProjectRecord[]): { key: string; name: string }[] {
  const keyOf = personKeyer(projects);
  const seen = new Map<string, string>();
  // A linked account's own name is shown, not a placeholder's spelling of it.
  for (const p of projects)
    for (const m of p.partners)
      if (m.user_id && !seen.has(keyOf(m))) seen.set(keyOf(m), m.display_name.trim());
  for (const p of projects)
    for (const m of p.partners) {
      const k = keyOf(m);
      if (!seen.has(k)) seen.set(k, m.display_name.trim());
    }
  return [...seen]
    .map(([key, name]) => ({ key, name }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

/** One row per project and a total row. Amounts are plain numbers so spreadsheets can add them. */
export function reportCsv(r: BizReport, names: readonly string[] | null): string {
  const share = names ? [`Share: ${names.join(', ')}`] : [];
  const gst = r.rows.some((x) => x.gst);
  return toCsv([
    [
      'Project',
      'From',
      'To',
      'Status',
      'Partners',
      'Billed',
      'Received',
      'Expenses',
      'Profit',
      ...(gst ? ['GST to pay'] : []),
      'To pay',
      ...share,
    ],
    ...r.rows.map((x) => [
      x.name,
      x.from,
      x.to ?? '',
      x.status === 'settled' ? 'Settled' : 'Active',
      x.partners.join(', '),
      x.billed,
      x.income,
      x.expense,
      x.profit,
      ...(gst ? [x.gst] : []),
      x.toPay,
      ...(names ? [x.share ?? 0] : []),
    ]),
    [
      'Total',
      '',
      '',
      '',
      '',
      r.totals.billed,
      r.totals.income,
      r.totals.expense,
      r.totals.profit,
      ...(gst ? [r.totals.gst] : []),
      r.totals.toPay,
      ...(names ? [r.totals.share ?? 0] : []),
    ],
  ]);
}

const slug = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}]+/gu, '-')
    .replace(/^-+|-+$/g, '');

/** "business-report-FY2026-27-riya.csv" */
export function reportFileName(p: Period, names: readonly string[] | null, ext: 'csv' | 'pdf') {
  const when = p.label
    .replace(/\s+/g, '')
    .replace(/[–—]/g, '-')
    .replace(/[^\p{L}\p{N}-]+/gu, '-');
  const who = names?.length ? names.map(slug).join('-') : 'all';
  return `business-report-${when}-${who}`.slice(0, 100) + `.${ext}`;
}
