import { simDay } from '../league/league';
import { Rng } from '../sim/rng';
import { genWorld, leagueFor, offseason, recordSeason } from './world';
import { tradeWindow } from './trades';

test('teams trade in the summer and at the deadline', () => {
  const w = genWorld(31);
  const rng = new Rng(8);
  let summer = 0, deadline = 0;
  for (let y = 0; y < 3; y++) {
    const lg = leagueFor(w, 'pro', 100 + y);
    let g = 0;
    while (lg.phase !== 'done' && g++ < 500) {
      simDay(lg);
      if (lg.phase === 'regular' && lg.day === Math.round(lg.days.length * 0.6)) {
        deadline += tradeWindow(w, rng, { lg, deadline: true, max: 5 }).length;
        for (const t of lg.teams) expect(t.players.every(p => w.players[p.id].team === t.id)).toBe(true);
      }
    }
    recordSeason(w, lg);
    const before = w.trades?.length ?? 0;
    offseason(w, rng);
    summer += (w.trades?.length ?? 0) - before;
    const bad = w.teams.pro.filter(t => t.roster.length < 13 || t.roster.length > 15).map(t => `${t.id}:${t.roster.length}`);
    expect(bad).toEqual([]);
  }
  console.log('summer', summer, 'deadline', deadline);
  const withPicks = w.log.filter(([, s]) => s.startsWith('Trade') && / Y\d+ (1st|2nd)/.test(s));
  console.log('trades with picks', withPicks.length, '\n' + withPicks.slice(0, 6).map(x => x[1]).join('\n'));
  console.log(w.log.filter(([, s]) => s.includes('(via')).slice(0, 4).map(x => x[1]).join('\n'));
  expect(withPicks.length).toBeGreaterThan(2);
  console.log(w.log.filter(([, s]) => s.startsWith('Trade')).slice(0, 4).map(x => x[1]).join('\n'));
  expect(summer).toBeGreaterThan(3);
  expect(deadline).toBeGreaterThan(1);
}, 90000);
