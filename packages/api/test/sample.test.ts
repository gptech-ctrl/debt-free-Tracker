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

/** A stand-in client that answers every call with rows that have ids, and records each table or rpc. */
function recordingClient() {
  const tables: string[] = [];
  let n = 0;
  const rows = () => {
    const a = Array.from({ length: 30 }, () => ({ id: `id-${++n}` })) as unknown[] & {
      id?: string;
      user?: { id: string };
    };
    a.id = `id-${++n}`;
    a.user = { id: 'me' };
    return a;
  };
  const chain = (): unknown =>
    new Proxy(function () {}, {
      get: (_t, k) =>
        k === 'then'
          ? (ok: (v: unknown) => void) => ok({ data: rows(), error: null })
          : () => chain(),
      apply: () => chain(),
    });
  const client = new Proxy(
    {},
    {
      get: (_t, k) =>
        k === 'from' || k === 'rpc'
          ? (t: string) => {
              tables.push(t);
              return chain();
            }
          : chain(),
    },
  );
  return { client, tables };
}

describe('loadSample', () => {
  it('fills every sample set, even if no screen code has loaded (imports sample.ts alone)', async () => {
    const { loadSample } = await import('../src/sample');
    const { client, tables } = recordingClient();
    await loadSample(client as never, new Date(2026, 11, 7));
    expect(tables).toEqual(expect.arrayContaining(['debts', 'investments', 'goals']));
    expect(tables).toContain('split_groups');
    expect(tables).toContain('bpt_save_project');
  });
});
