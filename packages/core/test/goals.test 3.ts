import { describe, expect, it } from 'vitest';
import { goalBalance, goalSchedule, requiredMonthly, simulateGoal } from '../src';

const today = new Date(2026, 11, 7);

describe('goals', () => {
  it('savings account adds 3%/4 of principal each quarter (simple interest)', () => {
    const plain = simulateGoal(0, 1000, 12000, false);
    expect(plain.payments).toBe(12);
    const bank = simulateGoal(0, 1000, 12000, true);
    // Quarter interest after months 3, 6, 9: 22.5 + 45 + 67.5 = 135
    expect(bank.payments).toBe(12);
    expect(bank.interest).toBeCloseTo(135);
    expect(simulateGoal(0, 1000, 11900, true).payments).toBe(12);
    expect(simulateGoal(0, 1000, 11130, true).payments).toBe(11);
  });
  it('handles already reached and zero monthly', () => {
    expect(simulateGoal(5000, 100, 5000, false).payments).toBe(0);
    expect(simulateGoal(0, 0, 5000, false).payments).toBe(Infinity);
  });
  it('ready by = start month + (n − 1); saved now counts deposits so far', () => {
    const s = goalSchedule(
      { id: 'g', name: 'Trip', target: 25000, monthly: 3000, startMonth: '2026-10' },
      today,
    );
    expect(s.readyBy).toEqual(new Date(2027, 5, 1));
    expect(s.depositsSoFar).toBe(3);
    expect(s.savedNow).toBe(9000);
  });
  it('balance only adds interest for completed quarters', () => {
    const g = { id: 'g', name: 'x', target: 1e6, monthly: 1000, bank: true };
    expect(goalBalance(g, 3)).toBe(3000);
    expect(goalBalance(g, 4)).toBeCloseTo(4022.5);
  });
  it('not late → no required amount; done → saved is the target', () => {
    const s = goalSchedule(
      { id: 'g', name: 'x', target: 10000, monthly: 5000, needBy: '2030-01' },
      today,
    );
    expect(s.late).toBe(false);
    expect(s.required).toBeNull();
    expect(
      goalSchedule({ id: 'g', name: 'x', target: 10000, monthly: 1, done: true }, today).savedNow,
    ).toBe(10000);
  });
  it('required monthly rounds up to ₹10', () => {
    expect(requiredMonthly(0, 10000, false, 3)).toBe(3340);
    expect(requiredMonthly(0, 10000, false, 0)).toBeNull();
  });
});
