import { GAME_STATS, type League, type Totals } from '../league/league';
import { CONFIGS, simulateGame } from '../sim/engine';
import { ovr } from '../sim/generate';
import type { Level, Player, Team } from '../sim/types';
import type { World, WPlayer } from './world';

/**
 * Season awards, All-Star game, Hall of Fame and the record book.
 * Honors are stored on each player as [year, code].
 */
export type Honor = [number, string];
export const HONOR: Record<string, string> = {
  MVP: 'MVP', DPOY: 'Defensive Player of the Year', ROY: 'Rookie of the Year', SMOY: 'Sixth Man of the Year',
  AL1: 'All-League 1st team', AL2: 'All-League 2nd team', AL3: 'All-League 3rd team', AS: 'All-Star', ASMVP: 'All-Star Game MVP',
  CH: 'Pro champion', FMVP: 'Finals MVP',
  POY: 'College Player of the Year', FOY: 'Freshman of the Year', AA1: 'All-American 1st team', AA2: 'All-American 2nd team', NC: 'National champion',
  IG: 'International gold', IS: 'International silver', IB: 'International bronze', IMVP: 'International MVP',
  SL: 'Summer league standout', DNK: 'Dunk contest champion', TPC: '3-point contest champion',
  MRB: 'Mr. Basketball', ST1: 'All-State', SC: 'State champion',
};
/** list: [code, player id, name, team abbr] — names kept because school players may be forgotten later. */
export interface SeasonAwards { y: number; lv: Level; list: [string, string, string, string][] }
export interface RecordRow { v: number; id: string; name: string; t: string; y: number }
export interface Records { game: Record<string, RecordRow>; season: Record<string, RecordRow> }
export const STAT_LABEL: Record<string, string> = { pts: 'Points', reb: 'Rebounds', ast: 'Assists', stl: 'Steals', blk: 'Blocks', tpm: '3PT made' };

const give = (p: WPlayer | undefined, y: number, code: string) => { if (p) (p.aw ??= []).push([y, code]); };

/** Production per game: the basis for most awards. */
export function prodScore(s: Totals) {
  if (!s.gp) return 0;
  return (s.pts + 0.9 * s.reb + 1.4 * s.ast + 1.6 * s.stl + 1.6 * s.blk - s.tov - 0.6 * (s.fga - s.fgm) - 0.3 * (s.fta - s.ftm)) / s.gp;
}
const defScore = (s: Totals, p: Player) => (2.2 * s.stl + 2.4 * s.blk + 0.35 * s.reb) / s.gp + (p.r.perD + p.r.intD) * 0.08;

function pool(w: World, lg: League) {
  const games = Math.max(1, ...Object.values(lg.rec).map(r => r.w + r.l));
  const pct = (id: string) => { const r = lg.rec[id]; return r.w / Math.max(1, r.w + r.l); };
  const out: { p: WPlayer; s: Totals; team: string; win: number; starter: boolean }[] = [];
  for (const t of lg.teams) t.players.forEach((lp, i) => {
    const s = lg.stats[lp.id], p = w.players[lp.id];
    if (s && p && s.gp >= games * 0.6) out.push({ p, s, team: t.id, win: pct(t.id), starter: i < 5 });
  });
  return out;
}

/** Five per team: two guards, two forwards, a center (bending if needed). */
function teams(ranked: WPlayer[], n: number): WPlayer[][] {
  const left = [...ranked], res: WPlayer[][] = [];
  const slot: Record<string, string> = { PG: 'G', SG: 'G', SF: 'F', PF: 'F', C: 'C' };
  for (let k = 0; k < n; k++) {
    const need: Record<string, number> = { G: 2, F: 2, C: 1 }, team: WPlayer[] = [];
    for (const p of [...left]) if (team.length < 5 && need[slot[p.pos]] > 0) { need[slot[p.pos]]--; team.push(p); left.splice(left.indexOf(p), 1); }
    while (team.length < 5 && left.length) team.push(left.shift()!);
    res.push(team);
  }
  return res;
}

/** End-of-season awards for one level. */
export function seasonAwards(w: World, lg: League): string[] {
  const y = w.year, P = pool(w, lg), list: SeasonAwards['list'] = [];
  const abbr = (id: string) => lg.teams.find(t => t.players.some(p => p.id === id))?.abbr ?? '';
  if (!P.length) return [];
  const mvpRank = P.map(x => ({ ...x, v: prodScore(x.s) * (0.75 + 0.5 * x.win) })).sort((a, b) => b.v - a.v);
  const add = (code: string, p?: WPlayer) => { if (p) { give(p, y, code); list.push([code, p.id, p.name, abbr(p.id)]); } };
  if (lg.level === 'pro') {
    add('MVP', mvpRank[0].p);
    add('DPOY', [...P].sort((a, b) => defScore(b.s, b.p) - defScore(a.s, a.p))[0].p);
    add('ROY', P.filter(x => x.p.yos === 0).sort((a, b) => prodScore(b.s) - prodScore(a.s))[0]?.p);
    add('SMOY', P.filter(x => !x.starter).sort((a, b) => prodScore(b.s) - prodScore(a.s))[0]?.p);
    teams(mvpRank.map(x => x.p), 3).forEach((t, i) => t.forEach(p => add(`AL${i + 1}`, p)));
  } else if (lg.level === 'college') {
    add('POY', mvpRank[0].p);
    add('FOY', P.filter(x => x.p.cy === 0 || x.p.id === 'me' && x.p.age <= 18).sort((a, b) => prodScore(b.s) - prodScore(a.s))[0]?.p);
    teams(mvpRank.map(x => x.p), 2).forEach((t, i) => t.forEach(p => add(`AA${i + 1}`, p)));
  } else {
    add('MRB', mvpRank[0].p);
    teams(mvpRank.map(x => x.p), 1)[0].forEach(p => add('ST1', p));
  }
  if (lg.champ) {
    const t = lg.teams.find(x => x.id === lg.champ)!;
    const code = lg.level === 'pro' ? 'CH' : lg.level === 'college' ? 'NC' : 'SC';
    for (const lp of t.players) give(w.players[lp.id], y, code);
    if (lg.level === 'pro') {
      const best = t.players.map(lp => ({ p: w.players[lp.id], s: lg.stats[lp.id] })).filter(x => x.p && x.s).sort((a, b) => prodScore(b.s) - prodScore(a.s))[0];
      add('FMVP', best?.p);
    }
  }
  (w.awards ??= []).push({ y, lv: lg.level, list });
  updateRecords(w, lg);
  const nm = (code: string) => list.find(x => x[0] === code)?.[2];
  return lg.level === 'pro' ? [`${nm('MVP')} named MVP.`] : lg.level === 'college' ? [`${nm('POY')} named college Player of the Year.`] : [`${nm('MRB')} named Mr. Basketball.`];
}

/** Midseason All-Star selection (pro): top 12 per conference, then the game itself. */
export function allStar(w: World, lg: League): string[] {
  if (lg.level !== 'pro' || (w.allStar ?? []).some(a => a.y === w.year)) return [];
  const y = w.year;
  const P = pool(w, { ...lg, rec: Object.fromEntries(Object.entries(lg.rec).map(([k, r]) => [k, { ...r, w: r.w + r.l, l: 0 }])) as League['rec'] });
  const picks = lg.confs.map(c => P.filter(x => c.teams.includes(x.team) && !x.p.inj).map(x => ({ ...x, v: prodScore(x.s) * (0.85 + 0.3 * x.win) })).sort((a, b) => b.v - a.v).slice(0, 12).map(x => x.p));
  picks.flat().forEach(p => give(p, y, 'AS'));
  if (picks.some(t => t.length < 5)) return [];
  const team = (i: number): Team => ({ id: `as${i}`, name: `${lg.confs[i].name} All-Stars`, abbr: lg.confs[i].name.slice(0, 4).toUpperCase(), color: i ? '#4f8cff' : '#ff5a5a', players: picks[i].map(p => ({ ...p, inj: 0 })) });
  const res = simulateGame(team(0), team(1), (lg.seed ^ 0xa11) >>> 0, CONFIGS.pro);
  const mvp = Object.entries(res.box).sort((a, b) => b[1].pts - a[1].pts)[0];
  give(w.players[mvp[0]], y, 'ASMVP');
  const a = { y, score: res.score as [number, number], names: [team(0).name, team(1).name] as [string, string], mvp: w.players[mvp[0]]?.name ?? '', pts: mvp[1].pts, ids: picks.map(t => t.map(p => p.id)) };
  (w.allStar ??= []).push(a);
  const line = `All-Star Game: ${a.names[0]} ${a.score[0]}, ${a.names[1]} ${a.score[1]}. MVP ${a.mvp} (${a.pts} pts).`;
  w.log.unshift([y, line]);
  return [line];
}

function updateRecords(w: World, lg: League) {
  const r = ((w.records ??= {})[lg.level] ??= { game: {}, season: {} });
  for (const [k, b] of Object.entries(lg.best ?? {})) if (!r.game[k] || b[0] > r.game[k].v) r.game[k] = { v: b[0], id: b[1], name: b[2], t: b[3], y: w.year };
  const games = Math.max(1, ...Object.values(lg.rec).map(x => x.w + x.l));
  for (const t of lg.teams) for (const lp of t.players) {
    const s = lg.stats[lp.id];
    if (!s || s.gp < games * 0.6) continue;
    for (const k of GAME_STATS) {
      const v = Math.round((s[k] / s.gp) * 10) / 10;
      if (!r.season[k] || v > r.season[k].v) r.season[k] = { v, id: lp.id, name: lp.name, t: t.abbr, y: w.year };
    }
  }
}

/** Hall of Fame case for a retiring pro. */
export function hofScore(p: WPlayer) {
  const pts: Record<string, number> = { MVP: 12, FMVP: 4, DPOY: 4, AL1: 5, AL2: 3, AL3: 2, AS: 1.5, CH: 2, ROY: 1, SMOY: 1, IG: 1, IMVP: 1 };
  let s = (p.aw ?? []).reduce((a, [, c]) => a + (pts[c] ?? 0), 0);
  const pro = p.h.filter(r => r[1] === 2);
  s += pro.reduce((a, r) => a + r[5], 0) / 2000;
  s += pro.filter(r => r[16] >= 92).length;
  return s;
}
export const HOF_LINE = 22;
export function considerHof(w: World, p: WPlayer): boolean {
  if (p.hof || hofScore(p) < HOF_LINE) return false;
  p.hof = w.year;
  (w.hof ??= []).push(p.id);
  w.log.unshift([w.year, `${p.name} is elected to the Hall of Fame.`]);
  return true;
}

/** Career leaders (pro) computed from everyone the world remembers. */
export function careerLeaders(w: World, k: 'pts' | 'reb' | 'ast' | 'stl' | 'blk' | 'gp', n = 10) {
  const col = { gp: 3, pts: 5, reb: 6, ast: 7, stl: 8, blk: 9 }[k];
  return Object.values(w.players).map(p => ({ p, v: p.h.filter(r => r[1] === 2).reduce((a, r) => a + (r[col] as number), 0) })).filter(x => x.v > 0).sort((a, b) => b.v - a.v).slice(0, n);
}
export const honorCount = (p: WPlayer, code: string) => (p.aw ?? []).filter(x => x[1] === code).length;
export const ovrOf = ovr;
