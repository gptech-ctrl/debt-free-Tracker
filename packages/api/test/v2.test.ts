import { describe, expect, it, vi } from 'vitest';
import type { DftClient } from '../src/client';
import {
  addTabPayment,
  fetchTabs,
  insertSpend,
  markRead,
  payBill,
  updateBillPayment,
  updateTabPayment,
  saveBizExpense,
  saveTab,
  spendFromRow,
  tabsFromRows,
  undoDeleteSpend,
  unreadCount,
} from '../src';

const stamp = { created_at: '2026-12-01T00:00:00Z', updated_at: '2026-12-01T00:00:00Z' };

/** A tiny chainable stand-in for the Supabase query builder that records calls. */
function chain(result: unknown = { data: null, error: null }) {
  const calls: [string, unknown[]][] = [];
  const q: Record<string, unknown> = {};
  for (const m of [
    'insert',
    'update',
    'delete',
    'select',
    'eq',
    'is',
    'in',
    'order',
    'limit',
    'single',
    'maybeSingle',
  ])
    q[m] = (...a: unknown[]) => {
      calls.push([m, a]);
      return q;
    };
  q.then = (res: (v: unknown) => unknown) => Promise.resolve(result).then(res);
  return { q, calls };
}

const purchase = (
  id: string,
  amount: number,
  spentOn: string,
  note: string | null,
  createdAt = '2026-12-01T00:00:00Z',
) => ({
  ...stamp,
  created_at: createdAt,
  id,
  user_id: 'u',
  amount,
  jar: 'needs',
  category: 'home',
  note,
  spent_on: spentOn,
  paid_with: null,
  tab_id: 't1',
  event_id: null,
  split_expense_id: null,
});

describe('shop tabs', () => {
  it('builds tab records with totals from rows', () => {
    const tabs = tabsFromRows(
      [
        {
          ...stamp,
          id: 't1',
          user_id: 'u',
          shop: 'Ravi Paints',
          purpose: 'Home painting',
          clear_by: '2027-01-15',
          opened_on: '2026-11-28',
          closed_at: null,
        },
        {
          ...stamp,
          id: 't2',
          user_id: 'u',
          shop: 'Old',
          purpose: null,
          clear_by: null,
          opened_on: '2026-01-01',
          closed_at: '2026-02-01T00:00:00Z',
        },
      ],
      [purchase('e1', 30000, '2026-11-28', 'Paint'), purchase('e2', 8400, '2026-12-06', null)],
      [
        {
          ...stamp,
          id: 'p1',
          user_id: 'u',
          tab_id: 't1',
          amount: 15000,
          paid_on: '2026-12-10',
          mode: 'upi',
          note: null,
        },
      ],
    );
    expect(tabs[0]).toMatchObject({
      id: 't1',
      closed: false,
      shop: 'Ravi Paints',
      clearBy: '2027-01-15',
      summary: { bought: 38400, paid: 15000, due: 23400 },
    });
    expect(tabs[0]!.summary.history).toHaveLength(3);
    expect(tabs[1]).toMatchObject({ closed: true, summary: { due: 0 } });
    expect(tabs[0]!.purchases.map((x) => x.id)).toEqual(['e1', 'e2']);
    expect(tabs[1]).toMatchObject({ purchases: [], firstPurchase: null });
  });
  it('fetchTabs reads whole purchase rows; the first purchase is the earliest made', async () => {
    const tabRow = {
      ...stamp,
      id: 't1',
      user_id: 'u',
      shop: 'Ravi Paints',
      purpose: null,
      clear_by: null,
      opened_on: '2026-11-28',
      closed_at: null,
    };
    const rows: Record<string, unknown[]> = {
      credit_tabs: [tabRow],
      expenses: [
        purchase('e3', 500, '2026-11-20', null, '2026-12-03T00:00:00Z'),
        purchase('e2', 300, '2026-12-06', null, '2026-12-02T00:00:00Z'),
        purchase('e1', 200, '2026-12-07', 'Brush', '2026-12-02T00:00:00Z'),
      ],
      tab_payments: [],
    };
    const made: Record<string, [string, unknown[]][]> = {};
    const client = {
      from: (t: string) => {
        const c = chain({ data: rows[t], error: null });
        made[t] = c.calls;
        return Object.assign(c.q, { not: (...a: unknown[]) => (c.calls.push(['not', a]), c.q) });
      },
    } as unknown as DftClient;
    const [tab] = await fetchTabs(client, 'u');
    expect(made.expenses![0]).toEqual(['select', ['*']]);
    // Same moment: the smaller id wins; a purchase dated earlier but made later does not.
    expect(tab!.firstPurchase).toMatchObject({
      id: 'e1',
      amount: 200,
      note: 'Brush',
      jar: 'needs',
    });
    expect(tab!.purchases).toHaveLength(3);
  });
  it('saves a tab with trimmed text', async () => {
    const { q, calls } = chain({ data: { id: 't9' }, error: null });
    const client = { from: vi.fn(() => q) } as unknown as DftClient;
    await saveTab(client, { shop: '  Ravi Paints ', purpose: ' ', clearBy: null }, 't9', true);
    expect(calls[0]).toEqual([
      'insert',
      [{ id: 't9', shop: 'Ravi Paints', purpose: null, clear_by: null }],
    ]);
  });
  it('records a payment', async () => {
    const { q, calls } = chain();
    const client = { from: vi.fn(() => q) } as unknown as DftClient;
    await addTabPayment(client, 'p1', {
      tabId: 't1',
      amount: 10000.004,
      date: '2026-12-20',
      mode: 'upi',
      note: '',
    });
    expect(calls[0]).toEqual([
      'insert',
      [{ id: 'p1', tab_id: 't1', amount: 10000, paid_on: '2026-12-20', mode: 'upi', note: null }],
    ]);
  });
  it('updates a tab payment: amount, date, mode and note', async () => {
    const { q, calls } = chain({ data: null, error: null });
    const client = { from: vi.fn(() => q) } as unknown as DftClient;
    await updateTabPayment(client, 'p1', {
      amount: 2500.556,
      date: '2026-12-21',
      mode: 'cash',
      note: '  Part  ',
    });
    expect(client.from).toHaveBeenCalledWith('tab_payments');
    expect(calls).toEqual([
      ['update', [{ amount: 2500.56, paid_on: '2026-12-21', mode: 'cash', note: 'Part' }]],
      ['eq', ['id', 'p1']],
    ]);
  });
  it('a spend can go on a tab', async () => {
    const row = {
      ...stamp,
      id: 'e1',
      user_id: 'u',
      amount: 1100,
      jar: 'needs',
      category: 'home',
      note: null,
      spent_on: '2026-12-20',
      paid_with: null,
      tab_id: 't1',
      event_id: null,
      split_expense_id: null,
    };
    expect(spendFromRow(row).tabId).toBe('t1');
    const { q, calls } = chain({ data: row, error: null });
    const client = { from: vi.fn(() => q) } as unknown as DftClient;
    await insertSpend(client, {
      id: 'e1',
      amount: 1100,
      jar: 'needs',
      category: 'home',
      spentOn: '2026-12-20',
      tabId: 't1',
    });
    expect(calls[0]![1][0]).toMatchObject({ tab_id: 't1', paid_with: null });
  });
});

describe('business bills', () => {
  it('saves a bill and its first payment in one call', async () => {
    const rpc = vi.fn(async () => ({ data: { id: 'e1', updated_at: 't1' }, error: null }));
    const client = { rpc } as unknown as DftClient;
    const r = await saveBizExpense(
      client,
      'p1',
      {
        title: ' Oven gas ',
        amount: 1600,
        date: '2026-12-19',
        category: 'other',
        personal: false,
        receipt: null,
        supplier: ' ',
        due: '2026-12-26',
        pay: { id: 'x1', amount: 600, paidBy: 'riya', mode: 'upi', date: '2026-12-19' },
      },
      'e1',
      { isNew: true },
    );
    expect(rpc).toHaveBeenCalledWith('bpt_save_expense', {
      p_project: 'p1',
      p_id: 'e1',
      p_expense: {
        title: 'Oven gas',
        amount: 1600,
        spent_on: '2026-12-19',
        category: 'other',
        is_personal: false,
        receipt_path: '',
        supplier: '',
        due_date: '2026-12-26',
      },
      p_payment: { id: 'x1', amount: 600, paid_by: 'riya', mode: 'upi', paid_on: '2026-12-19' },
      p_new: true,
      p_base: null,
    });
    expect(r).toEqual({ id: 'e1', updated_at: 't1' });
  });
  it("sends the version of the bill's own payment it moves, inside the payment", async () => {
    const rpc = vi.fn(async () => ({ data: { id: 'e1', updated_at: 't2' }, error: null }));
    await saveBizExpense(
      { rpc } as unknown as DftClient,
      'p1',
      {
        title: 'Courier',
        amount: 1500,
        date: '2026-12-08',
        category: 'delivery',
        personal: false,
        receipt: null,
        supplier: '',
        due: null,
        pay: { id: 'x1', amount: 1500, paidBy: 'anu', mode: null, date: '2026-12-08' },
      },
      'e1',
      { isNew: false, base: 'v1', payBase: 'pv1' },
    );
    expect(rpc).toHaveBeenCalledWith(
      'bpt_save_expense',
      expect.objectContaining({
        p_base: 'v1',
        p_payment: {
          id: 'x1',
          amount: 1500,
          paid_by: 'anu',
          mode: null,
          paid_on: '2026-12-08',
          base: 'pv1',
        },
      }),
    );
  });
  it('an unpaid bill has no payment', async () => {
    const rpc = vi.fn(async () => ({ data: { id: 'e1', updated_at: 't1' }, error: null }));
    await saveBizExpense(
      { rpc } as unknown as DftClient,
      'p1',
      {
        title: 'Dry fruits',
        amount: 8400,
        date: '2026-12-15',
        category: 'materials',
        personal: false,
        receipt: null,
        supplier: 'Kerala Dry Fruits',
        due: null,
        pay: null,
      },
      'e1',
      { isNew: false, base: 'v1' },
    );
    expect(rpc).toHaveBeenCalledWith(
      'bpt_save_expense',
      expect.objectContaining({ p_id: 'e1', p_payment: null, p_new: false, p_base: 'v1' }),
    );
  });
  it('pays a bill', async () => {
    const { q, calls } = chain({ data: { updated_at: 'v1' }, error: null });
    const client = { from: vi.fn(() => q) } as unknown as DftClient;
    await payBill(client, 'p1', 'e1', 'x1', {
      amount: 1000,
      paidBy: 'anu',
      mode: 'cash',
      date: '2026-12-20',
    });
    expect(calls[0]).toEqual([
      'insert',
      [
        {
          id: 'x1',
          project_id: 'p1',
          expense_id: 'e1',
          amount: 1000,
          paid_by: 'anu',
          mode: 'cash',
          paid_on: '2026-12-20',
        },
      ],
    ]);
  });
  it('updates one payment of a bill (a fully paid bill whose amount is edited)', async () => {
    const { q, calls } = chain({ data: [{ updated_at: 'v2' }], error: null });
    const from = vi.fn(() => q);
    const client = { from } as unknown as DftClient;
    await updateBillPayment(client, 'x1', {
      amount: 1700.005,
      paidBy: 'riya',
      mode: null,
      date: '2026-12-02',
    });
    expect(from).toHaveBeenCalledWith('bpt_expense_payments');
    expect(calls).toEqual([
      ['update', [{ amount: 1700.01, paid_by: 'riya', mode: null, paid_on: '2026-12-02' }]],
      ['eq', ['id', 'x1']],
      ['select', ['updated_at']],
    ]);
  });
});

describe('notifications', () => {
  it('counts unread', async () => {
    const { q, calls } = chain({ count: 3, data: null, error: null });
    const client = { from: vi.fn(() => q) } as unknown as DftClient;
    expect(await unreadCount(client)).toBe(3);
    expect(calls).toContainEqual(['is', ['read_at', null]]);
  });
  it('marks all read', async () => {
    const { q, calls } = chain();
    const client = { from: vi.fn(() => q) } as unknown as DftClient;
    await markRead(client, 'all');
    expect(calls[0]![0]).toBe('update');
    expect(calls).toContainEqual(['is', ['read_at', null]]);
  });
});

describe('reminder settings v2', () => {
  it('defaults the evening, month-end and business bill reminders on, at 8 PM', async () => {
    const { REMINDER_DEFAULTS, withDefaults } = await import('../src/settings');
    const s = withDefaults(REMINDER_DEFAULTS, { evening_time: '19:00', no_spend_on: '2026-12-20' });
    expect(s).toMatchObject({
      evening: true,
      evening_time: '19:00',
      month_end: true,
      biz_bills: true,
      no_spend_on: '2026-12-20',
    });
    expect(REMINDER_DEFAULTS.evening_time).toBe('20:00');
    expect(REMINDER_DEFAULTS.no_spend_on).toBeNull();
  });
});

describe('undoDeleteSpend', () => {
  it('sends the whole spend, with its id and links, to the rpc', async () => {
    const rpc = vi.fn(async () => ({ data: null, error: null }));
    await undoDeleteSpend({ rpc } as unknown as DftClient, {
      id: 's1',
      amount: 120.5,
      jar: 'needs',
      category: 'groceries',
      note: null,
      spentOn: '2026-12-10',
      paidWith: null,
      tabId: 't1',
      eventId: 'e1',
    });
    expect(rpc).toHaveBeenCalledWith('undo_delete_spend', {
      p_spend: expect.objectContaining({ id: 's1', tab_id: 't1', event_id: 'e1', amount: 120.5 }),
    });
  });

  it('throws when the rpc fails', async () => {
    const rpc = vi.fn(async () => ({ data: null, error: new Error('nope') }));
    await expect(
      undoDeleteSpend({ rpc } as unknown as DftClient, {
        id: 's1',
        amount: 1,
        jar: 'needs',
        category: 'groceries',
        note: null,
        spentOn: '2026-12-10',
        paidWith: null,
        tabId: null,
        eventId: null,
      }),
    ).rejects.toThrow('nope');
  });
});
