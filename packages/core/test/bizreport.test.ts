import { describe, expect, it } from 'vitest';
import { bizReport, periodFor, personKey, toCsv, type ReportProjectInput } from '../src';

const d = (s: string) => new Date(`${s}T12:00:00`);

describe('periodFor', () => {
  it('financial year April to March', () => {
    expect(periodFor('fy', d('2026-12-20'))).toEqual({
      kind: 'fy',
      from: '2026-04-01',
      to: '2027-03-31',
      label: 'FY 2026–27',
    });
    expect(periodFor('fy', d('2027-02-15')).from).toBe('2026-04-01');
    expect(periodFor('fy', d('2027-04-01')).label).toBe('FY 2027–28');
  });
  it('months, quarter, year, custom', () => {
    expect(periodFor('this_month', d('2026-12-20'))).toMatchObject({
      from: '2026-12-01',
      to: '2026-12-31',
      label: 'Dec 2026',
    });
    expect(periodFor('last_month', d('2027-01-01'))).toMatchObject({
      from: '2026-12-01',
      to: '2026-12-31',
      label: 'Dec 2026',
    });
    expect(periodFor('last_month', d('2028-03-31'))).toMatchObject({
      from: '2028-02-01',
      to: '2028-02-29',
    });
    expect(periodFor('quarter', d('2026-12-20'))).toMatchObject({
      from: '2026-10-01',
      to: '2026-12-31',
      label: 'Oct – Dec 2026',
    });
    expect(periodFor('year', d('2026-12-20'))).toMatchObject({
      from: '2026-01-01',
      to: '2026-12-31',
      label: '2026',
    });
    expect(
      periodFor('custom', d('2026-12-20'), { from: '2026-12-01', to: '2026-12-20' }),
    ).toMatchObject({
      from: '2026-12-01',
      to: '2026-12-20',
      label: '1 Dec 2026 – 20 Dec 2026',
    });
    expect(
      periodFor('custom', d('2026-12-20'), { from: '2026-12-20', to: '2026-12-01' }),
    ).toMatchObject({
      from: '2026-12-01',
      to: '2026-12-20',
    });
  });
});

describe('personKey', () => {
  it('account, then phone, then email, then name', () => {
    expect(personKey({ userId: 'u1', phone: '9845012340', email: 'a@b.c', name: 'Riya' })).toBe(
      'u:u1',
    );
    expect(personKey({ userId: null, phone: '+91 98450 12340', email: null, name: 'Riya' })).toBe(
      'p:919845012340',
    );
    expect(personKey({ userId: null, phone: '98450-12340', email: null, name: 'Riya' })).toBe(
      'p:919845012340',
    );
    expect(personKey({ userId: null, phone: null, email: ' Riya@X.com ', name: 'Riya' })).toBe(
      'e:riya@x.com',
    );
    expect(personKey({ userId: null, phone: '', email: '', name: '  Riya  K ' })).toBe('n:riya k');
  });
});

const bill = (amount: number, date: string, paid = amount) => ({
  id: `${amount}${date}`,
  amount,
  date,
  personal: false,
  category: 'other',
  payments: paid ? [{ amount: paid, paidBy: 'anu' }] : [],
});
const P = (id: string, name: string, key: string, pct: number) => ({
  id,
  name,
  key,
  sharePct: pct,
  fixedFee: 0,
});
const projects: ReportProjectInput[] = [
  {
    id: 'plum',
    name: 'Christmas plum cake 2026',
    closed: false,
    rule: { mode: 'percent', restMode: 'equal' },
    partners: [P('a1', 'Anu', 'u:anu', 50), P('r1', 'Riya', 'u:riya', 50)],
    expenses: [
      bill(8400, '2026-12-15', 0),
      bill(1600, '2026-12-10', 600),
      bill(13500, '2026-12-02'),
    ],
    payments: [{ amount: 30500, date: '2026-12-12' }],
    orders: [
      { total: 35000, date: '2026-12-05', cancelled: false },
      { total: 900, date: '2026-12-06', cancelled: true },
    ],
  },
  {
    id: 'onam',
    name: 'Onam pickles',
    closed: true,
    rule: { mode: 'percent', restMode: 'equal' },
    partners: [
      P('a2', 'Anu', 'u:anu', 40),
      P('r2', 'Riya (old)', 'u:riya', 30),
      P('s2', 'Sam', 'p:919800000000', 30),
    ],
    expenses: [bill(12000, '2026-08-10'), { ...bill(500, '2026-08-11'), personal: true }],
    payments: [{ amount: 18200, date: '2026-09-05' }],
    orders: [{ total: 18200, date: '2026-08-20', cancelled: false }],
  },
  {
    id: 'diwali',
    name: 'Diwali sweets',
    closed: true,
    rule: { mode: 'equal', restMode: 'equal' },
    partners: [P('a3', 'Anu', 'u:anu', 50), P('s3', 'Sam', 'p:919800000000', 50)],
    expenses: [bill(4000, '2026-10-20')],
    payments: [{ amount: 7000, date: '2026-10-30' }],
    orders: [{ total: 7000, date: '2026-10-25', cancelled: false }],
  },
  {
    id: 'old',
    name: 'Last year',
    closed: true,
    rule: { mode: 'equal', restMode: 'equal' },
    partners: [P('a4', 'Anu', 'u:anu', 50), P('r4', 'Riya', 'u:riya', 50)],
    expenses: [bill(100, '2025-12-01')],
    payments: [{ amount: 500, date: '2025-12-10' }],
    orders: [],
  },
];
const fy = periodFor('fy', d('2026-12-20'));

describe('bizReport', () => {
  it('Riya’s statement for FY 2026–27 (mockup 15)', () => {
    const r = bizReport(projects, fy, ['u:riya']);
    expect(r.rows.map((x) => x.id)).toEqual(['plum', 'onam']);
    expect(r.hidden).toBe(1);
    expect(r.totals).toEqual({
      projects: 2,
      billed: 53200,
      income: 48700,
      expense: 35500,
      profit: 13200,
      gst: 0,
      toPay: 9400,
      share: 5360,
    });
    expect(r.rows[0]).toMatchObject({
      from: '2026-12-02',
      to: null,
      status: 'active',
      partners: ['Anu', 'Riya'],
      income: 30500,
      expense: 23500,
      profit: 7000,
      toPay: 9400,
      share: 3500,
    });
    expect(r.rows[1]).toMatchObject({
      status: 'settled',
      from: '2026-08-10',
      to: '2026-09-05',
      share: 1860,
    });
  });
  it('all partners has no share', () => {
    const r = bizReport(projects, fy, 'all');
    expect(r.rows).toHaveLength(3);
    expect(r.hidden).toBe(0);
    expect(r.totals.share).toBeNull();
    expect(r.totals.profit).toBe(16200);
  });
  it('several people: a project shows if any of them is in it', () => {
    const r = bizReport(projects, fy, ['u:riya', 'p:919800000000']);
    expect(r.rows).toHaveLength(3);
    expect(r.rows.find((x) => x.id === 'diwali')!.share).toBe(1500);
  });
  it('money outside the period is left out', () => {
    const r = bizReport(projects, periodFor('this_month', d('2026-12-20')), ['u:riya']);
    expect(r.rows.map((x) => x.id)).toEqual(['plum']);
    expect(r.hidden).toBe(0);
  });
  it('nothing in the period', () => {
    const r = bizReport(projects, periodFor('last_month', d('2026-12-20')), ['p:919800000000']);
    expect(r.rows).toEqual([]);
    expect(r.totals).toMatchObject({ projects: 0, income: 0, profit: 0, share: 0 });
  });
});

describe('toCsv', () => {
  it('quotes and guards against spreadsheet formulas', () => {
    expect(
      toCsv([
        ['Project', 'Profit'],
        ['Plum, 2026', 7000],
        ['Say "hi"', -5],
        ['=SUM(1)', 0],
        ['+1', 1],
        ['@x', 2],
        ['a\nb', 3],
      ]),
    ).toBe(
      'Project,Profit\r\n"Plum, 2026",7000\r\n"Say ""hi""",-5\r\n\'=SUM(1),0\r\n\'+1,1\r\n\'@x,2\r\n"a\nb",3\r\n',
    );
    expect(toCsv([['-12']])).toBe("'-12\r\n");
  });
});
