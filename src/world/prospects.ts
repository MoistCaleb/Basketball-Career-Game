import type { League } from '../league/league';
import { standings } from '../league/league';
import { ovr } from '../sim/generate';
import { Rng } from '../sim/rng';
import { teamRating, type World, type WPlayer } from './world';

/** Scouts' view of a prospect: current level plus upside. */
export const recruitScore = (p: WPlayer) => ovr(p) + Math.max(0, p.pot - ovr(p)) * 0.5;
export const draftScore = (p: WPlayer) => ovr(p) + (p.pot - ovr(p)) * 0.45 - (p.age - 19) * 1.2;
const STAR_CUT = [5, 15, 30];
export const starsFor = (rank: number) => (rank <= STAR_CUT[0] ? 5 : rank <= STAR_CUT[1] ? 4 : rank <= STAR_CUT[2] ? 3 : 2);

/** A high school class: everyone who graduates in a given year, ranked nationally. */
export function classRankings(w: World, gradYear: number) {
  const age = 17 - (gradYear - w.year); // seniors are 17 during their last season
  return w.teams.hs.flatMap(t => t.roster.map(id => ({ p: w.players[id], t })))
    .filter(x => x.p && x.p.age === age)
    .map(x => ({ ...x, s: recruitScore(x.p) }))
    .sort((a, b) => b.s - a.s)
    .map((x, i) => ({ ...x, rank: i + 1, stars: starsFor(i + 1) }));
}

/** Who is likely to be in the next draft: upperclassmen, early entrants, and the user if declaring. */
export function bigBoard(w: World, includeMe = false) {
  const col = w.teams.college.flatMap(t => t.roster.map(id => ({ p: w.players[id], t })));
  return col
    .filter(({ p }) => p && (p.id === 'me' ? includeMe : p.cy >= 3 || p.age >= 22 || (p.cy >= 1 && ovr(p) >= 70 && p.pot >= 86)))
    .map(x => ({ ...x, s: draftScore(x.p) }))
    .sort((a, b) => b.s - a.s)
    .slice(0, 60)
    .map((x, i) => ({ ...x, rank: i + 1 }));
}

/** Projected order: worst records first (live standings if a pro season is running), traded picks followed. */
export function draftOrder(w: World, live?: League) {
  const ids = live && live.level === 'pro' && Object.values(live.rec).some(r => r.w + r.l > 0)
    ? standings(live).slice().reverse()
    : (w.last.pro ?? [...w.teams.pro].sort((a, b) => teamRating(w, b) - teamRating(w, a)).map(t => t.id)).slice().reverse();
  const year = w.drafted === w.year ? w.year + 1 : w.year;
  const out: { pick: number; own: string; orig: string }[] = [];
  for (let pick = 1; pick <= 60; pick++) {
    const orig = ids[(pick - 1) % 30];
    const own = w.picks?.find(x => x.y === year && x.r === (pick <= 30 ? 1 : 2) && x.orig === orig)?.own ?? orig;
    out.push({ pick, own, orig });
  }
  return out;
}

export function mockDraft(w: World, live?: League, includeMe = false) {
  const board = bigBoard(w, includeMe), order = draftOrder(w, live);
  return order.slice(0, Math.min(60, board.length)).map((o, i) => ({ ...o, p: board[i].p, from: board[i].t }));
}

/** Combine measurements for the user, and what they do to draft stock. */
export interface Combine { barefoot: number; wingspan: number; reach: number; vertical: number; lane: number; sprint: number; shooting: number; delta: number }
export function runCombine(p: WPlayer, wingAdj: number, seed: number): Combine {
  const rng = new Rng(seed);
  const barefoot = p.height - 1.25, wingspan = Math.round((p.height + wingAdj) * 4) / 4;
  const reach = Math.round((barefoot * 1.325 + (wingspan - p.height) * 0.5) * 2) / 2;
  const vertical = Math.round((24 + (p.r.spd - 50) * 0.28 + rng.normal(0, 2.2)) * 2) / 2;
  const lane = Math.round((11.6 - (p.r.spd - 50) * 0.032 + rng.normal(0, 0.25)) * 100) / 100;
  const sprint = Math.round((3.36 - (p.r.spd - 50) * 0.0065 + rng.normal(0, 0.05)) * 100) / 100;
  const shooting = Math.max(3, Math.min(25, Math.round(5 + (p.r.three - 40) * 0.3 + rng.normal(0, 2))));
  // standouts relative to typical prospects
  const z = (wingspan - p.height - 3) / 2.5 + (vertical - 32) / 4 + (11.3 - lane) / 0.4 + (3.27 - sprint) / 0.08 + (shooting - 14) / 4;
  return { barefoot, wingspan, reach, vertical, lane, sprint, shooting, delta: Math.round(Math.max(-3, Math.min(3, z * 0.45)) * 10) / 10 };
}

/** A private workout: how a team came away feeling, and how much it moves their board. */
export function workout(p: WPlayer, team: string, seed: number): { team: string; grade: 'Impressed' | 'Solid' | 'Rough'; boost: number } {
  const rng = new Rng(seed ^ team.split('').reduce((a, ch) => a * 31 + ch.charCodeAt(0), 7));
  const r = rng.normal(0, 1) + (p.r.iq - 60) / 40;
  return r > 0.6 ? { team, grade: 'Impressed', boost: 3 } : r > -0.6 ? { team, grade: 'Solid', boost: 1 } : { team, grade: 'Rough', boost: -1 };
}
