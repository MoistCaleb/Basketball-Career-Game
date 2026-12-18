import { expect, test } from 'vitest';
import { simDay } from '../league/league';
import { ovr } from '../sim/generate';
import { acceptJob, finishSeason, jobNextSeason, newCareer, retire } from './career';
import { capRoom, coachCandidates, faTerms, hireCoach, jobTeam, moveInRotation, setStyle, signFa } from './job';
import { evalTrade, execTrade } from '../world/trades';
import { playersOf } from '../world/world';

test('coach and GM careers run, with front-office moves', () => {
  const c = newCareer({ first: 'Old', last: 'Pro', num: 1, pos: 'PG', height: 75, arch: 'twoway', alloc: { shoot: 4, ath: 3, def: 3 } }, 0, 5);
  c.history.push({ season: 1, age: 34, level: 'pro', team: 'X', color: '#fff', gp: 80, min: 30, pts: 20, reb: 4, ast: 6, ovr: 90, rec: '50-32', result: '' });
  retire(c);
  expect(c.jobOffers!.length).toBeGreaterThanOrEqual(2);
  const gmIdx = c.jobOffers!.findIndex(o => o.role === 'gm');
  acceptJob(c, gmIdx);
  expect(c.step).toBe('job');
  const t = jobTeam(c);
  // a lopsided ask is refused; giving value gets accepted
  const other = c.world.teams.pro.find(x => x !== t)!;
  const mine = playersOf(c.world, t).sort((a, b) => ovr(b) - ovr(a));
  const theirs = playersOf(c.world, other).sort((a, b) => ovr(b) - ovr(a));
  expect(evalTrade(c.world, t, other, [mine[12].id], [theirs[0].id]).ok).toBe(false);
  const ok = evalTrade(c.world, t, other, [mine[0].id], [theirs[10].id]);
  if (ok.ok) { execTrade(c.world, t, other, [mine[0].id], [theirs[10].id], c.league); expect(t.roster).toContain(theirs[10].id); }
  const fa = c.world.fa.find(id => faTerms(c, id).ok);
  if (fa && t.roster.length < 15) { expect(signFa(c, fa)).toBeNull(); expect(t.roster).toContain(fa); }
  expect(capRoom(c)).toBeTypeOf('number');
  let seasons = 0, roles = new Set<string>();
  for (let g = 0; g < 6; g++) {
    if (c.step === 'retired') { if (!c.jobOffers?.length) break; acceptJob(c, 0); }
    roles.add(c.job!.role);
    if (c.job!.role === 'coach') { setStyle(c, 'pace', 0.8); moveInRotation(c, c.league.teams[c.teamIdx].players[6].id, -1); }
    while (c.league.phase !== 'done') simDay(c.league);
    finishSeason(c);
    seasons++;
    if (c.step === 'jobOff') { if (c.job!.role === 'gm' && g === 1) { coachCandidates(c); hireCoach(c, 0); } jobNextSeason(c); }
  }
  expect(seasons).toBe(6);
  expect(c.world.teams.pro.every(x => x.roster.length >= 13 && x.roster.length <= 15)).toBe(true);
  console.log(c.news.slice(0, 8).join('\n'), [...roles], c.job?.recs ?? c.pastJobs?.map(j => j.recs));
}, 120000);
