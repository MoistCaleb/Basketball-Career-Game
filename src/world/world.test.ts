import { simDay } from '../league/league';
import { Rng } from '../sim/rng';
import { ovr } from '../sim/generate';
import { genWorld, leagueFor, offseason, payroll, playersOf, recordSeason, LV } from './world';
import { money } from './finance';

test('world stays stable over 10 years', () => {
  const w = genWorld(7);
  const rng = new Rng(99);
  const tracked = playersOf(w, w.teams.hs[0]).sort((a, b) => ovr(b) - ovr(a)).find(p => p.age === 15)!.id;
  for (let y = 0; y < 10; y++) {
    for (const lv of y < 2 ? LV : (['pro'] as const)) {
      const lg = leagueFor(w, lv, 1000 + y);
      let g = 0; while (lg.phase !== 'done' && g++ < 500) simDay(lg);
      recordSeason(w, lg);
    }
    offseason(w, rng);
    const pros = w.teams.pro.flatMap(t => playersOf(w, t)).map(ovr).sort((a, b) => b - a);
    const pay = w.teams.pro.map(t => payroll(w, t) / w.cba.cap);
    const col = w.teams.college.flatMap(t => playersOf(w, t)).map(ovr);
    console.log(`Y${w.year} players ${Object.keys(w.players).length} pro n${pros.length} top ${pros.slice(0, 3)} p50 ${pros[Math.floor(pros.length / 2)]} min ${pros.at(-1)} col avg ${(col.reduce((a, b) => a + b, 0) / col.length).toFixed(1)} cap ${money(w.cba.cap)} pay ${Math.min(...pay).toFixed(2)}-${Math.max(...pay).toFixed(2)} fa ${w.fa.length} rosters ${Math.min(...w.teams.pro.map(t => t.roster.length))}-${Math.max(...w.teams.pro.map(t => t.roster.length))}`);
    const ps = Object.values(w.players);
    console.log('  ret', ps.filter(p => p.ret).length, 'fa', w.fa.length, 'teamless', ps.filter(p => !p.team && !p.ret).length, 'onTeam', ps.filter(p => p.team).length, 'faOvr', w.fa.map(id => ovr(w.players[id])).sort((a, b) => b - a).slice(0, 8).join(','));
    const low = w.teams.pro.reduce((a, t) => (payroll(w, t) < payroll(w, a) ? t : a));
    console.log('  low', playersOf(w, low).map(p => `${ovr(p)}/${p.age}/${p.c ? (p.c.amt / 1e6).toFixed(1) + p.c.kind[0] + p.c.yrs : '-'}`).join(' '));
    expect(w.teams.pro.every(t => t.roster.length >= 13 && t.roster.length <= 15)).toBe(true);
    expect(w.teams.college.every(t => t.roster.length === 13)).toBe(true);
    expect(w.teams.hs.every(t => t.roster.length === 12)).toBe(true);
  }
  const p = w.players[tracked];
  console.log('tracked', p?.name, p?.lv, p?.age, p && ovr(p), p?.h.map(r => `${r[0]}:${r[2]}:${r[16]}`).join(' '));
  console.log(w.log.slice(0, 12).map(x => x.join(' ')).join('\n'));
  console.log('save KB', Math.round(JSON.stringify(w).length / 1024));
}, 120000);
