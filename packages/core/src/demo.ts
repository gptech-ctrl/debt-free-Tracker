/**
 * Staging demo users (§8.2), ported from the prototype's addDemo(): 12 Kerala households with a
 * seeded generator, so every run makes the same people. Loan sizes scale with income.
 * Rows use database column names; the admin-user-action Edge Function inserts them.
 */
import { addMonthsStart, dueOn, toISOMonth, toLocalISODate } from './dates.ts';
import { emi } from './loans.ts';

export const DEMO_SCREENS = [
  'home',
  'debts',
  'plan',
  'breakdown',
  'cards',
  'invest',
  'goals',
  'retire',
  'compare',
  'budget',
  'split',
  'calendar',
  'profile',
  'password',
  'emi',
  'prepay',
  'data',
  'reminders',
] as const;

const NAMES = [
  'Anjali Menon',
  'Rahul Nair',
  'Fathima Beevi',
  'Joseph Mathew',
  'Lakshmi Pillai',
  'Arjun Das',
  'Sreeja Varghese',
  'Mohammed Ashraf',
  'Divya Krishnan',
  'Vishnu Prasad',
  'Neethu Thomas',
  'Biju Kurian',
];

type Row = Record<string, string | number | boolean | null>;

export interface DemoUser {
  fullName: string;
  email: string;
  phone: string;
  dob: string;
  annualIncome: number;
  lang: 'en' | 'ml';
  createdOn: string;
  lastActiveDaysAgo: number;
  loginCount: number;
  /** Days ago of each sign-in event in the last 14 days. */
  signins: number[];
  usage: Record<string, number>;
  debts: Row[];
  investments: Row[];
  goals: Row[];
}

export function demoUsers(today: Date): DemoUser[] {
  let sd = 20261207;
  const R = () => (sd = (sd * 16807) % 2147483647) / 2147483647;
  const pick = <T>(a: readonly T[]): T => a[Math.floor(R() * a.length)]!;
  const ri = (a: number, b: number) => Math.round(a + R() * (b - a));
  const y = today.getFullYear();
  const m = today.getMonth();
  const day = (d: Date) => toLocalISODate(d);

  return NAMES.map((name) => {
    const created = new Date(today);
    created.setDate(created.getDate() - ri(0, 175));
    const inc = pick([22000, 35000, 48000, 65000, 85000, 120000, 160000, 240000]);
    const lastActiveDaysAgo = ri(0, 20);
    const loginCount = ri(1, 40);
    const user: DemoUser = {
      fullName: name,
      email: `${name.toLowerCase().replace(/[^a-z]+/g, '.')}@example.com`,
      phone: String(ri(6, 9)) + String(ri(100000000, 999999999)),
      dob: day(new Date(ri(1966, 2003), ri(0, 11), ri(1, 28))),
      annualIncome: inc * 12,
      lang: R() < 0.4 ? 'ml' : 'en',
      createdOn: day(created),
      lastActiveDaysAgo,
      loginCount,
      signins: [],
      usage: {},
      debts: [],
      investments: [],
      goals: [],
    };
    for (let k = ri(0, 7); k > 0; k--) user.signins.push(ri(0, 13));
    for (const s of DEMO_SCREENS) if (R() < 0.6) user.usage[s] = ri(1, 30);

    const D = (o: Row) =>
      user.debts.push({ lender: null, original_amount: Math.round(Number(o.balance) * 1.3), ...o });
    const dd = () => ri(1, 28);
    if (R() < 0.55) {
      const b = Math.min(ri(8, 40) * 1e5, Math.round((inc * ri(25, 60)) / 1e4) * 1e4);
      D({
        type: 'loan',
        sub_type: 'home',
        name: 'Home loan',
        lender: pick(['SBI', 'HDFC', 'Federal Bank', 'Canara Bank']),
        balance: b,
        interest_rate: pick([8.4, 8.75, 9.1]),
        emi: Math.round(emi(b, 0.0072, ri(120, 240))),
        due_day: dd(),
      });
    }
    if (R() < 0.5) {
      const b = ri(3, 12) * 1e4;
      D({
        type: 'loan',
        sub_type: 'vehicle',
        name: 'Vehicle loan',
        lender: pick(['Muthoot Capital', 'Bajaj Auto Finance', 'Kotak']),
        balance: b,
        interest_rate: 11.5,
        emi: Math.round(emi(b, 0.0096, ri(18, 48))),
        due_day: dd(),
      });
    }
    if (R() < 0.45) {
      const b = Math.min(ri(5, 30) * 1e4, inc * ri(2, 5));
      D({
        type: 'loan',
        sub_type: 'personal',
        name: 'Personal loan',
        lender: pick(['HDFC', 'Bajaj Finserv', 'IDFC First']),
        balance: b,
        interest_rate: pick([13, 15.5, 18]),
        emi: Math.round(emi(b, 0.013, ri(12, 48))),
        due_day: dd(),
      });
    }
    if (R() < 0.5) {
      const b = ri(5, 25) * 1e4;
      D({
        type: 'gold',
        name: 'Gold loan',
        lender: pick(['Manappuram', 'Muthoot Finance', 'KSFE']),
        balance: b,
        interest_rate: 9.9,
        monthly_interest: Math.round(b * 0.00825),
        due_day: dd(),
        renewal_date: day(dueOn(y, m + ri(1, 10), 15)),
      });
    }
    if (R() < 0.7) {
      const l = pick([50000, 100000, 150000, 300000]);
      const b = Math.round((l * ri(10, 85)) / 100);
      D({
        type: 'card',
        name: pick(['HDFC card', 'SBI card', 'ICICI card', 'Axis card']),
        credit_limit: l,
        balance: b,
        min_due: Math.round(b * 0.05),
        interest_rate: 42,
        due_day: dd(),
      });
    }
    if (R() < 0.35) {
      const tm = pick([40, 50, 60]);
      const mp = ri(5, tm - 5);
      const ins = pick([2500, 5000, 10000]);
      D({
        type: 'chitty',
        sub_type: 'ksfe',
        name: 'KSFE chitty',
        instalment: ins,
        total_months: tm,
        months_paid: mp,
        balance: (tm - mp) * ins,
        due_day: dd(),
        prize_taken: R() < 0.5,
      });
    }
    const month = toLocalISODate(addMonthsStart(today, 0));
    if (R() < 0.6)
      user.investments.push({
        kind: 'sip',
        name: 'Index fund SIP',
        amount: pick([1000, 2000, 5000, 10000]),
        freq: 'monthly',
        start_date: day(dueOn(y, m - ri(3, 40), 10)),
        expected_return: 12,
        track_from: month,
      });
    if (R() < 0.4)
      user.investments.push({
        kind: 'ppf',
        name: 'PPF',
        amount: pick([20000, 50000, 150000]),
        freq: 'yearly',
        start_date: day(dueOn(y - ri(1, 8), 3, 5)),
        expected_return: 7.1,
        tenure_years: 15,
        track_from: month,
      });
    if (R() < 0.5)
      user.goals.push({
        name: pick(['Onam', 'Family trip', 'Emergency fund', 'New bike']),
        category: pick(['festival', 'travel', 'emergency', 'vehicle']),
        monthly_amount: pick([2000, 3000, 5000]),
        target_amount: pick([25000, 60000, 150000]),
        start_month: `${toISOMonth(addMonthsStart(today, -ri(0, 6)))}-01`,
      });
    return user;
  });
}
