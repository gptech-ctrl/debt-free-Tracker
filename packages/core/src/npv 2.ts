/** NPV comparison (§11.10). */

export interface NpvOption {
  name: string;
  /** Initial outlay in year 0 (never discounted). */
  cost: number;
  /** Yearly inflows for years 1..n. */
  flows: number[];
}

export interface NpvRow {
  year: number;
  inflow: number;
  pvf: number;
  pv: number;
}

export type NpvVerdict = 'accept' | 'reject' | 'indifferent';

export interface NpvResult {
  rows: NpvRow[];
  presentValue: number;
  totalInflow: number;
  npv: number;
  verdict: NpvVerdict;
  /** Simple profit, not discounted. */
  profit: number;
  /** IRR %; null when the signs don't differ. */
  irr: number | null;
  /** Payback in years (interpolated); null if never. */
  payback: number | null;
  discountedPayback: number | null;
}

/** NPV at `ratePct`; `round` uses 3-decimal PV factors (exam tables). */
export function npvCalc(o: NpvOption, ratePct: number, round: boolean): NpvResult {
  const r = ratePct / 100;
  const cost = +o.cost || 0;
  const rows: NpvRow[] = o.flows.map((f, i) => {
    let pvf = 1 / (1 + r) ** (i + 1);
    if (round) pvf = Math.round(pvf * 1000) / 1000;
    const inflow = +f || 0;
    return { year: i + 1, inflow, pvf, pv: inflow * pvf };
  });
  const presentValue = rows.reduce((s, x) => s + x.pv, 0);
  const totalInflow = rows.reduce((s, x) => s + x.inflow, 0);
  const npv = presentValue - cost;

  const f = (q: number): number =>
    o.flows.reduce((s, c, i) => s + (+c || 0) / (1 + q) ** (i + 1), 0) - cost;
  let lo = -0.99;
  let hi = 10;
  let irr: number | null = null;
  if (f(lo) * f(hi) < 0) {
    for (let i = 0; i < 80; i++) {
      const m = (lo + hi) / 2;
      if (f(lo) * f(m) <= 0) hi = m;
      else lo = m;
    }
    irr = ((lo + hi) / 2) * 100;
  }

  const paybackOf = (vals: number[]): number | null => {
    let cum = 0;
    for (let i = 0; i < vals.length; i++) {
      const v = vals[i]!;
      const prev = cum;
      cum += v;
      if (cum >= cost && v > 0) return i + (cost - prev) / v;
    }
    return null;
  };

  const rounded = Math.round(npv);
  return {
    rows,
    presentValue,
    totalInflow,
    npv,
    verdict: rounded > 0 ? 'accept' : rounded < 0 ? 'reject' : 'indifferent',
    profit: totalInflow - cost,
    irr,
    payback: paybackOf(rows.map((x) => x.inflow)),
    discountedPayback: paybackOf(rows.map((x) => x.pv)),
  };
}

/** Default example (§7.9). */
export const NPV_EXAMPLE: NpvOption[] = [
  { name: 'Electric auto', cost: 300000, flows: [160000, 120000, 80000] },
  { name: 'Rambutan farm lease', cost: 300000, flows: [80000, 120000, 160000] },
];
