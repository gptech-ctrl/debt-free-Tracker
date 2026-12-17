import { describe, expect, it } from 'vitest';
import { sampleDebts } from '../src/sample';

describe('sampleDebts', () => {
  it('ports the prototype household, every row marked as sample', () => {
    const s = sampleDebts(new Date(2026, 11, 7));
    expect(s).toHaveLength(10);
    expect(s.every((x) => x.row.is_sample)).toBe(true);
    expect(s[0]!.payments.map((p) => p.paid_on)).toEqual([
      '2026-10-05',
      '2026-11-05',
      '2026-12-05',
    ]);
    expect(s[1]!.row.due_day).toBe(3);
    expect(s.find((x) => x.row.type === 'paylater')!.row.due_date).toBe('2026-12-15');
  });
});
