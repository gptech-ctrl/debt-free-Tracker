import { describe, expect, it } from 'vitest';
import type { DebtRow } from '@dft/api';
import { changedFields, undoPatch } from './undoPatch';

const row = { id: 'd1', name: 'Simpl', balance: 10000, closed: false, notes: null } as DebtRow;

describe('undoPatch', () => {
  it('an edit Undo puts back only the fields the edit changed', () => {
    // Not the balance: a payment from another phone may have landed meanwhile.
    expect(undoPatch(row, { name: 'Simpl later', notes: 'x' })).toEqual({
      name: 'Simpl',
      notes: null,
    });
  });
});

describe('changedFields', () => {
  it('an edit sends only the fields the user changed from where the form started', () => {
    type R = { name: string; balance: number; min_due: number | null; notes: string | null };
    const start: R = { name: 'Simpl', balance: 10000, min_due: 500, notes: null };
    const next: R = { ...start, name: 'Simpl later' };
    // Not the balance: a payment from another phone may have moved it since the form opened.
    expect(changedFields(start, next)).toEqual({ name: 'Simpl later' });
    expect(changedFields(start, { ...start })).toEqual({});
    expect(changedFields(start, { ...start, notes: 'x', min_due: null })).toEqual({
      notes: 'x',
      min_due: null,
    });
  });
});
