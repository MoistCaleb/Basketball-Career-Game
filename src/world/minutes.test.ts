import { simDay } from '../league/league';
import { Rng } from '../sim/rng';
import { ovr } from '../sim/generate';
import { genWorld, leagueFor, offseason, recordSeason } from './world';

test('lottery picks get real minutes as rookies', () => {
  const w = genWorld(11);
  const rng = new Rng(5);
  offseason(w, rng); // first draft
  const lg = leagueFor(w, 'pro', 42);
  let g = 0; while (lg.phase !== 'done' && g++ < 500) simDay(lg);
  recordSeason(w, lg);
  const rookies = Object.values(w.players).filter(p => p.dr?.[0] === 1 && p.dr[1]).sort((a, b) => a.dr![1]! - b.dr![1]!);
  const mpg = (id: string) => { const s = lg.stats[id]; return s ? s.min / s.gp : 0; };
  const row = (lo: number, hi: number) => rookies.filter(p => p.dr![1]! >= lo && p.dr![1]! <= hi).map(p => mpg(p.id));
  const avg = (a: number[]) => a.reduce((x, y) => x + y, 0) / a.length;
  console.log(rookies.slice(0, 20).map(p => `#${p.dr![1]} ${ovr(p)} ${mpg(p.id).toFixed(1)}`).join(' | '));
  console.log('avg mpg 1-5', avg(row(1, 5)).toFixed(1), '6-14', avg(row(6, 14)).toFixed(1), '15-30', avg(row(15, 30)).toFixed(1), '31-60', avg(row(31, 60)).toFixed(1));
  expect(avg(row(1, 5))).toBeGreaterThan(22);
  expect(avg(row(6, 14))).toBeGreaterThan(18);
  expect(avg(row(15, 30))).toBeGreaterThan(4.5);
}, 60000);
