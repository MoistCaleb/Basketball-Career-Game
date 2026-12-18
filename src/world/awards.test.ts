import { simDay } from '../league/league';
import { Rng } from '../sim/rng';
import { allStar, genWorld, leagueFor, offseason, recordSeason, LV } from './world';
import { careerLeaders, HONOR } from './awards';

test('awards, all-stars, records, injuries and the hall of fame', () => {
  const w = genWorld(41);
  const rng = new Rng(3);
  let injuries = 0, longInj = 0;
  for (let y = 0; y < 8; y++) {
    for (const lv of y === 0 ? LV : (['pro'] as const)) {
      const lg = leagueFor(w, lv, 500 + y);
      let g = 0;
      while (lg.phase !== 'done' && g++ < 500) { simDay(lg); if (lv === 'pro' && lg.phase === 'regular' && lg.day === Math.round(lg.days.length / 2)) allStar(w, lg); }
      if (lv === 'pro') { injuries += lg.inj?.length ?? 0; longInj += lg.inj?.filter(x => x[2] >= 15).length ?? 0; }
      recordSeason(w, lg);
    }
    offseason(w, rng);
  }
  const a = w.awards!.filter(x => x.lv === 'pro').at(-1)!;
  console.log(a.list.map(([k, , n]) => `${HONOR[k]}: ${n}`).slice(0, 8).join(' | '));
  console.log('college', w.awards!.find(x => x.lv === 'college')!.list.slice(0, 2).map(([k, , n]) => `${k} ${n}`).join(' | '));
  console.log('allstar', w.allStar!.length, w.allStar!.at(-1));
  console.log('injuries/season', injuries / 8, 'long', longInj / 8);
  console.log('hof', (w.hof ?? []).map(id => w.players[id].name + ' ' + (w.players[id].aw ?? []).map(x => x[1]).join(',')).join(' | '));
  console.log('records', JSON.stringify(w.records!.pro!.game), JSON.stringify(w.records!.pro!.season.pts));
  console.log('career pts', careerLeaders(w, 'pts', 3).map(x => `${x.p.name} ${x.v}`).join(', '));
  expect(w.awards!.filter(x => x.lv === 'pro').length).toBe(8);
  expect(injuries / 8).toBeGreaterThan(20);
}, 120000);
