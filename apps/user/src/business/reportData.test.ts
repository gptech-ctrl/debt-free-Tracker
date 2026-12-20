import { describe, expect, it } from 'vitest';
import { bizReport, periodFor } from '@dft/core';
import type { ProjectRecord } from '@dft/api';
import { reportCsv, reportFileName, reportInputs, reportPeople } from './reportData';
import { reportPages } from './reportLayout';

const partner = (id: string, name: string, extra: Record<string, unknown> = {}) => ({
  id,
  display_name: name,
  user_id: null,
  invite_email: null,
  invite_phone: null,
  share_pct: 50,
  fixed_fee: 0,
  ...extra,
});

function project(id: string, name: string, o: Partial<Record<string, unknown>> = {}) {
  const partners = (o.partners as ReturnType<typeof partner>[]) ?? [
    partner(`${id}-a`, 'Anu', { user_id: 'u-anu' }),
    partner(`${id}-r`, 'Riya', { invite_phone: '+91 98470 12345' }),
  ];
  return {
    id,
    row: { name },
    closed: !!o.closed,
    partners,
    expenses: [
      { id: `${id}-e1`, spent_on: '2026-12-02', amount: 1000, is_personal: false },
      { id: `${id}-e2`, spent_on: '2026-12-03', amount: 50, is_personal: true },
    ],
    payments: [{ amount: 3000, paid_on: '2026-12-10' }],
    orders: [{ total: 3500, order_date: '2026-12-01', status: 'delivered' }],
    core: {
      rule: { mode: 'equal', restMode: 'equal' },
      partners: partners.map((p) => ({ id: p.id, sharePct: 50, fixedFee: 0 })),
      expenses: [
        {
          id: `${id}-e1`,
          amount: 1000,
          payments: [{ amount: 400, paidBy: `${id}-a` }],
          personal: false,
          category: 'raw',
        },
        { id: `${id}-e2`, amount: 50, payments: [], personal: true, category: 'raw' },
      ],
    },
  } as unknown as ProjectRecord;
}

const fy = periodFor('fy', new Date(2026, 11, 20));

describe('reportInputs / reportPeople', () => {
  const ps = [
    project('p1', 'Christmas plum cake'),
    project('p2', 'Onam pickles', {
      closed: true,
      partners: [
        partner('p2-a', 'Anu', { user_id: 'u-anu' }),
        partner('p2-r', 'riya ', { invite_phone: '9847012345' }),
      ],
    }),
    project('p3', 'Sam stall', { partners: [partner('p3-s', 'Sam')] }),
  ];

  it('maps project records to report input with dates and person keys', () => {
    const [p1] = reportInputs(ps);
    expect(p1!.name).toBe('Christmas plum cake');
    expect(p1!.partners.map((x) => x.key)).toEqual(['u:u-anu', 'p:919847012345']);
    expect(p1!.expenses[0]).toMatchObject({ amount: 1000, date: '2026-12-02', personal: false });
    expect(p1!.payments).toEqual([{ amount: 3000, date: '2026-12-10' }]);
    expect(p1!.orders).toEqual([{ total: 3500, date: '2026-12-01', cancelled: false }]);
  });

  it('lists each person once across projects (phone digits match), by name', () => {
    expect(reportPeople(ps)).toEqual([
      { key: 'u:u-anu', name: 'Anu' },
      { key: 'p:919847012345', name: 'Riya' },
      { key: 'n:sam', name: 'Sam' },
    ]);
  });

  it('one person when linked in one project and only a name or phone in another', () => {
    const linked = project('a1', 'Plum cake', {
      partners: [
        partner('a1-me', 'Asha', { user_id: 'u-asha' }),
        partner('a1-r', 'Riya', { user_id: 'u-riya', invite_phone: '9847012345' }),
      ],
    });
    const byName = project('b1', 'Pickles', {
      partners: [partner('b1-me', 'Asha', { user_id: 'u-asha' }), partner('b1-r', ' riya')],
    });
    const byPhone = project('c1', 'Stall', {
      partners: [
        partner('c1-me', 'Asha', { user_id: 'u-asha' }),
        partner('c1-r', 'R. Thomas', { invite_phone: '+91 98470 12345' }),
      ],
    });
    const all = [linked, byName, byPhone];
    expect(reportPeople(all)).toEqual([
      { key: 'u:u-asha', name: 'Asha' },
      { key: 'u:u-riya', name: 'Riya' },
    ]);
    const r = bizReport(reportInputs(all), fy, ['u:u-riya']);
    expect(r.rows.map((x) => x.name)).toEqual(['Plum cake', 'Pickles', 'Stall']);
    expect(r.hidden).toBe(0);
  });

  it('CSV: header, one row per project, total row; Riya share column', () => {
    const r = bizReport(reportInputs(ps), fy, ['p:919847012345']);
    expect(r.hidden).toBe(1);
    const csv = reportCsv(r, ['Riya']);
    const lines = csv.trim().split('\r\n');
    expect(lines[0]).toBe(
      'Project,From,To,Status,Partners,Billed,Received,Expenses,Profit,To pay,Share: Riya',
    );
    expect(lines[1]).toBe(
      'Christmas plum cake,2026-12-01,,Active,"Anu, Riya",3500,3000,1000,2000,600,1000',
    );
    expect(lines[3]).toBe('Total,,,,,7000,6000,2000,4000,1200,2000');
    expect(lines).toHaveLength(4);
  });

  it('CSV: a project named like a formula is made safe', () => {
    const r = bizReport(reportInputs([project('p9', '=HYPERLINK("x")')]), fy, 'all');
    expect(reportCsv(r, null).split('\r\n')[1]!.startsWith(`"'=HYPERLINK(""x"")"`)).toBe(true);
  });

  it('file names: period and people, safe for any phone', () => {
    expect(reportFileName(fy, ['Riya'], 'csv')).toBe('business-report-FY2026-27-riya.csv');
    expect(reportFileName(fy, null, 'pdf')).toBe('business-report-FY2026-27-all.pdf');
    expect(reportFileName(fy, ['Anu', 'Riya Thomas'], 'csv')).toBe(
      'business-report-FY2026-27-anu-riya-thomas.csv',
    );
  });
});

describe('reportPages', () => {
  const measure = (s: string, size: number) => s.length * size * 0.5;
  const money = (n: number) => String(n);
  const many = Array.from({ length: 40 }, (_, i) => project(`q${i}`, `Project number ${i + 1}`));

  it('fits a short report on one A4 page with the title, period and footnote', () => {
    const r = bizReport(reportInputs(many.slice(0, 2)), fy, 'all');
    const pages = reportPages(
      { report: r, period: fy, names: null, made: '20 Dec 2026' },
      measure,
      money,
    );
    expect(pages).toHaveLength(1);
    const text = pages[0]!.flatMap((o) => (o.t === 'text' ? [o.s] : []));
    expect(text).toContain('Business report: all partners');
    expect(text.some((s) => s.startsWith('FY 2026–27 · 1 Apr 2026 – 31 Mar 2027'))).toBe(true);
    expect(text.join(' ')).toContain('Made with Debt-free on 20 Dec 2026');
  });

  it('runs onto a second page with 40 projects; the total and footnote come last', () => {
    const r = bizReport(reportInputs(many), fy, ['u:u-anu']);
    const pages = reportPages(
      { report: r, period: fy, names: ['Anu'], made: '20 Dec 2026' },
      measure,
      money,
    );
    expect(pages).toHaveLength(2);
    const first = pages[0]!.flatMap((o) => (o.t === 'text' ? [o.s] : []));
    const last = pages[1]!.flatMap((o) => (o.t === 'text' ? [o.s] : []));
    expect(first).toContain('Partner statement: Anu');
    expect(last).toContain('Project'); // the table header repeats
    expect(last.some((s) => s.startsWith('Total'))).toBe(true);
    expect(last.join(' ')).toContain('Other projects are not included');
    for (const p of pages) for (const o of p) if ('y' in o) expect(o.y).toBeLessThan(842);
  });
});
