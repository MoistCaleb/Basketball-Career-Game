import { agingDecline, annualRate, type Curve } from '../career/dev';
import { makeLeague, rating, seasonResult, standings, type League } from '../league/league';
import { genPlayer, genTeam, ovr, personName } from '../sim/generate';
import { Rng } from '../sim/rng';
import { POSITIONS, type Level, type Player, type Pos, type RatingKey, type Team } from '../sim/types';
import * as F from './finance';
import { allStar, considerHof, seasonAwards, type Honor, type Records, type SeasonAwards } from './awards';
import { ensurePicks, tradeWindow, type Pick, type Trade } from './trades';

/**
 * The persistent basketball world: every player in high school, college and the
 * pros is remembered year to year. Players age and develop (or decline), seniors
 * graduate, college players leave for the draft, pros sign contracts under the cap,
 * hit free agency and retire. Season stats are kept for everyone.
 */

/** Season row: [year, level 0/1/2, team abbr, gp, min, pts, reb, ast, stl, blk, fgm, fga, tpm, tpa, ftm, fta, ovr] (totals). */
export type Row = [number, number, string, number, number, number, number, number, number, number, number, number, number, number, number, number, number];
export { allStar };
export const LV: Level[] = ['hs', 'college', 'pro'];

export interface WPlayer extends Player {
  pot: number; curve: Curve; peak: number;
  lv: Level | null; team: string | null; c?: F.Contract;
  h: Row[]; yos: number; cy: number; dr?: [number, number | null]; ret?: number;
  aw?: Honor[]; hof?: number;
}
export interface WTeam { id: string; name: string; abbr: string; color: string; lv: Level; roster: string[]; spend: number; hist?: [number, number, number, string][];
  mode?: 'contend' | 'middle' | 'rebuild'; coach?: Coach; /** retired jersey numbers */ retired?: [number, string, number][] }
/** Head coach: style sliders from -1 to 1. */
export interface Coach { name: string; age: number; pace: number; three: number; youth: number; since: number; w: number; l: number; titles: number }
export interface World {
  v: 2; seed: number; year: number; nextId: number;
  players: Record<string, WPlayer>; teams: Record<Level, WTeam[]>;
  cba: F.Cba; fa: string[]; log: [number, string][];
  last: Partial<Record<Level, string[]>>; champs: [number, Level, string][];
  trades?: Trade[]; picks?: Pick[];
  /** year of the last trade deadline run */ dl?: number; drafted?: number;
  awards?: SeasonAwards[]; hof?: string[]; records?: Partial<Record<Level, Records>>;
  intl?: import('./events').Intl[];
  allStar?: { y: number; score: [number, number]; names: [string, string]; mvp: string; pts: number; ids: string[][] }[];
}

export const ROSTER: Record<Level, number> = { hs: 12, college: 13, pro: 14 };
const KEYS: RatingKey[] = ['ins', 'mid', 'three', 'ft', 'pass', 'handle', 'oreb', 'dreb', 'perD', 'intD', 'stl', 'blk', 'spd', 'stam', 'iq'];
const clamp = (v: number) => Math.max(20, Math.min(99, Math.round(v)));
const curveOf = (rng: Rng): [Curve, number] => { const c = rng.weighted(['early', 'steady', 'late'] as Curve[], x => (x === 'steady' ? 0.5 : 0.25)); return [c, c === 'early' ? 25 : c === 'late' ? 29 : 27]; };

function adopt(w: World, p: Player, lv: Level, team: string | null, pot: number, rng: Rng): WPlayer {
  const [curve, peak] = curveOf(rng);
  const wp: WPlayer = { ...p, id: `w${w.nextId++}`, pot: Math.round(pot), curve, peak, lv, team, h: [], yos: 0, cy: 0 };
  w.players[wp.id] = wp;
  return wp;
}
const shift = (p: Player, d: number) => { for (const k of KEYS) p.r[k] = clamp(p.r[k] + d); };
const freeNum = (w: World, t: WTeam, want: number) => {
  const used = new Set(t.roster.map(id => w.players[id]?.num));
  for (let n = want, i = 0; i < 100; i++, n = (n + 7) % 56) if (!used.has(n)) return n;
  return want;
};

export function genCoach(rng: Rng, year: number): Coach {
  const s = () => Math.round(Math.max(-1, Math.min(1, rng.normal(0, 0.45))) * 100) / 100;
  return { name: personName(rng), age: rng.int(36, 64), pace: s(), three: s(), youth: s(), since: year, w: 0, l: 0, titles: 0 };
}
export const coachStyle = (c?: Coach) => {
  if (!c) return '';
  const t: string[] = [];
  if (c.pace > 0.35) t.push('Up-tempo'); else if (c.pace < -0.35) t.push('Slow, half-court');
  if (c.three > 0.35) t.push('Lets it fly from three'); else if (c.three < -0.35) t.push('Attacks the paint');
  if (c.youth > 0.35) t.push('Plays the kids'); else if (c.youth < -0.35) t.push('Trusts veterans');
  return t.join(' · ') || 'Balanced';
};

/** A new prospect of a given age and level, with a talent ceiling. */
function newProspect(w: World, rng: Rng, lv: Level, age: number, quality: number, team: string | null, potMean: number): WPlayer {
  const pos = rng.pick(POSITIONS);
  const p = genPlayer(rng, lv, pos, quality, rng.int(0, 55));
  p.age = age;
  const wp = adopt(w, p, lv, team, Math.max(ovr(p) + 4, rng.normal(potMean, 6)), rng);
  if (lv === 'college') wp.cy = Math.max(0, age - 18);
  return wp;
}

export function genWorld(seed: number): World {
  const rng = new Rng(seed);
  const w: World = { v: 2, seed, year: 1, nextId: 1, players: {}, teams: { hs: [], college: [], pro: [] }, cba: F.initCba(1), fa: [], log: [], last: {}, champs: [] };
  for (const lv of LV) {
    const n = lv === 'pro' ? 30 : lv === 'college' ? 80 : 16;
    const used = new Set<string>();
    for (let i = 0; i < n; i++) {
      const t = genTeam(rng, lv, lv === 'pro' ? rng.int(-4, 4) : rng.int(-10, 8), i, used);
      const wt: WTeam = { id: `${lv}${i}`, name: t.name, abbr: t.abbr, color: t.color, lv, roster: [], spend: rng.range(0.9, 1.18), coach: genCoach(rng, 1) };
      const players = t.players.slice(0, ROSTER[lv]);
      while (players.length < ROSTER[lv]) players.push(genPlayer(rng, lv, rng.pick(POSITIONS), -6, rng.int(0, 55)));
      // older players are the better ones in school ball
      const ages = lv === 'hs' ? players.map((_, k) => 17 - (k % 4)) : lv === 'college' ? players.map((_, k) => 21 - (k % 4)) : players.map(p => p.age);
      if (lv !== 'pro') { players.sort((a, b) => ovr(b) - ovr(a)); ages.sort((a, b) => b - a); }
      players.forEach((p, k) => {
        p.age = ages[k];
        if (lv === 'pro' && (k === 0 || (k === 1 && rng.chance(0.4)))) shift(p, rng.int(5, 10)); // stars
        const pot = lv === 'hs' ? rng.normal(66, 7) : lv === 'college' ? rng.normal(74, 6) : p.age <= 24 ? rng.normal(87, 5) : ovr(p) + rng.range(0, 3);
        const wp = adopt(w, p, lv, wt.id, Math.max(ovr(p) + (p.age < 27 ? 3 : 0), pot), rng);
        if (lv === 'college') wp.cy = p.age - 18;
        if (lv === 'pro') { wp.yos = Math.max(0, p.age - 21); const amt = F.marketValue(w.cba, ovr(wp), wp.age, wp.yos) * rng.range(0.85, 1.15); wp.c = { amt, yrs: rng.int(1, 4), kind: F.kindFor(w.cba, amt, wp.yos) }; }
        wt.roster.push(wp.id);
      });
      if (lv === 'pro') for (let k = 0; k < 3; k++) {
        // fit starting contracts to the team's budget
        const f = (w.cba.cap * wt.spend * rng.range(0.95, 1.05)) / payroll(w, wt);
        for (const p of playersOf(w, wt)) if (p.c) { p.c.amt = Math.max(F.minSalary(w.cba, p.yos), Math.min(F.maxSalary(w.cba, p.yos), p.c.amt * f)); p.c.kind = F.kindFor(w.cba, p.c.amt, p.yos); }
      }
      w.teams[lv].push(wt);
    }
  }
  for (let i = 0; i < 25; i++) w.fa.push(newProspect(w, rng, 'pro', rng.int(23, 33), -7, null, 0).id);
  for (const id of w.fa) { const p = w.players[id]; p.lv = 'pro'; p.yos = Math.max(0, p.age - 22); p.pot = ovr(p) + 1; }
  return w;
}

export const playersOf = (w: World, t: WTeam) => t.roster.map(id => w.players[id]).filter(Boolean);
export const payroll = (w: World, t: WTeam) => playersOf(w, t).reduce((a, p) => a + (p.c?.amt ?? 0), 0);
export const teamRating = (w: World, t: WTeam) => rating({ id: t.id, name: t.name, abbr: t.abbr, color: t.color, players: depth(w, t) });

/** Depth chart: best player at each position starts, bench by OVR. */
/** Minutes priority: coaches play young prospects, lottery picks most of all. */
export function devBonus(p: WPlayer, youth = 1) {
  let b = p.age <= 23 ? Math.max(0, p.pot - ovr(p)) * 0.15 * youth : 0;
  const pick = p.dr?.[1];
  // every coach plays a lottery pick; youth-minded ones even more
  if (p.lv === 'pro' && pick && p.yos < 3) b += Math.max(0, (pick <= 5 ? 13 : pick <= 14 ? 11 : pick <= 30 ? 7 : 0) - p.yos * 3) * Math.max(0.85, youth);
  return Math.round(b * 10) / 10;
}
/** How much a team leans on young players: coach style plus where the team is headed. */
export const teamYouth = (t?: WTeam) => Math.max(0.2, 1 + 0.6 * (t?.coach?.youth ?? 0) + (t?.mode === 'rebuild' ? 0.4 : t?.mode === 'contend' ? -0.3 : 0));

/** Depth chart: best player at each position starts, bench by value. */
export function depth(w: World, t: WTeam): Player[] {
  const ps = playersOf(w, t);
  const youth = teamYouth(t);
  for (const p of ps) p.mb = t.lv === 'pro' ? devBonus(p, youth) : 0;
  const val = (p: WPlayer) => ovr(p) + (p.mb ?? 0) * 0.5;
  ps.sort((a, b) => val(b) - val(a));
  const starters: Player[] = [];
  for (const pos of POSITIONS) {
    const near = (q: Pos) => Math.abs(POSITIONS.indexOf(q) - POSITIONS.indexOf(pos));
    const pick = ps.filter(p => !starters.includes(p)).sort((a, b) => near(a.pos) - near(b.pos) || val(b) - val(a))[0];
    if (pick) starters.push(pick);
  }
  return [...starters, ...ps.filter(p => !starters.includes(p))];
}

/** A schedule for this year's season at one level, using the remembered rosters. */
export function leagueFor(w: World, lv: Level, seed: number): League {
  for (const t of w.teams[lv]) for (const id of t.roster) if (id !== 'me' && w.players[id]) w.players[id].inj = 0;
  const teams: Team[] = w.teams[lv].map(t => ({ id: t.id, name: t.name, abbr: t.abbr, color: t.color, players: depth(w, t), style: t.coach && { pace: t.coach.pace, three: t.coach.three } }));
  return makeLeague(lv, seed, teams, undefined, w.year);
}

/** Save a finished season into everyone's history. */
export function recordSeason(w: World, lg: League) {
  const lvi = LV.indexOf(lg.level);
  const r1 = (x: number) => Math.round(x * 10) / 10;
  for (const t of lg.teams) for (const lp of t.players) {
    const p = w.players[lp.id], s = lg.stats[lp.id];
    if (!p) continue;
    p.h.push(s ? [w.year, lvi, t.abbr, s.gp, r1(s.min), s.pts, s.reb, s.ast, s.stl, s.blk, s.fgm, s.fga, s.tpm, s.tpa, s.ftm, s.fta, ovr(p)] : [w.year, lvi, t.abbr, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, ovr(p)]);
  }
  w.last[lg.level] = standings(lg);
  for (const t of lg.teams) {
    const wt = w.teams[lg.level].find(x => x.id === t.id), r = lg.rec[t.id];
    if (wt && r) {
      (wt.hist ??= []).push([w.year, r.w, r.l, seasonResult(lg, t.id)]); if (wt.hist.length > 40) wt.hist.shift();
      wt.coach ??= genCoach(new Rng(w.seed ^ w.year), w.year);
      wt.coach.w += r.w; wt.coach.l += r.l; if (lg.champ === t.id) wt.coach.titles++;
    }
  }
  const news = seasonAwards(w, lg);
  if (lg.level === 'pro') w.log.unshift([w.year, news[0]]);
  if (lg.champ) {
    const t = lg.teams.find(x => x.id === lg.champ)!;
    w.champs.push([w.year, lg.level, t.name]);
    w.log.unshift([w.year, `${t.name} win the ${lg.level === 'pro' ? 'pro title' : lg.level === 'college' ? 'national championship' : 'state title'}.`]);
  }
}

function grow(p: WPlayer, rng: Rng) {
  const rate = annualRate(p.age, p.curve, p.peak);
  const gap = Math.max(0, p.pot - ovr(p));
  for (const k of KEYS) p.r[k] = clamp(p.r[k] + gap * rate * rng.range(0.6, 1.4) - agingDecline(k, p.age) * rng.range(0.7, 1.3) + rng.normal(0, 0.8));
  if (p.age <= 26) p.pot += rng.normal(0, 1.2);
}

const remove = (w: World, id: string) => {
  const p = w.players[id];
  if (p?.team) { const t = Object.values(w.teams).flat().find(x => x.id === p.team); if (t) t.roster = t.roster.filter(x => x !== id); }
  w.fa = w.fa.filter(x => x !== id);
  if (p) { p.team = null; }
};
const join = (w: World, p: WPlayer, t: WTeam) => {
  remove(w, p.id);
  p.team = t.id; p.lv = t.lv;
  p.num = freeNum(w, t, p.num);
  t.roster.push(p.id);
};
const del = (w: World, id: string) => { remove(w, id); delete w.players[id]; };

/** meAdj: combine result for the user's draft stock; meBoost: per-team bumps from workouts. */
/** The user's front-office job: their team skips AI decisions they control. */
export interface GmOpts { team: string; role: 'coach' | 'gm'; keep: string[]; board: string[] }
export interface OffseasonOpts { me?: string; meDeclares?: boolean; keepMe?: boolean; meAdj?: number; meBoost?: Record<string, number>; gm?: GmOpts }
export interface OffseasonResult { draft: { pick: number; id: string; team: string }[]; news: string[] }

/** The whole basketball world moves forward one year. The user's player is never moved automatically. */
export function offseason(w: World, rng: Rng, o: OffseasonOpts = {}): OffseasonResult {
  const me = o.me ?? 'me';
  const news: string[] = [];
  const log = (s: string) => { news.push(s); w.log.unshift([w.year, s]); };
  const all = Object.values(w.players);
  const gmTeam = o.gm?.role === 'gm' ? o.gm.team : undefined;
  const proTeams = w.teams.pro;

  // contracts run down one year
  for (const p of all) if (p.c && p.lv === 'pro') { p.c.yrs--; p.yos++; }
  // age and develop everyone (the user develops through the career system)
  for (const p of all) if (!p.ret && p.id !== me) { p.age++; grow(p, rng); }

  // high school seniors graduate
  const grads = w.teams.hs.flatMap(t => playersOf(w, t)).filter(p => p.age >= 18 && p.id !== me);
  for (const g of grads) remove(w, g.id);

  // college players leave: out of eligibility, too old, or early entry for top prospects
  const pool: WPlayer[] = [];
  for (const t of w.teams.college) for (const p of playersOf(w, t)) {
    if (p.id === me) continue;
    p.cy++;
    if (p.cy >= 4 || p.age >= 23 || (p.cy >= 1 && ovr(p) >= 70 && p.pot >= 86 && rng.chance(0.65))) { remove(w, p.id); pool.push(p); }
  }
  for (let i = 0; i < 12; i++) pool.push(newProspect(w, rng, 'college', rng.int(19, 22), 10, null, 85)); // international prospects
  if (o.meDeclares && w.players[me]) { remove(w, me); pool.push(w.players[me]); }

  // pro retirements
  for (const p of all) {
    if (p.lv !== 'pro' || p.ret || p.id === me) continue;
    const o2 = ovr(p);
    if (p.age >= 38 || (p.age >= 34 && o2 < 80) || (p.age >= 29 && o2 < 74) || (!p.team && p.age >= 31 && o2 < 77)) {
      remove(w, p.id); p.ret = w.year; p.lv = null; delete p.c;
      if (p.yos >= 8) log(`${p.name} retires after ${p.yos} seasons.`);
      considerHof(w, p);
    }
  }

  // expiring deals: re-sign (Bird rights let teams go over the cap) or hit free agency
  for (const t of proTeams) for (const p of playersOf(w, t)) {
    if (p.id === me || !p.c || p.c.yrs > 0) continue;
    const ask = F.marketValue(w.cba, ovr(p), p.age, p.yos);
    if (gmTeam === t.id) {
      if (o.gm!.keep.includes(p.id)) { p.c = { amt: ask, yrs: F.contractYears(p.age, ovr(p), rng), kind: F.kindFor(w.cba, ask, p.yos) }; log(`${t.name} re-sign ${p.name}: ${p.c.yrs} yrs, ${F.money(ask)}/yr.`); }
      else { remove(w, p.id); delete p.c; w.fa.push(p.id); }
      continue;
    }
    if (ovr(p) >= 77 && p.age <= 33 && rng.chance(ovr(p) >= 85 ? 0.8 : 0.6) && payroll(w, t) + ask <= F.taxLine(w.cba) * t.spend) {
      const amt = ask * rng.range(0.95, 1.08);
      p.c = { amt, yrs: F.contractYears(p.age, ovr(p), rng), kind: F.kindFor(w.cba, amt, p.yos) };
      if (ovr(p) >= 88) log(`${t.name} re-sign ${p.name}: ${p.c.yrs} yrs, ${F.money(amt)}/yr.`);
    } else { remove(w, p.id); delete p.c; w.fa.push(p.id); }
  }

  // draft: worst teams pick first
  const order = (w.last.pro ?? [...proTeams].sort((a, b) => teamRating(w, a) - teamRating(w, b)).map(t => t.id).reverse()).slice().reverse();
  const score = (p: WPlayer) => ovr(p) + (p.pot - ovr(p)) * 0.45 - (p.age - 19) * 1.2;
  const board = pool.map(p => ({ p, s: score(p) + rng.normal(0, 1.5) + (p.id === me ? o.meAdj ?? 0 : 0) })).sort((a, b) => b.s - a.s);
  const draft: OffseasonResult['draft'] = [];
  for (let pick = 1; pick <= 60 && board.length; pick++) {
    const orig = order[(pick - 1) % 30];
    ensurePicks(w);
    const own = w.picks!.find(x => x.y === w.year && x.r === (pick <= 30 ? 1 : 2) && x.orig === orig)?.own ?? orig;
    const t = proTeams.find(x => x.id === own)!;
    // a team that loved the user's workout may reach for him
    const mi = board.findIndex(x => x.p.id === me);
    const reach = mi > 0 && board[mi].s + (o.meBoost?.[t.id] ?? 0) >= board[0].s;
    const want = gmTeam === t.id ? o.gm!.board.map(id => board.findIndex(x => x.p.id === id)).find(i => i >= 0) : undefined;
    const { p } = want !== undefined ? board.splice(want, 1)[0] : reach ? board.splice(mi, 1)[0] : board.shift()!;
    join(w, p, t);
    p.lv = 'pro'; p.yos = 0; p.dr = [w.year, pick];
    const amt = F.rookieScale(w.cba, pick);
    p.c = { amt, yrs: pick <= 30 ? 4 : 2, kind: pick <= 30 ? 'rookie' : 'min' };
    draft.push({ pick, id: p.id, team: t.id });
    const via = own !== orig ? ` (via ${proTeams.find(x => x.id === orig)!.name})` : '';
    if (pick <= 5 || (via && pick <= 30)) log(`Pick ${pick}: ${t.name}${via} select ${p.name} (${p.pos}, ${p.age}).`);
  }
  w.drafted = w.year;
  w.picks = (w.picks ?? []).filter(x => x.y > w.year);
  for (const { p } of board) {
    if (p.id === me) { p.dr = [w.year, null]; continue; }
    if (ovr(p) >= 72) { p.lv = 'pro'; p.dr = [w.year, null]; w.fa.push(p.id); } else del(w, p.id);
  }

  // free agency
  freeAgency(w, rng, me, log, gmTeam);
  // coaching carousel: losing gets you fired, old coaches retire
  for (const lv of ['pro', 'college'] as Level[]) for (const t of w.teams[lv]) {
    if (t.id === o.gm?.team) { if (t.coach) t.coach.age++; continue; }
    const c = t.coach ??= genCoach(rng, w.year);
    c.age++;
    const last = t.hist?.at(-1), pct = last ? last[1] / Math.max(1, last[1] + last[2]) : 0.5;
    const tenure = w.year - c.since;
    const fire = (pct < 0.3 && tenure >= 1 && rng.chance(0.55)) || (pct < 0.42 && tenure >= 3 && rng.chance(0.3));
    if (fire || c.age >= 70 || rng.chance(0.02)) {
      t.coach = genCoach(rng, w.year + 1);
      if (lv === 'pro') log(`${t.name} ${fire ? 'fire' : 'part ways with'} coach ${c.name} (${c.w}-${c.l}${c.titles ? `, ${c.titles} title${c.titles > 1 ? 's' : ''}` : ''}) and hire ${t.coach.name}.`);
    }
  }
  // summer trades
  const trades = tradeWindow(w, rng, { me, max: 7, skip: gmTeam });
  fillRosters(w, rng, me);
  if (trades.length) news.push(`${trades.length} trade${trades.length > 1 ? 's' : ''} this summer.`);

  // college recruiting: best grads to best programs, the rest of the spots go to unknowns
  const programs = [...w.teams.college].sort((a, b) => teamRating(w, b) + rng.normal(0, 2) - teamRating(w, a));
  const recruits = grads.sort((a, b) => ovr(b) + b.pot * 0.3 - ovr(a) - a.pot * 0.3);
  let ri = 0;
  for (let round = 0; round < 6; round++) for (const t of programs) {
    if (t.roster.length >= ROSTER.college) continue;
    const r = recruits[ri++];
    if (r && ovr(r) >= 45) { join(w, r, t); r.cy = 0; }
    else join(w, newProspect(w, rng, 'college', 18, -8, null, 72), t);
  }
  for (const t of programs) while (t.roster.length < ROSTER.college) join(w, newProspect(w, rng, 'college', 18, -8, null, 72), t);
  for (const r of recruits) if (!r.team && r.id !== me) del(w, r.id);

  // new freshmen in high school
  for (const t of w.teams.hs) while (t.roster.length < ROSTER.hs) join(w, newProspect(w, rng, 'hs', 14, -8, null, 64), t);

  // unsigned free agents fade out; short careers are forgotten
  for (const id of [...w.fa]) {
    const p = w.players[id];
    if (!p || id === me) continue;
    if (ovr(p) < 66 || (p.age >= 25 && ovr(p) < 72) || (p.age >= 31 && ovr(p) < 77) || p.age >= 36) { remove(w, id); p.ret = w.year; p.lv = null; }
  }
  for (const p of Object.values(w.players)) if (p.ret && p.yos < 6 && !p.hof && p.id !== me) delete w.players[p.id];
  // forget players who left the game without a pro career
  for (const p of Object.values(w.players)) if (!p.team && !w.fa.includes(p.id) && !p.ret && p.id !== me && p.lv !== 'pro') del(w, p.id);

  news.push(...F.cbaNewYear(w.cba, w.year + 1, rng));
  w.year++;
  w.log.length = Math.min(w.log.length, 300);
  return { draft, news };
}

/** Open market: best players first; cap space, the mid-level exception, or the minimum. */
export function freeAgency(w: World, rng: Rng, me: string, log: (s: string) => void, skip?: string) {
  const cba = w.cba;
  const usedMle = new Set<string>();
  const winPct = new Map((w.last.pro ?? []).map((id, i, a) => [id, 1 - i / Math.max(1, a.length - 1)]));
  const fas = w.fa.map(id => w.players[id]).filter(p => p && p.id !== me).sort((a, b) => ovr(b) - ovr(a));
  for (const p of fas) {
    const ask = F.marketValue(cba, ovr(p), p.age, p.yos);
    let best: { t: WTeam; amt: number; kind: F.Contract['kind']; v: number } | null = null;
    for (const t of w.teams.pro) {
      const n = t.roster.length;
      if (n >= 15 || t.id === skip) continue;
      const space = cba.cap - payroll(w, t);
      const worst = Math.min(...playersOf(w, t).map(ovr));
      let amt = 0, kind: F.Contract['kind'] = 'std';
      if (space >= ask * 0.7) amt = Math.min(ask, space);
      else if (!usedMle.has(t.id) && ask > F.minSalary(cba, p.yos) * 1.5 && payroll(w, t) < F.taxLine(cba) * t.spend) { amt = Math.min(ask, F.mle(cba)); kind = 'mle'; }
      else if (n < 13 || ovr(p) > worst + 2) { amt = F.minSalary(cba, p.yos); kind = 'min'; }
      if (!amt) continue;
      const v = amt * rng.range(0.9, 1.1) * (1 + 0.15 * (winPct.get(t.id) ?? 0.5));
      if (!best || v > best.v) best = { t, amt, kind, v };
    }
    if (!best) continue;
    if (best.amt < ask * 0.6 && p.age < 30 && ovr(p) >= 82 && rng.chance(0.5)) continue; // holds out for a better deal
    if (best.kind === 'mle') usedMle.add(best.t.id);
    join(w, p, best.t);
    p.c = { amt: best.amt, yrs: best.kind === 'min' ? rng.int(1, 2) : F.contractYears(p.age, ovr(p), rng), kind: best.kind === 'std' ? F.kindFor(cba, best.amt, p.yos) : best.kind };
    if (ovr(p) >= 86) log(`${p.name} signs with ${best.t.name}: ${p.c.yrs} yrs, ${F.money(best.amt)}/yr.`);
  }
  // cut down to 15: cheap, low-value players go first (big contracts are kept)
  for (const t of w.teams.pro) {
    const val = (p: WPlayer) => ovr(p) + Math.max(0, p.pot - ovr(p)) * (p.age <= 23 ? 0.4 : 0) + ((p.c?.amt ?? 0) > F.minSalary(cba, 0) * 2.5 ? 50 : 0);
    while (t.roster.length > 15 && t.id !== skip) {
      const cut = playersOf(w, t).filter(p => p.id !== me).sort((a, b) => val(a) - val(b))[0];
      remove(w, cut.id); delete cut.c; w.fa.push(cut.id);
    }
  }
  fillRosters(w, rng, me);
}

/** Every pro team needs at least 13: best free agent, or a journeyman off the street. */
export function fillRosters(w: World, rng: Rng, me: string) {
  const cba = w.cba;
  for (const t of w.teams.pro) {
    while (t.roster.length < 13) {
      const id = w.fa.filter(x => x !== me).sort((a, b) => ovr(w.players[b]) - ovr(w.players[a]))[0];
      const p = id ? w.players[id] : newProspect(w, rng, 'pro', rng.int(23, 30), -8, null, 0);
      p.lv = 'pro'; if (!id) p.pot = ovr(p) + 1;
      join(w, p, t);
      p.c = { amt: F.minSalary(cba, p.yos), yrs: 1, kind: 'min' };
    }
  }
}

/** Player history as readable per-game lines. */
export function historyLines(p: WPlayer) {
  return p.h.map(([y, lv, t, gp, min, pts, reb, ast, stl, blk, fgm, fga, tpm, tpa, ftm, fta, o]) => ({
    y, lv: LV[lv], t, gp, o, min: gp ? min / gp : 0, pts: gp ? pts / gp : 0, reb: gp ? reb / gp : 0, ast: gp ? ast / gp : 0,
    stl: gp ? stl / gp : 0, blk: gp ? blk / gp : 0, fg: fga ? fgm / fga : 0, tp: tpa ? tpm / tpa : 0, ft: fta ? ftm / fta : 0,
  }));
}
