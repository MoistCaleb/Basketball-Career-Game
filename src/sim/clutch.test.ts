import { expect, test } from 'vitest';
import { CONFIGS, simulateGame } from './engine';
import { genTeam } from './generate';
import { Rng } from './rng';

test('a called play goes to the chosen player and replays seamlessly', () => {
  const rng = new Rng(3);
  const h = genTeam(rng, 'pro', 0, 1), a = genTeam(rng, 'pro', 0, 2);
  const base = simulateGame(h, a, 77, CONFIGS.pro);
  const from = 2700;
  const me = h.players[0].id;
  const g = simulateGame({ ...h, tactics: [{ from, def: 'man', pace: 0, three: 0, play: { id: me, kind: 'three', q: 1 } }] }, a, 77, CONFIGS.pro);
  const before = base.events.filter(e => e.t < from);
  expect(g.events.slice(0, before.length).map(e => e.text)).toEqual(before.map(e => e.text));
  const shot = g.events.find(e => e.t >= from && e.type === 'shot' && e.team === 0);
  expect(shot?.p).toBe(me);
  expect(shot?.shot).toBe('three');
});
