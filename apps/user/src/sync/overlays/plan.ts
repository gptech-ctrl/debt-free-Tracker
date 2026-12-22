import type { OpPayloads, PlanSettings } from '@dft/api';
import { registerOverlay } from '../overlay';
import type { Op } from '../store';

/** A waiting strategy or extra-amount change shown on the plan settings. Safe to apply again. */
export function applyPlanOp(s: PlanSettings, op: Op): PlanSettings {
  return op.kind === 'plan.save' ? (op.payload as OpPayloads['plan.save']).settings : s;
}

registerOverlay('plan', applyPlanOp);
