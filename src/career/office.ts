import { seasonResult, todayGames, type Game, type League } from '../league/league';
import { ovr } from '../sim/generate';
import { Rng } from '../sim/rng';
import type { Defense, Fx, Player } from '../sim/types';
import * as F from '../world/finance';
import { payroll, playersOf, type WPlayer } from '../world/world';
import { evalTrade, execTrade } from '../world/trades';
import type { Career } from './career';
import { applyOrder, jobTeam, syncTeam } from './job';

/** Extra depth for coaches and GMs: practice, game plans, the locker room, owner goals, trade calls, scouting. */
export type Focus = 'balanced' | 'offense' | 'defense' | 'condition' | 'develop';
export interface Plan { def: Defense; pace: number; three: number }
export interface JobEvent { id: string; text: string; opts: { label: string; note: string }[]; a?: string; day: number }
export interface Offer { team: string; give: string[]; get: string[]; day: number }
export interface OwnerGoal { k: 'wins' | 'playoffs' | 'round' | 'tax' | 'youth' | 'chem'; label: string; target: number; met?: boolean }
export interface Office {
  focus: Focus; plan: Plan; chem: number;
  ev?: JobEvent; nextEv: number; seen: string[];
  offer?: Offer; nextOffer: number; declined: number;
  goals: OwnerGoal[]; gs: number;
  scouted: string[]; scoutPts: number; scoutS: number;
  promised?: string; /** last day the focus paid out */ grew: number;
}
export const FOCUS: [Focus, string, string][] = [
  ['balanced', 'Balanced', 'A bit of everything. Chemistry slowly builds.'],
  ['offense', 'Offense', 'Shooting and sets: better looks, a little softer on D.'],
  ['defense', 'Defense', 'Rotations and closeouts: opponents shoot worse.'],
  ['condition', 'Conditioning', 'Sprints. Better late in games and on the glass, but it grinds on the guys.'],
  ['develop', 'Develop youth', 'Extra reps for players 24 and under: they grow during the season.'],
];

export function officeOf(c: Career): Office {
  const j = c.job!;
  const o = ((j as { office?: Office }).office ??= { focus: 'balanced', plan: { def: 'man', pace: 0, three: 0 }, chem: 55, nextEv: 6, seen: [], nextOffer: 10, declined: 0, goals: [], gs: -1, scouted: [], scoutPts: 6, scoutS: -1, grew: 0 });
  if (o.gs !== c.season && c.step === 'job') { o.goals = makeGoals(c); o.gs = c.season; }
  if (o.scoutS !== c.season) { o.scoutS = c.season; o.scoutPts = 6; }
  return o;
}

/* ---------- owner goals ---------- */
function makeGoals(c: Career): OwnerGoal[] {
  const j = c.job!, t = jobTeam(c), w = c.world, exp = j.exp;
  const g: OwnerGoal[] = [{ k: 'wins', label: `Win ${exp} games`, target: exp }];
  g.push(exp >= 46 ? { k: 'round', label: 'Win a playoff series', target: 1 } : { k: 'playoffs', label: 'Make the postseason', target: 1 });
  if (j.role === 'gm') g.push(payroll(w, t) > F.taxLine(w.cba) * 0.97 ? { k: 'tax', label: 'Get under the luxury tax', target: 1 } : { k: 'tax', label: 'Stay under the luxury tax', target: 1 });
  else g.push(playersOf(w, t).some(p => p.age <= 23 && ovr(p) >= 68) ? { k: 'youth', label: 'Give the young core real minutes', target: 1 } : { k: 'chem', label: 'Keep the locker room together (60+)', target: 60 });
  return g;
}
/** Progress on each goal right now. */
export function goalState(c: Career, g: OwnerGoal) {
  const lg = c.league, t = jobTeam(c), r = lg.rec[t.id] ?? { w: 0, l: 0 }, w = c.world, o = officeOf(c);
  const res = lg.phase === 'done' || lg.phase === 'playoffs' || lg.phase === 'conf' ? seasonResult(lg, t.id) : '';
  switch (g.k) {
    case 'wins': return { v: `${r.w}/${g.target}`, met: r.w >= g.target };
    case 'playoffs': return { v: res && res !== 'Missed postseason' ? 'In' : res ? 'Out' : '–', met: !!res && res !== 'Missed postseason' };
    case 'round': { const won = !!res && res !== 'Missed postseason' && !/first round|round 1|play-in/i.test(res) && !/^Lost in round of/i.test(res); return { v: won ? 'Done' : '–', met: won }; }
    case 'tax': { const ok = payroll(w, t) <= F.taxLine(w.cba); return { v: ok ? 'Under' : `${F.money(payroll(w, t) - F.taxLine(w.cba))} over`, met: ok }; }
    case 'youth': { const kids = playersOf(w, t).filter(p => p.age <= 23).map(p => lg.stats[p.id]); const min = kids.reduce((a, s) => a + (s?.min ?? 0), 0), gp = Math.max(1, r.w + r.l); const per = min / gp; return { v: `${per.toFixed(0)}/60 min/g`, met: per >= 60 }; }
    case 'chem': return { v: `${Math.round(o.chem)}`, met: o.chem >= g.target };
  }
}
/** Season end: the owner grades the goals. Returns the security change. */
export function gradeGoals(c: Career) {
  if (!c.job) return 0;
  const o = officeOf(c); let d = 0;
  for (const g of o.goals) { const s = goalState(c, g); g.met = s.met; d += s.met ? 4 : -3; }
  const n = o.goals.filter(g => g.met).length;
  if (o.goals.length) c.news.unshift(`Owner's review: ${n}/${o.goals.length} goals met (${d >= 0 ? '+' : ''}${d} job security).`);
  return d;
}

/* ---------- practice and game plan: applied to the live team every day ---------- */
const BASE_FX: Record<Focus, Fx> = {
  balanced: {}, offense: { rim: 0.012, mid: 0.012, three: 0.012, def: -0.006 }, defense: { def: 0.02 },
  condition: { clutch: 0.03, reb: 0.08 }, develop: {},
};
export function applyTeam(c: Career) {
  if (!c.job || c.step !== 'job') return;
  const o = officeOf(c), lt = c.league.teams[c.teamIdx];
  const coach = c.job.role === 'coach';
  const base = coach ? BASE_FX[o.focus] : {};
  const ch = (o.chem - 50) / 2500;
  for (const p of lt.players) {
    const fx: Fx = { ...base };
    fx.pass = (fx.pass ?? 0) + ch; fx.def = (fx.def ?? 0) + ch / 2;
    p.fx = fx;
  }
  if (coach) lt.tactics = [{ from: 0, def: o.plan.def, pace: o.plan.pace, three: o.plan.three }];
}
export function setFocus(c: Career, f: Focus) { officeOf(c).focus = f; applyTeam(c); }
export function setPlan(c: Career, p: Partial<Plan>) { const o = officeOf(c); o.plan = { ...o.plan, ...p }; applyTeam(c); }

/** Scouting report on the next opponent, with a suggested game plan. */
export function scoutNext(c: Career) {
  const lg = c.league, me = c.job!.team;
  let g: Game | undefined;
  for (let d = lg.day; d < lg.days.length && !g; d++) g = (d === lg.day ? todayGames(lg).map(x => x.game) : lg.days[d]).find(x => (x.home === me || x.away === me) && !x.score);
  if (!g) return null;
  const opp = lg.teams.find(t => t.id === (g!.home === me ? g!.away : g!.home))!;
  const avgOf = (ps: Player[], k: keyof Player['r']) => ps.slice(0, 8).reduce((a, p) => a + p.r[k], 0) / Math.min(8, ps.length);
  const rel = (k: keyof Player['r']) => avgOf(opp.players, k) - lg.teams.reduce((a, t) => a + avgOf(t.players, k), 0) / lg.teams.length;
  const three = rel('three'), ins = rel('ins'), handle = rel('handle'), spd = rel('spd'), def = (rel('perD') + rel('intD')) / 2;
  const st = opp.players.slice(0, 8).map(p => ({ p, s: lg.stats[p.id] })).filter(x => x.s?.gp).sort((a, b) => b.s!.pts / b.s!.gp - a.s!.pts / a.s!.gp)[0];
  const r = lg.rec[opp.id];
  const notes: string[] = [];
  if (three >= 2) notes.push('Lots of shooters'); else if (three <= -2) notes.push('Can\'t shoot from deep');
  if (ins >= 2) notes.push('Strong inside'); else if (ins <= -2) notes.push('Soft in the paint');
  if (handle <= -2) notes.push('Loose with the ball');
  if (spd >= 2) notes.push('Fast in transition'); else if (spd <= -2) notes.push('Slow-footed');
  if (def >= 2) notes.push('Tough defense'); else if (def <= -2) notes.push('Weak defense');
  const sug: Plan = { def: handle <= -2 ? 'press' : (ins >= 2 && three < 1) || three <= -2 ? 'zone' : 'man', pace: spd >= 2 ? -0.5 : spd <= -2 ? 0.5 : 0, three: 0 };
  const why = sug.def === 'press' ? 'Press them: they turn it over.' : sug.def === 'zone' ? 'Zone: clog the paint and dare them to shoot.' : three >= 2 ? 'Man: stay home on the shooters.' : 'Man: play it straight, nothing to gamble on.';
  return { g, opp, rec: r ? `${r.w}-${r.l}` : '0-0', home: g.home === me, star: st && { name: st.p.name, ppg: st.s!.pts / st.s!.gp }, notes, sug, why };
}

/* ---------- the locker room ---------- */
type EvDef = { id: string; coach?: boolean; gm?: boolean; when: (c: Career, x: Ctx) => string | null | false; text: (a: string) => string; opts: { label: string; note: string; fx: (c: Career, a: string) => void }[] };
type Ctx = { rng: Rng; lt: League['teams'][number]; o: Office };
const chem = (c: Career, d: number) => { const o = officeOf(c); o.chem = Math.max(0, Math.min(100, o.chem + d)); };
const sec = (c: Career, d: number) => { c.job!.sec = Math.max(0, Math.min(100, c.job!.sec + d)); };
const EVENTS: EvDef[] = [
  { id: 'start', coach: true, when: (c, { lt }) => { const byOvr = [...lt.players].sort((a, b) => ovr(b) - ovr(a)).slice(0, 4); const p = byOvr.find(p => lt.players.indexOf(p) >= 5 && !p.inj); return p && p.id !== officeOf(c).promised ? p.id : null; },
    text: a => `${a} is in your office. He thinks he should be starting.`,
    opts: [
      { label: 'Give him the job', note: 'He moves into the starting five.', fx: (c, id) => { const lt = c.league.teams[c.teamIdx]; const i = lt.players.findIndex(p => p.id === id); if (i > 4) { const [p] = lt.players.splice(i, 1); lt.players.splice(4, 0, p); c.job!.order = lt.players.map(x => x.id); } chem(c, 2); officeOf(c).promised = id; } },
      { label: 'Earn it in practice', note: 'He leaves unhappy. The rest of the room respects it.', fx: (c, id) => { chem(c, -2); officeOf(c).promised = id; } },
      { label: 'Tell the GM to shop him', note: 'Word gets out. The room gets tense.', fx: (c, id) => { chem(c, -4); sec(c, -1); officeOf(c).promised = id; } },
    ] },
  { id: 'skip', coach: true, when: (_c, { lt, rng }) => (rng.chance(0.5) ? lt.players[rng.int(0, Math.min(9, lt.players.length - 1))].id : null),
    text: a => `${a} skipped practice this morning. Nobody can reach him.`,
    opts: [
      { label: 'Fine him', note: 'Message sent.', fx: c => { chem(c, 1); sec(c, 1); } },
      { label: 'Bench him next game', note: 'The vets back you up. He sulks.', fx: c => { chem(c, 3); } },
      { label: 'Let it slide', note: 'The other guys notice.', fx: c => { chem(c, -5); } },
    ] },
  { id: 'kids', coach: true, when: (c, { lt }) => { const kid = lt.players.find((p, i) => i >= 8 && (p as WPlayer).age <= 22 && ovr(p) >= 64); return kid && c.league.day > 15 ? kid.id : null; },
    text: a => `The owner calls. He wants to see more of ${a}.`,
    opts: [
      { label: 'Play the kid', note: 'He moves into the rotation. The owner is pleased.', fx: (c, id) => { const lt = c.league.teams[c.teamIdx]; const i = lt.players.findIndex(p => p.id === id); if (i > 6) { const [p] = lt.players.splice(i, 1); lt.players.splice(6, 0, p); c.job!.order = lt.players.map(x => x.id); } sec(c, 4); chem(c, -1); } },
      { label: 'Push back', note: '"I coach the team." The players love it. The owner doesn\'t.', fx: c => { sec(c, -4); chem(c, 4); } },
    ] },
  { id: 'slump', when: c => { const s = c.league.rec[c.job!.team]?.strk ?? 0; return s <= -4 ? 'x' : null; },
    text: () => 'Four straight losses. The mood in the building is heavy.',
    opts: [
      { label: 'Players-only meeting', note: 'They hash it out. Could go either way.', fx: c => { chem(c, new Rng(c.seed + c.league.day).chance(0.6) ? 6 : -3); } },
      { label: 'Extra film sessions', note: 'Long nights. Tighter defense.', fx: c => { chem(c, -1); setFocus(c, 'defense'); } },
      { label: 'Stay the course', note: '"It\'s a long season."', fx: c => { chem(c, 1); sec(c, -1); } },
    ] },
  { id: 'heat', when: c => (c.job!.sec < 40 && c.league.day > 20 ? 'x' : null),
    text: () => 'At the press conference: "Are you worried about your job?"',
    opts: [
      { label: 'Back your guys', note: '"I believe in this group." The room rallies.', fx: c => { chem(c, 5); } },
      { label: 'Promise a turnaround', note: 'Bold. The owner will remember.', fx: c => { sec(c, 4); c.job!.exp += 2; } },
      { label: '"No comment"', note: 'Headlines write themselves.', fx: c => { sec(c, -2); } },
    ] },
  { id: 'star', gm: true, when: (c, { lt }) => { const s = [...lt.players].sort((a, b) => ovr(b) - ovr(a))[0]; const r = c.league.rec[c.job!.team]; return s && r && r.l > r.w + 4 ? s.id : null; },
    text: a => `${a}'s agent calls: his client is tired of losing.`,
    opts: [
      { label: 'Promise upgrades', note: 'He gives you until the deadline.', fx: c => { chem(c, 2); } },
      { label: 'Tell him he\'s not going anywhere', note: 'Tension.', fx: c => { chem(c, -4); } },
      { label: 'Open trade talks', note: 'The league hears he\'s available. Offers will come.', fx: c => { officeOf(c).nextOffer = c.league.day + 1; chem(c, -1); } },
    ] },
  { id: 'budget', gm: true, when: (c, { rng }) => (rng.chance(0.4) && c.league.day > 25 ? 'x' : null),
    text: () => 'The owner wants to talk about the payroll.',
    opts: [
      { label: '"We\'re building a winner"', note: 'He gives you rope, for now.', fx: c => { sec(c, -1); chem(c, 1); } },
      { label: 'Promise to cut costs', note: 'He\'s happy. The players read about it.', fx: c => { sec(c, 3); chem(c, -3); } },
    ] },
  { id: 'vet', when: (c, { lt }) => { const v = lt.players.find((p, i) => i < 9 && (p as WPlayer).age >= 32); return v && officeOf(c).chem < 65 ? v.id : null; },
    text: a => `${a}, your oldest player, offers to talk to the young guys.`,
    opts: [
      { label: 'Let him lead', note: 'The room settles.', fx: c => { chem(c, 6); } },
      { label: 'Keep it in the coaching staff', note: 'He shrugs.', fx: c => { chem(c, -1); } },
    ] },
];
/** Each day on the job: practice payoff, chemistry drift, events, trade calls. */
export function officeDay(c: Career, played: Game[]) {
  const lg = c.league, j = c.job!, o = officeOf(c), lt = lg.teams[c.teamIdx];
  if (lg.phase === 'done') return;
  const rng = new Rng((c.seed + c.season * 97 + lg.day * 13) >>> 0);
  const mine = played.find(g => (g.home === j.team || g.away === j.team) && g.score);
  if (mine) {
    const won = (mine.home === j.team) === (mine.score![0] > mine.score![1]);
    chem(c, won ? 0.6 : -0.5);
  }
  if (j.role === 'coach') {
    if (o.focus === 'balanced') chem(c, 0.08);
    if (o.focus === 'condition') chem(c, -0.1);
    if (lg.day - o.grew >= 7) {
      o.grew = lg.day;
      if (o.focus === 'develop') {
        for (const p of lt.players) {
          const wp = c.world.players[p.id];
          if (!wp || wp.age > 24 || !rng.chance(0.55)) continue;
          const keys = Object.keys(wp.r) as (keyof Player['r'])[], k = keys[rng.int(0, keys.length - 1)];
          if (wp.r[k] < 95) { wp.r[k]++; if (p !== wp) p.r[k] = wp.r[k]; }
        }
        chem(c, 0.5);
      }
    }
  }
  // locker room events
  if (!o.ev && lg.day >= o.nextEv && lg.phase === 'regular') {
    const pool = EVENTS.filter(e => (j.role === 'coach' ? !e.gm : !e.coach) && !o.seen.slice(-4).includes(e.id));
    for (const e of [...pool].sort(() => rng.next() - 0.5)) {
      const a = e.when(c, { rng, lt, o });
      if (!a) continue;
      const name = a === 'x' ? '' : c.world.players[a]?.name ?? lt.players.find(p => p.id === a)?.name ?? 'A player';
      o.ev = { id: e.id, text: e.text(name), opts: e.opts.map(x => ({ label: x.label, note: x.note })), a, day: lg.day };
      o.seen.push(e.id);
      c.alert = 'Locker room decision';
      break;
    }
    o.nextEv = lg.day + rng.int(5, 10);
  }
  // incoming trade calls (GM, before the deadline)
  if (j.role === 'gm' && !o.offer && lg.phase === 'regular' && lg.day >= o.nextOffer && lg.day < lg.days.length * 0.6) {
    const off = findOffer(c, rng);
    o.nextOffer = lg.day + rng.int(10, 18);
    if (off) { o.offer = { ...off, day: lg.day }; c.alert = 'Trade offer'; }
  }
  applyTeam(c);
}
export function answerEvent(c: Career, i: number) {
  const o = officeOf(c), ev = o.ev;
  if (!ev) return;
  o.ev = undefined;
  const def = EVENTS.find(e => e.id === ev.id), opt = def?.opts[i];
  if (!opt) return;
  opt.fx(c, ev.a ?? '');
  applyOrder(c); applyTeam(c);
  c.news.unshift(opt.note);
}

/* ---------- GM: trade calls ---------- */
function findOffer(c: Career, rng: Rng) {
  const w = c.world, me = jobTeam(c);
  const mine = playersOf(w, me).sort((a, b) => ovr(b) - ovr(a)).filter(p => !p.c?.ntc && p.c?.kind !== 'two-way').slice(0, 10);
  const others = w.teams.pro.filter(t => t.id !== me.id);
  for (let tries = 0; tries < 30; tries++) {
    const o = others[rng.int(0, others.length - 1)];
    const want = mine[rng.int(0, mine.length - 1)];
    if (!want) return null;
    const theirs = playersOf(w, o).filter(p => !p.c?.ntc && p.c?.kind !== 'two-way' && Math.abs(ovr(p) - ovr(want)) <= 5 && p.c && want.c && p.c.amt <= want.c.amt * 1.25 && p.c.amt >= want.c.amt * 0.75);
    if (!theirs.length) continue;
    const back = theirs[rng.int(0, theirs.length - 1)];
    const e = evalTrade(w, me, o, [want.id], [back.id], 2);
    if (e.ok && e.gain < 40) return { team: o.id, give: [want.id], get: [back.id] };
  }
  return null;
}
export function answerOffer(c: Career, accept: boolean) {
  const o = officeOf(c), off = o.offer;
  if (!off) return 'No offer.';
  o.offer = undefined;
  if (!accept) { o.declined++; return 'You pass.'; }
  const w = c.world, other = w.teams.pro.find(t => t.id === off.team)!;
  const r = execTrade(w, jobTeam(c), other, off.give, off.get, c.league, 0);
  syncTeam(c); applyTeam(c);
  return r.ok ? `Done. ${r.why}` : r.why;
}

/* ---------- GM: extensions and scouting ---------- */
export function extendTerms(c: Career, id: string) {
  const w = c.world, p = w.players[id], r = c.league.rec[c.job!.team] ?? { w: 0, l: 0 };
  const ask = F.marketValue(w.cba, ovr(p), p.age, p.yos) * 1.05;
  const losing = r.l > r.w + 6, star = ovr(p) >= 82;
  const willing = !(star && losing) && !(p.age <= 25 && ovr(p) >= 80 && r.l > r.w);
  return { ask: Math.min(ask, F.maxSalary(w.cba, p.yos)), yrs: p.age >= 32 ? 2 : p.age >= 29 ? 3 : 4, willing };
}
export function extendNow(c: Career, id: string) {
  const w = c.world, p = w.players[id], t = extendTerms(c, id);
  if (!p?.c) return 'No contract.';
  if (!t.willing) return `${p.name} wants to see where this is going before he commits.`;
  p.c = { ...p.c, amt: t.ask, yrs: t.yrs + 1, kind: 'std' };
  c.job!.keep = c.job!.keep.filter(x => x !== id);
  w.log.unshift([w.year, `${jobTeam(c).name} extend ${p.name}: ${t.yrs} more years, ${F.money(t.ask)}/yr.`]);
  return `${p.name} signs: ${t.yrs} more years at ${F.money(t.ask)}/yr.`;
}
/** A scout's read on a prospect's ceiling: a range around the truth. */
export function scoutRead(c: Career, p: WPlayer) {
  const rng = new Rng((c.seed + p.id.length * 31 + Number(p.id.replace(/\D/g, '') || 0)) >>> 0);
  const off = rng.int(-2, 2);
  return [p.pot + off - 2, p.pot + off + 2] as const;
}
export function scout(c: Career, id: string) {
  const o = officeOf(c);
  if (o.scouted.includes(id) || o.scoutPts <= 0) return;
  o.scouted.push(id); o.scoutPts--;
}
