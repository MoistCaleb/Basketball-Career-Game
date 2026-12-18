import { genPlayer, ovr } from '../sim/generate';
import { Rng } from '../sim/rng';
import type { Level, Player, Pos, RatingKey } from '../sim/types';
import { newLeague, rating, standings, team, POSITIONS_ORDER, type Game, type League } from '../league/league';
import { ceilFloor, ceilOvr, dailyGrowth, initDev, newSeasonDev, offseason, scoutRange, type Dev } from './dev';

export type Archetype = 'shot' | 'sniper' | 'slasher' | 'playmaker' | 'lockdown' | 'twoway' | 'stretch' | 'post' | 'protector';
export const ARCHETYPES: Record<Archetype, { label: string; desc: string; pos: Pos[]; keys: RatingKey[] }> = {
  shot: { label: 'Shot Creator', desc: 'Scores off the dribble from anywhere', pos: ['PG', 'SG', 'SF'], keys: ['mid', 'handle', 'three'] },
  sniper: { label: 'Sharpshooter', desc: 'Lights-out from three', pos: ['PG', 'SG', 'SF', 'PF'], keys: ['three', 'ft', 'mid'] },
  slasher: { label: 'Slasher', desc: 'Attacks the rim, finishes through contact', pos: ['PG', 'SG', 'SF'], keys: ['ins', 'spd', 'handle'] },
  playmaker: { label: 'Playmaker', desc: 'Runs the offense, finds teammates', pos: ['PG', 'SG'], keys: ['pass', 'handle', 'iq'] },
  lockdown: { label: 'Lockdown Defender', desc: 'Shuts down the other team’s best scorer', pos: ['PG', 'SG', 'SF'], keys: ['perD', 'stl', 'spd'] },
  twoway: { label: 'Two-Way Wing', desc: 'Balanced scorer and defender', pos: ['SG', 'SF', 'PF'], keys: ['perD', 'three', 'ins'] },
  stretch: { label: 'Stretch Big', desc: 'Pulls bigs out to the arc', pos: ['PF', 'C'], keys: ['three', 'mid', 'dreb'] },
  post: { label: 'Post Scorer', desc: 'Footwork and touch on the block', pos: ['PF', 'C'], keys: ['ins', 'oreb', 'iq'] },
  protector: { label: 'Rim Protector', desc: 'Blocks shots and owns the glass', pos: ['PF', 'C'], keys: ['blk', 'intD', 'dreb'] },
};
export { GROUPS } from './groups';
import { GROUPS } from './groups';
export const HEIGHTS: Record<Pos, [number, number]> = { PG: [70, 77], SG: [73, 79], SF: [76, 81], PF: [78, 83], C: [80, 87] };
export const BONUS_POINTS = 10;

export interface CreateInput { first: string; last: string; num: number; pos: Pos; height: number; arch: Archetype; alloc: Record<string, number> }

export interface SeasonLine { season: number; age: number; level: Level; team: string; color: string; gp: number; min: number; pts: number; reb: number; ast: number; ovr: number; rec: string; result: string }

export type Step = 'season' | 'recruit' | 'collegeChoice' | 'draft' | 'proChoice' | 'ineligible' | 'retired';
export interface Career {
  v: 1; seed: number; season: number;
  player: Player; potential: number; arch: Archetype;
  level: Level; yearAtLevel: number; teamIdx: number;
  league: League; step: Step; history: SeasonLine[]; dev: Dev;
  offers?: { idx: number; name: string; color: string; stars: number; role: string }[];
  nextSeed?: number;
  draft?: { pick: number | null; team: string };
  news: string[];
}

const GPW: Record<Level, number> = { hs: 2, college: 2.2, pro: 3.5 };
export const gamesPerWeek = (l: Level) => GPW[l];
const clamp = (v: number) => Math.max(20, Math.min(99, Math.round(v)));
const grade = ['F', 'D', 'D+', 'C-', 'C', 'C+', 'B-', 'B', 'B+', 'A-', 'A', 'A+'];
/** Scout's read on potential: a fuzzy letter grade. */
export const potentialGrade = (p: number) => grade[Math.max(0, Math.min(11, Math.round((p - 60) / 3.4)))];
/** What scouts say about potential: a grade range that narrows over time. */
export const scoutGrade = (c: Pick<Career, 'potential' | 'dev' | 'player'>) => {
  const [lo, hi] = scoutRange(c.potential, c.dev, c.player.age);
  const a = potentialGrade(lo), b = potentialGrade(hi);
  return a === b ? a : `${a} to ${b}`;
};

/** Build the player from creation choices (a 14-year-old freshman). */
export function buildPlayer(inp: CreateInput, seed: number): { player: Player; potential: number } {
  const rng = new Rng(seed);
  const p = genPlayer(rng, 'hs', inp.pos, -5, inp.num);
  // smooth out generation noise so choices matter more than luck
  const base = genPlayer(new Rng(seed + 1), 'hs', inp.pos, -5, inp.num);
  (Object.keys(p.r) as RatingKey[]).forEach(k => (p.r[k] = clamp((p.r[k] + base.r[k]) / 2)));
  const hAdj = inp.height - (HEIGHTS[inp.pos][0] + HEIGHTS[inp.pos][1]) / 2; // taller: better inside, slower
  p.r.ins = clamp(p.r.ins + hAdj); p.r.blk = clamp(p.r.blk + hAdj * 1.5); p.r.dreb = clamp(p.r.dreb + hAdj); p.r.oreb = clamp(p.r.oreb + hAdj);
  p.r.spd = clamp(p.r.spd - hAdj * 1.2); p.r.handle = clamp(p.r.handle - hAdj * 0.8);
  for (const k of ARCHETYPES[inp.arch].keys) p.r[k] = clamp(p.r[k] + 7);
  for (const g of GROUPS) for (const k of g.keys) p.r[k] = clamp(p.r[k] + (inp.alloc[g.key] ?? 0) * 2);
  Object.assign(p, { id: 'me', name: `${inp.first.trim() || 'Rookie'} ${inp.last.trim() || 'Player'}`, num: inp.num, pos: inp.pos, height: inp.height, age: 14 });
  const potential = Math.round(Math.max(64, Math.min(86, rng.normal(74, 5)))); // natural talent; work moves the real ceiling
  return { player: p, potential };
}

export function newCareer(inp: CreateInput, hsTeamIdx: number, seed = Math.floor(Math.random() * 2 ** 31)): Career {
  const { player, potential: talent } = buildPlayer(inp, seed);
  const dev = initDev(player, talent, new Rng(seed + 99));
  const potential = ceilOvr(player, dev);
  const leagueSeed = (seed * 7 + 1) >>> 0;
  return {
    v: 1, seed, season: 1, player, potential, arch: inp.arch, level: 'hs', yearAtLevel: 1, teamIdx: hsTeamIdx,
    league: newLeague('hs', leagueSeed, { player, teamIdx: hsTeamIdx }), step: 'season', history: [],
    dev,
    news: [`${player.name} begins freshman year.`],
  };
}

/** Preview of a league (for picking a high school or college). */
export const previewLeague = (level: Level, seed: number) => newLeague(level, seed);

export const myTeam = (c: Career) => c.league.teams[c.teamIdx];
const YEAR = ['Freshman', 'Sophomore', 'Junior', 'Senior'];
export function stageLabel(c: Career) {
  if (c.step === 'retired') return 'Retired';
  if (c.level === 'pro') return `Pro · Year ${c.yearAtLevel}`;
  return `${c.level === 'hs' ? 'High school' : 'College'} · ${YEAR[c.yearAtLevel - 1]}`;
}

function seasonResult(lg: League, teamId: string): string {
  if (lg.champ === teamId) return 'Champion';
  for (const b of [...lg.brackets].reverse()) {
    for (let r = b.rounds.length - 1; r >= 0; r--) {
      const s = b.rounds[r].find(x => x.a === teamId || x.b === teamId);
      if (s) return b.champ === teamId ? `Won ${b.name.toLowerCase()}` : `Lost in ${b.roundNames[r].toLowerCase()}${b.id.startsWith('ct') ? ' (conf.)' : ''}`;
    }
  }
  return 'Missed postseason';
}

/** Close out the season: log it, develop, age, and decide the next step. */
export function finishSeason(c: Career) {
  const lg = c.league, t = myTeam(c), s = lg.stats['me'], r = lg.rec[t.id];
  const rng = new Rng(c.seed + c.season * 101);
  c.history.push({
    season: c.season, age: c.player.age, level: c.level, team: t.name, color: t.color,
    gp: s?.gp ?? 0, min: s ? s.min / s.gp : 0, pts: s ? s.pts / s.gp : 0, reb: s ? s.reb / s.gp : 0, ast: s ? s.ast / s.gp : 0,
    ovr: ovr(c.player), rec: `${r.w}-${r.l}`, result: seasonResult(lg, t.id),
  });
  const before = ovr(c.player);
  const off = offseason(c.player, c.dev, c.potential, rng);
  c.potential = off.potential;
  c.player.age++;
  c.news.unshift(...off.news, `Offseason: ${c.player.name} ${ovr(c.player) >= before ? 'improves' : 'slips'} to ${ovr(c.player)} OVR (${ovr(c.player) - before >= 0 ? '+' : ''}${ovr(c.player) - before}) over the summer.`);

  if (c.level === 'hs') {
    if (c.yearAtLevel < 4) return startSeason(c, 'hs', c.teamIdx, c.yearAtLevel + 1);
    makeOffers(c);
    c.step = 'recruit';
  } else if (c.level === 'college') {
    const g = c.dev.gpa;
    if (g < 2.0 && rng.chance(Math.min(1, (2.0 - g) / 0.5 + 0.2))) {
      c.step = 'ineligible';
      c.news.unshift(`Academically ineligible (GPA ${g.toFixed(2)}). Scholarship revoked.`);
    } else c.step = c.yearAtLevel >= 4 ? 'draft' : 'collegeChoice';
  } else {
    const o = ovr(c.player);
    if (c.player.age >= 40 || o < 56) { c.step = 'retired'; c.news.unshift(o < 56 ? 'No team offers a contract. Career over.' : 'Father Time wins. Career over.'); }
    else c.step = 'proChoice';
  }
}

export function startSeason(c: Career, level: Level, teamIdx: number, yearAtLevel: number, seed?: number) {
  c.season++; c.level = level; c.teamIdx = teamIdx; c.yearAtLevel = yearAtLevel;
  c.player.id = 'me';
  c.player.inj = c.dev.injury ? 1 : 0;
  if (level === 'pro') { ceilFloor(c.player, c.dev, 82); c.potential = ceilOvr(c.player, c.dev); }
  if (level === 'college' && yearAtLevel === 1) c.dev.gpa = 3.0;
  c.league = newLeague(level, seed ?? ((c.seed + c.season * 7919) >>> 0), { player: c.player, teamIdx });
  c.step = 'season';
  newSeasonDev(c.dev);
}

/** After each sim day: develop, roll injuries, sync the league copy of the player. */
export function afterDay(c: Career, played: Game[]) {
  const lg = c.league, t = myTeam(c);
  const teamPlayed = played.some(g => g.home === t.id || g.away === t.id);
  const games = lg.days.length;
  const rng = new Rng((c.seed ^ (c.season * 7919 + lg.day * 104729)) >>> 0);
  const s = lg.stats['me'];
  const before = ovr(c.player);
  const news = dailyGrowth(c.player, c.dev, s && { gp: s.gp, min: s.min, pts: s.pts, reb: s.reb, ast: s.ast, stl: s.stl, blk: s.blk, tpm: s.tpm }, games, teamPlayed, rng, GPW[c.level], c.level);
  if (ovr(c.player) > before) news.push(`Up to ${ovr(c.player)} OVR.`);
  c.news.unshift(...news.reverse());
  c.news.length = Math.min(c.news.length, 40);
  syncPlayer(c);
}

function syncPlayer(c: Career) {
  const t = myTeam(c), i = t.players.findIndex(p => p.id === 'me');
  if (i < 0) return;
  const lp = t.players[i];
  lp.r = { ...c.player.r }; lp.height = c.player.height; lp.inj = c.dev.injury ? 1 : 0;
  const slot = POSITIONS_ORDER.indexOf(lp.pos);
  if (i >= 5 && ovr(lp) > ovr(t.players[slot])) { [t.players[slot], t.players[i]] = [lp, t.players[slot]]; c.news.unshift('Promoted to the starting lineup.'); }
}

function makeOffers(c: Career) {
  const seed = (c.seed + 424242) >>> 0;
  const lg = previewLeague('college', seed);
  const o = ovr(c.player);
  // a prospect gets looks from programs around his level; stronger players draw stronger programs
  const ranked = lg.teams.map((t, idx) => ({ idx, t, r: rating(t) })).sort((a, b) => b.r - a.r);
  const target = Math.max(0, Math.min(ranked.length - 1, Math.round((62 - o) * 4 + 30)));
  const rng = new Rng(seed);
  const picks = new Set<number>();
  for (let i = 0; i < 12 && picks.size < 5; i++) picks.add(Math.max(0, Math.min(ranked.length - 1, target + rng.int(-12, 14))));
  c.nextSeed = seed;
  c.offers = [...picks].sort((a, b) => a - b).map(k => {
    const { idx, t } = ranked[k];
    const starterOvr = Math.min(...t.players.slice(0, 5).map(ovr));
    const role = o >= starterOvr + 2 ? 'Starter' : o >= starterOvr - 3 ? 'Rotation' : 'Bench';
    const pctile = k / ranked.length;
    return { idx, name: t.name, color: t.color, stars: pctile < 0.1 ? 5 : pctile < 0.3 ? 4 : pctile < 0.6 ? 3 : pctile < 0.85 ? 2 : 1, role };
  });
  c.news.unshift(`${c.offers.length} college offers are in.`);
}

export function chooseCollege(c: Career, idx: number) {
  const name = c.offers!.find(o => o.idx === idx)!.name;
  c.news.unshift(`${c.player.name} commits to ${name}.`);
  startSeason(c, 'college', idx, 1, c.nextSeed);
  c.offers = undefined;
}

export function returnToSchool(c: Career) { startSeason(c, 'college', c.teamIdx, c.yearAtLevel + 1); }

/** Enter the draft: rank against a prospect pool, pick order = worst teams first. */
export function enterDraft(c: Career) {
  const seed = (c.seed + c.season * 31337) >>> 0;
  const rng = new Rng(seed);
  const lg = previewLeague('pro', seed);
  const order = lg.teams.map((t, idx) => ({ idx, r: rating(t) })).sort((a, b) => a.r - b.r).map(x => x.idx);
  const age = c.player.age;
  const score = ovr(c.player) + (c.potential - ovr(c.player)) * 0.45 - (age - 19) * 1.2;
  const pool = Array.from({ length: 80 }, () => rng.normal(62, 4.5));
  const pick = pool.filter(x => x > score).length + 1;
  const drafted = pick <= 60;
  const teamIdx = drafted ? order[(pick - 1) % 30] : order[rng.int(0, 29)];
  const name = lg.teams[teamIdx].name;
  c.draft = { pick: drafted ? pick : null, team: name };
  c.news.unshift(drafted ? `Drafted ${pick}${['th', 'st', 'nd', 'rd'][pick % 10 < 4 && Math.floor(pick / 10) !== 1 ? pick % 10 : 0]} overall by the ${name}.` : `Undrafted. Signs a two-way deal with the ${name}.`);
  startSeason(c, 'pro', teamIdx, 1, seed);
}

/** Lost the scholarship: straight to the pros on a two-way deal. */
export function signTwoWay(c: Career) {
  const seed = (c.seed + c.season * 31337) >>> 0;
  const lg = previewLeague('pro', seed);
  const idx = new Rng(seed).int(0, lg.teams.length - 1);
  c.draft = { pick: null, team: lg.teams[idx].name };
  c.news.unshift(`Signs a two-way contract with the ${lg.teams[idx].name}.`);
  startSeason(c, 'pro', idx, 1, seed);
}

export function nextProSeason(c: Career) { startSeason(c, 'pro', c.teamIdx, c.yearAtLevel + 1); }
export function retire(c: Career) { c.step = 'retired'; c.news.unshift(`${c.player.name} retires after ${c.history.filter(h => h.level === 'pro').length} pro seasons.`); }

export function careerTotals(c: Career, level?: Level) {
  const h = c.history.filter(x => !level || x.level === level);
  const gp = h.reduce((a, x) => a + x.gp, 0);
  const tot = (k: 'pts' | 'reb' | 'ast') => h.reduce((a, x) => a + x[k] * x.gp, 0);
  return { seasons: h.length, gp, pts: gp ? tot('pts') / gp : 0, reb: gp ? tot('reb') / gp : 0, ast: gp ? tot('ast') / gp : 0, titles: h.filter(x => x.result === 'Champion').length };
}

export { standings, team };

const KEY = 'bcg-career-v1';
export function saveCareer(c: Career) { try { localStorage.setItem(KEY, JSON.stringify(c)); } catch { /* storage unavailable */ } }
export function loadCareer(): Career | null {
  try {
    const s = localStorage.getItem(KEY);
    if (!s) return null;
    const c: Career = JSON.parse(s);
    c.dev ??= initDev(c.player, c.potential, new Rng(c.seed + 99)); // saves from before development existed
    c.dev.intensity ??= 'normal'; c.dev.school ??= 'some'; c.dev.gpa ??= 3; c.dev.work ??= 0; c.dev.workDays ??= 0;
    return c;
  } catch { return null; }
}
export function clearCareer() { try { localStorage.removeItem(KEY); } catch { /* ignore */ } }
