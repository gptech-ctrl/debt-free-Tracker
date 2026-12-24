/** Vehicles and other renewals (spec 2026-12-29, decisions 7 and 8). */
import { daysBetween, parseDate, type ISODate } from './dates.ts';

export const VEHICLE_TYPES = ['two_wheeler', 'four_wheeler', 'commercial', 'other'] as const;
export const FUELS = ['petrol', 'diesel', 'ev', 'cng', 'hybrid'] as const;
export const STAGES = ['bs4', 'bs6', 'bs6_2'] as const;
export const VEHICLE_DOCS = ['insurance', 'pucc', 'fc', 'road_tax', 'warranty'] as const;
export const POLICY_TYPES = ['health', 'life', 'home', 'license'] as const;
export const COVERS = ['third_party', 'comprehensive', 'own_damage'] as const;
export const VEHICLE_SUBS = [
  'fuel',
  'service',
  'insurance',
  'pucc',
  'tyres',
  'tolls',
  'parking',
  'accessories',
  'challan',
] as const;

export type VehicleType = (typeof VEHICLE_TYPES)[number];
export type Fuel = (typeof FUELS)[number];
export type Stage = (typeof STAGES)[number];
export type RenewalType = (typeof VEHICLE_DOCS)[number] | (typeof POLICY_TYPES)[number];
export type Cover = (typeof COVERS)[number];
export type VehicleSub = (typeof VEHICLE_SUBS)[number];

export type RenewalState = 'd30' | 'd7' | 'due' | 'overdue';
/** Which reminder goes today: 30 and 7 days before, on the day, then daily until the date moves. */
export function renewalReminder(expiresOn: ISODate, today: Date): RenewalState | null {
  const end = parseDate(expiresOn);
  if (!end) return null;
  const n = daysBetween(today, end);
  return n === 30 ? 'd30' : n === 7 ? 'd7' : n === 0 ? 'due' : n < 0 ? 'overdue' : null;
}

const paise = (n: number) => Math.round((Number(n) || 0) * 100);

/** Total cost of ownership: loan EMIs paid plus everything tagged to the vehicle. */
export const tco = (x: { emiPaid: number; tagged: number }): number =>
  (paise(x.emiPaid) + paise(x.tagged)) / 100;

/** Resale value less what is still owed on it; null until a resale value is entered. */
export const netEquity = (resale: number | null, loanBalance: number): number | null =>
  resale == null ? null : (paise(resale) - paise(loanBalance)) / 100;

/** Spending between the first and last odometer reading, over the distance between them. */
export function costPerKm(
  readings: readonly { read_on: ISODate; km: number }[],
  tagged: readonly { date: ISODate; amount: number }[],
): number | null {
  const sorted = [...readings].sort((a, b) => a.read_on.localeCompare(b.read_on) || a.km - b.km);
  const first = sorted[0];
  const last = sorted[sorted.length - 1];
  if (!first || !last || !(last.km > first.km)) return null;
  const spent = tagged
    .filter((x) => x.date >= first.read_on && x.date <= last.read_on)
    .reduce((s, x) => s + paise(x.amount), 0);
  return Math.round(spent / (last.km - first.km)) / 100;
}
