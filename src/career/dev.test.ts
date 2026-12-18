import { ovr } from '../sim/generate';
import { Rng } from '../sim/rng';
import { buildPlayer } from './career';
import { dailyGrowth, initDev, newSeasonDev, offseason, type Curve } from './dev';

test('development curves look like real careers', () => {
  for (const curve of ['early', 'steady', 'late'] as Curve[]) {
    const rows: string[] = [];
    let inj = 0;
    for (const seed of [1, 2, 3]) {
      const { player: p } = buildPlayer({ first: 'A', last: 'B', num: 1, pos: 'SF', height: 79, arch: 'twoway', alloc: { shoot: 3, def: 3, ath: 4 } }, seed);
      let potential = 80;
      const d = initDev(p, potential, new Rng(seed));
      d.curve = curve; d.peak = curve === 'early' ? 25 : curve === 'late' ? 29 : 27;
      const rng = new Rng(seed * 9);
      const traj: number[] = [];
      for (let age = 14; age <= 37; age++) {
        p.age = age; newSeasonDev(d);
        const games = age <= 17 ? 22 : age <= 21 ? 30 : 82;
        const st = { gp: 0, min: 0, pts: 0, reb: 0, ast: 0, stl: 0, blk: 0, tpm: 0 };
        for (let g = 0; g < games; g++) {
          if (!d.injury) { st.gp++; st.min += 30; st.pts += 14; st.reb += 5; st.ast += 3; }
          const n = dailyGrowth(p, d, { ...st }, games, true, rng);
          if (n.some(x => x.startsWith('Injured'))) inj++;
        }
        potential = offseason(p, d, potential, rng).potential;
        traj.push(ovr(p));
      }
      rows.push(traj.map((o, i) => (i % 2 === 0 ? `${14 + i}:${o}` : '')).filter(Boolean).join(' '));
    }
    console.log(curve, '\n' + rows.join('\n'), '\ninjuries over 3 careers', inj);
  }
});
