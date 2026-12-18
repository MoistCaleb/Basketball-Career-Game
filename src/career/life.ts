import { Rng } from '../sim/rng';
import type { LogRow } from '../league/league';
import type { WTeam } from '../world/world';

/** Money, fame, media and the things a player buys. All amounts in dollars per season. */
export interface Deal { brand: string; amt: number; yrs: number }
export interface Headline { s: number; text: string; tone: 1 | 0 | -1 }
export interface Life {
  cash: number; fame: number; agent: number; agentSet?: number;
  deals: Deal[]; offers?: Deal[]; owned: string[];
  media: Headline[]; slump?: number; broke?: boolean; seen?: number;
}
export const newLife = (): Life => ({ cash: 0, fame: 3, agent: 1, deals: [], owned: ['apt', 'sedan'], media: [] });

export const TAX = 0.42;
export const AGENTS = [
  { name: 'No agent', fee: 0, pay: 0.94, ends: 0.7, desc: 'Keep every dollar, but teams and brands lowball you.' },
  { name: 'Standard agency', fee: 0.02, pay: 1, ends: 1, desc: 'Fair deals at the league-standard 2% fee.' },
  { name: 'Power agency', fee: 0.04, pay: 1.04, ends: 1.25, desc: 'Squeezes more from teams and brands for 4%.' },
  { name: 'Super-agent', fee: 0.06, pay: 1.07, ends: 1.5, desc: 'Max leverage at the top of the market for 6%.' },
];

export type Slot = 'home' | 'car' | 'staff' | 'extra';
export interface Item { id: string; slot: Slot; name: string; price: number; upkeep: number; morale?: number; fame?: number; dev?: number; inj?: number; desc: string }
/** Homes and cars replace each other; staff and extras stack. */
export const ITEMS: Item[] = [
  { id: 'apt', slot: 'home', name: 'Shared apartment', price: 0, upkeep: 0, desc: 'Roommates and a thin mattress.' },
  { id: 'loft', slot: 'home', name: 'Downtown loft', price: 450e3, upkeep: 35e3, morale: 3, desc: 'Close to the arena, quiet nights.' },
  { id: 'house', slot: 'home', name: 'Modern house', price: 2.4e6, upkeep: 110e3, morale: 6, fame: 1, desc: 'Room to breathe and a yard.' },
  { id: 'mansion', slot: 'home', name: 'Hillside mansion', price: 11e6, upkeep: 550e3, morale: 9, fame: 3, desc: 'Gates, a view, a staff entrance.' },
  { id: 'estate', slot: 'home', name: 'Waterfront estate', price: 34e6, upkeep: 1.6e6, morale: 12, fame: 5, desc: 'A dock, a court, a magazine cover.' },
  { id: 'sedan', slot: 'car', name: 'Used sedan', price: 0, upkeep: 0, desc: 'Gets you there.' },
  { id: 'coupe', slot: 'car', name: 'Sport coupe', price: 85e3, upkeep: 6e3, morale: 1, desc: 'Fun on the way to practice.' },
  { id: 'suv', slot: 'car', name: 'Luxury SUV', price: 190e3, upkeep: 12e3, morale: 2, desc: 'Fits a 7-footer.' },
  { id: 'super', slot: 'car', name: 'Supercar', price: 480e3, upkeep: 40e3, morale: 3, fame: 2, desc: 'Turns heads in the players\' lot.' },
  { id: 'hyper', slot: 'car', name: 'Hypercar', price: 2.9e6, upkeep: 150e3, morale: 4, fame: 4, desc: 'One of 99 ever made.' },
  { id: 'trainer', slot: 'staff', name: 'Personal trainer', price: 0, upkeep: 260e3, dev: 0.06, desc: 'Year-round skill work: faster development.' },
  { id: 'gym', slot: 'staff', name: 'Home gym', price: 650e3, upkeep: 25e3, dev: 0.03, desc: 'Extra reps whenever you want them.' },
  { id: 'chef', slot: 'staff', name: 'Private chef', price: 0, upkeep: 130e3, inj: 0.12, morale: 1, desc: 'Fuel right: lower injury risk.' },
  { id: 'physio', slot: 'staff', name: 'Physio on call', price: 0, upkeep: 320e3, inj: 0.2, desc: 'Daily treatment: lower injury risk.' },
  { id: 'psych', slot: 'staff', name: 'Sports psychologist', price: 0, upkeep: 160e3, morale: 4, desc: 'Steadier through slumps and benchings.' },
  { id: 'watch', slot: 'extra', name: 'Custom jewelry', price: 260e3, upkeep: 0, fame: 1, desc: 'Ice for the tunnel walk.' },
  { id: 'charity', slot: 'extra', name: 'Charity foundation', price: 0, upkeep: 1.2e6, fame: 4, morale: 2, desc: 'Courts and camps back home.' },
  { id: 'jet', slot: 'extra', name: 'Private jet share', price: 0, upkeep: 3.2e6, morale: 4, fame: 2, desc: 'No more airport lines.' },
  { id: 'art', slot: 'extra', name: 'Art collection', price: 4e6, upkeep: 60e3, fame: 2, desc: 'Holds value; sells for 90%.' },
];
export const item = (id: string) => ITEMS.find(x => x.id === id)!;
const sum = (l: Life, k: 'morale' | 'fame' | 'dev' | 'inj' | 'upkeep') => l.owned.reduce((a, id) => a + (item(id)?.[k] ?? 0), 0);
export const lifeMorale = (l?: Life) => (l ? sum(l, 'morale') : 0);
export const lifeDev = (l?: Life) => 1 + (l ? sum(l, 'dev') : 0);
export const lifeInj = (l?: Life) => Math.max(0.5, 1 - (l ? sum(l, 'inj') : 0));
export const upkeep = (l: Life) => sum(l, 'upkeep');
export const resale = (it: Item) => it.price * (it.id === 'art' ? 0.9 : it.slot === 'car' ? 0.5 : 0.65);

export function buy(l: Life, id: string): string | null {
  const it = item(id);
  if (l.owned.includes(id)) return null;
  const old = it.slot === 'home' || it.slot === 'car' ? l.owned.find(x => item(x).slot === it.slot) : undefined;
  const credit = old ? resale(item(old)) : 0;
  if (l.cash + credit < it.price) return 'Not enough cash.';
  l.cash += credit - it.price;
  l.owned = l.owned.filter(x => x !== old).concat(id);
  return null;
}
export function sell(l: Life, id: string) {
  const it = item(id);
  if (!l.owned.includes(id) || it.slot === 'home' || it.slot === 'car') return;
  l.cash += resale(it);
  l.owned = l.owned.filter(x => x !== id);
}

/** Market size from the team's spending budget: 0.85 (small) to 1.3 (big). */
export const marketOf = (t?: WTeam) => (t ? 0.85 + (t.spend - 0.9) / 0.28 * 0.45 : 1);
export const marketLabel = (t?: WTeam) => { const m = marketOf(t); return m >= 1.15 ? 'Big market' : m >= 0.98 ? 'Mid market' : 'Small market'; };
export const fameLabel = (f: number) => f >= 85 ? 'Global icon' : f >= 65 ? 'Household name' : f >= 45 ? 'Star' : f >= 25 ? 'Known name' : f >= 10 ? 'Local name' : 'Unknown';

const BRANDS = ['Volt Footwear', 'Kinetic Hydration', 'Northwind Apparel', 'Apex Motors', 'Peakline Audio', 'Granite Insurance', 'Ember Energy', 'Halo Wireless', 'Summit Cereal', 'Tidewater Watches', 'Ridgeback Gaming', 'Bluecrest Bank'];

/** New endorsement offers each season, sized by fame, market and agent. College players get NIL deals. */
export function endorsementOffers(l: Life, rng: Rng, level: 'hs' | 'college' | 'pro', market: number): Deal[] {
  if (level === 'hs' || l.fame < (level === 'college' ? 15 : 8)) return [];
  const n = Math.min(4, 1 + Math.floor(l.fame / 25));
  const base = level === 'college' ? 2e3 : 20e3;
  const have = new Set(l.deals.map(d => d.brand));
  const pool = BRANDS.filter(b => !have.has(b)).sort(() => rng.next() - 0.5);
  return pool.slice(0, n).map(brand => ({ brand, amt: Math.round(base * Math.exp(l.fame / 12) * market * AGENTS[l.agent].ends * rng.range(0.6, 1.3) / 1e3) * 1e3, yrs: rng.int(1, level === 'college' ? 1 : 4) }));
}

export function headline(l: Life, s: number, text: string, tone: 1 | 0 | -1, news: string[]) {
  l.media.unshift({ s, text, tone });
  l.media.length = Math.min(l.media.length, 30);
  news.push(text);
}
const bump = (l: Life, v: number) => { l.fame = Math.max(0, Math.min(100, l.fame + v)); };

/** After each of the player's games: big nights make news, cold streaks too. */
export function mediaGame(l: Life, row: LogRow, s: number, avgPts: number, level: string, market: number, name: string, news: string[]) {
  const [, opp, , , , , min, pts, reb, ast, stl, blk] = row;
  if (!min) return;
  const lv = level === 'pro' ? 1 : level === 'college' ? 0.6 : 0.3;
  const big = level === 'pro' ? 35 : 30;
  const dbl = [pts, reb, ast, stl, blk].filter(x => x >= 10).length;
  if (pts >= big) { bump(l, (1 + (pts - big) / 8) * lv * market); headline(l, s, `${name} pours in ${pts} against ${opp}.`, 1, news); }
  else if (dbl >= 3) { bump(l, 1.2 * lv * market); headline(l, s, `Triple-double: ${name} posts ${pts}-${reb}-${ast} vs ${opp}.`, 1, news); }
  else bump(l, (pts / 40) * 0.08 * lv * market);
  if (avgPts >= 10 && pts < avgPts * 0.45) l.slump = (l.slump ?? 0) + 1; else l.slump = 0;
  if (l.slump === 4) { bump(l, -1); headline(l, s, `Cold streak: ${name} struggling for a fourth straight game.`, -1, news); }
}

/** Season-end fame: honors, team success and a little decay. */
export function mediaSeason(l: Life, honors: string[], ppg: number, level: string, market: number) {
  const pts: Record<string, number> = { MVP: 18, FMVP: 8, DPOY: 5, ROY: 5, SMOY: 3, AL1: 7, AL2: 5, AL3: 3, AS: 4, ASMVP: 2, CH: 6, POY: 8, FOY: 4, AA1: 5, AA2: 3, NC: 5, MRB: 5, ST1: 2, SC: 2, IG: 3, IMVP: 4 };
  const lv = level === 'pro' ? 1 : level === 'college' ? 0.7 : 0.4;
  l.fame *= 0.88;
  bump(l, honors.reduce((a, k) => a + (pts[k] ?? 0), 0) * market + ppg * 0.25 * lv);
}

/** Paydays at season start: salary and endorsements after tax and agent fee, then upkeep. */
export function payday(l: Life, salary: number, rng: Rng, level: 'hs' | 'college' | 'pro', market: number, s: number, news: string[]) {
  for (const d of l.deals) d.yrs--;
  const gone = l.deals.filter(d => d.yrs <= 0);
  l.deals = l.deals.filter(d => d.yrs > 0);
  const ends = l.deals.reduce((a, d) => a + d.amt, 0);
  const fee = AGENTS[l.agent].fee;
  const net = (salary * (1 - fee) + ends * (1 - fee * 2)) * (1 - TAX);
  l.cash += net - upkeep(l);
  if (gone.length) news.push(`Endorsement deal${gone.length > 1 ? 's' : ''} expired: ${gone.map(d => d.brand).join(', ')}.`);
  l.offers = endorsementOffers(l, rng, level, market);
  if (l.offers.length) news.push(`${l.offers.length} endorsement offer${l.offers.length > 1 ? 's' : ''} on the table.`);
  // can't pay the bills: sell the priciest things until solvent
  l.broke = false;
  while (l.cash < 0) {
    const sellable = l.owned.map(item).filter(it => it.upkeep > 0 || it.price > 0).sort((a, b) => b.upkeep + b.price * 0.1 - (a.upkeep + a.price * 0.1));
    const it = sellable[0];
    if (!it) break;
    l.broke = true;
    if (it.slot === 'home') { l.owned = l.owned.filter(x => x !== it.id).concat('apt'); l.cash += resale(it); }
    else if (it.slot === 'car') { l.owned = l.owned.filter(x => x !== it.id).concat('sedan'); l.cash += resale(it); }
    else { l.cash += resale(it); l.owned = l.owned.filter(x => x !== it.id); }
    headline(l, s, `Money trouble: forced to give up the ${it.name.toLowerCase()}.`, -1, news);
  }
}
export function signDeal(l: Life, brand: string) {
  const d = l.offers?.find(x => x.brand === brand);
  if (!d) return;
  l.deals.push(d);
  l.offers = l.offers!.filter(x => x !== d);
  // the first season's check arrives on signing
  l.cash += d.amt * (1 - TAX);
}
