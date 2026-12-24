import { describe, expect, it, vi } from 'vitest';
import type { DftClient } from '../src/client';
import { eraseMyData, exportData, importData, parseBackup } from '../src';

const v1 = {
  app: 'debt-free-tracker',
  version: 1,
  exported_at: '2026-12-01T00:00:00.000Z',
  settings: { strategy: 'snowball' },
  tables: {
    debts: [{ id: 'd1', name: 'Car' }],
    debt_payments: [],
    investments: [],
    investment_payments: [],
    goals: [{ id: 'g1' }],
  },
};
const v2 = {
  app: 'debt-free-tracker',
  version: 2,
  exported_at: '2026-12-21T00:00:00.000Z',
  data: {
    exported_at: '2026-12-21T00:00:00.000Z',
    profile: { id: 'u', full_name: 'Asha' },
    settings: { strategy: 'avalanche' },
    debts: [{ id: 'd1' }],
    debt_payments: [],
    investments: [],
    investment_payments: [],
    goals: [],
    expenses: [{ id: 'e1' }],
    credit_tabs: [],
    tab_payments: [],
    incomes: [],
    recurring_bills: [],
    notifications: [{ id: 1 }],
    split_groups: [{ group: { id: 'g' } }],
    business: [{ project: { id: 'p' } }],
  },
};

describe('parseBackup', () => {
  it('turns an old (version 1) file into the restore sections it has', () => {
    const p = parseBackup(JSON.stringify(v1));
    expect(p).toEqual({
      settings: { strategy: 'snowball' },
      debts: [{ id: 'd1', name: 'Car' }],
      debt_payments: [],
      investments: [],
      investment_payments: [],
      goals: [{ id: 'g1' }],
    });
  });

  it('keeps the personal sections and my projects of a version 2 file', () => {
    const p = parseBackup(JSON.stringify(v2))!;
    expect(Object.keys(p).sort()).toEqual(
      [
        // Business goes too: the database restores only my own projects that are gone.
        'business',
        'credit_tabs',
        'debt_payments',
        'debts',
        'expenses',
        'goals',
        'incomes',
        'investment_payments',
        'investments',
        'recurring_bills',
        'settings',
        'tab_payments',
      ].sort(),
    );
    expect(p.expenses).toEqual([{ id: 'e1' }]);
  });

  it('refuses anything that is not one of our backups', () => {
    expect(parseBackup('{"nope":1}')).toBeNull();
    expect(parseBackup('not json')).toBeNull();
    expect(parseBackup(JSON.stringify({ ...v1, app: 'other' }))).toBeNull();
    expect(parseBackup(JSON.stringify({ ...v2, version: 3 }))).toBeNull();
    const { goals: _g, ...noGoals } = v1.tables;
    expect(parseBackup(JSON.stringify({ ...v1, tables: noGoals }))).toBeNull();
    expect(parseBackup(JSON.stringify({ ...v2, data: { ...v2.data, debts: {} } }))).toBeNull();
    expect(parseBackup(JSON.stringify({ ...v2, data: null }))).toBeNull();
  });
});

describe('backup, restore, erase', () => {
  it('a backup is the full export, as version 2', async () => {
    const rpc = vi.fn().mockResolvedValue({ data: v2.data, error: null });
    const b = await exportData({ rpc } as unknown as DftClient, new Date('2026-12-21T05:00:00Z'));
    expect(rpc).toHaveBeenCalledWith('export_my_data');
    expect(b).toEqual({
      app: 'debt-free-tracker',
      version: 2,
      exported_at: '2026-12-21T05:00:00.000Z',
      data: v2.data,
    });
  });

  it('restore sends the sections to the database in one call', async () => {
    const rpc = vi.fn().mockResolvedValue({ data: null, error: null });
    const p = parseBackup(JSON.stringify(v1))!;
    await importData({ rpc } as unknown as DftClient, p);
    expect(rpc).toHaveBeenCalledWith('restore_my_data', { p });
  });

  it('restore passes a refusal on', async () => {
    const err = { code: '23505', hint: 'backup_conflict' };
    const rpc = vi.fn().mockResolvedValue({ data: null, error: err });
    await expect(importData({ rpc } as unknown as DftClient, {})).rejects.toBe(err);
  });

  it('erase removes receipts only of projects no one else has joined, then erases', async () => {
    const order: string[] = [];
    const partners = [
      { project_id: 'solo', user_id: 'me' },
      { project_id: 'solo', user_id: null },
      { project_id: 'shared', user_id: 'me' },
      { project_id: 'shared', user_id: 'ben' },
    ];
    const bills = [{ receipt_path: 'solo/a.jpg' }];
    const inFilter = vi.fn();
    const from = vi.fn((t: string) => {
      const q: Record<string, unknown> = {};
      q.select = () => q;
      q.not = () => q;
      q.in = (_c: string, ids: string[]) => {
        inFilter(ids);
        return q;
      };
      q.then = (res: (v: unknown) => unknown) =>
        Promise.resolve({ data: t === 'bpt_partners' ? partners : bills, error: null }).then(res);
      return q;
    });
    const remove = vi.fn(async (paths: string[]) => {
      order.push(`remove ${paths.join(',')}`);
      return { data: [], error: null };
    });
    const rpc = vi.fn(async (name: string) => {
      order.push(name);
      return { data: null, error: null };
    });
    const client = { from, rpc, storage: { from: () => ({ remove }) } } as unknown as DftClient;
    await eraseMyData(client, 'me');
    expect(inFilter).toHaveBeenCalledWith(['solo']);
    expect(order).toEqual(['remove solo/a.jpg', 'erase_my_data']);
  });
});
