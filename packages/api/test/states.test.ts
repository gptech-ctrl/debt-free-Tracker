import { describe, expect, it } from 'vitest';
import {
  debtFormToRow,
  errorKind,
  fetchMyProfile,
  goalFormToRow,
  insertSpend,
  refreshEnded,
  investmentFormToRow,
  newInvestmentForm,
  type GoalForm,
} from '../src/index';

describe('errorKind', () => {
  it('tells network, session, denied and server trouble apart', () => {
    expect(errorKind(new TypeError('Failed to fetch'))).toBe('network');
    expect(errorKind({ name: 'TimeoutError', message: 'timed out' })).toBe('network');
    expect(errorKind({ code: 'PGRST301', message: 'JWT expired' })).toBe('session');
    expect(errorKind({ status: 401, message: 'Unauthorized' })).toBe('session');
    expect(errorKind({ code: '42501', message: 'permission denied for table debts' })).toBe(
      'denied',
    );
    expect(errorKind({ status: 403, message: 'Forbidden' })).toBe('denied');
    expect(errorKind({ code: '500', message: 'boom' })).toBe('server');
    expect(errorKind(undefined)).toBe('server');
  });
});

describe('validators name the field that is wrong', () => {
  it('debts', () => {
    const card = { type: 'card' as const, name: 'HDFC', limit: '100000', dueDay: '5' };
    expect(debtFormToRow(card)).toMatchObject({
      ok: false,
      error: 'err_req',
      field: 'statementDay',
    });
    const full = { ...card, statementDay: '20' };
    expect(debtFormToRow({ ...full, balance: '1', dueDay: '40' })).toMatchObject({
      field: 'dueDay',
    });
    expect(debtFormToRow({ ...full, balance: '1', rate: '70' })).toMatchObject({ field: 'rate' });
    expect(debtFormToRow({ ...full, balance: '-1' })).toMatchObject({ field: 'balance' });
  });
  it('investments and goals', () => {
    const f = { ...newInvestmentForm('rd', '2026-12-07'), name: 'RD', amount: '1000' };
    expect(investmentFormToRow({ ...f, amount: '' })).toMatchObject({ field: 'amount' });
    expect(investmentFormToRow({ ...f, name: ' ' })).toMatchObject({ field: 'name' });
    expect(investmentFormToRow({ ...f, ret: '45' })).toMatchObject({ field: 'ret' });
    const g: GoalForm = {
      name: 'Trip',
      cat: 'travel',
      monthly: '5000',
      target: '',
      startMonth: '2026-12',
      saved: '',
      needBy: '',
      bank: false,
      note: '',
    };
    expect(goalFormToRow(g)).toMatchObject({ ok: false, error: 'err_req', field: 'target' });
    expect(goalFormToRow({ ...g, target: '9', saved: '-5' })).toMatchObject({ field: 'saved' });
  });
});

describe('insertSpend with a client-made id', () => {
  const input = {
    id: '11111111-1111-4111-8111-111111111111',
    amount: 50,
    jar: 'wants' as const,
    category: 'tea',
    spentOn: '2026-12-17',
  };
  const client = (error: unknown, rows: unknown[]) =>
    ({
      from: () => ({
        insert: (row: unknown) => (
          rows.push(row),
          {
            select: () => ({
              single: () =>
                Promise.resolve(
                  error
                    ? { data: null, error }
                    : { data: { ...(row as object), user_id: 'u', created_at: 'x' }, error: null },
                ),
            }),
          }
        ),
      }),
    }) as never;

  it('sends the id', async () => {
    const rows: unknown[] = [];
    const s = await insertSpend(client(null, rows), input);
    expect(rows[0]).toMatchObject({ id: input.id });
    expect(s.id).toBe(input.id);
  });
  it('names the owner when given, so the server refuses it under anyone else', async () => {
    const rows: unknown[] = [];
    await insertSpend(client(null, rows), input, 'user-a');
    expect(rows[0]).toMatchObject({ id: input.id, user_id: 'user-a' });
  });
  const dup = (what: string) => ({
    code: '23505',
    message: `duplicate key value violates unique constraint "${what}"`,
  });
  it('treats "already there" as saved, so a resend never makes a duplicate', async () => {
    const s = await insertSpend(client(dup('expenses_pkey'), []), input);
    expect(s).toMatchObject({ id: input.id, amount: 50, spentOn: '2026-12-17' });
  });
  it('still fails on a duplicate of something other than its id', async () => {
    await expect(insertSpend(client(dup('expenses_other_key'), []), input)).rejects.toMatchObject({
      code: '23505',
    });
  });
});

describe('fetchMyProfile', () => {
  const client = (error: unknown, data: unknown) =>
    ({
      from: () => {
        const q = {
          select: () => q,
          eq: () => q,
          maybeSingle: async () => ({ data, error }),
        };
        return q;
      },
    }) as unknown as Parameters<typeof fetchMyProfile>[0];

  it('a failed request is an error, not "no profile" (which would read as no access)', async () => {
    await expect(
      fetchMyProfile(client({ code: '500', message: 'boom' }, null), 'u1'),
    ).rejects.toMatchObject({
      code: '500',
    });
  });

  it('no row is null', async () => {
    expect(await fetchMyProfile(client(null, null), 'u1')).toBeNull();
  });
});

describe('refreshEnded', () => {
  it('only a refused renewal ends the session, never a dropped connection', () => {
    expect(
      refreshEnded({ name: 'AuthApiError', status: 400, message: 'Invalid Refresh Token' }),
    ).toBe(true);
    expect(
      refreshEnded({ name: 'AuthRetryableFetchError', status: 0, message: 'Failed to fetch' }),
    ).toBe(false);
    expect(refreshEnded(new TypeError('Failed to fetch'))).toBe(false);
    expect(refreshEnded(null)).toBe(false);
  });
});
