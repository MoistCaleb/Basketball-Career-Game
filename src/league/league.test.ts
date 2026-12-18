import { newLeague, simDay, standings, team } from './league';
import type { Level } from '../sim/types';

for (const level of ['hs', 'college', 'pro'] as Level[]) {
  test(`${level} season runs to a champion`, () => {
    const lg = newLeague(level, 123);
    const games: Record<string, number> = {};
    for (const d of lg.days) for (const g of d) { games[g.home] = (games[g.home] ?? 0) + 1; games[g.away] = (games[g.away] ?? 0) + 1; }
    const counts = new Set(Object.values(games));
    let guard = 0;
    while (lg.phase !== 'done' && guard++ < 500) simDay(lg);
    expect(lg.phase).toBe('done');
    expect(lg.champ).toBeTruthy();
    const top = standings(lg)[0];
    console.log(level, 'games/team', [...counts], 'days', lg.days.length, 'best', team(lg, top).name, lg.rec[top].w + '-' + lg.rec[top].l, 'champ', team(lg, lg.champ!).name, 'brackets', lg.brackets.length);
    expect(counts.size).toBe(1);
    if (level === 'college') expect(lg.brackets.at(-1)!.rounds.length).toBe(6);
    if (level === 'pro') expect(lg.brackets[0].rounds.every(r => r.every(s => Math.max(s.wa, s.wb) === 4))).toBe(true);
  }, 60000);
}
