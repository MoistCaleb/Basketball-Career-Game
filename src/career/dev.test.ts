import { ovr } from '../sim/generate';
import { Rng } from '../sim/rng';
import type { Level } from '../sim/types';
import { buildPlayer } from './career';
import { ceilFloor, dailyGrowth, initDev, newSeasonDev, offseason, type Intensity } from './dev';

const plans: [string, Intensity, number, number][] = [ // name, intensity, mpg, points per game
  ['lazy bench', 'light', 12, 4], ['average starter', 'normal', 28, 14], ['max effort star', 'hard', 34, 24],
];
test('work, minutes and production decide the peak (75-100)', () => {
  const peaks: Record<string, number[]> = {};
  for (const [name, intensity, mpg, ppg] of plans) {
    const rows: string[] = [];
    for (const seed of [1, 2, 3]) {
      const { player: p, potential: talent } = buildPlayer({ first: 'A', last: 'B', num: 1, pos: 'SF', height: 79, arch: 'twoway', alloc: { shoot: 3, def: 3, ath: 4 } }, seed);
      const d = initDev(p, talent, new Rng(seed)); d.curve = 'steady'; d.peak = 27; d.ethic = 1;
      d.intensity = intensity;
      const rng = new Rng(seed * 9); const traj: number[] = [];
      for (let age = 14; age <= 36; age++) {
        const level: Level = age <= 17 ? 'hs' : age <= 21 ? 'college' : 'pro';
        if (age === 22) ceilFloor(p, d, 82);
        p.age = age; newSeasonDev(d);
        const games = level === 'hs' ? 22 : level === 'college' ? 30 : 82;
        const st = { gp: 0, min: 0, pts: 0, reb: 0, ast: 0, stl: 0, blk: 0, tpm: 0 };
        for (let g = 0; g < games; g++) {
          if (!d.injury) { st.gp++; st.min += mpg; st.pts += ppg; st.reb += ppg / 3; st.ast += ppg / 5; st.stl += 1; }
          dailyGrowth(p, d, { ...st }, games, true, rng, 3, level);
        }
        offseason(p, d, 0, rng);
        traj.push(ovr(p));
      }
      peaks[name] = [...(peaks[name] ?? []), Math.max(...traj)];
      rows.push(traj.map((o, i) => (i % 2 === 0 ? `${14 + i}:${o}` : '')).filter(Boolean).join(' '));
    }
    console.log(name, '\n' + rows.join('\n'));
  }
  console.log('peaks', JSON.stringify(peaks));
  expect(Math.min(...peaks['lazy bench'])).toBeGreaterThanOrEqual(74);
  expect(Math.max(...peaks['max effort star'])).toBeGreaterThanOrEqual(95);
});
