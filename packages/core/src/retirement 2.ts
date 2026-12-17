/** Retirement planner (§11.9). */
import { addMonthsStart } from './dates.ts';
import { type Investment, grows, investmentValue } from './investments.ts';

export interface RetirementInput {
  age: number;
  retireAge: number;
  planUntil: number;
  /** Monthly expenses today. */
  expenses: number;
  inflationPct: number;
  preReturnPct: number;
  postReturnPct: number;
  stepUpPct: number;
  otherSavings: number;
  includeInvestments: boolean;
}

export const RETIREMENT_DEFAULTS: Omit<RetirementInput, 'age'> = {
  retireAge: 60,
  planUntil: 85,
  expenses: 45000,
  inflationPct: 6,
  preReturnPct: 10,
  postReturnPct: 7,
  stepUpPct: 10,
  otherSavings: 0,
  includeInvestments: true,
};

/** Future monthly amount after `years` of inflation. */
export const inflate = (amount: number, inflationPct: number, years: number): number =>
  amount * (1 + inflationPct / 100) ** years;

/** Monthly rate equivalent to an annual rate. */
const monthlyOf = (annual: number): number => (1 + annual) ** (1 / 12) - 1;

export interface RetirementResult {
  age: number;
  retireAge: number;
  planUntil: number;
  yearsToRetire: number;
  expenseAtRetirement: number;
  corpus: number;
  /** Count of investments included. */
  includedCount: number;
  investmentsNow: number;
  atRetirement: number;
  shortfall: number;
  flatSip: number;
  stepUpSip: number;
  /** Monthly balances from now to plan-until on the current path. */
  currentPath: number[];
  /** Monthly balances with the new flat SIP. */
  withSipPath: number[];
  /** First age the current path runs out; null if it lasts past plan-until. */
  runOutAge: number | null;
  retirementDate: Date;
}

export function retirementPlan(
  input: RetirementInput,
  investments: readonly Investment[],
  today: Date,
): RetirementResult {
  const age = +input.age || 0;
  const ra = Math.max(age, +input.retireAge || 0);
  const life = Math.max(ra + 1, +input.planUntil || 0);
  const yrs = ra - age;
  const N = life - ra;
  const inf = (+input.inflationPct || 0) / 100;
  const pre = (+input.preReturnPct || 0) / 100;
  const post = (+input.postReturnPct || 0) / 100;
  const im = monthlyOf(inf);
  const pm = monthlyOf(pre);
  const qm = monthlyOf(post);
  const Er = (+input.expenses || 0) * (1 + inf) ** yrs;
  let corpus = 0;
  for (let m = 0; m < N * 12; m++) corpus += (Er * (1 + im) ** m) / (1 + qm) ** m;

  const RD = addMonthsStart(today, yrs * 12);
  const tagged = input.includeInvestments
    ? investments.filter((x) => x.forRetirement && grows(x) && !x.closed)
    : [];
  const other = +input.otherSavings || 0;
  const valueAt = (D: Date): number => tagged.reduce((s, x) => s + investmentValue(x, D, today), 0);
  const investmentsNow = valueAt(today);
  const atRetirement = valueAt(RD) + other * (1 + pre) ** yrs;
  const gap = Math.max(0, corpus - atRetirement);
  const n = yrs * 12;
  const flatSip = n && gap ? (gap * pm) / (((1 + pm) ** n - 1) * (1 + pm)) : 0;
  let fv1 = 0;
  for (let m = 0; m < n; m++)
    fv1 += (1 + (+input.stepUpPct || 0) / 100) ** Math.floor(m / 12) * (1 + pm) ** (n - m);
  const stepUpSip = gap && fv1 ? gap / fv1 : 0;

  const currentPath: number[] = [];
  const withSipPath: number[] = [];
  let sip = 0;
  let bc = 0;
  let bw = 0;
  let runOutAge: number | null = null;
  const total = (life - age) * 12;
  for (let t = 0; t <= total; t++) {
    if (t <= n) {
      const base = valueAt(addMonthsStart(today, t)) + other * (1 + pre) ** (t / 12);
      if (t > 0) sip = sip * (1 + pm) + flatSip * (1 + pm);
      bc = base;
      bw = base + sip;
    } else {
      const E = Er * (1 + im) ** (t - n - 1);
      bc = (bc - E) * (1 + qm);
      bw = (bw - E) * (1 + qm);
      if (bc < 0 && runOutAge === null) runOutAge = age + Math.floor(t / 12);
    }
    currentPath.push(Math.max(0, bc));
    withSipPath.push(Math.max(0, bw));
  }
  return {
    age,
    retireAge: ra,
    planUntil: life,
    yearsToRetire: yrs,
    expenseAtRetirement: Er,
    corpus,
    includedCount: tagged.length,
    investmentsNow,
    atRetirement,
    shortfall: gap,
    flatSip,
    stepUpSip,
    currentPath,
    withSipPath,
    runOutAge,
    retirementDate: RD,
  };
}
