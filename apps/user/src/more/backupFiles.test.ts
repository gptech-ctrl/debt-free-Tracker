import { describe, expect, it } from 'vitest';
import { backupSheets, previewBackup } from './backupFiles';

const project = (partners: unknown[]) => ({ project: { id: 'p' }, partners });
const data = {
  debts: [{ id: 'd1', name: 'Card', balance: 500, closed: false, note: null }],
  goals: [],
  settings: { strategy: 'avalanche' },
  split_groups: [{ group: { name: 'Trip' } }],
  business: [
    project([{ user_id: 'me', role: 'owner' }]),
    project([
      { user_id: 'me', role: 'owner' },
      { user_id: 'other', role: 'partner' },
    ]),
  ],
};

describe('backup files', () => {
  it('makes one sheet per section that has rows', () => {
    const sheets = backupSheets(data);
    expect(sheets.map((s) => s.name)).toEqual(['debts', 'split_groups', 'business']);
    expect(sheets[0]!.rows).toEqual([
      ['id', 'name', 'balance', 'closed', 'note'],
      ['d1', 'Card', 500, 'false', ''],
    ]);
  });

  it('says what a restore puts back and what it leaves', () => {
    expect(previewBackup(data, 'me')).toEqual([
      { section: 'debts', count: 1, restored: true },
      { section: 'business', count: 1, restored: true },
      { section: 'shared_business', count: 1, restored: false },
      { section: 'split_groups', count: 1, restored: false },
    ]);
  });
});
