import { Rng } from '../sim/rng';
import { ovr } from '../sim/generate';
import { playersOf, type World, type WPlayer } from '../world/world';
import type { League } from '../league/league';
import type { Injury } from './dev';

/** Storylines around the career: rivals, milestones, the locker room, injuries, family, investments. */
export interface Moment { y: number; age: number; text: string; k: 'big' | 'award' | 'move' | 'life' | 'low' }
export interface Pending { id: string; a?: string; b?: string }
export interface Story {
  chem: number; rival?: string; rivalTeam?: string; h2h: [number, number]; rvPrev?: [number, number];
  mentor?: string; pending?: Pending; gamesToEvent: number; seenEvents: string[];
  nag?: { name: string; games: number }; injKey?: string; load?: boolean;
  family: { partner?: string; married?: number; kids: number };
  invest: Record<string, number>; tv?: number; tvNet?: string;
  jerseys: [string, number, number][]; moments: Moment[]; ms: string[];
}
export const newStory = (): Story => ({ chem: 55, h2h: [0, 0], gamesToEvent: 8, seenEvents: [], family: { kids: 0 }, invest: {}, jerseys: [], moments: [], ms: [] });

/** What a choice does. */
export interface Fx { chem?: number; trust?: number; morale?: number; fame?: number; cash?: number; iq?: number; mentor?: boolean; trade?: boolean; risk?: [number, string, Fx]; surgery?: boolean; rehab?: boolean; star?: boolean }
export interface Choice { label: string; note: string; fx: Fx }
export interface EventDef { id: string; lv?: ('hs' | 'college' | 'pro')[]; text: (a: string, b: string) => string; opts: Choice[] }

export const EVENTS: EventDef[] = [
  { id: 'vent', text: a => `${a} is upset about his minutes and vents to reporters after practice.`, opts: [
    { label: 'Back him up publicly', note: 'Teammates notice. The coach does too.', fx: { chem: 7, trust: -3 } },
    { label: 'Stay out of it', note: 'Nothing changes.', fx: {} },
    { label: 'Side with the coach', note: 'The coach likes it. The locker room doesn\'t.', fx: { trust: 5, chem: -6 } }] },
  { id: 'mentor', text: a => `Veteran ${a} offers to take you under his wing this season.`, opts: [
    { label: 'Accept', note: 'Extra film and reps: faster growth this season.', fx: { mentor: true, chem: 3 } },
    { label: 'Politely decline', note: 'You do it your way.', fx: {} }] },
  { id: 'viral', text: () => 'A clip of your dunk goes viral overnight.', opts: [
    { label: 'Lean into it', note: 'More fans, a little eye-roll from the staff.', fx: { fame: 4, trust: -1 } },
    { label: 'Stay humble', note: 'The coach appreciates it.', fx: { fame: 1, trust: 2 } }] },
  { id: 'breakfast', lv: ['pro'], text: () => 'Rookie duty: the vets expect you to buy team breakfast for a month.', opts: [
    { label: 'Pay up ($25K)', note: 'Tradition kept.', fx: { cash: -25e3, chem: 5 } },
    { label: 'Refuse', note: 'Saves money, costs goodwill.', fx: { chem: -6 } }] },
  { id: 'party', text: a => `${a} invites you out the night before a road game.`, opts: [
    { label: 'Go out', note: 'Fun with the guys, if nobody finds out.', fx: { chem: 4, risk: [0.35, 'You were spotted out late. The coach is not happy.', { trust: -8, fame: 1 }] } },
    { label: 'Stay in', note: 'Rested and ready.', fx: { trust: 2, chem: -1 } }] },
  { id: 'bench', text: () => 'The coach asks you to come off the bench for a while.', opts: [
    { label: 'Accept the role', note: 'Team first.', fx: { trust: 7, morale: -5 } },
    { label: 'Push back', note: 'You want to start.', fx: { trust: -7, morale: 3 } }] },
  { id: 'rumor', lv: ['pro'], text: () => 'A reporter asks about the trade rumors with your name in them.', opts: [
    { label: 'Commit to the team', note: 'The locker room appreciates it.', fx: { chem: 4, trust: 2 } },
    { label: 'Deflect', note: 'No story here.', fx: {} },
    { label: '"I\'d welcome a change"', note: 'It becomes a trade request.', fx: { trade: true, chem: -4, fame: 2 } }] },
  { id: 'film', text: a => `${a} organizes extra film sessions on off days.`, opts: [
    { label: 'Join in', note: 'Sharper reads.', fx: { iq: 1, chem: 3 } },
    { label: 'Skip them', note: 'You rest instead.', fx: { chem: -2 } }] },
  { id: 'hospital', text: () => 'A local hospital asks if you can visit a young fan.', opts: [
    { label: 'Go visit', note: 'It makes the news, and your day.', fx: { fame: 2, morale: 4 } },
    { label: 'Send a signed jersey', note: 'Kind, quieter.', fx: { fame: 0.5 } }] },
  { id: 'feud', text: (a, b) => `${a} and ${b} nearly come to blows at practice.`, opts: [
    { label: 'Step in and calm it', note: 'A leader\'s moment.', fx: { chem: 6, trust: 3 } },
    { label: 'Let the coaches handle it', note: 'Not your problem.', fx: { chem: -2 } }] },
  { id: 'trashtalk', text: a => `Your rival ${a} calls you overrated in an interview.`, opts: [
    { label: 'Fire back', note: 'The rivalry heats up.', fx: { fame: 3, morale: 2, trust: -1 } },
    { label: 'Let your game talk', note: 'Respect from the staff.', fx: { trust: 3 } }] },
  { id: 'holdout', lv: ['pro'], text: () => 'Your agent says skipping practice would force the front office to talk money.', opts: [
    { label: 'Hold out', note: 'The front office notices. So does the coach.', fx: { trust: -9, morale: 4, fame: 2, chem: -3 } },
    { label: 'Stay professional', note: 'You show up and work.', fx: { trust: 4, chem: 2 } }] },
  { id: 'superteam', lv: ['pro'], text: (a, b) => `Two stars around the league text you: team up with them next summer?`, opts: [
    { label: 'Tell them you\'re listening', note: 'It leaks. Teammates feel it.', fx: { fame: 3, chem: -6, trust: -3 } },
    { label: 'Shut it down: you\'re loyal', note: 'The locker room loves it.', fx: { chem: 6, trust: 4, morale: 2 } }] },
  { id: 'coachbeef', text: () => 'The coach calls you out in front of the team after a lazy possession.', opts: [
    { label: 'Own it', note: 'Accountability earns minutes.', fx: { trust: 6, morale: -2 } },
    { label: 'Talk back', note: 'The room goes quiet.', fx: { trust: -9, morale: 3, chem: -2, fame: 1 } },
    { label: 'Go over his head', note: 'The front office hears you out.', fx: { trust: -6, trade: true } }] },
  { id: 'demand', lv: ['pro'], text: () => 'The front office asks what it would take to contend this year.', opts: [
    { label: 'Get me a star', note: 'They make calls.', fx: { star: true, chem: -2 } },
    { label: 'Trust the young guys', note: 'Your teammates hear about it.', fx: { chem: 6, morale: 1 } }] },
  { id: 'press', text: a => a, opts: [
    { label: 'Stay humble', note: '"It\'s all about the team." The coach nods.', fx: { trust: 3, chem: 3 } },
    { label: 'Be confident', note: '"I know what I can do." Fans eat it up.', fx: { fame: 3, morale: 3 } },
    { label: 'Talk trash', note: '"They can\'t guard me." It\'s everywhere by morning.', fx: { fame: 5, morale: 2, trust: -3, chem: -2 } }] },
  { id: 'camp', lv: ['pro'], text: () => 'You\'re asked to host a youth camp in your hometown.', opts: [
    { label: 'Host it ($80K)', note: 'Goodwill and headlines.', fx: { cash: -80e3, fame: 3, morale: 3 } },
    { label: 'Not this year', note: 'You keep your summer.', fx: {} }] },
];
export const INJURY_EVENT = (i: Injury): EventDef => ({ id: 'inj', text: () => `Doctors lay out two paths for your ${i.name}.`, opts: [
  { label: 'Surgery', note: 'Longer out, but fixed for good.', fx: { surgery: true } },
  { label: 'Rehab', note: 'Back sooner, but it may linger for the season.', fx: { rehab: true } }] });

export const eventDef = (p: Pending, inj?: Injury | null) => (p.id === 'inj' && inj ? INJURY_EVENT(inj) : EVENTS.find(e => e.id === p.id));

/** Pick a fitting event for the moment. */
export function rollEvent(st: Story, rng: Rng, level: 'hs' | 'college' | 'pro', mates: WPlayer[], rival?: WPlayer): Pending | undefined {
  const pool = EVENTS.filter(e => e.id !== 'press' && (!e.lv || e.lv.includes(level)) && !st.seenEvents.slice(-6).includes(e.id) && (e.id !== 'trashtalk' || rival) && (e.id !== 'mentor' || mates.some(m => m.age >= 30)));
  if (!pool.length || !mates.length) return;
  const e = pool[rng.int(0, pool.length - 1)];
  const vet = mates.filter(m => m.age >= 30).sort((a, b) => ovr(b) - ovr(a))[0];
  const a = e.id === 'mentor' ? vet : e.id === 'trashtalk' ? rival : mates[rng.int(0, mates.length - 1)];
  const b = mates.filter(m => m !== a)[rng.int(0, Math.max(0, mates.length - 2))];
  st.seenEvents.push(e.id);
  return { id: e.id, a: a?.name, b: b?.name };
}

/** The rival: a player your age at your position in your league, closest to you in rating, not a teammate. */
export function pickRival(w: World, me: WPlayer, lv: 'hs' | 'college' | 'pro') {
  const pool = w.teams[lv].filter(t => t.id !== me.team).flatMap(t => playersOf(w, t)).filter(p => Math.abs(p.age - me.age) <= 2 && (p.pos === me.pos || Math.abs('PG SG SF PF C'.indexOf(p.pos) - 'PG SG SF PF C'.indexOf(me.pos)) <= 3));
  return pool.sort((a, b) => Math.abs(ovr(a) - ovr(me)) - Math.abs(ovr(b) - ovr(me)))[0];
}

/** Career milestones (pro): points, rebounds, assists, games. */
export const MILESTONES: [string, 'pts' | 'reb' | 'ast' | 'gp', number][] = [
  ...[1000, 5000, 10000, 15000, 20000, 25000, 30000, 35000, 40000].map(n => [`pts${n}`, 'pts', n] as [string, 'pts', number]),
  ...[2500, 5000, 7500, 10000, 12500, 15000].map(n => [`reb${n}`, 'reb', n] as [string, 'reb', number]),
  ...[2500, 5000, 7500, 10000, 12500].map(n => [`ast${n}`, 'ast', n] as [string, 'ast', number]),
  ...[500, 1000, 1500].map(n => [`gp${n}`, 'gp', n] as [string, 'gp', number]),
];
export const STAT_WORD = { pts: 'points', reb: 'rebounds', ast: 'assists', gp: 'games' };
/** Pro career totals including the season in progress. */
export function proTotals(me: WPlayer, lg?: League) {
  const t = { pts: 0, reb: 0, ast: 0, gp: 0 };
  for (const r of me.h) if (r[1] === 2) { t.gp += r[3]; t.pts += r[5]; t.reb += r[6]; t.ast += r[7]; }
  const s = lg?.level === 'pro' ? lg.stats['me'] : undefined;
  if (s) { t.gp += s.gp; t.pts += s.pts; t.reb += s.reb; t.ast += s.ast; }
  return t;
}
/** The next milestone within reach, for the Home card. */
export function nextMilestone(st: Story, me: WPlayer, lg?: League) {
  const t = proTotals(me, lg);
  const open = MILESTONES.filter(([k, s, n]) => !st.ms.includes(k) && t[s] < n).map(([k, s, n]) => ({ k, s, n, left: n - t[s], frac: t[s] / n }));
  return open.filter(x => x.frac >= 0.85).sort((a, b) => b.frac - a.frac)[0];
}

/** Investments: put cash to work. Returns land each season, good years and bad. */
export const VENTURES = [
  { id: 'index', name: 'Index fund', mean: 0.07, sd: 0.13, desc: 'Steady, boring, usually up.' },
  { id: 'realty', name: 'Real estate fund', mean: 0.06, sd: 0.07, desc: 'Slow and safe.' },
  { id: 'food', name: 'Restaurant group', mean: 0.04, sd: 0.22, desc: 'Fun to own. Thin margins.' },
  { id: 'tech', name: 'Tech startups', mean: 0.1, sd: 0.55, desc: 'Most fail. A few go big.' },
  { id: 'shoes', name: 'Signature sneaker line', mean: 0.05, sd: 0.3, desc: 'Sells better the more famous you are.' },
];
export function investReturns(st: Story, rng: Rng, fame: number, news: string[]) {
  for (const v of VENTURES) {
    const amt = st.invest[v.id];
    if (!amt) continue;
    const r = Math.max(-0.9, rng.normal(v.mean + (v.id === 'shoes' ? (fame - 40) / 250 : 0), v.sd));
    st.invest[v.id] = amt * (1 + r);
    if (Math.abs(r) >= 0.3) news.push(`${v.name}: ${r > 0 ? 'up' : 'down'} ${Math.round(Math.abs(r) * 100)}% this year.`);
  }
}
export const portfolio = (st?: Story) => Object.values(st?.invest ?? {}).reduce((a, b) => a + b, 0);

/** Off-court life moves forward once a year. */
export function familyYear(st: Story, rng: Rng, age: number, name: (r: Rng) => string, add: (text: string) => void) {
  const f = st.family;
  if (!f.partner && age >= 20 && rng.chance(0.3)) { f.partner = name(rng); add(`You start dating ${f.partner}.`); }
  else if (f.partner && !f.married && age >= 23 && rng.chance(0.3)) { f.married = age; add(`You marry ${f.partner}.`); }
  else if (f.married && f.kids < 4 && rng.chance(0.28)) { f.kids++; add(`Your ${['first', 'second', 'third', 'fourth'][f.kids - 1]} child is born.`); }
}
