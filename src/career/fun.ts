import type { Fx, Instruction, Level, Pos } from '../sim/types';
import type { League, LogRow, Totals } from '../league/league';
import type { World, WPlayer } from '../world/world';
import { hofScore } from '../world/awards';

/** Streaks, badges, big nights, season goals and skill points: the things that make a season feel like yours. */
export interface Goal { k: 'ppg' | 'rpg' | 'apg' | 'wins' | 'star' | 'fg' | 'gp'; target: number; label: string; met?: boolean }
export interface Fun {
  hot: number; badges: Record<string, number>; ins?: Instruction;
  banner?: { text: string; s: number; d: number };
  goals?: Goal[]; gs?: number; awStart?: number;
  sp: number; clutch: number; seen?: number;
  recap?: Recap; pr?: { d: number; ranks: string[]; prev?: string[] };
  /** achievements unlocked: id -> world year */
  ach?: Record<string, number>;
  /** pop-ups waiting to show: achievement unlocks, level-ups, signature moves */
  toasts?: Toast[];
  feed?: Post[];
  mvp?: { d: number; rank: number; top: [string, string, number][]; label: string };
  drill?: number; contest?: { s: number; three?: boolean; dunk?: boolean; done?: string[] };
  ovrSeen?: number; rSnap?: Record<string, number>;
  sigs?: string[];
}
export interface Toast { k: 'ach' | 'level' | 'sig' | 'title'; title: string; body: string }
export interface Post { who: string; handle: string; text: string; s: number; tone: 1 | 0 | -1 }
export interface Recap { s: number; title: string; lines: string[]; goals: Goal[]; badges: string[]; sp: number }
export const newFun = (): Fun => ({ hot: 0, badges: {}, sp: 0, clutch: 0 });

export const INSTRUCTIONS: [Instruction | undefined, string, string][] = [
  [undefined, 'Play your game', 'No special focus.'],
  ['rim', 'Attack the rim', 'More drives and touches. Bonus: 6+ free throws or 10+ paint points.'],
  ['three', 'Hunt threes', 'More threes. Bonus: 3+ threes made.'],
  ['pass', 'Set up teammates', 'Fewer shots, better looks for others. Bonus: 7+ assists.'],
  ['lock', 'Lock down their star', 'Tougher defense on your man. Bonus: 3+ steals and blocks.'],
];
/** Did the game meet the instruction's bonus target? row = LogRow */
export function insMet(ins: Instruction | undefined, r: LogRow) {
  if (!ins) return false;
  return ins === 'rim' ? r[18] >= 6 || r[7] - r[15] * 3 - r[17] >= 10 : ins === 'three' ? r[15] >= 3 : ins === 'pass' ? r[9] >= 7 : r[10] + r[11] >= 3;
}

// ---------- hot and cold ----------
export const hotLabel = (h: number) => (h >= 3 ? 'On fire' : h >= 2 ? 'Heating up' : h >= 1 ? 'Warm' : h <= -2 ? 'Ice cold' : h <= -1 ? 'Cold' : '');
export function streak(f: Fun, r: LogRow, avg: number): string | null {
  const pts = r[7], fg = r[14] ? r[13] / r[14] : 0.45, was = f.hot;
  if (r[6] < 8) return null;
  if (pts >= Math.max(8, avg * 1.3) && fg >= 0.48) f.hot = Math.min(3, f.hot + 1);
  else if (pts <= avg * 0.6 || fg < 0.33) f.hot = Math.max(-3, f.hot - 1);
  else f.hot += f.hot > 0 ? -0.5 : f.hot < 0 ? 0.5 : 0;
  if (f.hot >= 2 && was < 2) return `${hotLabel(f.hot)}: you're in a groove.`;
  if (f.hot <= -2 && was > -2) return 'Ice cold. Time to shoot your way out of it.';
  return null;
}

// ---------- badges ----------
interface BadgeDef { id: string; name: string; what: string; fx: keyof Fx | 'inj'; step: number; tiers: [number, number, number]; val: (s: Totals, gpt: number, clutch: number) => number; min?: (s: Totals) => boolean }
const pg = (s: Totals, k: keyof Totals) => ((s[k] as number) ?? 0) / Math.max(1, s.gp);
export const BADGES: BadgeDef[] = [
  { id: 'sniper', name: 'Sniper', what: '3PT%', fx: 'three', step: 0.012, tiers: [0.36, 0.39, 0.42], val: s => (s.tpa ? s.tpm / s.tpa : 0), min: s => pg(s, 'tpa') >= 3 },
  { id: 'slasher', name: 'Slasher', what: 'free throws per game', fx: 'rim', step: 0.012, tiers: [3.5, 5.5, 7.5], val: s => pg(s, 'fta') },
  { id: 'bucket', name: 'Bucket Getter', what: 'points per game', fx: 'mid', step: 0.012, tiers: [15, 21, 27], val: s => pg(s, 'pts') },
  { id: 'general', name: 'Floor General', what: 'assists per game', fx: 'pass', step: 0.01, tiers: [4.5, 6.5, 8.5], val: s => pg(s, 'ast') },
  { id: 'lock', name: 'Lockdown', what: 'steals + blocks per game', fx: 'def', step: 0.01, tiers: [1.5, 2.1, 2.8], val: s => (s.stl + s.blk) / Math.max(1, s.gp) },
  { id: 'glass', name: 'Glass Cleaner', what: 'rebounds per game', fx: 'reb', step: 0.12, tiers: [7, 9.5, 12], val: s => pg(s, 'reb') },
  { id: 'clutch', name: 'Clutch Gene', what: 'clutch buckets in a season', fx: 'clutch', step: 0.035, tiers: [4, 8, 13], val: (_s, _g, c) => c },
  { id: 'iron', name: 'Iron Man', what: 'share of games played', fx: 'inj', step: 0.1, tiers: [0.85, 0.94, 1], val: (s, gpt) => s.gp / gpt, min: s => pg(s, 'min') >= 20 },
];
export const TIER = ['', 'Bronze', 'Silver', 'Gold'];
export const TIER_COLOR = ['', '#c8875a', '#c9ced8', '#ffc23d'];
export function badgeFx(f: Fun): Fx {
  const fx: Fx = {};
  for (const b of BADGES) { const t = f.badges[b.id] ?? 0; if (t && b.fx !== 'inj') fx[b.fx] = (fx[b.fx] ?? 0) + t * b.step; }
  for (const sg of SIGS) if (f.sigs?.includes(sg.id)) fx[sg.fx] = (fx[sg.fx] ?? 0) + sg.amt;
  const h = f.hot * 0.009;
  fx.rim = (fx.rim ?? 0) + h; fx.mid = (fx.mid ?? 0) + h; fx.three = (fx.three ?? 0) + h;
  return fx;
}
export const ironMult = (f?: Fun) => 1 - (f?.badges.iron ?? 0) * 0.1;
/** Season-end: earn or upgrade badges from what you actually did. */
export function evalBadges(f: Fun, s: Totals | undefined, gpt: number): string[] {
  if (!s || s.gp < gpt * 0.4) return [];
  const out: string[] = [];
  for (const b of BADGES) {
    if (b.min && !b.min(s)) continue;
    const v = b.val(s, gpt, f.clutch);
    const t = b.tiers.filter(x => v >= x).length;
    if (t > (f.badges[b.id] ?? 0)) { out.push(`${TIER[t]} ${b.name}`); f.badges[b.id] = t; }
  }
  return out;
}

// ---------- big nights ----------
export function bigNight(r: LogRow): string | null {
  const [pts, reb, ast, stl, blk] = [r[7], r[8], r[9], r[10], r[11]];
  const tens = [pts, reb, ast, stl, blk].filter(x => x >= 10).length;
  const vs = `${r[2] ? 'vs' : '@'} ${r[1]}`;
  if (r[21]) return `Game-winner ${vs}! ${pts} points and the dagger.`;
  if (pts >= 60) return `${pts} points ${vs}. A night nobody will forget.`;
  if (pts >= 50) return `${pts}-point explosion ${vs}.`;
  if (tens >= 3 && (stl >= 10 || blk >= 10 || ast >= 10 && reb >= 10 && pts >= 10)) return `Triple-double ${vs}: ${pts}/${reb}/${ast}.`;
  if (pts >= 40) return `${pts} points ${vs}.`;
  if (pts >= 20 && reb >= 20) return `${pts} and ${reb} ${vs}. Monster double-double.`;
  return null;
}

// ---------- goals ----------
export function makeGoals(o: { level: Level; pos: Pos; ovr: number; teamRank: number; nTeams: number; gpt: number; last?: { pts: number; reb: number; ast: number } }): Goal[] {
  const base = o.last ?? { pts: o.teamRank >= 0 && o.ovr >= 70 ? 14 : 6, reb: 3, ast: 2 };
  const r1 = (x: number) => Math.round(x * 2) / 2;
  const goals: Goal[] = [];
  const ppg = Math.max(4, r1(base.pts * 1.12 + 1));
  goals.push({ k: 'ppg', target: ppg, label: `Average ${ppg} points` });
  const big = o.pos === 'PF' || o.pos === 'C';
  if (big) { const t = Math.max(3, r1(base.reb * 1.12 + 0.5)); goals.push({ k: 'rpg', target: t, label: `Average ${t} rebounds` }); }
  else { const t = Math.max(2, r1(base.ast * 1.12 + 0.5)); goals.push({ k: 'apg', target: t, label: `Average ${t} assists` }); }
  if (o.level === 'pro' && o.ovr >= 79) goals.push({ k: 'star', target: 1, label: 'Make the All-Star team' });
  else if (o.level !== 'pro' && o.ovr >= (o.level === 'hs' ? 58 : 66)) goals.push({ k: 'star', target: 1, label: o.level === 'hs' ? 'Earn a season honor (All-State or better)' : 'Earn a season honor (All-American or award)' });
  else {
    const exp = o.gpt * (0.3 + 0.4 * (1 - o.teamRank / Math.max(1, o.nTeams - 1)));
    const w = Math.round(exp + o.gpt * 0.06);
    goals.push({ k: 'wins', target: w, label: `Win ${w} games` });
  }
  return goals;
}
export function goalValue(g: Goal, s: Totals | undefined, wins: number, honors: string[]) {
  const n = Math.max(1, s?.gp ?? 0);
  switch (g.k) {
    case 'ppg': return (s?.pts ?? 0) / n;
    case 'rpg': return (s?.reb ?? 0) / n;
    case 'apg': return (s?.ast ?? 0) / n;
    case 'wins': return wins;
    case 'gp': return s?.gp ?? 0;
    case 'fg': return s?.fga ? s.fgm / s.fga : 0;
    case 'star': return honors.length ? 1 : 0;
  }
}
export const STAR_HONORS = ['AS', 'MVP', 'AL1', 'AL2', 'AL3', 'DPOY', 'ROY', 'SMOY', 'POY', 'FOY', 'AA1', 'AA2', 'MRB', 'ST1'];

// ---------- skill points ----------
export const spCost = (v: number) => (v >= 85 ? 3 : v >= 75 ? 2 : 1);

// ---------- legacy ----------
/** Where the player ranks all-time by career résumé (Hall of Fame score). */
export function legacy(w: World, me: WPlayer) {
  const all = Object.values(w.players).filter(p => p.h.some(r => r[1] === 2) || p.id === me.id);
  const sc = (p: WPlayer) => hofScore(p);
  const sorted = all.map(p => [p, sc(p)] as const).sort((a, b) => b[1] - a[1]);
  const i = sorted.findIndex(([p]) => p.id === me.id);
  const next = i > 0 ? sorted[i - 1][0] : undefined;
  return { rank: i + 1, total: sorted.length, score: sorted[i]?.[1] ?? 0, next: next?.name, gap: i > 0 ? sorted[i - 1][1] - sorted[i][1] : 0 };
}
/** Career totals leaders (pro) for points; returns your place. */
export function careerRecordRank(w: World, me: WPlayer, k: 5 | 6 | 7 = 5) {
  const tot = (p: WPlayer) => p.h.filter(r => r[1] === 2).reduce((a, r) => a + r[k], 0);
  const list = Object.values(w.players).map(p => [p, tot(p)] as const).filter(x => x[1] > 0).sort((a, b) => b[1] - a[1]);
  const i = list.findIndex(([p]) => p.id === me.id);
  return { rank: i + 1, total: list[i]?.[1] ?? 0, leader: list[0]?.[0].name, top: list[0]?.[1] ?? 0, next: i > 0 ? list[i - 1][0].name : undefined, nextVal: i > 0 ? list[i - 1][1] : 0 };
}

// ---------- power rankings ----------
export function powerRanks(lg: League): string[] {
  const sc = (id: string) => { const r = lg.rec[id], g = Math.max(1, r.w + r.l); return (r.w / g) * 40 + (r.pf - r.pa) / g + (r.strk > 0 ? Math.min(r.strk, 6) * 0.3 : Math.max(r.strk, -6) * 0.3); };
  return lg.teams.map(t => t.id).sort((a, b) => sc(b) - sc(a));
}

// ---------- signature moves ----------
export const SIGS: { id: string; name: string; key: keyof import('../sim/types').Ratings; fx: keyof Fx; amt: number; shot?: 'rim' | 'mid' | 'three'; desc: string }[] = [
  { id: 'deep', name: 'Logo Range', key: 'three', fx: 'three', amt: 0.02, shot: 'three', desc: 'Threes from way downtown.' },
  { id: 'poster', name: 'Posterizer', key: 'ins', fx: 'rim', amt: 0.02, shot: 'rim', desc: 'Finishes through anybody.' },
  { id: 'ankle', name: 'Ankle Breaker', key: 'handle', fx: 'mid', amt: 0.02, shot: 'mid', desc: 'Step-backs that drop defenders.' },
  { id: 'dime', name: 'No-Look Dimes', key: 'pass', fx: 'pass', amt: 0.015, desc: 'Teammates shoot better off your passes.' },
  { id: 'pick', name: 'Pickpocket', key: 'stl', fx: 'def', amt: 0.015, desc: 'Your man shoots worse.' },
  { id: 'wall', name: 'The Wall', key: 'blk', fx: 'def', amt: 0.015, desc: 'Nothing easy at the rim.' },
];
/** New signature moves unlocked at 85+ in the key rating. */
export function checkSigs(f: Fun, r: import('../sim/types').Ratings): string[] {
  const got: string[] = [];
  for (const sg of SIGS) if (r[sg.key] >= 85 && !f.sigs?.includes(sg.id)) { (f.sigs ??= []).push(sg.id); got.push(sg.name); (f.toasts ??= []).push({ k: 'sig', title: `Signature move: ${sg.name}`, body: sg.desc }); }
  return got;
}

// ---------- achievements ----------
export interface AchCtx { rows: LogRow[]; aw: string[]; titles: number; gold: number; badges: number; careerPts: number; seasons: number; fame: number; cash: number; ovr: number; hof: boolean; contests: string[] }
export const ACH: { id: string; name: string; desc: string; test: (x: AchCtx) => boolean }[] = [
  { id: 'p20', name: 'Getting buckets', desc: 'Score 20 in a game', test: x => x.rows.some(r => r[7] >= 20) },
  { id: 'p30', name: 'Thirty piece', desc: 'Score 30 in a game', test: x => x.rows.some(r => r[7] >= 30) },
  { id: 'p40', name: 'Forty bomb', desc: 'Score 40 in a game', test: x => x.rows.some(r => r[7] >= 40) },
  { id: 'p50', name: 'Fifty', desc: 'Score 50 in a game', test: x => x.rows.some(r => r[7] >= 50) },
  { id: 'td', name: 'Triple-double', desc: '10+ in three categories', test: x => x.rows.some(r => [r[7], r[8], r[9], r[10], r[11]].filter(v => v >= 10).length >= 3) },
  { id: 'r20', name: 'Glass eater', desc: '20 rebounds in a game', test: x => x.rows.some(r => r[8] >= 20) },
  { id: 'a15', name: 'Dime dropper', desc: '15 assists in a game', test: x => x.rows.some(r => r[9] >= 15) },
  { id: 't8', name: 'Rain man', desc: '8 threes in a game', test: x => x.rows.some(r => r[15] >= 8) },
  { id: 'b5', name: 'Rim protector', desc: '5 blocks in a game', test: x => x.rows.some(r => r[11] >= 5) },
  { id: 'gw', name: 'Ice in the veins', desc: 'Hit a game-winner', test: x => x.rows.some(r => r[21]) },
  { id: 'gw3', name: 'Mr. Clutch', desc: 'Hit 3 game-winners', test: x => x.rows.filter(r => r[21]).length >= 3 },
  { id: 'po40', name: 'Playoff legend', desc: 'Score 40 in a playoff game', test: x => x.rows.some(r => r[20] && r[7] >= 40) },
  { id: 'as', name: 'All-Star', desc: 'Make an All-Star team', test: x => x.aw.includes('AS') },
  { id: 'as5', name: 'Perennial', desc: 'Five All-Star nods', test: x => x.aw.filter(k => k === 'AS').length >= 5 },
  { id: 'mvp', name: 'Most Valuable', desc: 'Win MVP', test: x => x.aw.includes('MVP') },
  { id: 'dpoy', name: 'Lockdown', desc: 'Win Defensive Player of the Year', test: x => x.aw.includes('DPOY') },
  { id: 'roy', name: 'Rookie of the Year', desc: 'Win Rookie of the Year', test: x => x.aw.includes('ROY') },
  { id: 'state', name: 'State champ', desc: 'Win a state title', test: x => x.aw.includes('SC') },
  { id: 'natl', name: 'Cutting down nets', desc: 'Win a national title', test: x => x.aw.includes('NC') },
  { id: 'ring', name: 'Ring', desc: 'Win a pro title', test: x => x.titles >= 1 },
  { id: 'ring3', name: 'Dynasty', desc: 'Win three pro titles', test: x => x.titles >= 3 },
  { id: 'fmvp', name: 'Finals MVP', desc: 'Win Finals MVP', test: x => x.aw.includes('FMVP') },
  { id: 'gold', name: 'Golden', desc: 'Win international gold', test: x => x.aw.includes('IG') },
  { id: 'k10', name: '10,000 club', desc: '10,000 career pro points', test: x => x.careerPts >= 10000 },
  { id: 'k20', name: '20,000 club', desc: '20,000 career pro points', test: x => x.careerPts >= 20000 },
  { id: 'badge3', name: 'Decorated', desc: 'Own 3 Gold badges', test: x => x.gold >= 3 },
  { id: 'o90', name: 'Elite', desc: 'Reach 90 OVR', test: x => x.ovr >= 90 },
  { id: 'fame', name: 'Household name', desc: 'Reach 80 fame', test: x => x.fame >= 80 },
  { id: 'rich', name: 'Generational wealth', desc: 'Bank $50M', test: x => x.cash >= 50e6 },
  { id: 'vet', name: 'Iron horse', desc: 'Play 15 pro seasons', test: x => x.seasons >= 15 },
  { id: 'hof', name: 'Immortal', desc: 'Make the Hall of Fame', test: x => x.hof },
  { id: 'dunk', name: 'Air show', desc: 'Win the dunk contest', test: x => x.contests.includes('dunk') },
  { id: 'three', name: 'Splash', desc: 'Win the 3-point contest', test: x => x.contests.includes('three') },
];
export function checkAch(f: Fun, x: AchCtx, year: number): string[] {
  const got: string[] = [];
  for (const a of ACH) if (!f.ach?.[a.id] && a.test(x)) { (f.ach ??= {})[a.id] = year; got.push(a.name); (f.toasts ??= []).push({ k: 'ach', title: `Achievement: ${a.name}`, body: a.desc }); }
  return got;
}

// ---------- award race ----------
export function mvpRace(lg: League, names: (id: string) => string): { rank: number; top: [string, string, number][] } {
  const games = Math.max(1, ...Object.values(lg.rec).map(r => r.w + r.l));
  const teamOf = new Map<string, string>(); for (const t of lg.teams) for (const p of t.players) teamOf.set(p.id, t.id);
  const sc = Object.entries(lg.stats).filter(([, s]) => s.gp >= games * 0.5).map(([id, s]) => {
    const r = lg.rec[teamOf.get(id) ?? ''] ?? { w: 0, l: 1 };
    const prod = (s.pts + 0.9 * s.reb + 1.4 * s.ast + 1.6 * s.stl + 1.6 * s.blk - s.tov - 0.6 * (s.fga - s.fgm)) / s.gp;
    return [id, prod * (0.55 + r.w / Math.max(1, r.w + r.l))] as const;
  }).sort((a, b) => b[1] - a[1]);
  return { rank: sc.findIndex(([id]) => id === 'me') + 1, top: sc.slice(0, 5).map(([id, v]) => [id, names(id), Math.round(v * 10) / 10]) };
}

// ---------- social feed ----------
const FANS = ['hoopsdad', 'buckets_only', 'courtside_kim', 'statnerd', 'the_real_coach', 'rimrocker', 'splashzone', 'benchwarmer88', 'nightcap_hoops', 'grandma_ballin'];
const MEDIA = ['Hoop Wire', 'Baseline Daily', 'The Paint', 'Full Court Press'];
export function postsForGame(r: LogRow, name: string, avg: number, s: number, rand: () => number, rival?: string): Post[] {
  const out: Post[] = [], pts = r[7], won = r[3] === 1, fan = () => FANS[Math.floor(rand() * FANS.length)];
  const nick = name.split(' ')[1] ?? name;
  if (pts >= Math.max(25, avg * 1.6)) out.push({ who: fan(), handle: '@' + fan(), text: [`${nick} with ${pts}?? somebody check on the defense`, `${pts} from ${nick} tonight. we are so back`, `I've been saying it. ${nick} is HIM. ${pts} pts`][Math.floor(rand() * 3)], s, tone: 1 });
  else if (pts <= avg * 0.4 && r[6] >= 15) out.push({ who: fan(), handle: '@' + fan(), text: [`${pts} points from ${nick}. bench him`, `${nick} looked lost out there`, `not ${nick}'s night. ${r[13]}-${r[14]} shooting yikes`][Math.floor(rand() * 3)], s, tone: -1 });
  if (r[21]) out.push({ who: MEDIA[Math.floor(rand() * 4)], handle: '@media', text: `DAGGER. ${name} buries the game-winner ${r[2] ? 'at home' : 'on the road'}.`, s, tone: 1 });
  if (!won && rand() < 0.15) out.push({ who: fan(), handle: '@' + fan(), text: `another L. ${['this team needs a shakeup', 'trade everybody but the mascot', 'refs were brutal tho'][Math.floor(rand() * 3)]}`, s, tone: -1 });
  if (rival && rand() < 0.2) out.push({ who: rival, handle: '@' + rival.toLowerCase().replace(/\W+/g, ''), text: [`Good game tonight. Wasn't impressed by some people though 👀`, `Some guys get all the hype. I just hoop.`, `See you soon ${nick}.`][Math.floor(rand() * 3)], s, tone: 0 });
  return out;
}
export function pushPosts(f: Fun, ps: Post[]) { f.feed = [...ps.reverse(), ...(f.feed ?? [])].slice(0, 40); }

// ---------- contests ----------
/** Three-point contest: 25 shots; your makes come from the meter, the field is simulated. */
export function threeField(rand: () => number) { return Array.from({ length: 7 }, () => Math.round(14 + rand() * 12)); }
export function dunkField(rand: () => number) { return Array.from({ length: 3 }, () => Math.round(80 + rand() * 60)); }

// ---------- negotiation ----------
/** The team's answer to a counter: how far above their number you asked, their patience, and how much they value you. */
export function counter(ask: number, offer: number, round: number, rand: () => number): 'yes' | 'meet' | 'walk' {
  const over = ask / offer - 1;
  if (over <= 0.02) return 'yes';
  const pWalk = Math.max(0, over * 2.2 + round * 0.12 - 0.1);
  const pYes = Math.max(0, 0.55 - over * 4 - round * 0.1);
  const x = rand();
  return x < pYes ? 'yes' : x < pYes + pWalk ? 'walk' : 'meet';
}
