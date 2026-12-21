import { describe, expect, it } from 'vitest';
import { en } from './index';
import ml from './ml.json';

// The Home guide must describe the F Home (three blocks), and the plan tiles and progress
// now live on Debts.
describe('help copy follows the screens', () => {
  for (const [lang, d] of [
    ['en', en],
    ['ml', ml],
  ] as const) {
    it(`${lang}: Home guide names Due now and Add an expense, not the old tiles or progress`, () => {
      expect(d.hg_home_s).toContain(d.hm_due);
      expect(d.hg_home_s).toContain(d.sp_add);
      expect(d.hg_home_s).not.toContain(d.pg_h);
    });
    it(`${lang}: Debts guide points to Your progress`, () => {
      expect(d.hg_debts_s).toContain(d.pg_h);
    });
  }
});
