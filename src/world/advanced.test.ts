import { expect, test } from 'vitest';
import { adv } from './advanced';

test('advanced stats', () => {
  const a = adv({ gp: 10, min: 340, pts: 250, reb: 60, ast: 50, stl: 10, blk: 5, fgm: 90, fga: 190, tpm: 30, tpa: 80, ftm: 40, fta: 50 });
  expect(a.ts).toBeCloseTo(250 / (2 * (190 + 22)), 5);
  expect(a.efg).toBeCloseTo(105 / 190, 5);
  expect(a.impact).toBeGreaterThan(0);
  const bad = adv({ gp: 10, min: 340, pts: 60, reb: 20, ast: 10, stl: 2, blk: 1, fgm: 25, fga: 80, tpm: 5, tpa: 30, ftm: 5, fta: 10 });
  expect(bad.impact).toBeLessThan(0);
});
