import { simDay } from '../league/league';
import { genWorld, leagueFor } from './world';

test('deep bench players still get into games', () => {
  const w = genWorld(21);
  const lg = leagueFor(w, 'pro', 9);
  let g = 0; while (lg.phase !== 'done' && g++ < 500) simDay(lg);
  const byRank: number[][] = Array.from({ length: 15 }, () => []);
  for (const t of lg.teams) t.players.forEach((p, i) => byRank[i]?.push(lg.stats[p.id]?.gp ?? 0));
  const avg = (a: number[]) => a.reduce((x, y) => x + y, 0) / Math.max(1, a.length);
  console.log(byRank.map((a, i) => `${i + 1}:${avg(a).toFixed(0)}`).join(' '));
  const zero = lg.teams.flatMap(t => t.players).filter(p => !(lg.stats[p.id]?.gp)).length;
  console.log('zero-gp players', zero, 'ppg', (Object.values(lg.rec).reduce((a, r) => a + r.pf, 0) / Object.values(lg.rec).reduce((a, r) => a + r.w + r.l, 0)).toFixed(1));
  expect(zero).toBeLessThan(5);
  expect(avg(byRank[13])).toBeGreaterThan(15);
}, 60000);
