import { describe, expect, it } from 'vitest';
import type { Jar, Spend, SpendEvent } from '@dft/core';
import { eventCsv, eventFileName, eventPages } from './eventExport';

const goa: SpendEvent = {
  id: 'goa',
  name: 'Goa trip',
  kind: 'travel',
  startDate: '2026-12-12',
  endDate: '2026-12-16',
  budget: 40000,
  notes: null,
  closed: false,
};
const sp = (
  id: string,
  spentOn: string,
  note: string,
  amount: number,
  category: string,
  jar: Jar,
  paidWith: string | null,
): Spend => ({ id, spentOn, note, amount, category, jar, paidWith, tabId: null, eventId: 'goa' });
const GOA: Spend[] = [
  sp('1', '2026-12-12', 'Flights', 14200, 'petrol', 'needs', 'c1'),
  sp('2', '2026-12-12', 'Taxi to airport', 850, 'petrol', 'needs', null),
  sp('3', '2026-12-13', 'Hotel, 3 nights', 9600, 'fun', 'wants', 'c1'),
  sp('4', '2026-12-13', "Dinner at Britto's", 2300, 'eat_out', 'wants', 'c1'),
  sp('5', '2026-12-14', 'Scooter rent', 1200, 'petrol', 'needs', null),
  sp('6', '2026-12-14', 'Fuel', 400, 'petrol', 'needs', null),
  sp('7', '2026-12-15', 'Cashew and feni gifts', 1850, 'shopping', 'wants', null),
  sp('8', '2026-12-15', 'Lunch at Panjim', 1050, 'eat_out', 'wants', 'c1'),
  sp('9', '2026-12-16', 'Beach shack lunch', 1000, 'eat_out', 'wants', null),
];
const names = {
  cat: (c: string) => c,
  paid: (k: string) => (k === 'card:c1' ? 'HDFC card' : 'Savings / bank'),
};
// Every character 5px wide.
const measure = (s: string, size: number) => s.length * size * 0.5;

describe('eventCsv', () => {
  it('has a header, 9 rows newest first and a Total', () => {
    const lines = eventCsv(goa, GOA, names).trim().split('\r\n');
    expect(lines).toHaveLength(11);
    expect(lines[0]).toBe('Date,Note,Category,Jar,Paid from,Amount');
    expect(lines[1]).toBe('2026-12-16,Beach shack lunch,eat_out,Wants,Savings / bank,1000');
    expect(lines[10]).toBe('Total,,,,,32450');
  });
  it('guards a note that would run as a formula', () => {
    const bad = [{ ...GOA[0]!, note: '=HYPERLINK("http://x","y")' }];
    expect(eventCsv(goa, bad, names)).toContain(`"'=HYPERLINK(""http://x"",""y"")"`);
  });
  it('ignores spends of other events', () => {
    const other = [...GOA, { ...GOA[0]!, id: 'z', eventId: 'x', amount: 5 }];
    expect(eventCsv(goa, other, names).trim().split('\r\n')).toHaveLength(11);
  });
});

describe('eventFileName', () => {
  it('slugs the name', () => {
    expect(eventFileName({ name: 'Amma Hospital!' }, 'pdf', '2026-12-22')).toBe(
      'event-amma-hospital-2026-12-22.pdf',
    );
    expect(eventFileName(goa, 'csv', '2026-12-22')).toBe('event-goa-trip-2026-12-22.csv');
  });
});

describe('eventPages', () => {
  const doc = (spends: Spend[]) => ({
    event: goa,
    spends,
    names,
    money: (n: number) => `₹${n}`,
    made: '22 Dec 2026',
  });
  it('is one page for the Goa set', () => {
    expect(eventPages(doc(GOA), measure)).toHaveLength(1);
  });
  it('is 2 pages for 80 spends', () => {
    const many = Array.from({ length: 80 }, (_, i) => ({ ...GOA[i % 9]!, id: `m${i}` }));
    expect(eventPages(doc(many), measure)).toHaveLength(2);
  });
  it('is one page for an event with no spends or budget', () => {
    expect(
      eventPages({ ...doc([]), event: { ...goa, budget: null, endDate: null } }, measure),
    ).toHaveLength(1);
  });
});
