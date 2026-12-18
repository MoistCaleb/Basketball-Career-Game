import { simulateGame, CONFIGS } from './engine';
import { genTeam } from './generate';
import { Rng } from './rng';
import { buildReplay } from './playback';

test('replay builds fast and stays finite', () => {
  const r = new Rng(3);
  const g = simulateGame(genTeam(r, 'pro', 0, 0), genTeam(r, 'pro', 0, 1), 5, CONFIGS.pro);
  const t = performance.now();
  const rp = buildReplay(g);
  const ms = performance.now() - t;
  console.log('replay ms', Math.round(ms), 'dur', Math.round(rp.dur));
  expect([...rp.pos].every(Number.isFinite)).toBe(true);
  expect([...rp.ball].every(Number.isFinite)).toBe(true);
  expect(ms).toBeLessThan(1500);
});
