import type { League } from '../league/league';
import { ovr } from '../sim/generate';
import type { Rng } from '../sim/rng';
import * as F from './finance';
import { depth, payroll, playersOf, teamRating, type World, type WPlayer, type WTeam } from './world';

type Asset = WPlayer | Pick;
const isPick = (a: Asset): a is Pick => 'orig' in a;

/**
 * AI trades between pro teams. Contenders buy proven players; rebuilding teams
 * buy youth and shed salary. A deal happens only when both front offices think
 * they win it, and it has to work under the cap (over-the-cap teams must match
 * salaries within 125%).
 */
export type Mode = 'contend' | 'middle' | 'rebuild';
export interface Trade { y: number; a: string; b: string; aGets: string[]; bGets: string[]; deadline?: boolean }
/** A draft pick: year, round, original team (decides the slot), current owner. */
export interface Pick { y: number; r: 1 | 2; orig: string; own: string }

/** Every team holds its own picks four drafts out. */
export function ensurePicks(w: World) {
  w.picks = (w.picks ?? []).filter(p => p.y > (w.drafted ?? 0));
  for (let y = Math.max(w.year, (w.drafted ?? 0) + 1); y <= w.year + 3; y++) for (const t of w.teams.pro) for (const r of [1, 2] as const)
    if (!w.picks.some(p => p.y === y && p.r === r && p.orig === t.id)) w.picks.push({ y, r, orig: t.id, own: t.id });
}
export const pickLabel = (w: World, p: Pick) => `Y${p.y} ${p.r === 1 ? '1st' : '2nd'}${p.orig !== p.own ? ` (via ${w.teams.pro.find(t => t.id === p.orig)?.abbr})` : ''}`;

/** Projected slot: the worse the original team, the better the pick; far-off years are a coin flip. */
let rankCache: { w: World; ranks: Map<string, number> } | null = null;
/** Worst team = 1. Cached for the duration of a trade window. */
function rankOf(w: World, id: string) {
  if (rankCache?.w !== w) rankCache = { w, ranks: new Map(w.teams.pro.map(t => ({ id: t.id, r: teamRating(w, t) })).sort((a, b) => a.r - b.r).map((x, i) => [x.id, i + 1])) };
  return rankCache.ranks.get(id) ?? 15;
}
export function projSlot(w: World, p: Pick) {
  const rank = rankOf(w, p.orig);
  const out = p.y - w.year;
  const k = out <= 0 ? 0.85 : out === 1 ? 0.6 : out === 2 ? 0.3 : 0.1;
  return rank * k + 15.5 * (1 - k);
}
export function pickWorth(w: World, p: Pick, mode: Mode) {
  const s = projSlot(w, p);
  const base = p.r === 2 ? 6 : 30 + 230 * Math.pow(Math.max(0, 30 - s) / 29, 1.7);
  return base * (mode === 'rebuild' ? 1.4 : mode === 'middle' ? 1 : 0.6) * Math.pow(0.92, Math.max(0, p.y - w.year));
}

export function teamModes(w: World): Map<string, Mode> {
  const r = w.teams.pro.map(t => ({ t, r: teamRating(w, t) })).sort((a, b) => b.r - a.r);
  const m = new Map(r.map((x, i) => [x.t.id, (i < 10 ? 'contend' : i >= 20 ? 'rebuild' : 'middle') as Mode]));
  for (const t of w.teams.pro) t.mode = m.get(t.id);
  return m;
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

export interface TradeOpts { me?: string; lg?: League; attempts?: number; max?: number; deadline?: boolean; noTradeMe?: boolean; skip?: string }

/** Run a trade window. Returns the trades made (and logs them). Rosters in `lg` are updated for deadline deals. */
export function tradeWindow(w: World, rng: Rng, o: TradeOpts = {}): Trade[] {
  const me = o.me ?? 'me';
  const modes = teamModes(w);
  const done: Trade[] = [];
  const moved = new Set<string>();
  const news: string[] = [];
  const pro = w.teams.pro;
  const tradable = (p: WPlayer) => !moved.has(p.id) && p.c?.kind !== 'two-way' && !p.c?.ntc && !(o.noTradeMe && p.id === me) && !(p.dr && p.dr[0] === w.year && p.yos === 0 && !o.deadline);
  ensurePicks(w);
  rankCache = null;
  const name = (as: Asset[]) => as.map(a => (isPick(a) ? pickLabel(w, a) : `${a.name} (${ovr(a)} OVR, age ${a.age})`)).join(' and ');
  const val = (a: Asset, m: Mode) => (isPick(a) ? pickWorth(w, a, m) : worth(w, a, m));
  const players = (as: Asset[]) => as.filter((a): a is WPlayer => !isPick(a));
  const usedPicks = new Set<Pick>();
  const picksOf = (t: WTeam) => w.picks!.filter(p => p.own === t.id && p.y >= w.year && !usedPicks.has(p) && !(p.y === w.year && !o.deadline));

  for (let n = 0; n < (o.attempts ?? 120) && done.length < (o.max ?? 8); n++) {
    const A = pro[rng.int(0, pro.length - 1)], B = pro[rng.int(0, pro.length - 1)];
    if (A === B || A.id === o.skip || B.id === o.skip) continue;
    const ma = modes.get(A.id)!, mb = modes.get(B.id)!;
    // A shops one of its top players
    const shop = playersOf(w, A).filter(tradable).sort((a, b) => ovr(b) - ovr(a)).slice(0, 10);
    const target = shop[rng.int(0, Math.max(0, shop.length - 1))];
    if (!target) continue;
    // B pays with players, picks, or both (up to two pieces, three with a second-rounder)
    const bs: Asset[] = [...playersOf(w, B).filter(tradable), ...picksOf(B)];
    const packs: Asset[][] = [];
    for (let i = 0; i < bs.length; i++) {
      packs.push([bs[i]]);
      for (let j = i + 1; j < bs.length; j++) {
        packs.push([bs[i], bs[j]]);
        for (let k = j + 1; k < bs.length; k++) if (isPick(bs[k]) && (bs[k] as Pick).r === 2) packs.push([bs[i], bs[j], bs[k]]);
      }
    }
    let best: { pack: Asset[]; score: number } | null = null;
    const va = new Map(bs.map(x => [x, val(x, ma)])), vb = new Map(bs.map(x => [x, val(x, mb)]));
    const ta = worth(w, target, ma), tb = worth(w, target, mb);
    for (const pack of packs) {
      const gainA = pack.reduce((a, x) => a + va.get(x)!, 0) - ta;
      const gainB = tb - pack.reduce((a, x) => a + vb.get(x)!, 0);
      if (gainA < 8 || gainB < 8) continue;
      const ps = players(pack);
      if (!capOk(w, A, [target], ps) || !capOk(w, B, ps, [target])) continue;
      const score = Math.min(gainA, gainB) + rng.range(0, 4);
      if (!best || score > best.score) best = { pack, score };
    }
    if (!best) continue;
    // execute
    move(w, target, B);
    for (const a of best.pack) { if (isPick(a)) { a.own = A.id; usedPicks.add(a); } else move(w, a, A); }
    moved.add(target.id); for (const p of players(best.pack)) moved.add(p.id);
    const id = (a: Asset) => (isPick(a) ? `pick:${a.y}:${a.r}:${a.orig}` : a.id);
    const t: Trade = { y: w.year, a: A.id, b: B.id, aGets: best.pack.map(id), bGets: [target.id], deadline: o.deadline };
    done.push(t);
    w.log.unshift([w.year, `Trade: ${B.name} get ${name([target])} from ${A.name} for ${name(best.pack)}.`]);
    fixRoster(w, A, me, news); fixRoster(w, B, me, news);
    if (o.lg) for (const wt of [A, B]) { const lt = o.lg.teams.find(x => x.id === wt.id); if (lt) lt.players = depth(w, wt); }
  }
  for (const s of news) w.log.unshift([w.year, s]);
  (w.trades ??= []).push(...done);
  if (w.trades.length > 200) w.trades.splice(0, w.trades.length - 200);
  return done;
}

/** The user asked out: find the team that wants him most; his team takes a modest return. */
export function forceTrade(w: World, rng: Rng, id: string, lg?: League): WTeam | null {
  const p = w.players[id];
  const A = w.teams.pro.find(t => t.id === p?.team);
  if (!p || !A) return null;
  ensurePicks(w); rankCache = null;
  const modes = teamModes(w);
  const ma = modes.get(A.id)!;
  let best: { B: WTeam; pack: Asset[]; score: number } | null = null;
  for (const B of w.teams.pro) {
    if (B === A) continue;
    const mb = modes.get(B.id)!;
    const tb = worth(w, p, mb), ta = worth(w, p, ma);
    const bs: Asset[] = [...playersOf(w, B).filter(x => x.c?.kind !== 'two-way' && !x.c?.ntc && x.id !== id), ...w.picks!.filter(x => x.own === B.id && x.y > w.year - (lg ? 1 : 0))];
    for (let i = 0; i < bs.length; i++) for (let j = i; j < bs.length; j++) {
      const pack = i === j ? [bs[i]] : [bs[i], bs[j]];
      const va = pack.reduce((a, x) => a + (isPick(x) ? pickWorth(w, x, ma) : worth(w, x, ma)), 0);
      const vb = pack.reduce((a, x) => a + (isPick(x) ? pickWorth(w, x, mb) : worth(w, x, mb)), 0);
      if (tb - vb < 0 || va < ta * 0.5) continue; // the buyer must win; the seller takes at least half value
      const ps = pack.filter((x): x is WPlayer => !isPick(x));
      if (!capOk(w, A, [p], ps) || !capOk(w, B, ps, [p])) continue;
      const score = va + (tb - vb) * 0.5 + rng.range(0, 5);
      if (!best || score > best.score) best = { B, pack, score };
    }
  }
  if (!best) return null;
  const { B, pack } = best;
  move(w, p, B);
  for (const a of pack) { if (isPick(a)) a.own = A.id; else move(w, a, A); }
  const name = (as: Asset[]) => as.map(a => (isPick(a) ? pickLabel(w, a) : `${a.name} (${ovr(a)} OVR, age ${a.age})`)).join(' and ');
  w.log.unshift([w.year, `Trade: ${B.name} get ${name([p])} from ${A.name} for ${name(pack)}.`]);
  const news: string[] = [];
  fixRoster(w, A, id, news); fixRoster(w, B, id, news);
  if (lg) for (const wt of [A, B]) { const lt = lg.teams.find(x => x.id === wt.id); if (lt) lt.players = depth(w, wt); }
  (w.trades ??= []).push({ y: w.year, a: A.id, b: B.id, aGets: [], bGets: [id] });
  return B;
}

/** A trade the user's front office proposes. Asset keys: player ids, or `pick:y:r:orig`. */
export const pickKey = (p: Pick) => `pick:${p.y}:${p.r}:${p.orig}`;
const assetOf = (w: World, k: string): Asset | undefined => (k.startsWith('pick:') ? w.picks?.find(p => pickKey(p) === k) : w.players[k]);
export function evalTrade(w: World, mine: WTeam, other: WTeam, give: string[], get: string[], need = 6) {
  ensurePicks(w);
  const g = give.map(k => assetOf(w, k)).filter(Boolean) as Asset[], r = get.map(k => assetOf(w, k)).filter(Boolean) as Asset[];
  const mode = teamModes(w).get(other.id) ?? 'middle';
  const v = (a: Asset) => (isPick(a) ? pickWorth(w, a, mode) : worth(w, a, mode));
  const gain = g.reduce((a, x) => a + v(x), 0) - r.reduce((a, x) => a + v(x), 0);
  const gp = g.filter((a): a is WPlayer => !isPick(a)), rp = r.filter((a): a is WPlayer => !isPick(a));
  const blocked = [...gp, ...rp].find(p => p.c?.ntc || p.c?.kind === 'two-way');
  const why = !g.length || !r.length ? 'Pick something to send and something to get.'
    : blocked ? `${blocked.name} can't be traded.`
    : !capOk(w, mine, gp, rp) ? 'Your side breaks the cap: match salaries within 125%.'
    : !capOk(w, other, rp, gp) ? `The ${other.name} can't take on that salary.`
    : other.roster.length - rp.length + gp.length > 15 ? `The ${other.name} don't have roster room.`
    : gain < need ? `The ${other.name} say no. ${gain < -60 ? 'Not close.' : 'They want a little more.'}` : '';
  return { ok: !why, why: why || `The ${other.name} accept.`, gain, mode };
}
export function execTrade(w: World, mine: WTeam, other: WTeam, give: string[], get: string[], lg?: League, need = 6) {
  const e = evalTrade(w, mine, other, give, get, need);
  if (!e.ok) return e;
  const name = (ks: string[]) => ks.map(k => { const a = assetOf(w, k)!; return isPick(a) ? pickLabel(w, a) : a.name; }).join(' and ');
  w.log.unshift([w.year, `Trade: ${mine.name} get ${name(get)} from ${other.name} for ${name(give)}.`]);
  for (const k of give) { const a = assetOf(w, k)!; if (isPick(a)) a.own = other.id; else move(w, a, other); }
  for (const k of get) { const a = assetOf(w, k)!; if (isPick(a)) a.own = mine.id; else move(w, a, mine); }
  (w.trades ??= []).push({ y: w.year, a: mine.id, b: other.id, aGets: get, bGets: give });
  const news: string[] = [];
  fixRoster(w, other, 'me', news);
  for (const s of news) w.log.unshift([w.year, s]);
  if (lg) for (const wt of [mine, other]) { const lt = lg.teams.find(x => x.id === wt.id); if (lt) lt.players = depth(w, wt); }
  return e;
}
