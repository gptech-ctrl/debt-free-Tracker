import { describe, expect, it, vi } from 'vitest';
import type { Op } from '../sync/store';
// The data module reaches for the browser client and sign-in; not needed here.
vi.mock('../lib/supabase', () => ({ supabase: null }));
vi.mock('../auth/AuthProvider', () => ({ useAuth: () => ({}) }));

import { startFrom } from './data';

const op = (id: string, kind: string, creates: string[]) =>
  ({ id, kind, creates }) as unknown as Op;

describe('where a Split edit starts', () => {
  it('the row as fetched when nothing queued makes it', () => {
    expect(startFrom([], 'e1', 'T0')).toBe('T0');
  });
  it('a queued create of the row', () => {
    expect(startFrom([op('c', 'split.expense.save', ['e1'])], 'e1', 'T0')).toEqual({ after: 'c' });
  });
  it('after Delete then Undo, the re-save, not the delete (which lands no version)', () => {
    const ops = [op('d', 'split.expense.delete', ['e1']), op('u', 'split.expense.save', ['e1'])];
    expect(startFrom(ops, 'e1', 'T0')).toEqual({ after: 'u' });
    expect(startFrom(ops.slice(0, 1), 'e1', 'T0')).toBe('T0');
  });
});
