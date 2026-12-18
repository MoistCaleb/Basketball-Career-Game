import { simulateGame, CONFIGS } from './engine';
import { genTeam } from './generate';
import { Rng } from './rng';
import type { Level } from './types';

function batch(level: Level, n: number, sA = 0, sB = 0) {
  const rng = new Rng(42);
  const a = genTeam(rng, level, sA, 0), b = genTeam(rng, level, sB, 1);
  let pts = 0, fgm = 0, fga = 0, tpm = 0, tpa = 0, ftm = 0, fta = 0, tov = 0, winsA = 0, maxMin = 0, starterMin = 0, ot = 0;
  for (let i = 0; i < n; i++) {
    const g = simulateGame(a, b, i + 1, CONFIGS[level]);
    pts += g.score[0] + g.score[1];
    if (g.score[0] > g.score[1]) winsA++;
    if (g.events.at(-1)!.period > CONFIGS[level].periods) ot++;
    for (const s of Object.values(g.box)) {
      fgm += s.fgm; fga += s.fga; tpm += s.tpm; tpa += s.tpa; ftm += s.ftm; fta += s.fta; tov += s.tov;
      maxMin = Math.max(maxMin, s.min);
    }
    starterMin += [...a.players.slice(0, 5), ...b.players.slice(0, 5)].reduce((x, p) => x + (g.box[p.id]?.min ?? 0), 0) / 10;
  }
  return { ppg: pts / n / 2, fg: fgm / fga, tp: tpm / tpa, ft: ftm / fta, tov: tov / n / 2, winA: winsA / n, starterMin: starterMin / n, maxMin, ot: ot / n };
}

test('pro stats look like basketball', () => {
  const s = batch('pro', 300);
  console.log('pro', s);
  expect(s.ppg).toBeGreaterThan(100); expect(s.ppg).toBeLessThan(125);
  expect(s.fg).toBeGreaterThan(0.43); expect(s.fg).toBeLessThan(0.52);
  expect(s.tp).toBeGreaterThan(0.32); expect(s.tp).toBeLessThan(0.40);
  expect(s.starterMin).toBeGreaterThan(28); expect(s.starterMin).toBeLessThan(38);
});

test('hs and college score less', () => {
  const hs = batch('hs', 200), co = batch('college', 200);
  console.log('hs', hs, 'college', co);
  expect(hs.ppg).toBeLessThan(co.ppg);
  expect(co.ppg).toBeLessThan(100);
});

test('stronger team wins more', () => {
  const s = batch('pro', 200, 6, -6);
  console.log('mismatch', s.winA);
  expect(s.winA).toBeGreaterThan(0.75);
});

test('deterministic by seed', () => {
  const rng = () => new Rng(7);
  const r1 = rng(), r2 = rng();
  const g1 = simulateGame(genTeam(r1, 'pro', 0, 0), genTeam(r1, 'pro', 0, 1), 99, CONFIGS.pro);
  const g2 = simulateGame(genTeam(r2, 'pro', 0, 0), genTeam(r2, 'pro', 0, 1), 99, CONFIGS.pro);
  expect(g1.score).toEqual(g2.score);
  expect(g1.events.length).toEqual(g2.events.length);
});
