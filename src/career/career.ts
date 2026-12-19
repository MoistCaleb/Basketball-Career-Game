import * as Life from './life';
import * as SL from './story';
import * as FN from './fun';
import * as Store from './store';
/** Per-career difficulty: how fast you grow and how hard AI front offices bargain. */
export interface Difficulty { prog: 'easy' | 'normal' | 'hard'; trade: 'soft' | 'normal' | 'tough' }
export const PROG = { easy: 1.25, normal: 1, hard: 0.82 } as const;
export const TRADE_NEED = { soft: 0, normal: 6, tough: 18 } as const;
import * as J from './job';
import { intlTournament, myIntl, summerLeague, INTL_EVERY, type SummerReport } from '../world/events';
import { genPlayer, ovr, personName } from '../sim/generate';
import { Rng } from '../sim/rng';
import type { Level, Player, Pos, RatingKey } from '../sim/types';
import { LEVEL_NAME, rating as leagueRating, allStarDay, gamesPerTeam, teamDay, newLeague, seasonResult, simDay, type LogRow, standings, team, POSITIONS_ORDER, type Game, type League } from '../league/league';
import { devBonus, teamYouth, genWorld, leagueFor, offseason as worldOffseason, playersOf, payroll, recordSeason, teamRating, LV, type World, type WPlayer, type WTeam } from '../world/world';
import * as F from '../world/finance';
import { evalTrade, execTrade, forceTrade, pickKey, tradeWindow } from '../world/trades';
import { runCombine, workout, type Combine } from '../world/prospects';
import { allStar, considerHof, HONOR, hofScore, HOF_LINE } from '../world/awards';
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

export type Step = 'season' | 'recruit' | 'collegeChoice' | 'draft' | 'combine' | 'proChoice' | 'freeAgent' | 'ineligible' | 'retired' | 'job' | 'jobOff';
export interface FaOffer { team: string; name: string; color: string; amt: number; yrs: number; kind: F.Contract['kind']; role: string }
export interface Career {
  v: 2; seed: number; season: number; world: World; earnings: number;
  player: WPlayer; potential: number; arch: Archetype;
  level: Level; yearAtLevel: number; teamIdx: number;
  league: League; step: Step; history: SeasonLine[]; dev: Dev;
  offers?: { idx: number; name: string; color: string; stars: number; role: string }[];
  faOffers?: FaOffer[];
  deadline?: number; allStar?: number;
  /** every game the user played, by season */ logs?: { season: number; lv: Level; team: string; rows: LogRow[] }[];
  combine?: Combine; workouts?: ReturnType<typeof workout>[]; wing?: number;
  life?: Life.Life; story?: SL.Story; slot?: string; diff?: Difficulty;
  job?: J.Job; jobOffers?: J.JobOffer[]; tvOffer?: { net: string; pay: number }; pastJobs?: J.Job[];
  /** summer league and international reports */ summer?: SummerReport[];
  /** 0-100 */ morale?: number; trust?: number; tradeReq?: boolean;
  /** 0-100 schedule fatigue; road games in a row; what the last calendar day was */
  fat?: number; road?: number; dayKind?: DayKind;
  fun?: FN.Fun;
  /** something that should stop 'Next event' simming */
  alert?: string;
  /** the most recent draft, pick by pick, for draft night */
  draftNight?: DraftNight;
  extDeal?: { amt: number; yrs: number; s: number; gone?: boolean };
  neg?: { which: string; s: number; round: number; msg?: string; done?: boolean };
  nextSeed?: number;
  draft?: { pick: number | null; team: string };
  news: string[];
}

const GPW: Record<Level, number> = { hs: 2, college: 2.2, pro: 3.5 };
export const gamesPerWeek = (l: Level) => GPW[l];
export type DayKind = 'game' | 'b2b' | 'train' | 'travel' | 'rest';
const dayOf = (g: Game) => Number(/^d(\d+)g/.exec(g.id)?.[1] ?? -1);
/** Next few calendar days for a team: what's on and where. */
export function upcoming(lg: League, id: string, n = 7) {
  const out: { d: number; g?: Game; kind: DayKind }[] = [];
  if (lg.phase !== 'regular') return out;
  let last = -1;
  for (let d = lg.day - 1; d >= 0 && last < 0; d--) if (teamDay(lg, id, d).g) last = d;
  let venue = last >= 0 ? teamDay(lg, id, last).venue : id;
  for (let d = lg.day; d < lg.days.length && out.length < n; d++) {
    const t = teamDay(lg, id, d);
    if (t.g) { out.push({ d, g: t.g, kind: last === d - 1 ? 'b2b' : 'game' }); last = d; venue = t.venue; continue; }
    const nx = teamDay(lg, id, d + 1);
    out.push({ d, kind: nx.g && nx.venue !== venue && lg.level !== 'hs' ? 'travel' : 'train' });
  }
  return out;
}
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

export function newCareer(inp: CreateInput, hsTeamIdx: number, seed = Math.floor(Math.random() * 2 ** 31), world = genWorld((seed * 7 + 1) >>> 0)): Career {
  const { player, potential: talent } = buildPlayer(inp, seed);
  const dev = initDev(player, talent, new Rng(seed + 99));
  const potential = ceilOvr(player, dev);
  const t = world.teams.hs[hsTeamIdx];
  // the user takes the spot of the weakest freshman
  const ps = playersOf(world, t);
  const out = (ps.filter(p => p.age === 14).length ? ps.filter(p => p.age === 14) : ps).sort((a, b) => ovr(a) - ovr(b))[0];
  t.roster = t.roster.filter(id => id !== out.id); delete world.players[out.id];
  const me: WPlayer = Object.assign(player, { pot: potential, curve: dev.curve, peak: dev.peak, lv: 'hs' as Level, team: t.id, h: [], yos: 0, cy: 0 });
  world.players.me = me; t.roster.push('me');
  return {
    v: 2, seed, season: 1, world, earnings: 0, player: me, potential, arch: inp.arch, level: 'hs', yearAtLevel: 1, teamIdx: hsTeamIdx,
    league: Object.assign(leagueFor(world, 'hs', (seed * 13 + 5) >>> 0), { track: 'me' }), step: 'season', history: [],
    dev,
    news: [`${player.name} begins freshman year at ${t.name}.`],
  };
}

export interface DraftPick { n: number; id: string; name: string; pos: string; age: number; ovr: number; pot: number; from: string; team: string; tname: string; color: string }
export interface DraftNight { y: number; picks: DraftPick[]; me: boolean; seen?: boolean }
export const markDraftSeen = (c: Career) => { if (c.draftNight) c.draftNight.seen = true; };
export type Start = 'standard' | 'late' | 'phenom' | 'overseas' | 'second';
export const STARTS: [Start, string, string][] = [
  ['standard', 'High school freshman', 'The usual road: high school, college, the draft.'],
  ['late', 'Late bloomer', 'Starts raw and undersized for his talent. Grows late and grows a lot.'],
  ['phenom', 'Phenom', 'Already famous at 14. A head start, an early peak, and everyone watching.'],
  ['overseas', 'Overseas pro', 'Played pro ball abroad from 16. Enters the draft at 19.'],
  ['second', 'Second-round pick', 'Drafted late at 21 with a chip on your shoulder. Prove them wrong.'],
];
/** Raise every rating (and its ceiling) until the player reaches a target overall. */
function lift(c: Career, target: number) {
  for (let i = 0; i < 40 && ovr(c.player) < target; i++) for (const k of Object.keys(c.player.r) as RatingKey[]) {
    c.player.r[k] = Math.min(99, c.player.r[k] + 1); c.dev.ceil[k] = Math.min(99, Math.max(c.player.r[k], c.dev.ceil[k] + (i % 3 === 0 ? 1 : 0)));
  }
  c.potential = ceilOvr(c.player, c.dev); c.player.pot = c.potential;
}
/** Apply a starting scenario to a brand-new career. */
export function applyStart(c: Career, kind: Start) {
  const d = c.dev, me = c.player;
  if (kind === 'late') {
    for (const k of Object.keys(me.r) as RatingKey[]) { me.r[k] = Math.max(20, me.r[k] - 4); d.ceil[k] = Math.min(99, d.ceil[k] + 4); }
    d.curve = 'late'; d.peak = 30; me.curve = 'late'; me.peak = 30; d.ethic = Math.max(d.ethic, 1.08);
    c.potential = ceilOvr(me, d); me.pot = c.potential;
    c.news.unshift('Scouts barely notice you. Yet.');
  } else if (kind === 'phenom') {
    for (const k of Object.keys(me.r) as RatingKey[]) { me.r[k] = Math.min(99, me.r[k] + 5); d.ceil[k] = Math.min(99, d.ceil[k] + 2); }
    d.curve = 'early'; d.peak = 25; me.curve = 'early'; me.peak = 25;
    lifeOf(c).fame = 22; c.trust = 40;
    c.potential = ceilOvr(me, d); me.pot = c.potential;
    c.news.unshift('Highlight tapes of you have millions of views. The pressure starts now.');
    moment(c, 'Phenom: the most hyped freshman in the country', 'big');
  } else if (kind === 'overseas') {
    c.news = [];
    me.age = 19; lift(c, 67);
    c.news.unshift(`${me.name} spent three seasons playing pro ball overseas and declares for the draft.`);
    moment(c, 'Turns pro overseas at 16', 'move');
    goToCombine(c); enterDraft(c);
  } else if (kind === 'second') {
    c.news = [];
    me.age = 21; lift(c, 69); d.ethic = Math.max(d.ethic, 1.12);
    moveMe(c, null);
    worldYear(c);
    const rng = new Rng((c.seed + 777) >>> 0);
    const t = c.world.teams.pro[rng.int(0, c.world.teams.pro.length - 1)];
    moveMe(c, t);
    const pick = rng.int(35, 55);
    Object.assign(me, { lv: 'pro', yos: 0, c: { amt: F.rookieScale(c.world.cba, pick), yrs: 2, kind: 'rookie' } });
    c.draft = { pick, team: t.name };
    c.news.unshift(`Drafted ${pick}${ordinal(pick)} overall by the ${t.name}. Forty-some names went before yours. Remember them.`);
    moment(c, `Drafted ${pick}${ordinal(pick)} overall (second round) by the ${t.name}`, 'move');
    c.morale = 70;
    startSeason(c, 'pro', idxOf(c, 'pro', t.id), 1);
  }
}

/** Preview of a league (for the quick-play mode). */
export const previewLeague = (level: Level, seed: number) => newLeague(level, seed);

export const lifeOf = (c: Career) => (c.life ??= Life.newLife());
export const storyOf = (c: Career) => (c.story ??= SL.newStory());
export const funOf = (c: Career) => (c.fun ??= FN.newFun());
/** Spend skill points on a rating. */
export function spendSp(c: Career, k: RatingKey) {
  const f = funOf(c), v = c.player.r[k], cost = FN.spCost(v);
  if (f.sp < cost || v >= 99) return;
  f.sp -= cost; c.player.r[k] = v + 1; c.dev.ceil[k] = Math.max(c.dev.ceil[k], v + 1);
  FN.checkSigs(f, c.player.r); if (f.rSnap) f.rSnap[k] = v + 1; f.ovrSeen = ovr(c.player);
  syncPlayer(c);
}
export function setInstruction(c: Career, ins: FN.Fun['ins']) { funOf(c).ins = ins; syncPlayer(c); }
export function dismiss(c: Career, what: 'banner' | 'recap') { if (c.fun) c.fun[what] = undefined; }
/** Your team swings a trade for a star: salary filler and picks for a top player on another team. */
function starTrade(c: Career): string | undefined {
  const w = c.world, mine = myWTeam(c);
  if (!mine) return;
  const ensure = w.picks ?? [];
  const myPicks = ensure.filter(p => p.own === mine.id).map(pickKey);
  const mates = playersOf(w, mine).filter(p => p.id !== 'me' && !p.c?.ntc && p.c?.kind !== 'two-way').sort((a, b) => (b.c?.amt ?? 0) - (a.c?.amt ?? 0));
  const targets = w.teams.pro.filter(t => t.id !== mine.id).flatMap(t => playersOf(w, t).map(p => [t, p] as const))
    .filter(([, p]) => ovr(p) >= 78 && !p.c?.ntc && p.c?.kind !== 'two-way').sort((a, b) => ovr(b[1]) - ovr(a[1])).slice(0, 12);
  for (const [t, star] of targets) {
    for (let n = 1; n <= Math.min(3, mates.length); n++) for (let k = 0; k <= myPicks.length; k++) {
      const give = [...mates.slice(0, n).map(p => p.id), ...myPicks.slice(0, k)];
      if (evalTrade(w, mine, t, give, [star.id], 0).ok) { execTrade(w, mine, t, give, [star.id], c.league, 0); return star.name; }
    }
  }
}

/** Weekly power rankings: net rating and record, with a headline when your team moves. */
function powerWeek(c: Career, news: string[]) {
  const f = funOf(c), lg = c.league, id = myTeam(c).id;
  if (f.pr?.d === lg.day) return;
  const ranks = FN.powerRanks(lg);
  const prev = f.pr?.ranks;
  f.pr = { d: lg.day, ranks, prev };
  const race = FN.mvpRace(lg, pid => c.world.players[pid]?.name ?? lg.teams.flatMap(t => t.players).find(p => p.id === pid)?.name ?? pid);
  f.mvp = { d: lg.day, ...race, label: c.level === 'pro' ? 'MVP race' : 'Player of the Year race' };
  const r = ranks.indexOf(id) + 1, p = prev ? prev.indexOf(id) + 1 : 0;
  const top = lg.teams.find(t => t.id === ranks[0])!;
  if (r === 1 && p !== 1) news.push(`Power rankings: your ${myTeam(c).name} are #1.`);
  else if (p && Math.abs(p - r) >= 3) news.push(`Power rankings: ${myTeam(c).name} ${r < p ? 'climb' : 'drop'} to #${r} (from #${p}). ${top.name} lead.`);
}

/** One of your games just finished: streaks, instructions, big nights, clutch buckets. */
/** Achievements, signature moves and level-ups: checked after games and at season's end. */
export function funCheck(c: Career) {
  const f = funOf(c);
  const rows = [...(c.logs ?? []).flatMap(l => l.rows), ...(c.league.log ?? [])];
  const pro = c.history.filter(h => h.level === 'pro');
  const aw = (c.player.aw ?? []).map(x => x[1]);
  FN.checkAch(f, { rows, aw, titles: pro.filter(h => h.result === 'Champion').length, gold: Object.values(f.badges).filter(t => t === 3).length, badges: Object.keys(f.badges).length,
    careerPts: Math.round(pro.reduce((a, h) => a + h.pts * h.gp, 0)), seasons: pro.length, fame: lifeOf(c).fame, cash: lifeOf(c).cash, ovr: ovr(c.player), hof: !!c.player.hof, contests: aw.filter(k => k === 'DNK' || k === 'TPC').map(k => (k === 'DNK' ? 'dunk' : 'three')) }, c.world.year);
  FN.checkSigs(f, c.player.r);
  const o = ovr(c.player);
  if (f.ovrSeen === undefined || !f.rSnap) { f.ovrSeen = o; f.rSnap = { ...c.player.r }; return; }
  if (o > f.ovrSeen) {
    const ups = (Object.keys(c.player.r) as RatingKey[]).filter(k => c.player.r[k] > (f.rSnap![k] ?? 0)).map(k => `${k.toUpperCase()} +${c.player.r[k] - f.rSnap![k]}`).slice(0, 6);
    (f.toasts ??= []).push({ k: 'level', title: `Level up: ${f.ovrSeen} → ${o} OVR`, body: ups.join(' · ') });
    f.ovrSeen = o; f.rSnap = { ...c.player.r };
  } else if (o < f.ovrSeen) { f.ovrSeen = o; f.rSnap = { ...c.player.r }; }
}
export function popToast(c: Career) { c.fun?.toasts?.shift(); }
/** Shooting drill on a practice day: 0-10 makes turn into extra growth. */
export function drill(c: Career, makes: number, kind: 'shoot' | 'handle') {
  const f = funOf(c);
  if (f.drill === c.league.day) return;
  f.drill = c.league.day;
  const keys: RatingKey[] = kind === 'shoot' ? ['mid', 'three', 'ft'] : ['handle', 'pass', 'spd'];
  for (const k of keys) c.dev.xp[k] += makes * 0.045;
  c.news.unshift(`Practice drill: ${makes}/10. ${makes >= 8 ? 'Coaches are buzzing.' : makes >= 5 ? 'Solid work.' : 'Rough day in the gym.'}`);
  if (makes >= 8) c.trust = clamp100((c.trust ?? 50) + 1);
}
/** All-Star Saturday results. */
export function contestResult(c: Career, kind: 'three' | 'dunk', mine: number, field: number[]) {
  const f = funOf(c), won = mine > Math.max(...field);
  (f.contest ??= { s: c.season }).done = [...(f.contest.done ?? []), kind];
  const name = kind === 'three' ? '3-point contest' : 'dunk contest';
  if (won) {
    (c.player.aw ??= []).push([c.world.year, kind === 'three' ? 'TPC' : 'DNK']);
    lifeOf(c).fame = clamp100(lifeOf(c).fame + 4);
    moment(c, `Wins the ${name}`, 'award');
    (f.toasts ??= []).push({ k: 'title', title: `${name[0].toUpperCase()}${name.slice(1)} champion!`, body: `${mine} beats the field (${Math.max(...field)}).` });
    c.news.unshift(`You win the ${name} with ${mine}!`);
  } else c.news.unshift(`${name[0].toUpperCase()}${name.slice(1)}: your ${mine} falls short of ${Math.max(...field)}.`);
  funCheck(c);
}
/** Haggle over a contract: 'ext' for the extension, or a free-agent team id. */
export function negotiate(c: Career, which: string, pct: number) {
  const rng = new Rng((c.seed + c.season * 53 + (c.neg?.round ?? 0) * 7 + which.length) >>> 0);
  const n = c.neg?.which === which && c.neg.s === c.season ? c.neg : (c.neg = { which, s: c.season, round: 0 });
  if (n.done) return n;
  const base = which === 'ext' ? extensionOffer(c)?.amt : c.faOffers?.find(o => o.team === which)?.amt;
  if (!base) return n;
  const ask = base * (1 + pct);
  const ans = FN.counter(ask, base, n.round, () => rng.next());
  n.round++;
  const cap = F.maxSalary(c.world.cba, c.player.yos + 1);
  const set = (amt: number) => { amt = Math.min(cap, amt); if (which === 'ext') { c.extDeal = { ...(c.extDeal ?? extensionOffer(c)!), amt, s: c.season }; } else { const o = c.faOffers!.find(x => x.team === which)!; o.amt = amt; } };
  if (ans === 'yes') { set(ask); n.msg = `They accept ${F.money(Math.min(cap, ask))}/yr.`; n.done = true; }
  else if (ans === 'meet') { set(base * (1 + pct / 2)); n.msg = `They counter at ${F.money(Math.min(cap, base * (1 + pct / 2)))}/yr.`; if (n.round >= 3) n.done = true; }
  else {
    n.msg = 'They walk away from the table.'; n.done = true;
    if (which === 'ext') c.extDeal = { amt: 0, yrs: 0, s: c.season, gone: true };
    else if (c.faOffers!.length > 1) c.faOffers = c.faOffers!.filter(o => o.team !== which);
    else n.msg = 'They\'re frustrated, but the offer stands.';
  }
  return n;
}

function funGames(c: Career, news: string[]) {
  const f = funOf(c), lg = c.league, s = lg.stats['me'];
  const rows = lg.log ?? [];
  while ((f.seen ?? 0) < rows.length) {
    const r = rows[f.seen = (f.seen ?? 0) + 1, f.seen - 1];
    const avg = s ? s.pts / Math.max(1, s.gp) : 8;
    const n = FN.streak(f, r, avg); if (n) news.push(n);
    f.clutch += r[22] ?? 0;
    if (FN.insMet(f.ins, r)) { c.trust = clamp100((c.trust ?? 50) + 0.8); if (rows.length % 5 === 0) news.push('Coach: "That\'s exactly what we asked for."'); }
    {
      const rr = new Rng((c.seed + c.season * 977 + (f.seen ?? 0) * 31) >>> 0);
      const rv = storyOf(c).rival ? c.world.players[storyOf(c).rival!]?.name : undefined;
      FN.pushPosts(f, FN.postsForGame(r, c.player.name, avg, c.season, () => rr.next(), rv));
      const st = storyOf(c);
      const pressWorthy = r[21] || r[7] >= Math.max(30, avg * 1.8) || (r[20] && rr.chance(0.35));
      if (pressWorthy && !st.pending && rr.chance(0.7)) st.pending = { id: 'press', a: r[21] ? `Reporters swarm your locker after the game-winner ${r[2] ? 'vs' : 'at'} ${r[1]}. What's the message?` : r[20] ? `Postgame podium after a playoff game ${r[2] ? 'vs' : 'at'} ${r[1]}. A reporter asks about the series.` : `${r[7]} points tonight. The press room wants a quote.` };
    }
    const big = FN.bigNight(r);
    if (big) {
      f.banner = { text: big, s: c.season, d: lg.day }; c.alert = big;
      news.push(big); moment(c, big, 'big');
      lifeOf(c).fame = clamp100(lifeOf(c).fame + (r[21] ? 1.5 : r[7] >= 50 ? 3 : 1));
    }
  }
}
export function moment(c: Career, text: string, k: SL.Moment['k'] = 'big') { storyOf(c).moments.push({ y: c.world.year, age: c.player.age, text, k }); }
const clamp100 = (v: number) => Math.max(0, Math.min(100, v));
/** Answer the pending locker-room event (or injury decision). */
export function resolveEvent(c: Career, i: number) {
  const st = storyOf(c), p = st.pending;
  if (!p) return;
  const def = SL.eventDef(p, c.dev.injury);
  st.pending = undefined;
  if (!def) return;
  const ch = def.opts[i];
  if (p.id === 'inj' && c.dev.injury) c.dev.injury.asked = true;
  const apply = (fx: SL.Fx) => {
    if (fx.chem) st.chem = clamp100(st.chem + fx.chem);
    if (fx.trust) c.trust = clamp100((c.trust ?? 50) + fx.trust);
    if (fx.morale) c.morale = clamp100((c.morale ?? 60) + fx.morale);
    if (fx.fame) lifeOf(c).fame = clamp100(lifeOf(c).fame + fx.fame);
    if (fx.cash) lifeOf(c).cash += fx.cash;
    if (fx.iq) c.player.r.iq = Math.min(99, c.player.r.iq + fx.iq);
    if (fx.mentor) st.mentor = p.a;
    if (fx.trade && c.level === 'pro') c.tradeReq = true;
    if (fx.surgery && c.dev.injury) { c.dev.injury.weeks *= 1.3; c.dev.injury.total *= 1.3; st.nag = undefined; }
    if (fx.rehab && c.dev.injury) {
      c.dev.injury.weeks *= 0.7; c.dev.injury.total *= 0.7;
      if (new Rng(c.seed + c.season * 13 + c.league.day).chance(0.4)) st.nag = { name: c.dev.injury.name, games: 25 };
    }
    if (fx.star && c.level === 'pro') {
      const got = starTrade(c);
      if (got) { c.morale = clamp100((c.morale ?? 60) + 8); c.news.unshift(`Done: the ${myTeam(c).name} trade for ${got}!`); moment(c, `Front office lands ${got} at your request`, 'big'); }
      else { c.morale = clamp100((c.morale ?? 60) - 4); c.news.unshift('The front office tried. No star was available at a price they would pay.'); }
    }
    if (fx.risk && new Rng(c.seed + c.season * 7 + c.league.day).chance(fx.risk[0])) { c.news.unshift(fx.risk[1]); apply(fx.risk[2]); }
  };
  apply(ch.fx);
  c.news.unshift(`${ch.label}. ${ch.note}`);
}
/** Day-by-day story beats: events, the rival, milestones, nagging injuries. */
function storyDay(c: Career, played: Game[], teamPlayed: boolean, news: string[]) {
  const st = storyOf(c), lg = c.league, t = myTeam(c), l = lifeOf(c);
  const inj = c.dev.injury;
  if (inj && inj.sev !== 'minor' && !inj.asked) { inj.asked = true; st.pending = { id: 'inj' }; }
  if (!teamPlayed || !lg.stats['me']?.gp) return;
  if (st.nag && --st.nag.games <= 0) { news.push(`The ${st.nag.name} finally feels right.`); st.nag = undefined; }
  if (!st.pending && --st.gamesToEvent <= 0) {
    const rng = new Rng((c.seed + c.season * 31 + lg.day) >>> 0);
    st.gamesToEvent = rng.int(9, 16);
    const mates = t.players.filter(p => p.id !== 'me').map(p => c.world.players[p.id]).filter(Boolean);
    st.pending = SL.rollEvent(st, rng, c.level, mates, st.rival ? c.world.players[st.rival] : undefined);
  }
  // rival showdown
  const rv = st.rival ? c.world.players[st.rival] : undefined, rs = rv && lg.stats[rv.id];
  if (rv && rs) {
    const prev = st.rvPrev ?? [0, 0];
    const met = played.some(g => (g.home === t.id || g.away === t.id) && (g.home === rv.team || g.away === rv.team));
    const row = lg.log?.[lg.log.length - 1];
    if (met && rs.gp > prev[0] && row) {
      const mine = row[7], his = rs.pts - prev[1];
      const won = mine > his, tie = mine === his;
      if (!tie) st.h2h[won ? 0 : 1]++;
      Life.headline(l, c.season, `Rivalry: ${c.player.name} ${mine}, ${rv.name} ${his}.${tie ? '' : won ? ' Round to you.' : ' He got the better of you.'}`, won ? 1 : tie ? 0 : -1, news);
      if (won) l.fame = clamp100(l.fame + 1);
    }
    st.rvPrev = [rs.gp, rs.pts];
  }
  // revenge game
  if (st.rivalTeam && played.some(g => (g.home === t.id || g.away === t.id) && (g.home === st.rivalTeam || g.away === st.rivalTeam))) {
    const row = lg.log?.[lg.log.length - 1];
    if (row) news.push(row[3] ? `Revenge: a win over the team that ended your last season.` : `The team that ended your last season beats you again.`);
  }
  // milestones
  if (c.level === 'pro') {
    const tot = SL.proTotals(c.player, lg);
    for (const [k, stat, n] of SL.MILESTONES) if (!st.ms.includes(k) && tot[stat] >= n) {
      st.ms.push(k);
      const txt = `Milestone: ${c.player.name} reaches ${n.toLocaleString()} career ${SL.STAT_WORD[stat]}.`;
      Life.headline(l, c.season, txt, 1, news); moment(c, txt, 'big');
      l.fame = clamp100(l.fame + (n >= 10000 || stat === 'gp' ? 3 : 1.5));
    }
  }
}
const marketNow = (c: Career) => (c.level === 'pro' ? Life.marketOf(myWTeam(c)) : 1);
export function setAgent(c: Career, i: number) { const l = lifeOf(c); if (l.agentSet === c.season) return; l.agent = i; l.agentSet = c.season; c.news.unshift(`You hire: ${Life.AGENTS[i].name}.`); }
export const myTeam = (c: Career) => c.league.teams[c.teamIdx];
export const myWTeam = (c: Career): WTeam | undefined => c.player.team ? c.world.teams[c.player.lv ?? c.level].find(t => t.id === c.player.team) : undefined;
const YEAR = ['Freshman', 'Sophomore', 'Junior', 'Senior'];
export function stageLabel(c: Career) {
  if (c.job) return `${J.ROLE[c.job.role]} · Year ${c.job.recs.length + (c.step === 'job' ? 1 : 0)}`;
  if (c.step === 'retired') return 'Retired';
  if (c.level === 'pro') return `Pro · Year ${c.yearAtLevel}`;
  return `${c.level === 'hs' ? 'High school' : 'College'} · ${YEAR[c.yearAtLevel - 1]}`;
}

interface BgJob { key: string; leagues: League[]; prog: number; fast: boolean; listeners: Set<(f: number) => void>; promise: Promise<void> }
let bg: BgJob | null = null;
const bgKey = (c: Career) => `${c.seed}:${c.season}:${c.world.year}`;

/**
 * The rest of the basketball world plays its season in the background while the user plays theirs,
 * in small slices so the UI stays smooth. Results are only written to the world at season's end.
 */
export function startBackgroundSim(c: Career): BgJob {
  if (bg?.key === bgKey(c)) return bg;
  const job: BgJob = { key: bgKey(c), leagues: [], prog: 0, fast: false, listeners: new Set(), promise: Promise.resolve() };
  const w = c.world, others = LV.filter(l => l !== c.level);
  job.promise = (async () => {
    for (let i = 0; i < others.length; i++) {
      const lg = leagueFor(w, others[i], (c.seed + c.season * 977 + i) >>> 0);
      const total = lg.days.length + 12;
      let d = 0;
      while (lg.phase !== 'done' && d < 600) {
        simDay(lg); d++;
        if (lg.level === 'pro' && lg.phase === 'regular') {
          if (lg.day === allStarDay(lg)) allStar(w, lg);
          if (lg.day === Math.round(lg.days.length * 0.6) && w.dl !== w.year) { w.dl = w.year; tradeWindow(w, new Rng((c.seed + c.season * 61) >>> 0), { lg, deadline: true, max: 5 }); }
        }
        if (d % 2 === 0) {
          job.prog = (i + Math.min(1, d / total)) / others.length;
          job.listeners.forEach(f => f(job.prog));
          await new Promise(r => setTimeout(r, job.fast ? 0 : 30));
        }
      }
      job.leagues.push(lg);
    }
  })();
  bg = job;
  return job;
}

/** Finish the other leagues (usually already done in the background) and record them. */
export async function simOtherLeagues(c: Career, onProgress?: (f: number) => void) {
  const job = startBackgroundSim(c);
  job.fast = true;
  if (onProgress) { job.listeners.add(onProgress); onProgress(job.prog); }
  await job.promise;
  for (const lg of job.leagues) recordSeason(c.world, lg);
  bg = null;
  onProgress?.(1);
}

/** Close out the season: log it, develop, age, and decide the next step. Call simOtherLeagues first. */
export function finishSeason(c: Career) {
  if (c.job) {
    J.finishJobSeason(c);
    if (c.world.year % INTL_EVERY === 0) { intlTournament(c.world, (c.seed ^ (c.world.year * 977)) >>> 0, false); c.news.unshift(c.world.log[0][1]); }
    return;
  }
  const lg = c.league, t = myTeam(c), s = lg.stats['me'], r = lg.rec[t.id];
  const rng = new Rng(c.seed + c.season * 101);
  if (lg.log?.length) (c.logs ??= []).push({ season: c.season, lv: c.level, team: t.abbr, rows: lg.log });
  const had = c.player.aw?.length ?? 0;
  recordSeason(c.world, lg);
  const won = (c.player.aw ?? []).slice(had).filter(([, k]) => k !== 'AS' && k !== 'ASMVP');
  if (c.world.year % INTL_EVERY === 0) {
    const { res, st } = intlTournament(c.world, (c.seed ^ (c.world.year * 977)) >>> 0, c.level === 'pro' && !c.dev.injury);
    const mine = myIntl(c.world, res, st);
    if (mine) { mine.s = c.season + 1; (c.summer ??= []).push(mine); c.news.unshift(mine.note); }
    else c.news.unshift(c.world.log[0][1]);
  }
  Life.mediaSeason(lifeOf(c), (c.player.aw ?? []).slice(had).map(([, k]) => k), s ? s.pts / Math.max(1, s.gp) : 0, c.level, marketNow(c));
  {
    const st = storyOf(c);
    for (const [, k] of won) moment(c, `${HONOR[k]} (${LEVEL_NAME[c.level]})`, 'award');
    if (lg.champ === t.id) (funOf(c).toasts ??= []).push({ k: 'title', title: `${LEVEL_NAME[c.level]} champions!`, body: `${t.name} win it all.` });
    for (const [, k] of won) if (['MVP', 'POY', 'MRB', 'FMVP', 'DPOY', 'ROY'].includes(k)) (funOf(c).toasts ??= []).push({ k: 'title', title: HONOR[k], body: `Year ${c.world.year}` });
    if (lg.champ === t.id && !won.some(([, k]) => ['CH', 'NC', 'SC'].includes(k))) moment(c, `${LEVEL_NAME[c.level]} champion with ${t.name}`, 'award');
    st.rivalTeam = undefined;
    for (const b of lg.brackets) for (const rd of b.rounds) for (const x of rd) {
      if ((x.a === t.id || x.b === t.id) && x.wa !== x.wb && x.wa + x.wb > 0) { const lost = x.a === t.id ? x.wa < x.wb : x.wb < x.wa; if (lost && Math.max(x.wa, x.wb) >= x.need) st.rivalTeam = x.a === t.id ? x.b! : x.a!; }
    }
    SL.familyYear(st, new Rng(c.seed + c.season * 41), c.player.age, personName, txt => { c.news.unshift(txt); moment(c, txt, 'life'); });
  }
  if (won.length) c.news.unshift(`Honors: ${won.map(([, k]) => HONOR[k]).join(', ')}!`);
  c.history.push({
    season: c.season, age: c.player.age, level: c.level, team: t.name, color: t.color,
    gp: s?.gp ?? 0, min: s ? s.min / s.gp : 0, pts: s ? s.pts / s.gp : 0, reb: s ? s.reb / s.gp : 0, ast: s ? s.ast / s.gp : 0,
    ovr: ovr(c.player), rec: `${r.w}-${r.l}`, result: seasonResult(lg, t.id),
  });
  {
    const f = funOf(c), hon = (c.player.aw ?? []).slice(f.awStart ?? 0).map(x => x[1]).filter(k => FN.STAR_HONORS.includes(k));
    let sp = 0;
    const goals = (f.goals ?? []).map(g => { const met = FN.goalValue(g, s, r.w, hon) >= g.target; if (met) sp += 2; return { ...g, met }; });
    if (goals.length && goals.every(g => g.met)) sp += 2;
    f.sp += sp; lifeOf(c).fame = clamp100(lifeOf(c).fame + goals.filter(g => g.met).length);
    const bad = FN.evalBadges(f, s, gamesPerTeam(lg));
    if (sp) c.news.unshift(`Season goals: ${goals.filter(g => g.met).length}/${goals.length} met. +${sp} skill points.`);
    if (bad.length) c.news.unshift(`New badges: ${bad.join(', ')}.`);
    const lines = [
      s ? `${(s.pts / s.gp).toFixed(1)} pts · ${(s.reb / s.gp).toFixed(1)} reb · ${(s.ast / s.gp).toFixed(1)} ast in ${s.gp} games` : 'Did not play',
      `${t.name}: ${r.w}-${r.l} · ${seasonResult(lg, t.id)}`,
      ...won.map(([, k]) => HONOR[k]),
    ];
    if (c.level === 'pro') { const L = FN.legacy(c.world, c.player); lines.push(`Legacy: #${L.rank} all-time${L.next ? ` · next up: ${L.next}` : ''}`); }
    f.recap = { s: c.season, title: `${LEVEL_NAME[c.level]} · Year ${c.yearAtLevel}`, lines, goals, badges: bad, sp };
    f.goals = undefined; f.hot = 0;
  }
  funCheck(c);
  const before = ovr(c.player);
  const off = offseason(c.player, c.dev, c.potential, rng);
  c.potential = off.potential;
  c.player.pot = c.potential;
  c.player.age++;
  c.news.unshift(...off.news, `Offseason: ${c.player.name} ${ovr(c.player) >= before ? 'improves' : 'slips'} to ${ovr(c.player)} OVR (${ovr(c.player) - before >= 0 ? '+' : ''}${ovr(c.player) - before}) over the summer.`);

  if (c.level === 'hs') {
    if (c.yearAtLevel < 4) { worldYear(c); return startSeason(c, 'hs', c.teamIdx, c.yearAtLevel + 1); }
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
    if (c.player.age >= 40 || o < 64) { retire(c, o < 64 ? 'No team offers a contract. Career over.' : 'Father Time wins. Career over.'); }
    else c.step = 'proChoice';
  }
}

/** Advance the whole world one year (draft, free agency, retirements, CBA). */
function worldYear(c: Career, meDeclares = false) {
  const before = c.player.team;
  const meBoost = Object.fromEntries((c.workouts ?? []).map(x => [x.team, x.boost]));
  const j = c.job;
  const school = new Map<string, string>();
  for (const t of c.world.teams.college) for (const id of t.roster) school.set(id, t.name);
  for (const t of c.world.teams.hs) for (const id of t.roster) school.set(id, (c.world.players[id]?.age ?? 0) >= 19 ? 'Overseas' : t.name);
  const res = worldOffseason(c.world, new Rng((c.seed ^ (c.world.year * 2654435761)) >>> 0), { me: 'me', meDeclares, meAdj: c.combine?.delta, meBoost, gm: j && { team: j.team, role: j.role, keep: j.keep, board: j.board } });
  c.draftNight = {
    y: c.world.year, me: meDeclares,
    picks: res.draft.map(d => {
      const p = c.world.players[d.id], t = c.world.teams.pro.find(x => x.id === d.team)!;
      const last = p?.h.filter(r => r[1] !== 2).at(-1);
      return { n: d.pick, id: d.id, name: p?.name ?? '?', pos: p?.pos ?? '', age: p?.age ?? 0, ovr: p ? ovr(p) : 0, pot: p?.pot ?? 0, from: school.get(d.id) ?? (last ? last[2] : 'International'), team: t.abbr, tname: t.name, color: t.color };
    }),
  };
  const draftNews = res.draft.slice(0, 3).map(d => `Pick ${d.pick}: ${c.world.players[d.id]?.name} to the ${c.world.teams.pro.find(t => t.id === d.team)?.name}.`);
  c.news.unshift(...res.news.slice(-1), ...draftNews);
  if (before && c.world.teams.pro.some(t => t.id === before) && c.player.team && before !== c.player.team) moment(c, `Traded to the ${c.world.teams.pro.find(t => t.id === c.player.team)!.name}`, 'move');
  if (before && c.world.teams.pro.some(t => t.id === before) && c.player.team && before !== c.player.team) c.news.unshift(`You've been traded to the ${c.world.teams.pro.find(t => t.id === c.player.team)!.name}.`);
  return res;
}

const idxOf = (c: Career, lv: Level, id: string) => c.world.teams[lv].findIndex(t => t.id === id);
function moveMe(c: Career, to: WTeam | null) {
  const w = c.world, me = c.player;
  for (const t of Object.values(w.teams).flat()) t.roster = t.roster.filter(id => id !== 'me');
  me.team = to?.id ?? null;
  if (to) { me.lv = to.lv; to.roster.push('me'); }
}

export function startSeason(c: Career, level: Level, teamIdx: number, yearAtLevel: number, seed?: number) {
  c.season++; c.level = level; c.teamIdx = teamIdx; c.yearAtLevel = yearAtLevel;
  c.player.id = 'me';
  c.player.inj = c.dev.injury ? 1 : 0;
  c.fat = 10; c.road = 0;
  if (level === 'pro' && yearAtLevel <= 2 && c.player.team) summer(c);
  if (level === 'pro') {
    ceilFloor(c.player, c.dev, 82); c.potential = ceilOvr(c.player, c.dev); c.player.pot = c.potential;
    if (c.player.c) c.earnings += c.player.c.amt;
  }
  {
    const l = lifeOf(c), news: string[] = [];
    l.seen = 0;
    Life.payday(l, level === 'pro' ? c.player.c?.amt ?? 0 : 0, new Rng((c.seed + c.season * 7717) >>> 0), level, level === 'pro' ? Life.marketOf(c.world.teams.pro.find(t => t.id === c.player.team)) : 1, c.season, news);
    c.news.unshift(...news.reverse());
  }
  if (level === 'college' && yearAtLevel === 1) c.dev.gpa = 3.0;
  c.league = leagueFor(c.world, level, seed ?? ((c.seed + c.season * 7919) >>> 0));
  c.league.track = 'me';
  c.step = 'season';
  newSeasonDev(c.dev);
  {
    const st = storyOf(c);
    st.mentor = undefined; st.nag = undefined; st.rvPrev = undefined; st.gamesToEvent = 6; st.pending = undefined;
    const rv = c.player.team ? SL.pickRival(c.world, c.player, level) : undefined;
    if (rv && rv.id !== st.rival) { st.rival = rv.id; st.h2h = [0, 0]; c.news.unshift(`Media pick ${rv.name} as your rival this season.`); }
    if (level === 'pro' && c.player.c?.yrs === 1 && c.player.c.kind !== 'two-way') c.news.unshift('Contract year: every game is an audition.');
    if (level === 'pro') { const n: string[] = []; SL.investReturns(st, new Rng(c.seed + c.season * 5), lifeOf(c).fame, n); c.news.unshift(...n); }
  }
  {
    const f = funOf(c), lg = c.league, me = myTeam(c);
    const ranked = [...lg.teams].sort((a, b) => leagueRating(b) - leagueRating(a));
    const last = [...c.history].reverse().find(h => h.level === level && h.gp >= 5);
    f.goals = FN.makeGoals({ level, pos: c.player.pos, ovr: ovr(c.player), teamRank: ranked.indexOf(me), nTeams: ranked.length, gpt: gamesPerTeam(lg), last: last && { pts: last.pts, reb: last.reb, ast: last.ast } });
    f.pr = undefined;
    f.gs = c.season; f.awStart = c.player.aw?.length ?? 0; f.clutch = 0; f.hot = 0; f.seen = 0; f.banner = undefined;
  }
}

/** Rookie and second-year summer league: a few reps, a small bump, and a first impression on the coach. */
function summer(c: Career) {
  const r = summerLeague(c.world, c.player.team!, (c.seed + c.season * 6151) >>> 0);
  r.s = c.season;
  const n = r.line.pts >= 20 ? 3 : r.line.pts >= 14 ? 2 : r.line.pts >= 8 ? 1 : 0;
  const rng = new Rng((c.seed + c.season * 3) >>> 0);
  const keys = Object.keys(c.player.r) as RatingKey[];
  for (let i = 0; i < n; i++) { const k = keys[rng.int(0, keys.length - 1)]; c.player.r[k] = Math.min(99, c.player.r[k] + 1); }
  c.trust = Math.max(0, Math.min(100, (c.trust ?? 50) + (n - 1) * 3));
  if (n >= 3) (c.player.aw ??= []).push([c.world.year, 'SL']);
  (c.summer ??= []).push(r);
  c.news.unshift(r.note);
}

/** After each sim day: develop, roll injuries, sync the league copy of the player. */
export function afterDay(c: Career, played: Game[]) {
  if (c.job) return J.jobAfterDay(c, played);
  const lg = c.league, t = myTeam(c);
  const teamPlayed = played.some(g => g.home === t.id || g.away === t.id);
  const games = gamesPerTeam(lg);
  const offRatio = lg.gpt ? games / Math.max(1, lg.days.length - games) : 0;
  const kind = scheduleDay(c, played, teamPlayed);
  const rng = new Rng((c.seed ^ (c.season * 7919 + lg.day * 104729)) >>> 0);
  const s = lg.stats['me'];
  const before = ovr(c.player);
  const morale = c.morale ?? 60;
  const hurt = c.dev.injury;
  const news = dailyGrowth(c.player, c.dev, s && { gp: s.gp, min: s.min, pts: s.pts, reb: s.reb, ast: s.ast, stl: s.stl, blk: s.blk, tpm: s.tpm }, games, teamPlayed, rng, GPW[c.level], c.level, (0.85 + 0.3 * morale / 100) * Life.lifeDev(c.life) * PROG[c.diff?.prog ?? 'normal'] * (c.story?.mentor ? 1.06 : 1), Life.lifeInj(c.life) * FN.ironMult(c.fun) * (c.story?.nag ? 1.5 : 1) * (c.story?.load ? 0.7 : 1) * (1 + (c.fat ?? 0) / 120), kind === 'b2b' ? 'game' : kind, offRatio);
  if (teamPlayed && s?.gp) moraleTick(c, news);
  funGames(c, news);
  if (teamPlayed) funCheck(c);
  if (!hurt && c.dev.injury) c.alert = `Injured: ${c.dev.injury.name}.`;
  if (lg.phase === 'regular' && lg.day % 7 === 0) powerWeek(c, news);
  storyDay(c, played, teamPlayed, news);
  const l = lifeOf(c);
  while (lg.log && (l.seen ?? 0) < lg.log.length) Life.mediaGame(l, lg.log[l.seen = (l.seen ?? 0) + 1, l.seen - 1], c.season, s ? s.pts / Math.max(1, s.gp) : 0, c.level, marketNow(c), c.player.name, news);
  if (ovr(c.player) > before) news.push(`Up to ${ovr(c.player)} OVR.`);
  c.news.unshift(...news.reverse());
  c.news.length = Math.min(c.news.length, 40);
  syncPlayer(c);
  if (c.level === 'pro' && lg.phase === 'regular' && lg.day === allStarDay(lg) && c.allStar !== c.season) {
    c.allStar = c.season;
    const before = c.player.aw?.length ?? 0;
    const news = allStar(c.world, lg);
    const mine = (c.player.aw ?? []).slice(before).map(x => x[1]);
    c.news.unshift(...news, ...(mine.includes('AS') ? [`You're an All-Star${mine.includes('ASMVP') ? ' and the All-Star Game MVP' : ''}!`] : []));
    c.alert = mine.includes('AS') ? 'All-Star weekend: you made the team!' : 'All-Star weekend.';
    const three = mine.includes('AS') && c.player.r.three >= 70 || c.player.r.three >= 82;
    const dunk = (mine.includes('AS') || c.player.r.spd >= 80) && c.player.r.ins >= 70 && c.player.r.spd >= 68;
    if (three || dunk) { funOf(c).contest = { s: c.season, three, dunk }; c.news.unshift(`All-Star Saturday invite: ${[three && '3-point contest', dunk && 'dunk contest'].filter(Boolean).join(' and ')}.`); }
  }
  if (c.level === 'pro' && lg.phase === 'regular' && lg.day === Math.round(lg.days.length * 0.6) && c.deadline !== c.season) {
    c.deadline = c.season;
    const before = c.player.team;
    const rngT = new Rng((c.seed + c.season * 61) >>> 0);
    if (c.tradeReq) {
      const to = forceTrade(c.world, rngT, 'me', lg);
      c.news.unshift(to ? 'Your trade request was granted.' : 'No team met the price for you at the deadline. The request stands.');
      if (to) { c.tradeReq = false; c.morale = 65; }
    }
    const ts = tradeWindow(c.world, rngT, { lg, deadline: true, max: 5, noTradeMe: c.yearAtLevel === 1 || !!c.tradeReq });
    c.news.unshift(`Trade deadline: ${ts.length} deal${ts.length === 1 ? '' : 's'} around the league.`);
    c.alert = `Trade deadline: ${ts.length} deal${ts.length === 1 ? '' : 's'} around the league.`;
    if (c.player.team !== before) {
      c.teamIdx = c.world.teams.pro.findIndex(t => t.id === c.player.team);
      c.news.unshift(`You've been traded to the ${myTeam(c).name}!`);
      moment(c, `Traded to the ${myTeam(c).name} at the deadline`, 'move');
    }
  }
}

/** Fatigue from the calendar: games and back-to-backs build it, off days burn it off, travel nights cost morale. */
function scheduleDay(c: Career, played: Game[], teamPlayed: boolean): DayKind {
  const lg = c.league, id = myTeam(c).id;
  let fat = c.fat ?? 10, kind: DayKind;
  const g = played.find(x => x.home === id || x.away === id);
  if (lg.phase === 'regular' || (lg.phase !== 'done' && g && dayOf(g) >= 0 && lg.day > 0)) {
    // the day just played is the one before lg.day (or the last regular day if the postseason just began)
    const today = g ? dayOf(g) : lg.day - 1;
    if (g) {
      kind = teamDay(lg, id, today - 1).g ? 'b2b' : 'game';
      const sat = !!c.dev.injury || !lg.stats['me'] || !(lg.log?.at(-1)?.[0] === today);
      const load = Math.max(0.3, Math.min(1.4, (lg.log?.at(-1)?.[6] ?? 0) / 28));
      fat += sat ? -8 : (kind === 'b2b' ? 9 : 5) * load;
      const prev = (() => { for (let d = today - 1; d >= 0; d--) { const t = teamDay(lg, id, d); if (t.g) return t; } return undefined; })();
      if (!sat && kind === 'b2b' && prev && prev.venue !== g.home && lg.level !== 'hs') fat += 3; // overnight flight
      if (g.away === id) c.road = (c.road ?? 0) + 1;
      else { if ((c.road ?? 0) >= 4) { c.news.unshift(`Home after a ${c.road}-game road trip.`); c.morale = clamp100((c.morale ?? 60) - 1.5); } c.road = 0; }
    } else {
      const nx = teamDay(lg, id, lg.day);
      let lastVenue = id; for (let d = today - 1; d >= 0; d--) { const t = teamDay(lg, id, d); if (t.g) { lastVenue = t.venue!; break; } }
      kind = nx.g && nx.venue !== lastVenue && lg.level !== 'hs' ? 'travel' : 'train';
      if (kind === 'travel') { fat -= c.dev.injury ? 8 : 5; c.morale = clamp100((c.morale ?? 60) - 0.4); }
      else fat -= c.dev.focus === 'rest' ? 15 : c.dev.intensity === 'light' ? 12 : c.dev.intensity === 'hard' ? 6 : 9;
    }
  } else { kind = teamPlayed ? 'game' : 'rest'; fat += teamPlayed ? 6 : -10; }
  const before = c.fat ?? 10;
  c.fat = Math.max(0, Math.min(100, fat)); c.dayKind = kind;
  if (before < 70 && c.fat >= 70) c.news.unshift('Your legs feel heavy. Rest focus or a lighter load would help.');
  return kind;
}

/** Morale follows role and winning; coach trust follows production relative to teammates. */
function moraleTick(c: Career, news: string[]) {
  const lg = c.league, t = myTeam(c), s = lg.stats['me'], r = lg.rec[t.id];
  const rank = [...t.players].sort((a, b) => ovr(b) - ovr(a)).findIndex(p => p.id === 'me');
  const scale = c.level === 'pro' ? 1 : c.level === 'college' ? 40 / 48 : 32 / 48;
  const expect = (rank < 3 ? 32 : rank < 5 ? 28 : rank < 8 ? 20 : rank < 10 ? 12 : 5) * scale;
  const mpg = s.min / s.gp, pct = r.w / Math.max(1, r.w + r.l);
  const target = Math.max(5, Math.min(98, 62 + (mpg - expect) * 1.6 + (pct - 0.5) * 40 + (c.tradeReq ? -10 : 0) + Life.lifeMorale(c.life) + ((c.story?.chem ?? 55) - 55) / 8 - Math.max(0, (c.fat ?? 0) - 40) / 4));
  const old = c.morale ?? 60;
  c.morale = old + (target - old) * 0.06;
  // trust: per-36 production against the team's other regulars
  const per36 = (id: string) => { const x = lg.stats[id]; return x && x.min > 30 ? (x.pts + 0.9 * x.reb + 1.4 * x.ast + 1.6 * (x.stl + x.blk) - x.tov) / x.min * 36 : 0; };
  const mates = t.players.filter(p => p.id !== 'me').map(p => per36(p.id)).filter(Boolean).sort((a, b) => b - a).slice(0, 8);
  const avg = mates.reduce((a, b) => a + b, 0) / Math.max(1, mates.length);
  // young players get patience: the gap to veterans counts less
  const slack = c.player.age <= 23 ? 0.5 : 1;
  const tt = Math.max(15, Math.min(98, 52 + (per36('me') - avg) * 2.2 * slack + (c.player.r.iq - 70) * 0.3));
  const ot = c.trust ?? 50;
  c.trust = ot + (tt - ot) * 0.05;
  if (old >= 35 && c.morale < 35) news.push('Frustrated with your role. Morale is sinking.');
  if (ot < 70 && c.trust >= 70) news.push('The coach trusts you: more minutes coming.');
}

function syncPlayer(c: Career) {
  const t = myTeam(c), i = t.players.findIndex(p => p.id === 'me');
  if (i < 0) return;
  c.player.mb = (c.level === 'pro' ? devBonus(c.player, teamYouth(myWTeam(c))) : 0) + Math.max(-2, ((c.trust ?? 50) - 50) / 7);
  const lp = t.players[i];
  if (lp !== c.player) { lp.r = { ...c.player.r, stam: Math.max(20, c.player.r.stam - Math.round((c.fat ?? 0) * 0.3)) }; lp.height = c.player.height; }
  lp.fx = FN.badgeFx(funOf(c)); lp.ins = funOf(c).ins;
  lp.inj = c.dev.injury ? 1 : c.story?.load && c.league.day % 4 === 0 ? 1 : 0; // load management: rest some days
  const slot = POSITIONS_ORDER.indexOf(lp.pos);
  if (i >= 5 && ovr(lp) > ovr(t.players[slot])) { [t.players[slot], t.players[i]] = [lp, t.players[slot]]; c.news.unshift('Promoted to the starting lineup.'); }
}

function makeOffers(c: Career) {
  const o = ovr(c.player);
  const rng = new Rng((c.seed + 424242) >>> 0);
  // a prospect gets looks from programs around his level; stronger players draw stronger programs
  const ranked = c.world.teams.college.map((t, idx) => ({ idx, t, r: teamRating(c.world, t) })).sort((a, b) => b.r - a.r);
  const target = Math.max(0, Math.min(ranked.length - 1, Math.round((62 - o) * 4 + 30 - lifeOf(c).fame / 4)));
  const picks = new Set<number>();
  for (let i = 0; i < 12 && picks.size < 5; i++) picks.add(Math.max(0, Math.min(ranked.length - 1, target + rng.int(-12, 14))));
  c.offers = [...picks].sort((a, b) => a - b).map(k => {
    const { idx, t } = ranked[k];
    const returning = playersOf(c.world, t).filter(p => (p.cy ?? 0) < 3).map(ovr).sort((a, b) => b - a);
    const starterOvr = returning[4] ?? 0;
    const role = o >= starterOvr + 2 ? 'Starter' : o >= starterOvr - 3 ? 'Rotation' : 'Bench';
    const pctile = k / ranked.length;
    return { idx, name: t.name, color: t.color, stars: pctile < 0.1 ? 5 : pctile < 0.3 ? 4 : pctile < 0.6 ? 3 : pctile < 0.85 ? 2 : 1, role };
  });
  c.news.unshift(`${c.offers.length} college offers are in.`);
}

export function chooseCollege(c: Career, idx: number) {
  const t = c.world.teams.college[idx];
  c.news.unshift(`${c.player.name} commits to ${t.name}.`);
  moment(c, `Commits to ${t.name}`, 'move');
  moveMe(c, t);
  c.player.cy = 0;
  worldYear(c);
  startSeason(c, 'college', idx, 1);
  c.offers = undefined;
}

export function returnToSchool(c: Career) { c.player.cy = (c.player.cy ?? 0) + 1; worldYear(c); startSeason(c, 'college', c.teamIdx, c.yearAtLevel + 1); }

/** Declaring: off to the combine first. */
export function goToCombine(c: Career) {
  c.wing ??= Math.round(new Rng(c.seed + 4242).normal(3, 2.5) * 4) / 4;
  c.combine = runCombine(c.player, c.wing, (c.seed + c.season * 17) >>> 0);
  c.workouts = [];
  c.step = 'combine';
  const d = c.combine.delta;
  c.news.unshift(`Combine: ${c.combine.vertical}" vertical, ${ftIn(c.combine.wingspan)} wingspan. Draft stock ${d >= 1 ? 'rising' : d <= -1 ? 'slipping' : 'holding steady'}.`);
}
const ftIn = (h: number) => `${Math.floor(h / 12)}'${Math.round((h % 12) * 4) / 4}"`;
export function doWorkout(c: Career, team: string) {
  if ((c.workouts ?? []).length >= 3 || c.workouts?.some(x => x.team === team)) return;
  const r = workout(c.player, team, (c.seed + c.season) >>> 0);
  (c.workouts ??= []).push(r);
  c.news.unshift(`Workout for the ${c.world.teams.pro.find(t => t.id === team)?.name}: ${r.grade.toLowerCase()}.`);
}

/** Enter the real draft against every other prospect in the world. */
export function enterDraft(c: Career) {
  const res = worldYear(c, true);
  c.combine = undefined; c.workouts = undefined;
  const mine = res.draft.find(d => d.id === 'me');
  const me = c.player;
  if (mine) {
    const t = c.world.teams.pro.find(x => x.id === mine.team)!;
    c.draft = { pick: mine.pick, team: t.name };
    moment(c, `Drafted ${mine.pick}${ordinal(mine.pick)} overall by the ${t.name}`, 'move');
    c.news.unshift(`Drafted ${mine.pick}${ordinal(mine.pick)} overall by the ${t.name}. Rookie deal: ${me.c!.yrs} yrs, ${F.money(me.c!.amt)}/yr.`);
    startSeason(c, 'pro', idxOf(c, 'pro', t.id), 1);
  } else {
    const t = signTwoWayDeal(c);
    c.draft = { pick: null, team: t.name };
    c.news.unshift(`Undrafted. Signs a two-way deal with the ${t.name}.`);
    startSeason(c, 'pro', idxOf(c, 'pro', t.id), 1);
  }
}
const ordinal = (n: number) => ['th', 'st', 'nd', 'rd'][n % 10 < 4 && Math.floor(n / 10) % 10 !== 1 ? n % 10 : 0];

function signTwoWayDeal(c: Career): WTeam {
  const w = c.world;
  const rng = new Rng((c.seed + c.season * 31337) >>> 0);
  const t = w.teams.pro[rng.int(0, w.teams.pro.length - 1)];
  moveMe(c, t);
  Object.assign(c.player, { lv: 'pro', yos: 0, c: { amt: F.twoWay(w.cba), yrs: 2, kind: 'two-way' } });
  return t;
}

/** Lost the scholarship: straight to the pros on a two-way deal. */
export function signTwoWay(c: Career) {
  moveMe(c, null);
  worldYear(c);
  const t = signTwoWayDeal(c);
  c.draft = { pick: null, team: t.name };
  c.news.unshift(`Signs a two-way contract with the ${t.name}: ${F.money(c.player.c!.amt)}/yr.`);
  startSeason(c, 'pro', idxOf(c, 'pro', t.id), 1);
}

export function nextProSeason(c: Career) {
  worldYear(c);
  const me = c.player;
  if (c.tradeReq && me.c && me.c.yrs > 0) {
    const to = forceTrade(c.world, new Rng((c.seed + c.season * 89) >>> 0), 'me');
    c.news.unshift(to ? `Trade request granted: you're headed to the ${to.name}.` : 'No team met the price for you this summer.');
    if (to) { c.tradeReq = false; c.morale = 65; }
  }
  if (!me.c || me.c.yrs <= 0) { makeFaOffers(c); c.step = 'freeAgent'; return; }
  startSeason(c, 'pro', idxOf(c, 'pro', me.team!), c.yearAtLevel + 1);
}

/** The user's free agency: their old team holds Bird rights; others need cap space or an exception. */
function makeFaOffers(c: Career) {
  const w = c.world, me = c.player, cba = w.cba;
  const o = ovr(me);
  const rng = new Rng((c.seed + c.season * 4441) >>> 0);
  const ask = F.marketValue(cba, o, me.age, me.yos);
  const offers: FaOffer[] = [];
  for (const t of w.teams.pro) {
    const own = t.id === me.team;
    const others = playersOf(w, t).filter(p => p.id !== 'me');
    const pay = others.reduce((a, p) => a + (p.c?.amt ?? 0), 0);
    const space = cba.cap - pay;
    let amt = 0, kind: F.Contract['kind'] = 'std';
    if (own && o >= 74) amt = ask * rng.range(0.92, 1.05);
    else if (space >= ask * 0.8) amt = Math.min(ask, space) * rng.range(0.9, 1.02);
    else if (pay < F.taxLine(cba) && ask > F.mle(cba) * 0.6) { amt = Math.min(ask, F.mle(cba)); kind = 'mle'; }
    else if (o >= Math.min(...others.map(ovr)) + 1) { amt = F.minSalary(cba, me.yos); kind = 'min'; }
    if (!amt) continue;
    if (kind !== 'min') amt *= Life.AGENTS[lifeOf(c).agent].pay * (1 + lifeOf(c).fame / 500);
    amt = Math.min(amt, F.maxSalary(cba, me.yos));
    if (kind === 'std') kind = F.kindFor(cba, amt, me.yos);
    const better = others.filter(p => ovr(p) > o).length;
    offers.push({ team: t.id, name: t.name, color: t.color, amt, yrs: kind === 'min' ? 1 : F.contractYears(me.age, o, rng), kind, role: better < 4 ? 'Starter' : better < 8 ? 'Rotation' : 'Bench' });
  }
  offers.sort((a, b) => b.amt - a.amt);
  const own = offers.find(x => x.team === me.team);
  c.faOffers = [...offers.slice(0, 5).filter(x => x !== own), ...(own ? [own] : [])].sort((a, b) => b.amt - a.amt);
  if (!c.faOffers.length) c.faOffers = [{ team: w.teams.pro[0].id, name: w.teams.pro[0].name, color: w.teams.pro[0].color, amt: F.minSalary(cba, me.yos), yrs: 1, kind: 'min', role: 'Bench' }];
  c.news.unshift(`Free agent. ${c.faOffers.length} offer${c.faOffers.length === 1 ? '' : 's'} on the table.`);
}

export const ntcEligible = (c: Career) => ovr(c.player) >= 88 && c.player.yos >= 7;
export function requestTrade(c: Career, on = true) {
  c.tradeReq = on;
  if (on) { const n: string[] = []; Life.headline(lifeOf(c), c.season, `Sources: ${c.player.name} has asked the ${myTeam(c).name} for a trade.`, -1, n); lifeOf(c).fame = Math.min(100, lifeOf(c).fame + 2); c.news.unshift(...n); }
  else c.news.unshift('You withdrew your trade request.');
}

/** One year left on the deal: the team may offer an extension. */
export function extensionOffer(c: Career) {
  const me = c.player, k = me.c;
  if (c.level !== 'pro' || c.step !== 'proChoice' || !k || k.yrs !== 2 || k.kind === 'two-way' || ovr(me) < 78) return null;
  if (c.extDeal?.s === c.season) return c.extDeal.gone ? null : { amt: c.extDeal.amt, yrs: c.extDeal.yrs };
  const rng = new Rng((c.seed + c.season * 313) >>> 0);
  const amt = Math.min(F.maxSalary(c.world.cba, me.yos + 1), F.marketValue(c.world.cba, ovr(me) + (me.age <= 25 ? 1 : 0), me.age + 1, me.yos + 1) * rng.range(0.92, 1.0) * Life.AGENTS[lifeOf(c).agent].pay);
  return { amt, yrs: F.contractYears(me.age + 1, ovr(me), rng) + (me.age <= 26 ? 1 : 0) };
}
export function signExtension(c: Career, ntc = false) {
  const e = extensionOffer(c)!;
  const amt = ntc ? e.amt * 0.95 : e.amt;
  c.player.c = { amt, yrs: 2 + e.yrs, kind: F.kindFor(c.world.cba, amt, c.player.yos), ntc: ntc || undefined };
  c.news.unshift(`Signs a ${e.yrs}-year extension: ${F.money(amt)}/yr${ntc ? ' with a no-trade clause' : ''}.`);
  c.tradeReq = false;
}

export function signOffer(c: Career, team: string, ntc = false) {
  const o0 = c.faOffers!.find(x => x.team === team)!;
  const o = ntc ? { ...o0, amt: o0.amt * 0.95 } : o0;
  const t = c.world.teams.pro.find(x => x.id === team)!;
  const stay = c.player.team === team;
  moveMe(c, t);
  c.player.c = { amt: o.amt, yrs: o.yrs, kind: o.kind, ntc: ntc || undefined };
  moment(c, `${stay ? 'Re-signs with' : 'Signs with'} the ${t.name}: ${o.yrs} yrs, ${F.money(o.amt)}/yr`, 'move');
  c.news.unshift(`${stay ? 'Re-signs with' : 'Signs with'} the ${t.name}: ${o.yrs} yr${o.yrs > 1 ? 's' : ''}, ${F.money(o.amt)}/yr${ntc ? ', no-trade clause' : ''}.`);
  c.tradeReq = false; c.morale = 65;
  c.faOffers = undefined;
  startSeason(c, 'pro', idxOf(c, 'pro', team), c.yearAtLevel + 1);
}

/** Take a coaching or front-office job: the world moves into the next year and the season starts. */
export function acceptJob(c: Career, i: number) {
  J.takeJob(c, c.jobOffers![i]);
  moment(c, `Hired as ${J.ROLE[c.job!.role].toLowerCase()} of the ${J.jobTeam(c).name}`, 'move');
  jobNextSeason(c);
}
export function jobNextSeason(c: Career) {
  const j = c.job!;
  worldYear(c);
  if (j.role === 'gm') j.mle = undefined;
  const news: string[] = [];
  Life.payday(lifeOf(c), j.salary, new Rng((c.seed + c.season * 7717) >>> 0), 'pro', Life.marketOf(J.jobTeam(c)), c.season + 1, news);
  c.earnings += j.salary;
  c.news.unshift(...news.reverse());
  J.startJobSeason(c, (c.seed + (c.season + 1) * 7919) >>> 0);
}

export function retire(c: Career, msg?: string) {
  c.step = 'retired';
  moveMe(c, null);
  c.player.ret = c.world.year; delete c.player.c;
  c.news.unshift(msg ?? `${c.player.name} retires after ${c.history.filter(h => h.level === 'pro').length} pro seasons.`);
  moment(c, 'Retires', 'move');
  retireJerseys(c);
  if (considerHof(c.world, c.player)) { c.news.unshift('Elected to the Hall of Fame!'); moment(c, 'Elected to the Hall of Fame', 'award'); }
  else if (hofScore(c.player) > HOF_LINE * 0.6) c.news.unshift('Falls short of the Hall of Fame.');
  const fame = lifeOf(c).fame;
  if (fame >= 25) {
    const nets = ['Courtside Network', 'Hardwood Sports', 'Baseline TV', 'Fullcourt Media'];
    c.tvOffer = { net: nets[c.seed % nets.length], pay: Math.round(fame * fame * 900 / 1e4) * 1e4 };
    c.news.unshift(`${c.tvOffer.net} wants you as a studio analyst.`);
  }
  if (c.history.some(h => h.level === 'pro')) {
    c.jobOffers = J.jobOffers(c, (c.seed + c.season * 17) >>> 0);
    if (c.jobOffers.length) c.news.unshift(`${c.jobOffers.length} teams want you in their organization.`);
  }
}

/** Broadcasting: a three-year studio deal, paid up front. */
export function acceptTv(c: Career, yes: boolean) {
  const o = c.tvOffer; c.tvOffer = undefined;
  if (!o || !yes) return;
  storyOf(c).tv = o.pay; storyOf(c).tvNet = o.net;
  lifeOf(c).cash += o.pay * 3; c.earnings += o.pay * 3;
  moment(c, `Joins ${o.net} as a studio analyst`, 'move');
  c.news.unshift(`You join ${o.net}: 3 years, ${F.money(o.pay)} a year.`);
}

/** Teams where you starred (four-plus seasons with real production, or a title) hang your number. */
function retireJerseys(c: Career) {
  const st = storyOf(c), by = new Map<string, typeof c.history>();
  for (const h of c.history) if (h.level === 'pro') by.set(h.team, [...(by.get(h.team) ?? []), h]);
  for (const [team, hs] of by) {
    const titles = hs.filter(h => h.result === 'Champion').length, pts = hs.reduce((a, h) => a + h.pts * h.gp, 0);
    if ((hs.length >= 4 && pts >= 7000) || (titles && hs.length >= 3 && pts >= 4000)) {
      st.jerseys.push([team, c.player.num, c.world.year]);
      const wt = c.world.teams.pro.find(t => t.name === team);
      if (wt) (wt.retired ??= []).push([c.player.num, c.player.name, c.world.year]);
      c.news.unshift(`The ${team} will retire your #${c.player.num}.`); moment(c, `#${c.player.num} retired by the ${team}`, 'award');
    }
  }
}

export const contractLabel = (c: Career) => {
  const k = c.player.c;
  return k ? `${F.money(k.amt)}/yr · ${k.yrs} yr${k.yrs === 1 ? '' : 's'} left · ${k.kind}${k.ntc ? ' · no-trade' : ''}` : 'No contract';
};
export { payroll };

export function careerTotals(c: Career, level?: Level) {
  const h = c.history.filter(x => !level || x.level === level);
  const gp = h.reduce((a, x) => a + x.gp, 0);
  const tot = (k: 'pts' | 'reb' | 'ast') => h.reduce((a, x) => a + x[k] * x.gp, 0);
  return { seasons: h.length, gp, pts: gp ? tot('pts') / gp : 0, reb: gp ? tot('reb') / gp : 0, ast: gp ? tot('ast') / gp : 0, titles: h.filter(x => x.result === 'Champion').length };
}

export { standings, team };

/** League rosters point at world players: store ids only. */
export function serializeCareer(c: Career) {
  const lg = { ...c.league, teams: c.league.teams.map(t => ({ ...t, players: t.players.map(p => p.id) })) };
  return JSON.stringify({ ...c, player: undefined, league: lg });
}
export function parseCareer(s: string): Career | null {
  try {
    const c: Career = JSON.parse(s);
    if (c.v !== 2 || !c.world?.players?.me) return null;
    c.player = c.world.players.me;
    for (const t of c.league.teams) t.players = (t.players as unknown as string[]).map(id => c.world.players[id]).filter(Boolean);
    return c;
  } catch { return null; }
}
export const slotMeta = (c: Career): Store.SlotMeta => ({ id: c.slot!, name: c.player.name, sub: `${stageLabel(c)} · Y${c.world.year}`, ovr: ovr(c.player), at: Date.now() });
export function saveCareer(c: Career) {
  c.slot ??= Store.newSlotId();
  Store.writeSlot(slotMeta(c), serializeCareer(c)).catch(e => console.warn('save failed', e));
}
export async function loadCareer(id = Store.activeSlot()): Promise<Career | null> {
  await Store.migrateLegacy(d => { const c = parseCareer(d); if (!c) return null; c.slot = Store.newSlotId(); return slotMeta(c); });
  id ??= Store.activeSlot();
  if (!id) return null;
  const s = await Store.readSlot(id);
  const c = s ? parseCareer(s) : null;
  if (c) c.slot = id;
  return c;
}
export const clearCareer = (c: Career) => Store.deleteSlot(c.slot!);

/** Best single games across the whole career. */
export function careerHighs(c: Career) {
  const cols: [string, number][] = [['Points', 7], ['Rebounds', 8], ['Assists', 9], ['Steals', 10], ['Blocks', 11], ['3PT made', 15], ['Plus-minus', 19]];
  const all = [...(c.logs ?? []).flatMap(l => l.rows.map(r => ({ r, l }))), ...(c.league.log ?? []).map(r => ({ r, l: { season: c.season, lv: c.level, team: myTeam(c).abbr } }))];
  return cols.map(([name, i]) => {
    const best = all.reduce<(typeof all)[number] | null>((a, x) => (!a || (x.r[i] as number) > (a.r[i] as number) ? x : a), null);
    return { name, v: best ? (best.r[i] as number) : 0, where: best ? `${best.l.lv === 'pro' ? 'Pro' : best.l.lv === 'college' ? 'College' : 'HS'} ${best.l.team} vs ${best.r[1]}` : '' };
  });
}
