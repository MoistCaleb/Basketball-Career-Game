import { expect, test } from 'vitest';
import { CONFIGS, simulateGame } from './engine';
import { genTeam } from './generate';
import { Rng } from './rng';

test('a mid-game plan change leaves everything before it untouched, and plans matter', () => {
  const r = new Rng(3);
  const h = genTeam(r, 'pro', 0, 0), a = genTeam(r, 'pro', 0, 1);
  const base = simulateGame(h, a, 77, CONFIGS.pro);
  const T = 1500;
  const alt = simulateGame({ ...h, tactics: [{ from: T, def: 'press', pace: 1, three: 1, star: h.players[0].id }] }, a, 77, CONFIGS.pro);
  const before = (g: typeof base) => g.events.filter(e => e.t + (e.period - 1) * 720 < T - 30).map(e => e.text).join('|');
  expect(before(alt)).toBe(before(base));
  expect(alt.events.map(e => e.text).join('|')).not.toBe(base.events.map(e => e.text).join('|'));
  // over many games: a zone defense gives up more threes
  let z3 = 0, m3 = 0;
  for (let s = 0; s < 30; s++) {
    const m = simulateGame(h, a, s, CONFIGS.pro), z = simulateGame(h, { ...a, tactics: [{ from: 0, def: 'zone', pace: 0, three: 0 }] }, s, CONFIGS.pro);
    m3 += h.players.reduce((x, p) => x + (m.box[p.id]?.tpa ?? 0), 0);
    z3 += h.players.reduce((x, p) => x + (z.box[p.id]?.tpa ?? 0), 0);
  }
  expect(z3).toBeGreaterThan(m3);
});
