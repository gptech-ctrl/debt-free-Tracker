import { describe, expect, it } from 'vitest';
import { en } from './index';
import ml from './ml.json';

// The Home guide must describe Home's four blocks in order, and the plan tiles and progress
// now live on Debts.
describe('help copy follows the screens', () => {
  for (const [lang, d] of [
    ['en', en],
    ['ml', ml],
  ] as const) {
    it(`${lang}: Home guide follows Home's order, not the old tiles or progress`, () => {
      const at = [d.sp_add, d.hm_spent_h, d.hm_due].map((x) => d.hg_home_s.indexOf(x));
      expect(at).toEqual([...at].sort((a, b) => a - b));
      expect(at).not.toContain(-1);
      expect(d.hg_home_s.split('\n')).toHaveLength(4);
      expect(d.hg_home_s).not.toContain(d.pg_h);
    });
    it(`${lang}: Debts guide points to Your progress`, () => {
      expect(d.hg_debts_s).toContain(d.pg_h);
    });
  }
});
