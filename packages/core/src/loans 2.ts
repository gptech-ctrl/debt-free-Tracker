/** Loan maths (§11.3). r is the monthly rate (annual % ÷ 1200). */

/** EMI = P·r(1+r)^n / ((1+r)^n − 1); P ÷ n when r = 0; 0 when n = 0. */
export function emi(principal: number, r: number, n: number): number {
  if (!n) return 0;
  if (r === 0) return principal / n;
  const f = (1 + r) ** n;
  return (principal * r * f) / (f - 1);
}

/** Monthly rate from an annual percentage. */
export const monthlyRate = (annualPct: number): number => (annualPct || 0) / 1200;

export interface Amortisation {
  /** Months to pay off; Infinity if the EMI never covers the interest. */
  months: number;
  /** Total interest paid; Infinity when months is Infinity. */
  interest: number;
}

/** Amortise balance B at monthly rate r with payment E, up to 1,200 months. */
export function amort(balance: number, r: number, payment: number): Amortisation {
  let B = balance;
  let n = 0;
  let interest = 0;
  while (B > 0.5 && n < 1200) {
    const i = B * r;
    if (payment <= i) return { months: Infinity, interest: Infinity };
    interest += i;
    B = B + i - payment;
    n++;
  }
  return { months: n, interest };
}

export interface ScheduleRow {
  month: number;
  emi: number;
  interest: number;
  principal: number;
  balance: number;
}

/** Month-by-month EMI schedule for principal P, monthly rate r and n months. */
export function emiSchedule(principal: number, r: number, n: number): ScheduleRow[] {
  const E = emi(principal, r, n);
  const rows: ScheduleRow[] = [];
  let B = principal;
  for (let m = 1; m <= n; m++) {
    const interest = B * r;
    const prin = Math.min(B, E - interest);
    B = Math.max(0, B - prin);
    rows.push({ month: m, emi: E, interest, principal: prin, balance: B });
  }
  return rows;
}

export interface PrepaymentResult {
  /** True when the current EMI never covers the interest. */
  never: boolean;
  monthsSaved: number;
  interestSaved: number;
  newEmi: number;
}

/**
 * Prepayment calculator (Drawer → Prepayment). `mode` 'tenure' keeps the EMI and
 * shortens the loan; 'emi' keeps the remaining months and lowers the EMI.
 */
export function prepayment(
  balance: number,
  r: number,
  currentEmi: number,
  lump: number,
  mode: 'tenure' | 'emi',
): PrepaymentResult {
  const L = Math.min(balance, Math.max(0, lump || 0));
  const a0 = amort(balance, r, currentEmi);
  if (a0.months === Infinity)
    return { never: true, monthsSaved: 0, interestSaved: 0, newEmi: currentEmi };
  let a1: Amortisation;
  let newEmi = currentEmi;
  if (mode === 'tenure') a1 = amort(balance - L, r, currentEmi);
  else {
    newEmi = emi(balance - L, r, a0.months);
    a1 = amort(balance - L, r, newEmi || 1);
  }
  return {
    never: false,
    monthsSaved: Math.max(0, a0.months - a1.months),
    interestSaved: Math.max(0, a0.interest - a1.interest),
    newEmi,
  };
}
