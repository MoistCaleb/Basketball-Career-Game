import { expect, test } from 'vitest';
import { genWorld } from './world';
import { intlTournament, nationOf, NATIONS, summerLeague } from './events';

test('international tournament crowns medalists and summer league runs', () => {
  const w = genWorld(11);
  const counts = NATIONS.map((_, i) => Object.keys(w.players).filter(id => nationOf(id) === i).length);
  expect(Math.min(...counts)).toBeGreaterThan(40);
  const { res } = intlTournament(w, 5, false);
  expect(new Set(res.medals).size).toBe(3);
  expect(res.teams.every(t => t.ids.length === 12)).toBe(true);
  const gold = w.players[res.teams[res.medals[0]].ids[0]];
  expect(gold.aw?.some(a => a[1] === 'IG')).toBe(true);
  expect(w.intl?.length).toBe(1);
  // home nation (deepest pool) should usually win
  let arc = 0;
  for (let s = 0; s < 12; s++) if (intlTournament(genWorld(100 + s), s, false).res.medals[0] === 0) arc++;
  expect(arc).toBeGreaterThanOrEqual(4);
  const r = summerLeague(w, w.teams.pro[0].id, 9);
  expect(r.line.w + r.line.l).toBe(5);
});
