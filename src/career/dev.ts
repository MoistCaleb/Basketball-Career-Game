import { ovr } from '../sim/generate';
import { Rng } from '../sim/rng';
import type { Level, Player, RatingKey } from '../sim/types';
import { GROUPS } from './groups';

/**
 * Player development.
 * - Each attribute grows toward its own ceiling (strengths stay strengths).
 * - Speed of growth depends on age and the player's hidden development curve.
 * - ~60% of a year's growth happens in-season (training focus + minutes + production),
 *   ~40% over the summer. Aging declines hit athleticism first, then finishing/defense,
 *   then playmaking, and shooting/IQ last.
 * - Injuries sideline the player; severe ones cost athleticism.
 * - Teenage growth spurts add height.
 * - Scouts' read on potential is a range that narrows with age and games played.
 */

export type Curve = 'early' | 'steady' | 'late';
export type Focus = 'balanced' | 'rest' | (typeof GROUPS)[number]['key'];
export const FOCUS_LABEL: Record<Focus, string> = {
  balanced: 'Balanced', rest: 'Rest & recover', shoot: 'Shooting', finish: 'Finishing', play: 'Playmaking', def: 'Defense', reb: 'Rebounding', ath: 'Athleticism',
};
/** Durations are in weeks; games missed depend on how often the level plays. */
export interface Injury { name: string; weeks: number; total: number; sev: 'minor' | 'moderate' | 'severe'; asked?: boolean }
export const injuryGames = (i: Injury, gpw: number) => Math.max(1, Math.ceil(i.weeks * gpw));
export type Intensity = 'light' | 'normal' | 'hard';
export type School = 'skip' | 'some' | 'full';
export const INTENSITY: Record<Intensity, { label: string; mult: number; risk: number }> = {
  light: { label: 'Light', mult: 0.7, risk: 0.7 }, normal: { label: 'Normal', mult: 1, risk: 1 }, hard: { label: 'Hard', mult: 1.3, risk: 1.45 },
};
export const SCHOOL: Record<School, { label: string; gpa: number }> = { skip: { label: 'Skip class', gpa: 1.5 }, some: { label: 'Some class', gpa: 2.6 }, full: { label: 'Full class load', gpa: 3.4 } };
/** Share of practice time left for skills (the rest goes to school). */
export const practiceShare = (level: Level, school: School) => (level === 'pro' ? 1 : level === 'hs' ? 0.5 : school === 'skip' ? 1 : school === 'some' ? 0.75 : 0.5);

export interface Dev {
  curve: Curve; peak: number; ethic: number; scoutU: number;
  intensity: Intensity; school: School; gpa: number; warned: boolean; work: number; workDays: number;
  ceil: Record<RatingKey, number>; xp: Record<RatingKey, number>; gains: Record<RatingKey, number>;
  focus: Focus; injury: Injury | null; gp: number; last: { gp: number; min: number; pts: number; reb: number; ast: number; stl: number; blk: number; tpm: number };
}

const KEYS: RatingKey[] = ['ins', 'mid', 'three', 'ft', 'pass', 'handle', 'oreb', 'dreb', 'perD', 'intD', 'stl', 'blk', 'spd', 'stam', 'iq'];
const zero = () => Object.fromEntries(KEYS.map(k => [k, 0])) as Record<RatingKey, number>;
const clamp = (v: number) => Math.max(20, Math.min(99, Math.round(v)));
const clampC = (v: number) => Math.max(20, Math.min(105, Math.round(v)));
const groupOf = (k: RatingKey) => GROUPS.find(g => g.keys.includes(k))!.key;

export function initDev(p: Player, potential: number, rng: Rng): Dev {
  const curve: Curve = rng.weighted(['early', 'steady', 'late'] as Curve[], c => (c === 'steady' ? 0.5 : 0.25));
  const o = ovr(p);
  const ceil = zero();
  for (const k of KEYS) ceil[k] = clamp(p.r[k] - o + potential + rng.normal(0, 3));
  return {
    curve, peak: curve === 'early' ? 25 : curve === 'late' ? 29 : 27, ethic: Math.max(0.85, Math.min(1.15, rng.normal(1, 0.08))), scoutU: rng.range(0.25, 0.75),
    ceil, xp: zero(), gains: zero(), focus: 'balanced', injury: null, gp: 0,
    intensity: 'normal', school: 'some', gpa: 3, warned: false, work: 0, workDays: 0,
    last: { gp: 0, min: 0, pts: 0, reb: 0, ast: 0, stl: 0, blk: 0, tpm: 0 },
  };
}

/** Fraction of the remaining gap to each ceiling closed per year, by age and curve. */
export function annualRate(age: number, curve: Curve, peak: number) {
  const base = age <= 17 ? 0.11 : age <= 21 ? 0.135 : age <= 24 ? 0.16 : age < peak ? 0.18 : age === peak ? 0.1 : 0.03;
  const shape = curve === 'early' ? (age <= 18 ? 1.35 : age <= 21 ? 1 : 0.6) : curve === 'late' ? (age <= 18 ? 0.7 : age <= 25 ? 1.3 : 1) : 1;
  return base * shape;
}

const focusMult = (f: Focus, k: RatingKey) => (f === 'balanced' ? 1 : f === 'rest' ? 0.6 : groupOf(k) === f ? 1.7 : 0.8);

function flush(p: Player, d: Dev) {
  for (const k of KEYS) {
    const n = d.xp[k] >= 1 ? Math.floor(d.xp[k]) : d.xp[k] <= -1 ? Math.ceil(d.xp[k]) : 0;
    if (!n) continue;
    const before = p.r[k];
    p.r[k] = clamp(p.r[k] + n);
    d.xp[k] -= n; d.gains[k] += p.r[k] - before;
  }
}

/** One day of the season. Returns news lines. */
/**
 * One calendar day. Game days grow you through minutes and a short shootaround; training days (off days)
 * carry most of the practice work; travel days give nothing. `offRatio` = games / off days, so a season's
 * total practice is the same whatever the calendar looks like. `cal` false = old one-day-per-game leagues.
 */
export function dailyGrowth(p: Player, d: Dev, s: Dev['last'] | undefined, gamesInSeason: number, teamPlayed: boolean, rng: Rng, gpw = 3.5, level: Level = 'pro', mult = 1, injMult = 1, kind: 'game' | 'train' | 'travel' | 'rest' = teamPlayed ? 'game' : 'rest', offRatio = 0): string[] {
  const news: string[] = [];
  const cur = s ?? d.last;
  const played = cur.gp > d.last.gp;
  const delta = { min: cur.min - d.last.min, pts: cur.pts - d.last.pts, reb: cur.reb - d.last.reb, ast: cur.ast - d.last.ast, stl: cur.stl - d.last.stl, blk: cur.blk - d.last.blk, tpm: cur.tpm - d.last.tpm };
  d.last = { ...cur };
  if (played) d.gp++;
  const cal = offRatio > 0;
  if (cal && d.injury) {
    d.injury.weeks -= 1 / 7;
    if (d.injury.weeks <= 0) { news.push(`Back from injury (${d.injury.name}).`); d.injury = null; }
  }
  const share = practiceShare(level, d.school), train = d.focus === 'rest' ? 0.5 : INTENSITY[d.intensity].mult;
  if (kind === 'train' && cal && !d.injury) {
    const rate = annualRate(p.age, d.curve, d.peak) * d.ethic * mult;
    for (const k of KEYS) d.xp[k] += (Math.max(0, d.ceil[k] - p.r[k]) * rate / gamesInSeason) * 0.15 * share * train * focusMult(d.focus, k) * offRatio;
    d.xp.iq += (1 - share) * 0.1 * (22 / gamesInSeason) * offRatio;
    flush(p, d);
  }
  if (!teamPlayed) return news;

  if (!cal && d.injury) {
    d.injury.weeks -= 1 / gpw;
    if (d.injury.weeks <= 0) { news.push(`Back from injury (${d.injury.name}).`); d.injury = null; }
  }
  const rate = annualRate(p.age, d.curve, d.peak) * d.ethic * mult;
  const minMult = played ? 0.8 + 0.5 * Math.min(1, delta.min / 32) : d.injury ? 0.25 : 0.7;
  const prod: Partial<Record<RatingKey, number>> = {
    mid: delta.pts >= 15 ? 0.05 : 0, ins: delta.pts >= 15 ? 0.05 : 0, three: delta.tpm >= 3 ? 0.08 : 0,
    pass: delta.ast >= 6 ? 0.08 : 0, iq: delta.ast >= 6 ? 0.04 : 0, dreb: delta.reb >= 8 ? 0.06 : 0, oreb: delta.reb >= 8 ? 0.04 : 0,
    stl: delta.stl >= 2 ? 0.06 : 0, blk: delta.blk >= 2 ? 0.06 : 0,
  };
  // Growth = games (minutes) + practice (skills share x intensity x focus) + big-game bumps
  const pw = cal ? 0.2 : 0.35;
  for (const k of KEYS) {
    const gap = Math.max(0, d.ceil[k] - p.r[k]);
    d.xp[k] += (gap * rate / gamesInSeason) * (0.25 * minMult + pw * share * train * focusMult(d.focus, k)) + (prod[k] ?? 0);
  }
  // School time: IQ grows regardless of ceiling
  d.xp.iq += (1 - share) * (cal ? 0.15 : 0.25) * (22 / gamesInSeason);
  if (level === 'college') {
    d.gpa = Math.max(0, Math.min(4, d.gpa + (SCHOOL[d.school].gpa + (p.r.iq - 50) * 0.01 - d.gpa) * 0.08 + rng.normal(0, 0.04)));
    if (d.gpa < 2.2 && !d.warned) { d.warned = true; news.push(`Academic warning: GPA ${d.gpa.toFixed(2)}. Below 2.0 risks your scholarship.`); }
  }
  d.work += train * share + (1 - share) * 0.8; d.workDays++;
  flush(p, d);

  // Injury risk scales with minutes, fatigue resistance, age; resting halves it.
  if (played && !d.injury) {
    const risk = 0.007 * Math.min(1.4, delta.min / 30) * (1.35 - p.r.stam / 100) * (p.age > 30 ? 1 + (p.age - 30) * 0.08 : 1) * (d.focus === 'rest' ? 0.5 : INTENSITY[d.intensity].risk) * injMult;
    if (rng.chance(risk)) { d.injury = rollInjury(rng); const n = injuryGames(d.injury, gpw); news.push(`Injured: ${d.injury.name}, out ${n} game${n > 1 ? 's' : ''} (${d.injury.total < 1 ? 'day-to-day' : `${Math.round(d.injury.total)} weeks`}).`); applyInjuryDamage(p, d, rng); }
  }
  return news;
}

function rollInjury(rng: Rng): Injury {
  const r = rng.next();
  const [name, lo, hi, sev]: [string, number, number, Injury['sev']] =
    r < 0.3 ? [rng.pick(['sprained ankle', 'bruised knee', 'jammed finger']), 0.15, 0.6, 'minor']
      : r < 0.6 ? [rng.pick(['back spasms', 'sore hamstring', 'hip pointer']), 0.3, 1.2, 'minor']
        : r < 0.88 ? [rng.pick(['hamstring strain', 'sprained knee', 'groin strain', 'high ankle sprain']), 1.5, 4, 'moderate']
          : r < 0.98 ? [rng.pick(['torn meniscus', 'broken foot', 'fractured wrist']), 4, 10, 'severe']
            : ['torn Achilles', 36, 44, 'severe'];
  const w = rng.range(lo, hi);
  return { name, weeks: w, total: w, sev };
}

function applyInjuryDamage(p: Player, d: Dev, rng: Rng) {
  if (d.injury?.sev !== 'severe') return;
  const hit = d.injury.name === 'torn Achilles' ? 6 : 2;
  for (const k of ['spd', 'stam', 'ins'] as RatingKey[]) d.xp[k] -= hit * rng.range(0.6, 1.2);
  for (const k of ['spd', 'stam'] as RatingKey[]) d.ceil[k] = clampC(d.ceil[k] - hit);
  flush(p, d);
}

/** Yearly rating loss from age: athletic first, shooting and IQ last (IQ grows into the 30s). */
export function agingDecline(k: RatingKey, age: number) {
  if (k === 'spd' || k === 'stam') return age >= 28 ? (age - 27) * 0.65 : 0;
  if (['ins', 'blk', 'oreb', 'dreb', 'intD', 'perD', 'stl'].includes(k)) return age >= 30 ? (age - 29) * 0.8 : 0;
  if (k === 'handle' || k === 'pass') return age >= 31 ? (age - 30) * 0.5 : 0;
  if (k === 'iq') return age >= 34 ? (age - 33) * 0.25 : age <= 32 ? -0.6 : 0;
  return age >= 33 ? (age - 32) * 0.5 : 0;
}

/** Summer: remaining growth, aging decline, growth spurt, potential drift. Call before age++. */
export function offseason(p: Player, d: Dev, potential: number, rng: Rng): { news: string[]; potential: number } {
  const news: string[] = [];
  if (d.injury) { d.injury.weeks -= 16; if (d.injury.weeks <= 0) { news.push(`Fully recovered from ${d.injury.name}.`); d.injury = null; } }
  const age = p.age;
  const rate = annualRate(age, d.curve, d.peak) * d.ethic;
  const train = d.focus === 'rest' ? 0.6 : INTENSITY[d.intensity].mult;
  for (const k of KEYS) d.xp[k] += Math.max(0, d.ceil[k] - p.r[k]) * rate * 0.4 * train * (d.focus === 'rest' ? 1 : focusMult(d.focus, k));
  // Ceiling rises with how hard you trained, how much you played, and how well
  const st = d.last, mpg = st.gp ? st.min / st.gp : 0;
  const gs36 = st.min > 0 ? ((st.pts + 1.2 * st.reb + 1.5 * st.ast + 2 * st.stl + 2 * st.blk) / st.min) * 36 : 0;
  const effort = d.workDays ? d.work / d.workDays : 0.8;
  const c01 = (x: number) => Math.max(0, Math.min(1, x));
  const youth = age <= 26 ? 1 : age <= 29 ? 0.4 : 0;
  const raise = youth * (c01((effort - 0.7) / 0.6) * 1.3 + c01(mpg / 32) * 0.8 + c01((gs36 - 14) / 16) * 1.1 - 0.35);
  for (const k of KEYS) d.ceil[k] = Math.max(20, Math.min(105, d.ceil[k] + raise));
  if (raise >= 1.5) news.push('Scouts rave about the work ethic: ceiling rising fast.');
  else if (raise < 0) news.push('Scouts question the work ethic: ceiling slipping.');
  // aging: athletic first, shooting and IQ last
  const decl = (k: RatingKey) => agingDecline(k, age);

  for (const k of KEYS) d.xp[k] -= decl(k) * rng.range(0.7, 1.3);
  // growth spurt
  if (age <= 17 && rng.chance(age <= 15 ? 0.3 : 0.15)) {
    const h = age <= 15 ? rng.int(1, 2) : 1;
    p.height += h;
    for (const [k, m] of [['ins', 1], ['blk', 1.5], ['dreb', 1], ['oreb', 1], ['intD', 1], ['spd', -0.8], ['handle', -0.5]] as [RatingKey, number][]) {
      d.xp[k] += h * m; d.ceil[k] = clampC(d.ceil[k] + h * m);
    }
    news.push(`Growth spurt: up ${h}" to ${Math.floor(p.height / 12)}'${p.height % 12}".`);
  }
  flush(p, d);
  // potential drifts a little with work and health
  const drift = Math.round(rng.normal(0, 0.8) + (d.ethic - 1) * 5);
  if (drift) for (const k of KEYS) d.ceil[k] = clampC(d.ceil[k] + drift);
  void potential;
  return { news, potential: ceilOvr(p, d) };
}

/** Scouts' potential range (rating points); narrows with age and games played. */
export function scoutRange(potential: number, d: Dev, age: number): [number, number] {
  const w = Math.max(0, 14 - (age - 14) * 1.6 - d.gp / 45);
  return [Math.round(potential - w * d.scoutU), Math.round(potential + w * (1 - d.scoutU))];
}

export const curveHint = (d: Dev, age: number) =>
  age < 17 ? 'Too early to tell' : d.curve === 'early' ? 'Early bloomer' : d.curve === 'late' ? 'Late bloomer' : 'Steady developer';

/** OVR the player would have at every attribute ceiling. */
export const ceilOvr = (p: Player, d: Dev) => Math.min(99, ovr({ ...p, r: Object.fromEntries(KEYS.map(k => [k, Math.min(99, d.ceil[k])])) as Record<RatingKey, number> }));
/** Pros are pros: make sure the ceiling is at least this OVR. */
export function ceilFloor(p: Player, d: Dev, min: number) {
  const gap = min - ceilOvr(p, d);
  if (gap > 0) for (const k of KEYS) d.ceil[k] = clampC(d.ceil[k] + gap + 0.5);
}

export const newSeasonDev = (d: Dev) => { d.gains = zero(); d.work = 0; d.workDays = 0; d.warned = false; d.last = { gp: 0, min: 0, pts: 0, reb: 0, ast: 0, stl: 0, blk: 0, tpm: 0 }; };
