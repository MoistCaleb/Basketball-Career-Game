import { simulateGame, CONFIGS } from '../sim/engine';
import { ovr } from '../sim/generate';
import { Rng } from '../sim/rng';
import type { StatLine, Team } from '../sim/types';
import { depth, playersOf, type World, type WPlayer, type WTeam } from './world';

/** Fictional national teams. Index 0 is the user's home nation (the deepest talent pool). */
export const NATIONS = [
  { name: 'Arcadia', abbr: 'ARC', color: '#3b6fd8' }, { name: 'Norvia', abbr: 'NOR', color: '#c8463c' },
  { name: 'Castelia', abbr: 'CAS', color: '#e0a83a' }, { name: 'Kestria', abbr: 'KES', color: '#2f9e6a' },
  { name: 'Solvane', abbr: 'SOL', color: '#8a55c8' }, { name: 'Marovia', abbr: 'MAR', color: '#d06a2b' },
  { name: 'Tervan', abbr: 'TER', color: '#3aa3b8' }, { name: 'Ostrel', abbr: 'OST', color: '#9a9a9a' },
];
const hash = (s: string) => { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return h >>> 0; };
/** Stable nationality from the player id: about half the world is from Arcadia. */
export const nationOf = (id: string) => id === 'me' ? 0 : hash(id) % 100 < 52 ? 0 : 1 + (hash(id + 'n') % 7);

export const INTL_EVERY = 2;
export interface Intl { y: number; medals: [number, number, number]; mvp: [string, string]; teams: { n: number; ids: string[] }[]; final: [number, number, number, number] }
export interface MyLine { gp: number; pts: number; reb: number; ast: number; min: number; w: number; l: number }
export interface SummerReport { s?: number; sub: string; y: number; kind: 'sl' | 'intl'; line: MyLine; note: string; medal?: number }

const cfgIntl = { ...CONFIGS.pro, periodSec: 600 };
const add = (m: Record<string, StatLine & { gp: number }>, box: Record<string, StatLine>) => {
  for (const [id, s] of Object.entries(box)) {
    const t = (m[id] ??= { gp: 0, min: 0, pts: 0, fgm: 0, fga: 0, tpm: 0, tpa: 0, ftm: 0, fta: 0, oreb: 0, dreb: 0, ast: 0, stl: 0, blk: 0, tov: 0, pf: 0 });
    if (s.min > 0) t.gp++;
    for (const k of ['min', 'pts', 'oreb', 'dreb', 'ast', 'stl', 'blk'] as const) t[k] += s[k];
  }
};
const lineOf = (m: Record<string, StatLine & { gp: number }>, id: string, w: number, l: number): MyLine => {
  const s = m[id], g = s?.gp || 1;
  return { gp: s?.gp ?? 0, pts: (s?.pts ?? 0) / g, reb: ((s?.oreb ?? 0) + (s?.dreb ?? 0)) / g, ast: (s?.ast ?? 0) / g, min: (s?.min ?? 0) / g, w, l };
};
/** A temporary team built from any list of players, ordered by the usual depth rules. */
function squad(w: World, id: string, name: string, abbr: string, color: string, ids: string[]): Team {
  const tmp: WTeam = { id, name, abbr, color, lv: 'college', roster: ids, spend: 0 };
  return { id, name, abbr, color, players: depth(w, tmp) };
}

/** National team rosters: the 12 best active pros of each nation (topped up from college). */
function nationalRosters(w: World, meOk: boolean) {
  const pools: WPlayer[][] = NATIONS.map(() => []);
  for (const lv of ['pro', 'college'] as const) for (const t of w.teams[lv]) for (const p of playersOf(w, t)) {
    if (p.inj || (p.id === 'me' && (!meOk || lv !== 'pro'))) continue;
    pools[nationOf(p.id)].push(p);
  }
  return pools.map(ps => ps.sort((a, b) => ovr(b) - ovr(a)).slice(0, 12).map(p => p.id));
}

/** Every two years: an 8-nation tournament, two groups of four, then semis, bronze and final. */
export type Stats = Record<string, StatLine & { gp: number }>;
export function intlTournament(w: World, seed: number, meOk: boolean): { res: Intl; st: Stats } {
  const rng = new Rng(seed);
  const rosters = nationalRosters(w, meOk);
  const teams = NATIONS.map((n, i) => squad(w, 'n' + i, n.name, n.abbr, n.color, rosters[i]));
  const st: Record<string, StatLine & { gp: number }> = {};
  const play = (a: number, b: number) => {
    const r = simulateGame(teams[a], teams[b], rng.int(1, 2 ** 30), cfgIntl);
    add(st, r.box);
    return r.score[0] > r.score[1] ? [a, b, r.score[0], r.score[1]] : [b, a, r.score[1], r.score[0]];
  };
  const order = [...NATIONS.keys()].sort(() => rng.next() - 0.5);
  const groups = [order.slice(0, 4), order.slice(4)];
  const wins = Array(8).fill(0), diff = Array(8).fill(0);
  for (const g of groups) for (let i = 0; i < 4; i++) for (let j = i + 1; j < 4; j++) {
    const [win, lose, ws, ls] = play(g[i], g[j]);
    wins[win]++; diff[win] += ws - ls; diff[lose] -= ws - ls;
  }
  const top = groups.map(g => [...g].sort((a, b) => wins[b] - wins[a] || diff[b] - diff[a]).slice(0, 2));
  const s1 = play(top[0][0], top[1][1]), s2 = play(top[1][0], top[0][1]);
  const fin = play(s1[0], s2[0]), bronze = play(s1[1], s2[1]);
  const medals: [number, number, number] = [fin[0], fin[1], bronze[0]];
  // MVP: best producer on the gold medal team
  const val = (id: string) => { const s = st[id]; return s ? (s.pts + (s.oreb + s.dreb) * 1.2 + s.ast * 1.5 + (s.stl + s.blk) * 2) / Math.max(1, s.gp) : 0; };
  const mvpId = [...rosters[medals[0]]].sort((a, b) => val(b) - val(a))[0];
  const res: Intl = { y: w.year, medals, mvp: [mvpId, w.players[mvpId]?.name ?? ''], teams: rosters.map((ids, n) => ({ n, ids })), final: [fin[0], fin[1], fin[2], fin[3]] };
  const codes = ['IG', 'IS', 'IB'];
  medals.forEach((n, i) => rosters[n].forEach(id => (w.players[id].aw ??= []).push([w.year, codes[i]])));
  (w.players[mvpId].aw ??= []).push([w.year, 'IMVP']);
  (w.intl ??= []).push(res);
  w.log.unshift([w.year, `${NATIONS[medals[0]].name} wins international gold, beating ${NATIONS[medals[1]].name} ${fin[2]}-${fin[3]}. MVP: ${res.mvp[1]}.`]);
  return { res, st };
}

/** The user's part in a tournament: their line, medal and a news note. */
export function myIntl(w: World, r: Intl, st: Stats): SummerReport | null {
  const mine = r.teams.find(t => t.ids.includes('me'));
  if (!mine) return null;
  const m = r.medals.indexOf(mine.n);
  const line = lineOf(st, 'me', 0, 0);
  const medal = m >= 0 ? m : undefined;
  return {
    y: w.year, kind: 'intl', line, medal, sub: `With ${NATIONS[mine.n].name}${r.mvp[0] === 'me' ? ' · Tournament MVP' : ''}`,
    note: `International tournament with ${NATIONS[mine.n].name}: ${line.pts.toFixed(1)} ppg. ${medal === undefined ? 'No medal.' : ['Gold medal!', 'Silver medal.', 'Bronze medal.'][medal]}${r.mvp[0] === 'me' ? ' Tournament MVP!' : ''}`,
  };
}

/** Summer league: rookies and second-year players, five games against other teams' young groups. */
export function summerLeague(w: World, myTeamId: string, seed: number): SummerReport {
  const rng = new Rng(seed);
  const young = (t: WTeam) => {
    const ids = playersOf(w, t).filter(p => p.yos <= 2 || p.id === 'me').map(p => p.id);
    const extra = w.fa.map(id => w.players[id]).filter(p => p && p.age <= 25).sort((a, b) => ovr(b) - ovr(a));
    for (let i = rng.int(0, 20); ids.length < 10 && i < extra.length; i++) if (!ids.includes(extra[i].id)) ids.push(extra[i].id);
    for (const p of playersOf(w, t).sort((a, b) => a.yos - b.yos)) if (ids.length < 10 && !ids.includes(p.id)) ids.push(p.id);
    const sq = squad(w, t.id, t.name, t.abbr, t.color, ids);
    // summer league is for the kids: rookies and second-year players carry the minutes
    for (const p of sq.players) { const y = (p as WPlayer).yos ?? 3; p.mb = y === 0 ? 9 : y <= 1 ? 6 : y <= 2 ? 3 : 0; }
    return sq;
  };
  const me = w.teams.pro.find(t => t.id === myTeamId)!;
  const mine = young(me);
  const opps = w.teams.pro.filter(t => t !== me).sort(() => rng.next() - 0.5).slice(0, 5);
  const st: Record<string, StatLine & { gp: number }> = {};
  let wins = 0;
  for (const o of opps) {
    const r = simulateGame(mine, young(o), rng.int(1, 2 ** 30), cfgIntl);
    add(st, r.box);
    if (r.score[0] > r.score[1]) wins++;
  }
  const line = lineOf(st, 'me', wins, 5 - wins);
  const tag = line.pts >= 20 ? 'Dominant' : line.pts >= 14 ? 'Strong' : line.pts >= 8 ? 'Solid' : 'Quiet';
  return { y: w.year, kind: 'sl', line, sub: `${tag} showing`, note: `Summer league (${wins}-${5 - wins}): ${line.pts.toFixed(1)} pts, ${line.reb.toFixed(1)} reb, ${line.ast.toFixed(1)} ast. ${tag} showing.` };
}
