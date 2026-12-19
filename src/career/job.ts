import { allStarDay, seasonResult, type Game } from '../league/league';
import { ovr } from '../sim/generate';
import { Rng } from '../sim/rng';
import * as F from '../world/finance';
import { allStar, genCoach, leagueFor, payroll, playersOf, recordSeason, teamRating, depth, type Coach, type World, type WTeam } from '../world/world';
import { tradeWindow } from '../world/trades';
import type { Career } from './career';
import { applyTeam, gradeGoals, officeDay } from './office';

/** After the playing days: run a team from the bench (coach) or the front office (GM). */
export type Role = 'coach' | 'gm';
export interface Job {
  role: Role; team: string; since: number; yrs: number; salary: number;
  /** 0-100: below 25 and you're out */ sec: number; exp: number;
  recs: [number, number, number, string][];
  keep: string[]; board: string[]; order?: string[]; mle?: number; cands?: Coach[];
}
export interface JobOffer { role: Role; team: string; name: string; color: string; yrs: number; salary: number; exp: number }
export const ROLE = { coach: 'Head coach', gm: 'General manager' } as const;

/** Expected wins from where the roster ranks in the league. */
export function expectedWins(w: World, t: WTeam) {
  const rank = [...w.teams.pro].sort((a, b) => teamRating(w, b) - teamRating(w, a)).indexOf(t) + 1;
  return Math.round(41 + (15.5 - rank) * 1.75);
}

/** Job offers depend on the player's name value and how much basketball sense they showed. */
export function jobOffers(c: Career, seed: number): JobOffer[] {
  const w = c.world, rng = new Rng(seed);
  const fame = c.life?.fame ?? 10, peak = c.history.reduce((a, h) => Math.max(a, h.ovr), 0);
  const rep = fame * 0.6 + (peak - 70) * 1.2 + (c.player.r.iq - 70) * 0.5 - (c.job && c.job.sec < 25 ? 20 : 0);
  const byRating = [...w.teams.pro].sort((a, b) => teamRating(w, a) - teamRating(w, b));
  const reach = Math.max(6, Math.min(29, Math.round(8 + rep / 2.5)));
  const n = rep >= 30 ? 4 : rep >= 10 ? 3 : 2;
  const seen = new Set<string>();
  const out: JobOffer[] = [];
  for (let i = 0; i < 20 && out.length < n; i++) {
    const t = byRating[rng.int(0, reach)];
    if (seen.has(t.id) || t.id === c.job?.team) continue;
    seen.add(t.id);
    const role: Role = out.length % 2 === 0 ? 'coach' : 'gm';
    const salary = (role === 'coach' ? 3.5e6 : 2.5e6) * (1 + Math.max(0, rep) / 40) * rng.range(0.9, 1.15);
    out.push({ role, team: t.id, name: t.name, color: t.color, yrs: rng.int(3, 5), salary, exp: expectedWins(w, t) });
  }
  return out;
}

export const jobTeam = (c: Career) => c.world.teams.pro.find(t => t.id === c.job!.team)!;

/** Start a job: the coach takes over the bench, the GM gets the keys to the roster. */
export function takeJob(c: Career, o: JobOffer) {
  const w = c.world, t = w.teams.pro.find(x => x.id === o.team)!;
  c.job = { role: o.role, team: o.team, since: w.year + 1, yrs: o.yrs, salary: o.salary, sec: 60, exp: o.exp, recs: [], keep: [], board: [] };
  c.job.keep = playersOf(w, t).filter(p => p.c && p.c.yrs <= 1 && ovr(p) >= 78).map(p => p.id);
  if (o.role === 'coach') t.coach = { name: c.player.name, age: c.player.age, pace: 0, three: 0, youth: 0, since: w.year + 1, w: 0, l: 0, titles: 0 };
  c.news.unshift(`${c.player.name} is the new ${ROLE[o.role].toLowerCase()} of the ${t.name}: ${o.yrs} years, ${F.money(o.salary)}/yr.`);
  c.jobOffers = undefined;
}

/** A new season on the job (the world has already moved to the new year). */
export function startJobSeason(c: Career, seed: number) {
  const j = c.job!, w = c.world, t = jobTeam(c);
  c.season++; c.level = 'pro';
  c.teamIdx = w.teams.pro.indexOf(t);
  c.league = leagueFor(w, 'pro', seed);
  c.league.track = undefined;
  c.step = 'job';
  j.exp = expectedWins(w, t);
  applyOrder(c);
  applyTeam(c);
}
/** The coach's rotation: their order, with anyone new slotted by the default depth chart. */
export function applyOrder(c: Career) {
  const j = c.job!;
  if (j.role !== 'coach' || !j.order) return;
  const lt = c.league.teams[c.teamIdx];
  const rank = (id: string) => { const i = j.order!.indexOf(id); return i < 0 ? 100 + lt.players.findIndex(p => p.id === id) : i; };
  lt.players = [...lt.players].sort((a, b) => rank(a.id) - rank(b.id));
}
export function moveInRotation(c: Career, id: string, dir: -1 | 1) {
  const lt = c.league.teams[c.teamIdx], i = lt.players.findIndex(p => p.id === id), k = i + dir;
  if (i < 0 || k < 0 || k >= lt.players.length) return;
  [lt.players[i], lt.players[k]] = [lt.players[k], lt.players[i]];
  c.job!.order = lt.players.map(p => p.id);
}
export function setStyle(c: Career, k: 'pace' | 'three' | 'youth', v: number) {
  const t = jobTeam(c);
  if (!t.coach) return;
  t.coach[k] = v;
  const lt = c.league.teams[c.teamIdx];
  lt.style = { pace: t.coach.pace, three: t.coach.three };
}

/** Each sim day on the job: the All-Star break and the trade deadline (AI teams only trade with you if you call). */
export function jobAfterDay(c: Career, played: Game[]) {
  const lg = c.league, j = c.job!;
  officeDay(c, played);
  if (lg.phase !== 'regular') return;
  if (lg.day === allStarDay(lg) && c.allStar !== c.season) { c.allStar = c.season; c.news.unshift(...allStar(c.world, lg)); }
  if (lg.day === Math.round(lg.days.length * 0.6) && c.deadline !== c.season) {
    c.deadline = c.season;
    const ts = tradeWindow(c.world, new Rng((c.seed + c.season * 61) >>> 0), { lg, deadline: true, max: 5, skip: j.role === 'gm' ? j.team : undefined });
    c.news.unshift(`Trade deadline: ${ts.length} deal${ts.length === 1 ? '' : 's'} around the league.`);
    applyOrder(c);
    applyTeam(c);
  }
}

/** Season over: the owner grades the year. */
export function finishJobSeason(c: Career) {
  const lg = c.league, j = c.job!, t = jobTeam(c), r = lg.rec[t.id];
  recordSeason(c.world, lg);
  const res = seasonResult(lg, t.id);
  j.recs.push([c.world.year, r.w, r.l, res]);
  const champ = lg.champ === t.id;
  const playoff = res === 'Missed postseason' ? 0 : /^Lost in finals/i.test(res) ? 12 : /conf/i.test(res) ? 8 : /semi/i.test(res) ? 5 : 3;
  j.sec = Math.max(0, Math.min(100, j.sec + (r.w - j.exp) * 1.3 + playoff + (champ ? 25 : 0) - 2 + gradeGoals(c)));
  j.yrs--;
  const tenure = j.recs.length;
  const verdict = champ ? `Champions! The ${t.name} win it all.` : r.w >= j.exp + 5 ? 'Beat expectations. The owner is thrilled.' : r.w >= j.exp - 4 ? 'Met expectations.' : 'Fell short of expectations.';
  c.news.unshift(`${r.w}-${r.l} (expected ${j.exp}): ${verdict}`);
  if (j.sec < 10 || (j.sec < 25 && tenure >= 2)) return endJob(c, `Fired by the ${t.name} after ${tenure} season${tenure > 1 ? 's' : ''}.`);
  if (j.yrs <= 0) {
    if (j.sec >= 50) { j.yrs = 3; j.salary *= 1.15; c.news.unshift(`Contract extended: 3 more years at ${F.money(j.salary)}/yr.`); }
    else return endJob(c, `The ${t.name} let your contract run out.`);
  }
  c.step = 'jobOff';
  j.keep = playersOf(c.world, t).filter(p => p.c && p.c.yrs <= 1 && ovr(p) >= 78).map(p => p.id);
  j.board = [];
  j.cands = undefined;
}
function endJob(c: Career, msg: string) {
  const t = jobTeam(c);
  if (c.job!.role === 'coach') t.coach = genCoach(new Rng(c.seed + c.season), c.world.year + 1);
  c.news.unshift(msg);
  c.jobOffers = jobOffers(c, (c.seed + c.season * 17) >>> 0);
  c.pastJobs = [...(c.pastJobs ?? []), { ...c.job!, cands: undefined }];
  c.job = undefined;
  c.step = 'retired';
}
export const quitJob = (c: Career) => endJob(c, 'You step down.');

/* ---------- GM tools ---------- */
export const capRoom = (c: Career) => c.world.cba.cap - payroll(c.world, jobTeam(c));
/** What a free agent will sign for with you, or why not. */
export function faTerms(c: Career, id: string) {
  const w = c.world, p = w.players[id], t = jobTeam(c), cba = w.cba, j = c.job!;
  const ask = F.marketValue(cba, ovr(p), p.age, p.yos);
  if (t.roster.length >= 15) return { ok: false, why: 'Roster full (15).', amt: ask, kind: 'std' as F.Contract['kind'] };
  const room = capRoom(c);
  if (room >= ask) return { ok: true, why: 'Cap space', amt: ask, kind: F.kindFor(cba, ask, p.yos) };
  if (j.mle !== w.year && payroll(w, t) < F.taxLine(cba) && ask <= F.mle(cba) * 1.15) return { ok: true, why: 'Mid-level exception', amt: Math.min(ask, F.mle(cba)), kind: 'mle' as const };
  if (ask <= F.minSalary(cba, p.yos) * 1.6) return { ok: true, why: 'Minimum', amt: F.minSalary(cba, p.yos), kind: 'min' as const };
  return { ok: false, why: `Asks ${F.money(ask)}: no room.`, amt: ask, kind: 'std' as const };
}
export function signFa(c: Career, id: string) {
  const w = c.world, p = w.players[id], t = jobTeam(c), f = faTerms(c, id);
  if (!f.ok) return f.why;
  if (f.kind === 'mle') c.job!.mle = w.year;
  w.fa = w.fa.filter(x => x !== id);
  p.team = t.id; p.lv = 'pro'; t.roster.push(id);
  p.c = { amt: f.amt, yrs: f.kind === 'min' ? 1 : F.contractYears(p.age, ovr(p), new Rng(c.seed + p.age)), kind: f.kind };
  w.log.unshift([w.year, `${t.name} sign ${p.name}: ${p.c.yrs} yr${p.c.yrs > 1 ? 's' : ''}, ${F.money(f.amt)}/yr.`]);
  syncTeam(c);
  return null;
}
export function waive(c: Career, id: string) {
  const w = c.world, p = w.players[id], t = jobTeam(c);
  if (t.roster.length <= 13) return 'You need at least 13 players.';
  t.roster = t.roster.filter(x => x !== id); p.team = null; delete p.c; w.fa.push(id);
  w.log.unshift([w.year, `${t.name} waive ${p.name}.`]);
  syncTeam(c);
  return null;
}
/** Keep the live league roster in step with front-office moves. */
export function syncTeam(c: Career) {
  if (c.step !== 'job') return;
  const lt = c.league.teams[c.teamIdx];
  lt.players = depth(c.world, jobTeam(c));
  applyOrder(c);
  applyTeam(c);
}
export function coachCandidates(c: Career) {
  const j = c.job!;
  if (!j.cands) { const rng = new Rng(c.seed + c.season * 7); j.cands = [0, 1, 2].map(() => genCoach(rng, c.world.year + 1)); }
  return j.cands;
}
export function hireCoach(c: Career, i: number) {
  const t = jobTeam(c), co = coachCandidates(c)[i];
  const old = t.coach;
  t.coach = { ...co, since: c.world.year + 1 };
  c.job!.cands = undefined;
  c.news.unshift(`You fire ${old?.name ?? 'the coach'} and hire ${co.name}.`);
}
