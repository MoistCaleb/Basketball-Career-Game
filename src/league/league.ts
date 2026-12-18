import { CONFIGS, simulateGame } from '../sim/engine';
import { genTeam, ovr } from '../sim/generate';
import { Rng } from '../sim/rng';
import { POSITIONS, type GameEvent, type GameResult, type Tactic, type Level, type Player, type Team } from '../sim/types';

export interface Game { id: string; home: string; away: string; seed: number; score?: [number, number]; ot?: boolean; /** live game plans [home, away] */ tac?: [Tactic[]?, Tactic[]?] }
export interface Series { id: string; a: string | null; b: string | null; sa?: number; sb?: number; wa: number; wb: number; need: number; games: Game[] }
export interface Bracket { id: string; name: string; roundNames: string[]; rounds: Series[][]; champ?: string }
export interface Conf { name: string; teams: string[] }
export interface Rec { w: number; l: number; cw: number; cl: number; pf: number; pa: number; strk: number }
export interface Totals { gp: number; min: number; pts: number; reb: number; ast: number; stl: number; blk: number; tov: number; fgm: number; fga: number; tpm: number; tpa: number; ftm: number; fta: number; pm?: number; oreb?: number; pf?: number }
/** One game for a tracked player: [day, opp abbr, home 1/0, won 1/0, team pts, opp pts, min, pts, reb, ast, stl, blk, tov, fgm, fga, tpm, tpa, ftm, fta, pm, playoff 1/0, game-winner 1/0, clutch makes] */
export type LogRow = [number, string, number, number, number, number, number, number, number, number, number, number, number, number, number, number, number, number, number, number, number, number?, number?];
export type Phase = 'regular' | 'conf' | 'playoffs' | 'done';

export interface League {
  v: 1; level: Level; seed: number; year: number;
  teams: Team[]; confs: Conf[];
  days: Game[][]; day: number; phase: Phase;
  rec: Record<string, Rec>; stats: Record<string, Totals>;
  brackets: Bracket[]; champ?: string;
  /** single-game highs this season: stat -> [value, player id, name, team abbr] */
  best?: Record<string, [number, string, string, string]>;
  /** injuries this season: [day, player id, games] */
  inj?: [number, string, number][];
  /** calendar day of the All-Star Game (pro), games per team */
  asd?: number; gpt?: number;
  /** a player whose every game is logged (the user) */
  track?: string; log?: LogRow[];
}
export const GAME_STATS = ['pts', 'reb', 'ast', 'stl', 'blk', 'tpm'] as const;

export const POSITIONS_ORDER = POSITIONS;
export const LEVEL_NAME: Record<Level, string> = { hs: 'High School', college: 'College', pro: 'Pro' };

const hash = (s: string) => { let h = 2166136261; for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return h >>> 0; };
const gameSeed = (lg: League, id: string) => (hash(id) ^ Math.imul(lg.seed, 2654435761)) >>> 0;

/** Circle-method round robin: rounds of [home, away] pairs. */
function roundRobin(ids: string[]): [string, string][][] {
  const a = ids.length % 2 ? [...ids, ''] : [...ids];
  const n = a.length, rounds: [string, string][][] = [];
  for (let r = 0; r < n - 1; r++) {
    const pairs: [string, string][] = [];
    for (let i = 0; i < n / 2; i++) {
      const x = a[i], y = a[n - 1 - i];
      if (x && y) pairs.push(r % 2 ? [y, x] : [x, y]);
    }
    rounds.push(pairs);
    a.splice(1, 0, a.pop()!);
  }
  return rounds;
}
const flip = (rs: [string, string][][]) => rs.map(r => r.map(([h, a]) => [a, h] as [string, string]));

/** Put a player on a team: replaces the weakest bench player at his position, starts if better than the starter. */
export function insertPlayer(t: Team, p: Player) {
  const slot = POSITIONS.indexOf(p.pos);
  let worst = -1;
  t.players.forEach((q, i) => { if (i >= 5 && q.pos === p.pos && (worst < 0 || ovr(q) < ovr(t.players[worst]))) worst = i; });
  if (worst < 0) worst = t.players.length - 1;
  if (t.players.some(q => q.num === p.num)) t.players.find(q => q.num === p.num)!.num = 99 - p.num % 50;
  t.players[worst] = p;
  if (ovr(p) > ovr(t.players[slot])) [t.players[slot], t.players[worst]] = [p, t.players[slot]];
}

export function newLeague(level: Level, seed = Math.floor(Math.random() * 2 ** 31), me?: { player: Player; teamIdx: number }): League {
  const rng = new Rng(seed);
  const n = level === 'pro' ? 30 : level === 'college' ? 80 : 16;
  const used = new Set<string>();
  const spread = level === 'pro' ? [-6, 6] : [-10, 8];
  const teams = Array.from({ length: n }, (_, i) => genTeam(rng, level, rng.int(spread[0], spread[1]), i, used));
  if (me) insertPlayer(teams[me.teamIdx], structuredClone(me.player));
  return makeLeague(level, seed, teams, rng);
}

/** Schedule a season for existing teams (team order defines conferences). */
export function makeLeague(level: Level, seed: number, teams: Team[], rng = new Rng(seed ^ 0x2545f491), year = 1): League {
  const ids = teams.map(t => t.id);
  let confs: Conf[];
  let rounds: [string, string][][] = [];
  if (level === 'pro') {
    confs = [{ name: 'East', teams: ids.slice(0, 15) }, { name: 'West', teams: ids.slice(15) }];
    const rr = roundRobin(ids);
    rounds = [...rr, ...flip(rr), ...rr.slice(0, 24)];
    for (let i = rounds.length - 1; i > 0; i--) { const j = rng.int(0, i); [rounds[i], rounds[j]] = [rounds[j], rounds[i]]; }
  } else if (level === 'college') {
    const names = ['Coastal', 'Mountain', 'Prairie', 'Atlantic', 'Valley', 'Northern', 'Southern', 'Lakes'];
    confs = names.map((name, c) => ({ name, teams: ids.slice(c * 10, c * 10 + 10) }));
    for (let d = 0; d < 12; d++) { // non-conference: random cross-conference pairings
      let best: [string, string][] = [];
      for (let tries = 0; tries < 30; tries++) {
        const sh = [...ids]; for (let i = sh.length - 1; i > 0; i--) { const j = rng.int(0, i); [sh[i], sh[j]] = [sh[j], sh[i]]; }
        const pairs: [string, string][] = []; for (let i = 0; i < sh.length; i += 2) pairs.push([sh[i], sh[i + 1]]);
        best = pairs;
        if (pairs.every(([a, b]) => Math.floor(ids.indexOf(a) / 10) !== Math.floor(ids.indexOf(b) / 10))) break;
      }
      rounds.push(best);
    }
    const per = confs.map(c => { const rr = roundRobin(c.teams); return [...rr, ...flip(rr)]; });
    for (let d = 0; d < per[0].length; d++) rounds.push(per.flatMap(p => p[d]));
  } else {
    confs = [{ name: 'District A', teams: ids.slice(0, 8) }, { name: 'District B', teams: ids.slice(8) }];
    for (let r = 0; r < 8; r++) rounds.push(Array.from({ length: 8 }, (_, i) => (r % 2 ? [ids[8 + (i + r) % 8], ids[i]] : [ids[i], ids[8 + (i + r) % 8]]) as [string, string]));
    const per = confs.map(c => { const rr = roundRobin(c.teams); return [...rr, ...flip(rr)]; });
    for (let d = 0; d < per[0].length; d++) rounds.push(per.flatMap(p => p[d]));
  }
  const lg: League = {
    v: 1, level, seed, year, teams, confs, days: [], day: 0, phase: 'regular',
    rec: Object.fromEntries(ids.map(id => [id, { w: 0, l: 0, cw: 0, cl: 0, pf: 0, pa: 0, strk: 0 }])), stats: {}, brackets: [],
  };
  // spread the rounds over a real calendar: pro teams play every other day or so (with back-to-backs),
  // college and high school about twice a week; empty days are for practice and travel
  const cal: [string, string][][] = [];
  const put = (d: number, g: [string, string]) => { while (cal.length <= d) cal.push([]); cal[d].push(g); };
  let d = 0;
  rounds.forEach((r, i) => {
    if (level === 'pro') {
      for (const g of r) put(d + (rng.chance(0.5) ? 1 : 0), g);
      d += 2;
      if (i === Math.floor(rounds.length / 2) - 1) { lg.asd = d + 2; d += 5; } // All-Star break
    } else { for (const g of r) put(d, g); d += i % 2 ? 4 : 3; }
  });
  lg.gpt = rounds.length;
  lg.days = cal.map((r, d) => r.map(([home, away], k) => { const id = `d${d}g${k}`; return { id, home, away, seed: gameSeed(lg, id) }; }));
  return lg;
}

export const allStarDay = (lg: League) => lg.asd ?? Math.round(lg.days.length * 0.5);
export const gamesPerTeam = (lg: League) => lg.gpt ?? lg.days.length;
/** What a team does on a regular-season calendar day: play (at venue), or an off day. */
export function teamDay(lg: League, id: string, d: number): { g?: Game; venue?: string } {
  const g = lg.days[d]?.find(x => x.home === id || x.away === id);
  return g ? { g, venue: g.home } : {};
}
export const team = (lg: League, id: string) => lg.teams.find(t => t.id === id)!;
export const rating = (t: Team) => t.players.slice(0, 8).reduce((a, p) => a + ovr(p), 0) / 8;
export const confOf = (lg: League, id: string) => lg.confs.find(c => c.teams.includes(id))!;
const pct = (r: Rec) => (r.w + r.l ? r.w / (r.w + r.l) : 0);

/** Teams of a conference (or the whole league) best-first. */
export function standings(lg: League, ids = lg.teams.map(t => t.id)) {
  return [...ids].sort((a, b) => pct(lg.rec[b]) - pct(lg.rec[a]) || (lg.rec[b].pf - lg.rec[b].pa) - (lg.rec[a].pf - lg.rec[a].pa));
}

/** Games to play on the current day. */
export function todayGames(lg: League): { game: Game; series?: Series; bracket?: Bracket }[] {
  if (lg.phase === 'regular') return (lg.days[lg.day] ?? []).map(game => ({ game }));
  if (lg.phase === 'done') return [];
  const out: { game: Game; series: Series; bracket: Bracket }[] = [];
  for (const b of lg.brackets) {
    if (b.champ) continue;
    const round = b.rounds[b.rounds.length - 1];
    for (const s of round) {
      if (!s.a || !s.b || s.wa >= s.need || s.wb >= s.need) continue;
      const n = s.games.length;
      const aHome = s.need === 1 ? true : [0, 1, 4, 6].includes(n);
      const id = `${s.id}g${n}`;
      out.push({ game: { id, home: aHome ? s.a : s.b, away: aHome ? s.b : s.a, seed: gameSeed(lg, id) }, series: s, bracket: b });
    }
  }
  return out;
}

export function simGame(lg: League, g: Game): GameResult {
  const h = team(lg, g.home), a = team(lg, g.away);
  return simulateGame(g.tac?.[0] ? { ...h, tactics: g.tac[0] } : h, g.tac?.[1] ? { ...a, tactics: g.tac[1] } : a, g.seed, CONFIGS[lg.level]);
}

/** Record a finished game (regular season or playoff). */
export function record(lg: League, item: { game: Game; series?: Series }, res: GameResult) {
  const g = item.game;
  bests(lg, res);
  logGame(lg, g, res, !!item.series);
  injuries(lg, g, res);
  g.score = res.score; g.ot = res.events[res.events.length - 1].period > res.config.periods;
  const homeWon = res.score[0] > res.score[1];
  if (item.series) {
    const s = item.series;
    s.games.push(g);
    const winner = homeWon ? g.home : g.away;
    if (winner === s.a) s.wa++; else s.wb++;
    return;
  }
  const sameConf = confOf(lg, g.home) === confOf(lg, g.away);
  ([[g.home, 0], [g.away, 1]] as const).forEach(([id, k]) => {
    const r = lg.rec[id], won = (k === 0) === homeWon;
    if (won) { r.w++; if (sameConf) r.cw++; r.strk = r.strk > 0 ? r.strk + 1 : 1; }
    else { r.l++; if (sameConf) r.cl++; r.strk = r.strk < 0 ? r.strk - 1 : -1; }
    r.pf += res.score[k]; r.pa += res.score[1 - k];
  });
  for (const [pid, s] of Object.entries(res.box)) {
    if (!s.min) continue;
    const t = (lg.stats[pid] ??= { gp: 0, min: 0, pts: 0, reb: 0, ast: 0, stl: 0, blk: 0, tov: 0, fgm: 0, fga: 0, tpm: 0, tpa: 0, ftm: 0, fta: 0 });
    t.gp++; t.min += s.min; t.pts += s.pts; t.reb += s.oreb + s.dreb; t.ast += s.ast; t.stl += s.stl; t.blk += s.blk; t.tov += s.tov;
    t.fgm += s.fgm; t.fga += s.fga; t.tpm += s.tpm; t.tpa += s.tpa; t.ftm += s.ftm; t.fta += s.fta;
    t.pm = (t.pm ?? 0) + (s.pm ?? 0); t.oreb = (t.oreb ?? 0) + s.oreb; t.pf = (t.pf ?? 0) + s.pf;
  }
}

function logGame(lg: League, g: Game, res: GameResult, playoff: boolean) {
  const id = lg.track, s = id && res.box[id];
  if (!s || !s.min) return;
  const k = res.teams[0].players.some(p => p.id === id) ? 0 : 1;
  const opp = res.teams[1 - k].abbr;
  (lg.log ??= []).push([lg.day, opp, k === 0 ? 1 : 0, res.score[k] > res.score[1 - k] ? 1 : 0, res.score[k], res.score[1 - k], s.min, s.pts, s.oreb + s.dreb, s.ast, s.stl, s.blk, s.tov, s.fgm, s.fga, s.tpm, s.tpa, s.ftm, s.fta, s.pm ?? 0, playoff ? 1 : 0, gameWinner(res, k, id) ? 1 : 0, clutchMakes(res, k, id)]);
}
/** Made shots in the last two minutes of regulation or overtime with the game within five. */
export function clutchMakes(res: GameResult, k: 0 | 1, id: string) {
  const { periods, periodSec, otSec } = res.config;
  const endOf = (per: number) => (per <= periods ? per * periodSec : periods * periodSec + (per - periods) * otSec);
  return res.events.filter(e => e.type === 'shot' && e.made && e.p === id && e.period >= periods && endOf(e.period) - e.t <= 120
    && Math.abs((e.score[k] - (e.pts ?? 0)) - e.score[1 - k]) <= 5).length;
}
/** Did this player hit the shot that put his team ahead for good in the last 5 seconds? */
export function gameWinner(res: GameResult, k: 0 | 1, id: string) {
  if (res.score[k] <= res.score[1 - k]) return false;
  const ev = res.events, end = ev[ev.length - 1].t;
  let go: GameEvent | undefined, prev = 0;
  for (const e of ev) {
    const lead = Math.sign(e.score[k] - e.score[1 - k]);
    if (lead > 0 && prev <= 0) go = e;
    prev = lead;
  }
  return !!go && go.type === 'shot' && go.p === id && end - go.t <= 5;
}

function bests(lg: League, res: GameResult) {
  lg.best ??= {};
  for (const [pid, s] of Object.entries(res.box)) {
    if (!s.min) continue;
    const t = res.teams.find(x => x.players.some(p => p.id === pid));
    const name = t?.players.find(p => p.id === pid)?.name ?? '';
    const v: Record<string, number> = { pts: s.pts, reb: s.oreb + s.dreb, ast: s.ast, stl: s.stl, blk: s.blk, tpm: s.tpm };
    for (const k of GAME_STATS) if (!lg.best[k] || v[k] > lg.best[k][0]) lg.best[k] = [v[k], pid, name, t?.abbr ?? ''];
  }
}

/** Anyone who plays can get hurt; injured players heal one game at a time. The user's injuries come from the career system. */
function injuries(lg: League, g: Game, res: GameResult) {
  const rng = new Rng((g.seed ^ 0x9e3779b9) >>> 0);
  for (const id of [g.home, g.away]) for (const p of team(lg, id).players) {
    if (p.id === 'me') continue;
    if (p.inj) { p.inj--; continue; }
    const min = res.box[p.id]?.min ?? 0;
    if (min && rng.chance(0.011 * (min / 30))) {
      const roll = rng.next();
      p.inj = roll < 0.6 ? rng.int(1, 3) : roll < 0.9 ? rng.int(4, 14) : rng.int(15, 50);
      (lg.inj ??= []).push([lg.day, p.id, p.inj]);
    }
  }
}

/** How a team's season ended. */
export function seasonResult(lg: League, teamId: string): string {
  if (lg.champ === teamId) return 'Champion';
  for (const b of [...lg.brackets].reverse()) {
    for (let r = b.rounds.length - 1; r >= 0; r--) {
      const s = b.rounds[r].find(x => x.a === teamId || x.b === teamId);
      if (s) return b.champ === teamId ? `Won ${b.name.toLowerCase()}` : `Lost in ${b.roundNames[r].toLowerCase()}${b.id.startsWith('ct') ? ' (conf.)' : ''}`;
    }
  }
  return 'Missed postseason';
}

/** Play every remaining game today, then move the calendar forward. */
export function simDay(lg: League): Game[] {
  const items = todayGames(lg);
  for (const item of items) if (!item.game.score) record(lg, item, simGame(lg, item.game));
  advance(lg);
  return items.map(x => x.game);
}

/** Move to the next day / round / phase once today's games are all played. */
export function advance(lg: League) {
  if (lg.phase === 'regular') {
    if (lg.days[lg.day]?.some(g => !g.score)) return;
    lg.day++;
    if (lg.day >= lg.days.length) startPostseason(lg);
    return;
  }
  if (todayGames(lg).length) { lg.day++; return; } // series still going
  for (const b of lg.brackets) {
    if (b.champ) continue;
    const round = b.rounds[b.rounds.length - 1];
    const winners = round.map(s => (s.wa >= s.need ? s.a! : s.b!));
    const seeds = round.map(s => (s.wa >= s.need ? s.sa : s.sb));
    if (winners.length === 1) { b.champ = winners[0]; continue; }
    const next: Series[] = [];
    for (let i = 0; i < winners.length; i += 2)
      next.push({ id: `${b.id}r${b.rounds.length}s${i / 2}`, a: winners[i], b: winners[i + 1], sa: seeds[i], sb: seeds[i + 1], wa: 0, wb: 0, need: round[0].need, games: [] });
    // higher seed gets home court
    for (const s of next) if ((s.sb ?? 99) < (s.sa ?? 99)) { [s.a, s.b, s.sa, s.sb] = [s.b, s.a, s.sb, s.sa]; }
    b.rounds.push(next);
  }
  lg.day++;
  if (lg.brackets.every(b => b.champ)) {
    if (lg.phase === 'conf') startNational(lg);
    else { lg.phase = 'done'; lg.champ = lg.brackets[lg.brackets.length - 1].champ; }
  }
}

function makeBracket(id: string, name: string, seeded: string[], order: number[], need: number, roundNames: string[], seedNums?: number[]): Bracket {
  const r1: Series[] = [];
  for (let i = 0; i < order.length; i += 2) {
    const ia = order[i] - 1, ib = order[i + 1] - 1;
    r1.push({ id: `${id}r0s${i / 2}`, a: seeded[ia], b: seeded[ib], sa: seedNums?.[ia] ?? ia + 1, sb: seedNums?.[ib] ?? ib + 1, wa: 0, wb: 0, need, games: [] });
  }
  return { id, name, roundNames, rounds: [r1] };
}
const ORDER8 = [1, 8, 4, 5, 3, 6, 2, 7];
const ORDER16 = [1, 16, 8, 9, 5, 12, 4, 13, 6, 11, 3, 14, 7, 10, 2, 15];

function startPostseason(lg: League) {
  lg.day = 0;
  if (lg.level === 'pro') {
    const [e, w] = lg.confs.map(c => standings(lg, c.teams).slice(0, 8));
    const seeded = [...e, ...w], order = [...ORDER8, ...ORDER8.map(x => x + 8)];
    lg.brackets = [makeBracket('po', 'Playoffs', seeded, order, 4, ['First round', 'Conf. semifinals', 'Conf. finals', 'Finals'], [1, 2, 3, 4, 5, 6, 7, 8, 1, 2, 3, 4, 5, 6, 7, 8])];
    lg.phase = 'playoffs';
  } else if (lg.level === 'hs') {
    const [a, b] = lg.confs.map(c => standings(lg, c.teams).slice(0, 4));
    const seeded = [a[0], b[3], a[1], b[2], b[0], a[3], b[1], a[2]];
    lg.brackets = [makeBracket('st', 'State tournament', seeded, [1, 2, 3, 4, 5, 6, 7, 8], 1, ['Quarterfinals', 'Semifinals', 'State final'], [1, 4, 2, 3, 1, 4, 2, 3])];
    lg.phase = 'playoffs';
  } else {
    lg.brackets = lg.confs.map((c, k) => makeBracket(`ct${k}`, `${c.name} tournament`, standings(lg, c.teams).slice(0, 8), ORDER8, 1, ['Quarterfinals', 'Semifinals', 'Final']));
    lg.phase = 'conf';
  }
}

function startNational(lg: League) {
  const champs = lg.brackets.map(b => b.champ!);
  const score = (id: string) => pct(lg.rec[id]) * 100 + rating(team(lg, id)) * 0.6;
  const atLarge = lg.teams.map(t => t.id).filter(id => !champs.includes(id)).sort((a, b) => score(b) - score(a)).slice(0, 64 - champs.length);
  const field = [...champs, ...atLarge].sort((a, b) => score(b) - score(a));
  // S-curve into 4 regions of 16
  const regions: string[][] = [[], [], [], []];
  field.forEach((id, r) => { const s = Math.floor(r / 4), k = s % 2 ? 3 - (r % 4) : r % 4; regions[k][s] = id; });
  const seeded = regions.flat(), order = [0, 1, 2, 3].flatMap(k => ORDER16.map(x => x + k * 16));
  const seedNums = [0, 1, 2, 3].flatMap(() => Array.from({ length: 16 }, (_, i) => i + 1));
  lg.brackets = [...lg.brackets, makeBracket('nt', 'National tournament', seeded, order, 1, ['Round of 64', 'Round of 32', 'Sweet 16', 'Elite 8', 'Final Four', 'Championship'], seedNums)];
  lg.phase = 'playoffs';
}

export function phaseLabel(lg: League) {
  if (lg.phase === 'regular') return `Regular season · Day ${Math.min(lg.day + 1, lg.days.length)} of ${lg.days.length}`;
  if (lg.phase === 'done') return `Season complete · Champion: ${team(lg, lg.champ!).name}`;
  const b = lg.brackets.find(x => !x.champ)!;
  return `${b.name} · ${b.roundNames[b.rounds.length - 1]}`;
}

const KEY = 'bcg-league-v1';
export function save(lg: League) { try { localStorage.setItem(KEY, JSON.stringify(lg)); } catch { /* storage unavailable */ } }
export function load(): League | null { try { const s = localStorage.getItem(KEY); return s ? JSON.parse(s) : null; } catch { return null; } }
export function clearSave() { try { localStorage.removeItem(KEY); } catch { /* ignore */ } }
