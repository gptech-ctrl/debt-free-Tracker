import { describe, expect, it } from 'vitest';
import type { PlanSettings } from '@dft/api';
import type { Op } from '../store';
import { applyPlanOp } from './plan';

const op = (kind: string, payload: unknown): Op => ({
  id: 'op1',
  uid: 'a',
  seq: 1,
  kind,
  payload,
  base: null,
  rows: [],
  creates: [],
  needs: [],
  label: { area: 'debt', title: '' },
  createdAt: '2026-12-20T10:00:00Z',
  status: 'pending',
  tries: 0,
});
const server: PlanSettings = { strategy: 'avalanche', extra: 0 };

describe('plan overlay', () => {
  it('plan.save shows the new strategy and extra, once', () => {
    const s = { strategy: 'snowball' as const, extra: 5000 };
    const o = op('plan.save', { userId: 'a', settings: s });
    const once = applyPlanOp(server, o);
    expect(once).toEqual(s);
    expect(applyPlanOp(once, o)).toEqual(s);
  });

  it('debt changes leave the plan settings alone', () => {
    expect(applyPlanOp(server, op('debt.delete', { id: 'd1' }))).toBe(server);
  });
});
