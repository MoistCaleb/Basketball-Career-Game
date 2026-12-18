import { simulateGame, CONFIGS } from './engine';
import { genTeam } from './generate';
import { Rng } from './rng';
test('possessions respect the shot clock', () => {
  const r = new Rng(9);
  let viol = 0, over = 0;
  for (let s = 1; s <= 50; s++) {
    const g = simulateGame(genTeam(r, 'pro', 0, 0), genTeam(r, 'pro', 0, 1), s, CONFIGS.pro);
    let t0 = 0, full = 24;
    for (const e of g.events) {
      if (e.text.includes('shot clock')) viol++;
      if (e.type === 'shot' && e.t - t0 > full + 0.01) over++;
      if (['periodStart', 'steal', 'turnover'].includes(e.type) || (e.type === 'shot' && e.made) || (e.type === 'ft' && e.made)) { t0 = e.t; full = 24; }
      if (e.type === 'rebound') { t0 = e.t; full = e.off ? 14 : 24; }
    }
  }
  console.log('violations/game', viol / 50, 'late shots', over);
  expect(over).toBe(0);
});
