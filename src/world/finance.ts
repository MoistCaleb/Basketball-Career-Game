import type { Rng } from '../sim/rng';

/** Collective bargaining agreement: the rules of money. */
export interface Cba {
  start: number; len: number; cap: number; growth: number; taxRatio: number;
  maxPct: [number, number, number]; minBase: number; rookieTop: number; mlePct: number;
  hist: { y: number; cap: number; note?: string }[];
}
export interface Contract { amt: number; yrs: number; kind: 'rookie' | 'std' | 'max' | 'min' | 'two-way' | 'mle'; ntc?: boolean }

export const initCba = (year: number): Cba => ({
  start: year, len: 6, cap: 140e6, growth: 0.045, taxRatio: 1.21, maxPct: [0.25, 0.3, 0.35],
  minBase: 1.2e6, rookieTop: 0.075, mlePct: 0.09, hist: [{ y: year, cap: 140e6, note: 'CBA in effect' }],
});

export const money = (n: number) => (Math.abs(n) >= 1e6 ? `$${(n / 1e6).toFixed(1)}M` : `$${Math.round(n / 1e3)}K`);
export const minSalary = (c: Cba, yos: number) => c.minBase * (1 + Math.min(10, yos) * 0.08);
export const maxSalary = (c: Cba, yos: number) => c.cap * c.maxPct[yos < 7 ? 0 : yos < 10 ? 1 : 2];
export const taxLine = (c: Cba) => c.cap * c.taxRatio;
export const mle = (c: Cba) => c.cap * c.mlePct;
export const twoWay = (c: Cba) => c.minBase * 0.5;
export const rookieScale = (c: Cba, pick: number) =>
  pick <= 30 ? Math.max(minSalary(c, 0) * 1.5, c.cap * c.rookieTop * Math.pow(0.93, pick - 1)) : minSalary(c, 0);

/** What a player is worth on the open market, given OVR (75-100 scale), age and service. */
export function marketValue(c: Cba, ovr: number, age: number, yos: number) {
  const t = Math.max(0, (ovr - 74) / 22);
  let pct = 0.015 + Math.pow(t, 1.5) * 0.42;
  if (age >= 31) pct *= Math.max(0.35, 1 - (age - 30) * 0.13);
  else if (age <= 24) pct *= 1.08; // youth premium
  return Math.max(minSalary(c, yos), Math.min(maxSalary(c, yos), c.cap * pct));
}
export const contractYears = (age: number, ovr: number, rng: Rng) =>
  age >= 33 ? 1 : age >= 30 ? rng.int(1, 2) : ovr >= 85 ? rng.int(3, 5) : rng.int(1, 4);
export function kindFor(c: Cba, amt: number, yos: number): Contract['kind'] {
  return amt >= maxSalary(c, yos) * 0.99 ? 'max' : amt <= minSalary(c, yos) * 1.01 ? 'min' : 'std';
}

/** New league year: revenue moves the cap; an expiring CBA gets renegotiated. */
export function cbaNewYear(c: Cba, year: number, rng: Rng): string[] {
  const rev = Math.max(-0.03, Math.min(0.15, c.growth + rng.normal(0, 0.03)));
  c.cap = Math.round((c.cap * (1 + rev)) / 1e5) * 1e5;
  c.minBase = Math.round((c.minBase * (1 + Math.max(0, rev))) / 1e3) * 1e3;
  if (year < c.start + c.len) {
    c.hist.push({ y: year, cap: c.cap });
    return [`Salary cap set at ${money(c.cap)} (${rev >= 0 ? '+' : ''}${(rev * 100).toFixed(1)}%).`];
  }
  c.start = year; c.len = rng.int(5, 7);
  c.growth = Math.max(0.02, Math.min(0.1, rng.normal(0.045, 0.012)));
  c.taxRatio = Math.round(Math.max(1.12, Math.min(1.32, c.taxRatio + rng.normal(0, 0.04))) * 100) / 100;
  c.maxPct = [0.25, 0.3, 0.35].map(x => Math.round(Math.max(x - 0.03, Math.min(x + 0.03, x + rng.normal(0, 0.012))) * 1000) / 1000) as Cba['maxPct'];
  c.rookieTop = Math.round(Math.max(0.06, Math.min(0.095, c.rookieTop + rng.normal(0, 0.006))) * 1000) / 1000;
  c.mlePct = Math.round(Math.max(0.07, Math.min(0.11, c.mlePct + rng.normal(0, 0.007))) * 1000) / 1000;
  if (rng.chance(0.25)) c.cap = Math.round((c.cap * (1 + rng.range(0.04, 0.1))) / 1e5) * 1e5; // new TV deal
  const note = `New ${c.len}-year CBA: cap ${money(c.cap)}, tax line ${Math.round(c.taxRatio * 100)}% of cap, max ${c.maxPct.map(x => Math.round(x * 100)).join('/')}%, MLE ${Math.round(c.mlePct * 100)}%`;
  c.hist.push({ y: year, cap: c.cap, note });
  return [note + '.'];
}
