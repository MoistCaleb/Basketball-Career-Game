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
}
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
