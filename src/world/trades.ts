import type { League } from '../league/league';
import { ovr } from '../sim/generate';
import type { Rng } from '../sim/rng';
import * as F from './finance';
import { depth, payroll, playersOf, teamRating, type World, type WPlayer, type WTeam } from './world';

/**
 * AI trades between pro teams. Contenders buy proven players; rebuilding teams
 * buy youth and shed salary. A deal happens only when both front offices think
 * they win it, and it has to work under the cap (over-the-cap teams must match
 * salaries within 125%).
 */
export type Mode = 'contend' | 'middle' | 'rebuild';
export interface Trade { y: number; a: string; b: string; aGets: string[]; bGets: string[]; deadline?: boolean }

export function teamModes(w: World): Map<string, Mode> {
  const r = w.teams.pro.map(t => ({ t, r: teamRating(w, t) })).sort((a, b) => b.r - a.r);
  return new Map(r.map((x, i) => [x.t.id, i < 10 ? 'contend' : i >= 20 ? 'rebuild' : 'middle']));
}

/** How much a team in a given mode wants a player, net of his contract. */
export function worth(w: World, p: WPlayer, mode: Mode) {
  const now = ovr(p);
  const fut = p.age <= 24 ? Math.max(now, now + (p.pot - now) * 0.7) : p.age >= 31 ? now - (p.age - 30) * 1.5 : now;
  const k = mode === 'contend' ? 0.8 : mode === 'middle' ? 0.55 : 0.3;
  const eff = now * k + fut * (1 - k);
  let v = Math.pow(Math.max(0, eff - 68), 2);
  if (p.c) {
    const fair = F.marketValue(w.cba, eff, p.age, p.yos);
    const over = ((p.c.amt - fair) / w.cba.cap) * Math.max(1, p.c.yrs);
    v -= over * (mode === 'rebuild' ? 1100 : mode === 'middle' ? 800 : 550);
  }
  return v;
}

const sal = (ps: WPlayer[]) => ps.reduce((a, p) => a + (p.c?.amt ?? 0), 0);
/** Teams over the cap after a trade must roughly match salaries. */
function capOk(w: World, t: WTeam, out: WPlayer[], inc: WPlayer[]) {
  const after = payroll(w, t) - sal(out) + sal(inc);
  return after <= w.cba.cap || sal(inc) <= sal(out) * 1.25 + w.cba.cap * 0.001;
}

function move(w: World, p: WPlayer, to: WTeam) {
  const from = w.teams.pro.find(t => t.id === p.team);
  if (from) from.roster = from.roster.filter(id => id !== p.id);
  p.team = to.id; to.roster.push(p.id);
}

/** Keep a team at 13-15 players after a deal: waive the least useful, or sign the best free agent. */
function fixRoster(w: World, t: WTeam, me: string, news: string[]) {
  while (t.roster.length > 15) {
    const cut = playersOf(w, t).filter(p => p.id !== me).sort((a, b) => ovr(a) - ovr(b) + ((a.c?.amt ?? 0) - (b.c?.amt ?? 0)) / 5e6)[0];
    t.roster = t.roster.filter(id => id !== cut.id); cut.team = null; delete cut.c; w.fa.push(cut.id);
  }
  while (t.roster.length < 13) {
    const id = w.fa.filter(x => x !== me).sort((a, b) => ovr(w.players[b]) - ovr(w.players[a]))[0];
    if (!id) break;
    const p = w.players[id];
    w.fa = w.fa.filter(x => x !== id);
    p.team = t.id; p.lv = 'pro'; t.roster.push(id);
    p.c = { amt: F.minSalary(w.cba, p.yos), yrs: 1, kind: 'min' };
    news.push(`${t.name} sign ${p.name} to fill the roster.`);
  }
}

export interface TradeOpts { me?: string; lg?: League; attempts?: number; max?: number; deadline?: boolean; noTradeMe?: boolean }

/** Run a trade window. Returns the trades made (and logs them). Rosters in `lg` are updated for deadline deals. */
export function tradeWindow(w: World, rng: Rng, o: TradeOpts = {}): Trade[] {
  const me = o.me ?? 'me';
  const modes = teamModes(w);
  const done: Trade[] = [];
  const moved = new Set<string>();
  const news: string[] = [];
  const pro = w.teams.pro;
  const tradable = (p: WPlayer) => !moved.has(p.id) && p.c?.kind !== 'two-way' && !(o.noTradeMe && p.id === me) && !(p.dr && p.dr[0] === w.year && p.yos === 0 && !o.deadline);
  const name = (ps: WPlayer[]) => ps.map(p => `${p.name} (${ovr(p)} OVR, age ${p.age})`).join(' and ');

  for (let n = 0; n < (o.attempts ?? 120) && done.length < (o.max ?? 8); n++) {
    const A = pro[rng.int(0, pro.length - 1)], B = pro[rng.int(0, pro.length - 1)];
    if (A === B) continue;
    const ma = modes.get(A.id)!, mb = modes.get(B.id)!;
    // A shops someone it values less than the market does
    const shop = playersOf(w, A).filter(tradable).sort((a, b) => ovr(b) - ovr(a)).slice(0, 10);
    const target = shop[rng.int(0, Math.max(0, shop.length - 1))];
    if (!target) continue;
    const bs = playersOf(w, B).filter(tradable);
    const packs: WPlayer[][] = [];
    for (let i = 0; i < bs.length; i++) { packs.push([bs[i]]); for (let j = i + 1; j < bs.length; j++) packs.push([bs[i], bs[j]]); }
    let best: { pack: WPlayer[]; score: number } | null = null;
    for (const pack of packs) {
      const gainA = pack.reduce((a, p) => a + worth(w, p, ma), 0) - worth(w, target, ma);
      const gainB = worth(w, target, mb) - pack.reduce((a, p) => a + worth(w, p, mb), 0);
      if (gainA < 8 || gainB < 8) continue;
      if (!capOk(w, A, [target], pack) || !capOk(w, B, pack, [target])) continue;
      const score = Math.min(gainA, gainB) + rng.range(0, 4);
      if (!best || score > best.score) best = { pack, score };
    }
    if (!best) continue;
    // execute
    move(w, target, B);
    for (const p of best.pack) move(w, p, A);
    for (const p of [target, ...best.pack]) moved.add(p.id);
    const t: Trade = { y: w.year, a: A.id, b: B.id, aGets: best.pack.map(p => p.id), bGets: [target.id], deadline: o.deadline };
    done.push(t);
    const line = `Trade: ${B.name} get ${name([target])} from ${A.name} for ${name(best.pack)}.`;
    w.log.unshift([w.year, line]);
    fixRoster(w, A, me, news); fixRoster(w, B, me, news);
    if (o.lg) for (const wt of [A, B]) { const lt = o.lg.teams.find(x => x.id === wt.id); if (lt) lt.players = depth(w, wt); }
  }
  for (const s of news) w.log.unshift([w.year, s]);
  (w.trades ??= []).push(...done);
  if (w.trades.length > 200) w.trades.splice(0, w.trades.length - 200);
  return done;
}
