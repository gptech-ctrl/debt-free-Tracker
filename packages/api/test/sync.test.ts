import { describe, expect, it, vi } from 'vitest';
import type { DftClient } from '../src/client';
import {
  businessKey,
  casDelete,
  casUpdate,
  classifySyncError,
  insertShared,
  insertDebt,
  isDuplicateId,
  keepMine,
  sendOp,
  SHARED_KINDS,
  SyncConflict,
  syncErrorKey,
  updateDebtPayment,
  whyMissed,
} from '../src';

type Call = [string, unknown[]];
type Answer = { data?: unknown; error?: unknown; status?: number };

/**
 * A stand-in client. Every chain (`from(t)…`, `rpc(name, args)`, storage upload) records its
 * calls and, when awaited, takes its answer from `reply(what, calls)`, where `what` is the table
 * or `rpc:<name>` or `storage:<bucket>`.
 */
function mock(reply: (what: string, calls: Call[]) => Answer) {
  const log: { what: string; calls: Call[] }[] = [];
  const chain = (what: string, first: Call[] = []) => {
    const calls: Call[] = [...first];
    log.push({ what, calls });
    const q: Record<string, unknown> = {};
    for (const m of ['insert', 'update', 'delete', 'upsert', 'select', 'eq', 'is', 'in'])
      q[m] = (...a: unknown[]) => (calls.push([m, a]), q);
    for (const m of ['single', 'maybeSingle']) q[m] = (...a: unknown[]) => (calls.push([m, a]), q);
    q.then = (ok: (v: unknown) => unknown, bad: (e: unknown) => unknown) =>
      Promise.resolve({ data: null, error: null, status: 200, ...reply(what, calls) }).then(
        ok,
        bad,
      );
    return q;
  };
  const client = {
    from: (t: string) => chain(t),
    rpc: (name: string, args: unknown) => chain(`rpc:${name}`, [['args', [args]]]),
    storage: {
      from: (b: string) => ({
        upload: (...a: unknown[]) => chain(`storage:${b}`, [['upload', a]]),
        remove: (...a: unknown[]) => chain(`storage:${b}`, [['remove', a]]),
      }),
    },
    auth: { updateUser: vi.fn() },
  } as unknown as DftClient;
  return { client, log };
}
const did = (calls: Call[], m: string) => calls.some(([x]) => x === m);
const pkey = {
  code: '23505',
  message: 'duplicate key value violates unique constraint "debts_pkey"',
};

describe('isDuplicateId', () => {
  it('pkey yes, phone unique no', () => {
    expect(isDuplicateId(pkey)).toBe(true);
    expect(isDuplicateId({ code: '23505', message: 'x', details: 'Key (id)=(a) "t_pkey"' })).toBe(
      true,
    );
    expect(
      isDuplicateId({
        code: '23505',
        message: 'duplicate key value violates unique constraint "profiles_phone_key"',
      }),
    ).toBe(false);
    expect(isDuplicateId({ code: '23503', message: 'x_pkey' })).toBe(false);
  });
});

describe('classifySyncError', () => {
  it('maps PT409, project_closed, group_locked, 42501 shared and own', () => {
    expect(classifySyncError({ code: 'PT409', hint: 'changed' }, true)).toBe('changed');
    expect(classifySyncError({ code: 'PT409', hint: 'deleted' }, true)).toBe('deleted');
    expect(classifySyncError({ code: '42501', hint: 'project_closed' }, true)).toBe('closed');
    expect(classifySyncError({ code: '42501', hint: 'group_locked' }, true)).toBe('locked');
    expect(classifySyncError({ code: '42501', hint: 'project_locked' }, true)).toBe('locked');
    expect(classifySyncError({ code: '42501', message: 'Not allowed' }, true)).toBe('removed');
    // Still in the group, just not its owner: a plain refusal with the owner-only note.
    expect(classifySyncError({ code: '42501', hint: 'owner_only' }, true)).toBe('refused');
    expect(classifySyncError({ code: '42501', message: 'Not allowed' }, false)).toBe('refused');
    expect(classifySyncError({ code: '22023', hint: 'tab_closed' }, false)).toBe('refused');
    expect(classifySyncError(new SyncConflict('deleted'), true)).toBe('deleted');
  });
  it('a dropped connection or a server fault retries; an ended session says so', () => {
    expect(classifySyncError(new TypeError('Failed to fetch'), false)).toBe('retry');
    expect(classifySyncError({ name: 'TimeoutError', message: 'timed out' }, true)).toBe('retry');
    expect(classifySyncError({ message: '<html>Bad gateway</html>', status: 502 }, true)).toBe(
      'retry',
    );
    expect(classifySyncError({ code: '40001', message: 'serialization' }, false)).toBe('retry');
    expect(classifySyncError({ code: 'PGRST301', message: 'JWT expired' }, false)).toBe('session');
  });
  it('gives the message key the screens already use', () => {
    expect(syncErrorKey({ code: '22023', hint: 'tab_closed' })).toBe('tab_closed_err');
    expect(syncErrorKey({ code: '22023', hint: 'event_limit' })).toBe('evn_err_limit');
    expect(syncErrorKey({ code: '22023', hint: 'bill_limit' })).toBe('rb_err_limit');
    expect(syncErrorKey({ code: '22023', hint: 'event_closed' })).toBe('evn_err_closed');
    expect(syncErrorKey({ code: '42501', hint: 'project_closed' })).toBe('bz_closed_banner');
    expect(syncErrorKey({ code: '42501', message: 'Not allowed' })).toBe('err_denied');
    expect(syncErrorKey({ code: '42501', hint: 'owner_only' })).toBe('bz_owner_only');
    expect(syncErrorKey({ code: '22023', message: 'odd' })).toBe('err_server');
    // What Postgres really sends for a phone already in use: no hint, just the constraint.
    expect(
      syncErrorKey({
        code: '23505',
        message: 'duplicate key value violates unique constraint "profiles_phone_key"',
      }),
    ).toBe('err_taken_mobile');
  });
});

describe('casUpdate', () => {
  it('sends eq updated_at and returns the new version', async () => {
    const m = mock(() => ({ data: [{ id: 's1', updated_at: 'v2' }] }));
    const v = await casUpdate(m.client, 'split_settlements', 's1', 'v1', { amount: 5 });
    expect(v).toBe('v2');
    const c = m.log[0]!;
    expect(c.what).toBe('split_settlements');
    expect(c.calls).toContainEqual(['update', [{ amount: 5 }]]);
    expect(c.calls).toContainEqual(['eq', ['id', 's1']]);
    expect(c.calls).toContainEqual(['eq', ['updated_at', 'v1']]);
  });
  it('with no base it checks nothing', async () => {
    const m = mock(() => ({ data: [{ id: 's1', updated_at: 'v2' }] }));
    await casUpdate(m.client, 'split_settlements', 's1', null, { amount: 5 });
    expect(m.log[0]!.calls.filter(([x]) => x === 'eq')).toEqual([['eq', ['id', 's1']]]);
  });

  /** The update hits 0 rows; then the row and its group read as given. */
  const missed = (row: unknown, group: unknown) =>
    mock((what, calls) => {
      if (did(calls, 'update')) return { data: [] };
      return { data: what === 'split_groups' ? group : row };
    });
  const parent = { table: 'split_groups', id: 'g1' };
  it('with 0 rows: an echo row resolves with its version', async () => {
    const m = missed({ id: 's1', amount: 5, paid_on: '2026-12-01', updated_at: 'v9' }, null);
    await expect(
      casUpdate(m.client, 'split_settlements', 's1', 'v1', { amount: '5.00' }, parent),
    ).resolves.toBe('v9');
  });
  it('with 0 rows: a different row is changed', async () => {
    const m = missed({ id: 's1', amount: 7, updated_at: 'v9' }, { id: 'g1' });
    await expect(
      casUpdate(m.client, 'split_settlements', 's1', 'v1', { amount: 5 }, parent),
    ).rejects.toMatchObject({ reason: 'changed' });
  });
  it('with 0 rows: no row with the group visible is deleted', async () => {
    const m = missed(null, { id: 'g1' });
    const e = await casUpdate(m.client, 'split_settlements', 's1', 'v1', { amount: 5 }, parent)
      .then(() => null)
      .catch((x: unknown) => x);
    expect(e).toBeInstanceOf(SyncConflict);
    expect(e).toMatchObject({ reason: 'deleted' });
  });
  it('with 0 rows: the group hidden is removed', async () => {
    const m = missed(null, null);
    await expect(
      casUpdate(m.client, 'split_settlements', 's1', 'v1', { amount: 5 }, parent),
    ).rejects.toMatchObject({ reason: 'removed' });
  });
});

describe('whyMissed', () => {
  it('compares numbers and json by value', async () => {
    const m = mock(() => ({ data: { id: 'x', amount: 1600, data: { b: 1, a: [2] } } }));
    expect(
      await whyMissed(m.client, 'bpt_expenses', 'x', { amount: '1600', data: { a: [2], b: 1 } }),
    ).toBe('echo');
  });
  it('0 is not null, either way round', async () => {
    const zero = mock(() => ({ data: { id: 'x', discount: 0 } }));
    expect(await whyMissed(zero.client, 'bpt_orders', 'x', { discount: null })).toBe('changed');
    const none = mock(() => ({ data: { id: 'x', discount: null } }));
    expect(await whyMissed(none.client, 'bpt_orders', 'x', { discount: 0 })).toBe('changed');
  });
});

describe('insertShared', () => {
  const dup = (stored: object) =>
    mock((what, calls) =>
      did(calls, 'insert')
        ? { error: { code: '23505', message: 'duplicate key "bpt_payments_pkey"' }, status: 409 }
        : { data: stored },
    );
  const row = { id: 'p1', project_id: 'j1', amount: 500 };
  it('a repeated id holding what we sent is our own landed insert', async () => {
    const m = dup({ ...row, updated_at: 'v3' });
    await expect(insertShared(m.client, 'bpt_payments', row)).resolves.toBe('v3');
  });
  it('a repeated id holding something else is a clash', async () => {
    const m = dup({ ...row, amount: 900, updated_at: 'v3' });
    await expect(insertShared(m.client, 'bpt_payments', row)).rejects.toMatchObject({
      reason: 'changed',
    });
  });
});

describe('casDelete', () => {
  it('a row already gone is done; a row still there was changed', async () => {
    const gone = mock((what, calls) => ({ data: did(calls, 'delete') ? [] : null }));
    await expect(casDelete(gone.client, 'bpt_products', 'x', 'v1')).resolves.toBeUndefined();
    expect(gone.log[0]!.calls).toContainEqual(['eq', ['updated_at', 'v1']]);
    const there = mock((what, calls) => ({ data: did(calls, 'delete') ? [] : { id: 'x' } }));
    await expect(casDelete(there.client, 'bpt_products', 'x', 'v1')).rejects.toMatchObject({
      reason: 'changed',
    });
  });
});

describe('insertDebt', () => {
  const row = { type: 'lent' as const, name: 'Anu', balance: 500 };
  it('sends the client id and treats a pkey 23505 as success', async () => {
    const m = mock(() => ({ data: { id: 'd1', ...row } }));
    await insertDebt(m.client, 'd1', row, undefined, 'u1');
    expect(m.log[0]!.calls[0]).toEqual([
      'insert',
      [{ ...row, id: 'd1', original_amount: 500, user_id: 'u1' }],
    ]);
    const dup = mock(() => ({ error: pkey }));
    await expect(insertDebt(dup.client, 'd1', row)).resolves.toBeUndefined();
    const other = mock(() => ({ error: { code: '23514', message: 'check' } }));
    await expect(insertDebt(other.client, 'd1', row)).rejects.toMatchObject({ code: '23514' });
  });
});

describe('sendOp', () => {
  it("'debtPayment.record' calls rpc record_debt_payment with p_id", async () => {
    const m = mock(() => ({
      data: { id: 'p1', debt_updated_at: 'v3', balance: 100, closed: false },
    }));
    await sendOp(m.client, {
      kind: 'debtPayment.record',
      payload: { id: 'p1', debtId: 'd1', amount: 500, date: '2026-12-20' },
      base: null,
    });
    expect(m.log[0]).toMatchObject({
      what: 'rpc:record_debt_payment',
      calls: [['args', [{ p_id: 'p1', p_debt: 'd1', p_amount: 500, p_paid_on: '2026-12-20' }]]],
    });
  });

  it("'debtPayment.update' calls rpc update_debt_payment with p_id, p_amount, p_paid_on", async () => {
    const m = mock(() => ({
      data: { id: 'p1', debt_updated_at: 'v4', balance: 88000, closed: false },
    }));
    await sendOp(m.client, {
      kind: 'debtPayment.update',
      payload: { id: 'p1', amount: 12000, date: '2026-12-19' },
      base: null,
    });
    expect(m.log).toEqual([
      {
        what: 'rpc:update_debt_payment',
        calls: [['args', [{ p_id: 'p1', p_amount: 12000, p_paid_on: '2026-12-19' }]]],
      },
    ]);
  });
  it('a debt payment edit refused as payment_gone is thrown, not swallowed', async () => {
    const gone = { code: '22023', hint: 'payment_gone', message: 'Payment not found' };
    const m = mock(() => ({ error: gone, status: 400 }));
    const e = await updateDebtPayment(m.client, 'p1', { amount: 1, date: '2026-12-19' }).catch(
      (x: unknown) => x,
    );
    expect(e).toMatchObject({ hint: 'payment_gone' });
    expect(classifySyncError(e, false)).toBe('refused');
  });
  it("'investmentPayment.update' updates amount and paid_on, last write wins", async () => {
    const m = mock(() => ({}));
    await sendOp(m.client, {
      kind: 'investmentPayment.update',
      payload: { id: 'i1', amount: 5000, paidOn: '2026-12-18' },
      base: 'ignored',
    });
    expect(m.log).toEqual([
      {
        what: 'investment_payments',
        calls: [
          ['update', [{ amount: 5000, paid_on: '2026-12-18' }]],
          ['eq', ['id', 'i1']],
        ],
      },
    ]);
  });
  it("'tabPayment.update' updates the payment's amount, date, mode and note", async () => {
    const m = mock(() => ({}));
    await sendOp(m.client, {
      kind: 'tabPayment.update',
      payload: { id: 't1', draft: { amount: 700, date: '2026-12-17', mode: null, note: '' } },
      base: null,
    });
    expect(m.log).toEqual([
      {
        what: 'tab_payments',
        calls: [
          ['update', [{ amount: 700, paid_on: '2026-12-17', mode: null, note: null }]],
          ['eq', ['id', 't1']],
        ],
      },
    ]);
  });
  it('a retried bill save is our own only if its payment holds the amount we sent', async () => {
    const draft = {
      title: 'Gas',
      amount: 1000,
      date: '2026-12-19',
      category: 'other' as const,
      personal: false,
      receipt: null,
      supplier: '',
      due: null,
      pay: { id: 'bp1', amount: 800, paidBy: 'a', mode: null, date: '2026-12-19' },
    };
    const landed = (amount: number) =>
      mock((what) =>
        what === 'rpc:bpt_save_expense'
          ? { error: { code: 'PT409', hint: 'changed', message: 'changed' } }
          : what === 'bpt_expense_payments'
            ? { data: [{ id: 'bp1', expense_id: 'b1', amount }] }
            : {
                data: {
                  id: 'b1',
                  title: 'Gas',
                  amount: 1000,
                  spent_on: '2026-12-19',
                  category: 'other',
                  is_personal: false,
                  receipt_path: null,
                  supplier: null,
                  due_date: null,
                  updated_at: 'v5',
                },
              },
      );
    const op = {
      kind: 'biz.expense.save',
      payload: { id: 'b1', isNew: false, projectId: 'j1', draft },
      base: 'v1',
      retried: true,
    };
    await expect(sendOp(landed(800).client, op)).resolves.toEqual({ versions: { b1: 'v5' } });
    await expect(sendOp(landed(1000).client, op)).rejects.toMatchObject({ reason: 'changed' });
  });
  it('payment edits are personal kinds', () => {
    for (const k of ['debtPayment.update', 'investmentPayment.update', 'tabPayment.update'])
      expect(SHARED_KINDS.has(k as never)).toBe(false);
  });

  const expense = {
    id: 'x1',
    groupId: 'g1',
    memberIds: ['m1', 'm2'],
    draft: {
      title: ' Fuel ',
      amount: 1000,
      paidBy: 'm1',
      date: '2026-12-20',
      category: 'fuel' as const,
      mode: 'equal' as const,
      parts: { m1: 1, m2: 1 },
    },
  };
  it("'split.expense.save' calls split_save_expense with p_base and gives the version", async () => {
    const m = mock(() => ({ data: { id: 'x1', updated_at: 'v2' } }));
    const r = await sendOp(m.client, { kind: 'split.expense.save', payload: expense, base: 'v1' });
    expect(m.log[0]!.what).toBe('rpc:split_save_expense');
    expect(m.log[0]!.calls[0]![1][0]).toMatchObject({
      p_id: 'x1',
      p_group: 'g1',
      p_base: 'v1',
      p_expense: { title: 'Fuel', amount: 1000, paid_by: 'm1', spent_on: '2026-12-20' },
      p_shares: [
        { member_id: 'm1', value: 1, share_amount: 500 },
        { member_id: 'm2', value: 1, share_amount: 500 },
      ],
    });
    expect(r).toEqual({ versions: { x1: 'v2' } });
  });
  const landedExpense = {
    id: 'x1',
    group_id: 'g1',
    title: 'Fuel',
    amount: 1000,
    paid_by: 'm1',
    spent_on: '2026-12-20',
    category: 'fuel',
    mode: 'equal',
    updated_at: 'v7',
  };
  /** The save answers PT409 changed; the rows read back are `landedExpense` and `shares`. */
  const clash = (shares: object[]) =>
    mock((what) =>
      what === 'rpc:split_save_expense'
        ? { error: { code: 'PT409', hint: 'changed', message: 'changed' } }
        : what === 'split_expense_shares'
          ? { data: shares }
          : { data: landedExpense },
    );
  const ours = [
    { expense_id: 'x1', member_id: 'm2', value: 1, share_amount: 500 },
    { expense_id: 'x1', member_id: 'm1', value: 1, share_amount: 500 },
  ];
  it('a retried PT409 changed that is our own landed send counts as done (lost answer)', async () => {
    const m = clash(ours);
    await expect(
      sendOp(m.client, { kind: 'split.expense.save', payload: expense, base: 'v1', retried: true }),
    ).resolves.toEqual({ versions: { x1: 'v7' } });
  });
  it('a first-attempt PT409 is never an echo', async () => {
    const m = clash(ours);
    const e = await sendOp(m.client, {
      kind: 'split.expense.save',
      payload: expense,
      base: 'v1',
    }).catch((x: unknown) => x);
    expect(classifySyncError(e, true)).toBe('changed');
    expect(m.log).toHaveLength(1); // nothing read back
  });
  it('a PT409 changed where only the shares differ stays a clash', async () => {
    const m = clash([
      { expense_id: 'x1', member_id: 'm1', value: 1, share_amount: 700 },
      { expense_id: 'x1', member_id: 'm2', value: 1, share_amount: 300 },
    ]);
    const e = await sendOp(m.client, {
      kind: 'split.expense.save',
      payload: expense,
      base: 'v1',
      retried: true,
    }).catch((x: unknown) => x);
    expect(classifySyncError(e, true)).toBe('changed');
  });
  it('a PT409 changed by someone else stays a clash', async () => {
    const m = mock((what) =>
      what === 'rpc:split_save_expense'
        ? { error: { code: 'PT409', hint: 'changed', message: 'changed' } }
        : { data: { id: 'x1', title: 'Petrol', amount: 1000, updated_at: 'v7' } },
    );
    const e = await sendOp(m.client, {
      kind: 'split.expense.save',
      payload: expense,
      base: 'v1',
      retried: true,
    }).catch((x: unknown) => x);
    expect(classifySyncError(e, true)).toBe('changed');
  });

  it('a retried group save is ours only if its members match and the removed are gone', async () => {
    const group = {
      id: 'g1',
      name: 'Trip',
      ownerMember: 'm0',
      members: [{ id: 'm1', name: 'Anu', invite: '' }],
      removed: ['m2'],
    };
    const run = (members: object[]) =>
      sendOp(
        mock((what) =>
          what === 'rpc:split_save_group'
            ? { error: { code: 'PT409', hint: 'changed', message: 'changed' } }
            : what === 'split_members'
              ? { data: members }
              : { data: { id: 'g1', name: 'Trip', updated_at: 'v4' } },
        ).client,
        { kind: 'split.group.save', payload: group, base: 'v1', retried: true },
      ).catch((x: unknown) => x);
    const owner = { id: 'm0', display_name: 'Me', role: 'owner' };
    expect(await run([owner, { id: 'm1', display_name: 'Anu' }])).toEqual({
      versions: { g1: 'v4' },
    });
    const kept = await run([owner, { id: 'm1', display_name: 'Anu' }, { id: 'm2' }]);
    expect(classifySyncError(kept, true)).toBe('changed');
  });

  const bill = {
    title: 'Flour',
    amount: 1000,
    date: '2026-12-05',
    category: 'materials',
    personal: false,
    receipt: null,
    supplier: '',
    due: null,
    pay: { id: 'bp1', amount: 1000, paidBy: 'me', mode: null, date: '2026-12-05' },
  };
  it("'biz.expense.save' answers the version of the payment it made with the bill", async () => {
    const m = mock((what) =>
      what === 'rpc:bpt_save_expense'
        ? { data: { id: 'b1', updated_at: 'v1' } }
        : { data: { updated_at: 'w1' } },
    );
    const r = await sendOp(m.client, {
      kind: 'biz.expense.save',
      payload: { id: 'b1', isNew: true, projectId: 'p1', draft: bill },
      base: null,
    });
    expect(r).toEqual({ versions: { b1: 'v1', bp1: 'w1' } });
    expect(m.log[1]).toMatchObject({ what: 'bpt_expense_payments' });
    expect(m.log[1]!.calls).toContainEqual(['eq', ['id', 'bp1']]);
  });
  it("'biz.expense.save' takes the payment's version from the save's answer", async () => {
    const m = mock((what) =>
      what === 'rpc:bpt_save_expense'
        ? { data: { id: 'b1', updated_at: 'v1', pay_updated_at: 'w9' } }
        : { error: { message: 'should not read' }, status: 400 },
    );
    const r = await sendOp(m.client, {
      kind: 'biz.expense.save',
      payload: { id: 'b1', isNew: true, projectId: 'p1', draft: bill },
      base: null,
    });
    expect(r).toEqual({ versions: { b1: 'v1', bp1: 'w9' } });
    expect(m.log).toHaveLength(1);
  });
  it("a failed read of the payment's version throws, so the op is sent again", async () => {
    const m = mock((what) =>
      what === 'rpc:bpt_save_expense'
        ? { data: { id: 'b1', updated_at: 'v1' } }
        : { error: { message: 'Failed to fetch' }, status: 0 },
    );
    await expect(
      sendOp(m.client, {
        kind: 'biz.expense.save',
        payload: { id: 'b1', isNew: true, projectId: 'p1', draft: bill },
        base: null,
      }),
    ).rejects.toBeTruthy();
    const i = mock((what) =>
      what === 'rpc:bpt_save_invoice'
        ? { data: { id: 'i1', number: 'INV-1' } }
        : { error: { message: 'Failed to fetch' }, status: 0 },
    );
    await expect(
      sendOp(i.client, {
        kind: 'biz.invoice.save',
        payload: {
          id: 'i1',
          projectId: 'p1',
          orderId: 'o1',
          paymentId: null,
          kind: 'invoice',
          number: '',
          data: { showNumber: true },
          replaces: null,
        },
        base: null,
      }),
    ).rejects.toBeTruthy();
  });
  it("'biz.invoice.save' answers the invoice's version", async () => {
    const m = mock((what) =>
      what === 'rpc:bpt_save_invoice'
        ? { data: { id: 'i1', number: 'INV-1' } }
        : { data: { updated_at: 'w2' } },
    );
    const r = await sendOp(m.client, {
      kind: 'biz.invoice.save',
      payload: {
        id: 'i1',
        projectId: 'p1',
        orderId: 'o1',
        paymentId: null,
        kind: 'invoice',
        number: '',
        data: { showNumber: true },
        replaces: null,
      },
      base: null,
    });
    expect(r).toEqual({ versions: { i1: 'w2' } });
  });
  it("'biz.business.save' checks the details' version and answers it under their own key", async () => {
    const m = mock(() => ({ data: [{ updated_at: 'v9' }] }));
    const r = await sendOp(m.client, {
      kind: 'biz.business.save',
      payload: { projectId: 'p1', details: { name: 'Anu Bakes' } },
      base: 'v8',
    });
    expect(m.log[0]!.calls).toContainEqual(['eq', ['updated_at', 'v8']]);
    expect(r).toEqual({ versions: { [businessKey('p1')]: 'v9' } });
  });
  it("'biz.receipt.upload' uploads to the payload path with upsert:false; already there is done", async () => {
    const blob = new Blob(['x'], { type: 'image/png' });
    const ok = mock(() => ({ data: { path: 'p1/r.png' } }));
    await sendOp(
      ok.client,
      { kind: 'biz.receipt.upload', payload: { projectId: 'p1', path: 'p1/r.png' }, base: null },
      blob,
    );
    expect(ok.log[0]).toMatchObject({ what: 'storage:bpt-receipts' });
    expect(ok.log[0]!.calls[0]).toEqual([
      'upload',
      ['p1/r.png', blob, { contentType: 'image/png', upsert: false }],
    ]);
    const dup = mock(() => ({
      error: { statusCode: '409', error: 'Duplicate', message: 'The resource already exists' },
    }));
    await expect(
      sendOp(
        dup.client,
        { kind: 'biz.receipt.upload', payload: { projectId: 'p1', path: 'p1/r.png' }, base: null },
        blob,
      ),
    ).resolves.toEqual({});
  });

  it("'profile.update' throws when the email changed (online-only)", async () => {
    const m = mock(() => ({ data: [] }));
    const profile = {
      fullName: 'Asha',
      email: 'new@x.in',
      phone: '9847000002',
      dob: '1992-03-08',
      annualIncome: null,
    };
    await expect(
      sendOp(m.client, {
        kind: 'profile.update',
        payload: { userId: 'u1', currentEmail: 'old@x.in', profile },
        base: null,
      }),
    ).rejects.toThrow();
    expect(m.log).toHaveLength(0);
    await sendOp(m.client, {
      kind: 'profile.update',
      payload: { userId: 'u1', currentEmail: 'new@x.in', profile },
      base: null,
    });
    expect(m.log[0]!.calls[0]).toEqual([
      'update',
      [{ full_name: 'Asha', phone: '9847000002', dob: '1992-03-08', annual_income: null }],
    ]);
  });

  it('a personal insert names its owner', async () => {
    const m = mock(() => ({ data: { id: 't1' } }));
    await sendOp(m.client, {
      kind: 'tab.save',
      payload: { id: 't1', isNew: true, draft: { shop: 'Ravi', purpose: '', clearBy: null } },
      base: null,
      uid: 'u1',
    });
    expect(m.log[0]!.calls[0]![1][0]).toMatchObject({ id: 't1', user_id: 'u1' });
  });

  it('an {after} base never goes out as no base: a clash, and nothing is sent', async () => {
    const m = mock(() => ({ data: { id: 'b1', updated_at: 'v1' } }));
    const e = await sendOp(m.client, {
      kind: 'biz.billPayment.delete',
      payload: { id: 'bp1', projectId: 'p1', expenseId: 'b1' },
      base: { after: 'op1' },
    }).catch((x: unknown) => x);
    expect(e).toBeInstanceOf(SyncConflict);
    expect(classifySyncError(e, true)).toBe('changed');
    expect(m.log).toEqual([]);
  });
  const pay = {
    id: 'r1',
    paidCount: 2,
    entry: 'e1',
    amount: 900,
    paidOn: '2026-12-20',
    kind: 'water',
    name: 'Water',
  };
  it("'bill.pay' calls bill_pay and answers the versions of what it wrote", async () => {
    const m = mock((what) =>
      what === 'rpc:bill_pay' ? { data: { r1: 'v2', e1: 'v2' } } : { data: { updated_at: 'v3' } },
    );
    const r = await sendOp(m.client, {
      kind: 'bill.pay',
      payload: { ...pay, projectId: 'p1', paidBy: 'me', payId: 'bp1' },
    });
    expect(m.log[0]!.calls[0]).toEqual([
      'args',
      [
        {
          p_id: 'r1',
          p_paid_count: 2,
          p_entry: 'e1',
          p_amount: 900,
          p_paid_on: '2026-12-20',
          p_paid_by: 'me',
          p_pay: 'bp1',
        },
      ],
    ]);
    expect(r.versions).toEqual({ r1: 'v2', e1: 'v2', bp1: 'v3' });
  });
  it("'bill.pay' of my own bill reads no payment; its undo sends the amount before", async () => {
    const m = mock(() => ({ data: { r1: 'v2' } }));
    const r = await sendOp(m.client, { kind: 'bill.pay', payload: { ...pay, projectId: null } });
    expect(r.versions).toEqual({ r1: 'v2' });
    const undo = { id: 'r1', projectId: null, paidCount: 2, entry: 'e1', amount: 850 };
    expect(await sendOp(m.client, { kind: 'bill.unpay', payload: undo })).toEqual(r);
    expect(m.log.map((x) => x.what)).toEqual(['rpc:bill_pay', 'rpc:bill_unpay']);
    expect(m.log[1]!.calls[0]).toEqual([
      'args',
      [{ p_id: 'r1', p_paid_count: 2, p_entry: 'e1', p_amount: 850 }],
    ]);
  });
  it("'bill.add' is mine, or the project's with no user", async () => {
    const m = mock(() => ({ data: { updated_at: 'v1' } }));
    for (const project_id of [null, 'p1'])
      await sendOp(m.client, {
        kind: 'bill.add',
        payload: { bill: { id: 'r1', project_id } },
        uid: 'me',
      });
    expect(m.log.map((x) => x.calls[0])).toEqual([
      ['insert', [{ id: 'r1', project_id: null, user_id: 'me' }]],
      ['insert', [{ id: 'r1', project_id: 'p1', user_id: null }]],
    ]);
  });

  it('an unknown kind is refused', async () => {
    const m = mock(() => ({}));
    const e = await sendOp(m.client, { kind: 'nope', payload: {}, base: null }).catch(
      (x: unknown) => x,
    );
    expect(classifySyncError(e, false)).toBe('refused');
  });
});

describe('keepMine', () => {
  it('sends again with no base; a deleted bill or order becomes a create', () => {
    const op = { kind: 'biz.expense.save', payload: { id: 'b1', isNew: false }, base: 'v1' };
    expect(keepMine(op, 'changed')).toEqual({ payload: { id: 'b1', isNew: false }, base: null });
    expect(keepMine(op, 'deleted')).toEqual({ payload: { id: 'b1', isNew: true }, base: null });
    const sx = { kind: 'split.expense.save', payload: { id: 'x1' }, base: 'v1' };
    expect(keepMine(sx, 'deleted')).toEqual({ payload: { id: 'x1' }, base: null });
  });
  it("drops the base of a bill's own payment too", () => {
    const op = {
      kind: 'biz.expense.save',
      payload: { id: 'b1', isNew: false, payBase: 'pv1' },
      base: 'v1',
    };
    expect(keepMine(op, 'changed')).toEqual({
      payload: { id: 'b1', isNew: false, payBase: null },
      base: null,
    });
  });
});

describe('SHARED_KINDS', () => {
  it('has Split and Business, not own data', () => {
    expect(SHARED_KINDS.has('split.expense.save')).toBe(true);
    expect(SHARED_KINDS.has('biz.order.status')).toBe(true);
    expect(SHARED_KINDS.has('debt.add')).toBe(false);
    expect(SHARED_KINDS.has('biz.income.save')).toBe(false);
  });
});

describe('savingsSettings.save', () => {
  it("writes a whole budget onto the server's, keeping its funds, and the rest apart", async () => {
    const gym = { id: 'g', name: 'Gym', jar: 'wants', monthly: 1500 };
    const { client, log } = mock((what, calls) =>
      what === 'user_settings' && did(calls, 'select')
        ? { data: { budget: { income: 30000, funds: [gym] } } }
        : {},
    );
    await sendOp(client, {
      kind: 'savingsSettings.save',
      payload: {
        userId: 'u1',
        patch: { budget: { income: 45000, funds: [] }, last_savings_tab: 'budget' },
      },
    });
    const updates = log.flatMap((l) =>
      l.calls.filter(([m]) => m === 'update').map(([, a]) => a[0]),
    );
    expect(updates).toEqual([
      { budget: { income: 45000, funds: [gym] } },
      { last_savings_tab: 'budget' },
    ]);
  });
});
