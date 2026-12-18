import { LV, type Row, type World, type WPlayer } from './world';
import type { Level } from '../sim/types';

/** Counting stats over any span. */
export interface Box { gp: number; min: number; pts: number; reb: number; ast: number; stl: number; blk: number; fgm: number; fga: number; tpm: number; tpa: number; ftm: number; fta: number; tov?: number }
export const rowBox = ([, , , gp, min, pts, reb, ast, stl, blk, fgm, fga, tpm, tpa, ftm, fta]: Row): Box => ({ gp, min, pts, reb, ast, stl, blk, fgm, fga, tpm, tpa, ftm, fta });
export function sumBox(bs: Box[]): Box {
  const t: Box = { gp: 0, min: 0, pts: 0, reb: 0, ast: 0, stl: 0, blk: 0, fgm: 0, fga: 0, tpm: 0, tpa: 0, ftm: 0, fta: 0 };
  for (const b of bs) for (const k of Object.keys(t) as (keyof Box)[]) t[k] = (t[k] ?? 0) + (b[k] ?? 0);
  return t;
}

/** Shooting efficiency and a box-score impact estimate (points above an average player per 36). */
export function adv(b: Box) {
  const tsa = b.fga + 0.44 * b.fta;
  const tov = b.tov ?? 0.13 * tsa + 0.08 * b.ast; // world history keeps no turnovers: estimate
  const per36 = (v: number) => (b.min ? (v / b.min) * 36 : 0);
  const gs = b.pts + 0.4 * b.fgm - 0.7 * b.fga - 0.4 * (b.fta - b.ftm) + 0.5 * b.reb + 0.7 * b.ast + b.stl + 0.7 * b.blk - tov;
  return {
    ts: tsa ? b.pts / (2 * tsa) : 0,
    efg: b.fga ? (b.fgm + 0.5 * b.tpm) / b.fga : 0,
    tpr: b.fga ? b.tpa / b.fga : 0,
    ftr: b.fga ? b.fta / b.fga : 0,
    p36: per36(b.pts), r36: per36(b.reb), a36: per36(b.ast),
    impact: b.min >= 60 ? (per36(gs) - 11) / 1.8 : 0,
  };
}

const lvOf = (p: WPlayer): number => {
  const pro = p.h.some(r => r[1] === 2 && r[3] > 0);
  return pro ? 2 : p.h.length ? p.h[p.h.length - 1][1] : -1;
};
/** One player's career at a level. */
export const careerBox = (p: WPlayer, lvi: number) => sumBox(p.h.filter(r => r[1] === lvi).map(rowBox));

/** Statistical profile used to find look-alikes: per-36 production, shooting, size and peak. */
function profile(p: WPlayer, lvi: number) {
  const b = careerBox(p, lvi);
  if (b.gp < 40 || b.min < 400) return null;
  const a = adv(b);
  const peak = p.h.filter(r => r[1] === lvi).reduce((m, r) => Math.max(m, r[16]), 0);
  return [a.p36 / 5, a.r36 / 2.5, a.a36 / 2, ((b.stl + b.blk) / b.min) * 36 / 0.8, a.tpr / 0.12, a.ts / 0.04, (p.height - 78) / 3, peak / 4];
}

/** The closest statistical comparisons among everyone the world remembers at the same level. */
export function similar(w: World, p: WPlayer, n = 5) {
  const lvi = lvOf(p);
  const me = lvi >= 0 ? profile(p, lvi) : null;
  if (!me) return { lv: null as Level | null, list: [] as { p: WPlayer; d: number }[] };
  const list: { p: WPlayer; d: number }[] = [];
  for (const q of Object.values(w.players)) {
    if (q === p) continue;
    const v = profile(q, lvi);
    if (!v) continue;
    list.push({ p: q, d: Math.sqrt(v.reduce((a, x, i) => a + (x - me[i]) ** 2, 0)) });
  }
  return { lv: LV[lvi], list: list.sort((a, b) => a.d - b.d).slice(0, n) };
}
/** 0-100 similarity score from a profile distance. */
export const simScore = (d: number) => Math.max(0, Math.round(100 - d * 12));
