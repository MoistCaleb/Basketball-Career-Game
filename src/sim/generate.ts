import { Rng } from './rng';
import { POSITIONS, type Level, type Player, type Pos, type Ratings, type Team } from './types';

const KEYS: (keyof Ratings)[] = ['ins','mid','three','ft','pass','handle','oreb','dreb','perD','intD','stl','blk','spd','stam','iq'];
// Offsets per position, in KEYS order.
const TEMPLATE: Record<Pos, number[]> = {
  PG: [-5, 2, 5, 5, 12, 12, -15, -10, 5, -15, 6, -18, 10, 5, 3],
  SG: [-2, 5, 8, 5, 2, 5, -10, -6, 5, -10, 4, -12, 6, 3, 0],
  SF: [2, 3, 2, 0, -2, 0, -3, 0, 4, -2, 2, -4, 3, 2, 0],
  PF: [6, 0, -6, -5, -6, -8, 8, 8, -3, 6, -4, 6, -4, 0, 0],
  C: [10, -6, -20, -12, -8, -15, 14, 14, -8, 12, -6, 14, -8, -2, 0],
};
const HEIGHT: Record<Pos, number> = { PG: 74, SG: 77, SF: 79, PF: 81, C: 83 };
export const LEVEL_BASE: Record<Level, number> = { hs: 42, college: 56, pro: 80 };

const FIRST = ['Marcus','Devin','Jalen','Tyler','Andre','Chris','Isaiah','Malik','Jordan','Darius','Evan','Cole','Trey','Nate','Owen','Miles','Xavier','Caleb','Rashad','Luka','Theo','Kofi','Mateo','Dante','Brandon','Seth','Quinn','Elijah','Reggie','Victor'];
export const personName = (rng: Rng) => `${rng.pick(FIRST)} ${rng.pick(LAST)}`;
const LAST = ['Hale','Brooks','Carter','Okafor','Reyes','Whitman','Banks','Delgado','Monroe','Ferris','Vance','Holt','Pryor','Lindqvist','Abara','Kessler','Dunn','Mercer','Tate','Royce','Obi','Sandoval','Price','Gaines','Mbeki','Corwin','Ashby','Lowe','Fontaine','Rhodes'];
const CITIES = ['Harbor City','Red Rock','Port Ellis','Northgate','Silver Falls','Kingsbridge','Eastvale','Ironwood','Bay Ridge','Cedar Point','Westmoor','Granite Bay',
  'Lakeshore','Summit Hill','Brookhaven','Pine Hollow','Stonebridge','Fairhaven','Copper Ridge','Maple Grove','Riverton','Ashford','Clearwater Bay','Highland Park',
  'Oakmont','Sandport','Glen Arbor','Falcon Ridge','Willow Creek','Blue Mesa','Dunmore','Elk Valley','Foxboro Hills','Greystone','Hawthorne','Juniper Flats',
  'Kestrel Bay','Lone Pine','Marston','New Avalon','Orchard Park','Pelham Cove','Quarry Hill','Rosewood','Shadow Lake','Thornton','Union Gap','Vale City',
  'Whitfield','Yarrow','Zephyr Point','Amberly','Birchwood','Coldwater','Deer Harbor','Emerald Isle','Frost Valley','Gold Coast','Hollis','Iron Springs',
  'Jasper Bend','Kingsport','Larkspur','Mill Creek','Northwind','Oak Harbor','Prairie View','Redmond Falls','Saltmarsh','Tidewater','Upland','Vista Ridge',
  'Westbrook','Ashgrove','Bramble Hill','Crestview','Dover Bay','Eastport','Fernwood','Gale Point'];
const MASCOTS = ['Hawks','Comets','Pilots','Wolves','Foxes','Titans','Herons','Rams','Knights','Storm','Owls','Bison','Falcons','Lynx','Mustangs','Ravens',
  'Thunder','Vipers','Grizzlies','Sharks','Stallions','Rockets','Panthers','Bears','Eagles','Hornets','Cyclones','Raptors','Jaguars','Mariners'];
const SUFFIX = { hs: ['High'], college: ['State', 'University', 'Tech', 'College'], pro: [''] } as const;

const clamp = (v: number) => Math.max(20, Math.min(99, Math.round(v)));
/** Pro ratings live on a 75-100 scale; the engine re-centres them. */
export const LEVEL_OFFSET: Record<Level, number> = { hs: 0, college: 0, pro: 10 };

export function ovr(p: Player): number {
  const r = p.r;
  return Math.round(
    Math.max(r.ins, r.mid, r.three) * 0.3 + ((r.pass + r.handle) / 2) * 0.1 +
    ((r.perD + r.intD) / 2) * 0.2 + ((r.oreb + r.dreb) / 2) * 0.1 +
    r.spd * 0.1 + r.iq * 0.1 + r.ft * 0.1);
}

let uid = 0;
export function genPlayer(rng: Rng, level: Level, pos: Pos, quality: number, num: number): Player {
  const base = LEVEL_BASE[level] + quality;
  const r = {} as Ratings;
  KEYS.forEach((k, i) => (r[k] = clamp(rng.normal(base + TEMPLATE[pos][i], 6))));
  const age = level === 'hs' ? rng.int(14, 18) : level === 'college' ? rng.int(18, 22) : rng.int(20, 35);
  return {
    id: `p${++uid}`, name: `${rng.pick(FIRST)} ${rng.pick(LAST)}`, num, pos, age,
    height: Math.round(rng.normal(HEIGHT[pos], 1.5)), r,
  };
}

/** strength: offset in rating points vs level baseline (e.g. -8..+8). */
/** idx picks the team's identity; pass `used` to keep abbreviations unique in a league. */
export function genTeam(rng: Rng, level: Level, strength = 0, idx = rng.int(0, 11), used?: Set<string>): Team {
  const size = level === 'hs' ? 10 : 13;
  const nums = new Set<number>();
  const num = () => { let n; do n = rng.int(0, 55); while (nums.has(n)); nums.add(n); return n; };
  const players: Player[] = [];
  for (let i = 0; i < size; i++) {
    const pos = i < 5 ? POSITIONS[i] : POSITIONS[(i - 5) % 5];
    const quality = strength + (i < 5 ? 4 : i < 8 ? -2 : -7);
    players.push(genPlayer(rng, level, pos, quality, num()));
  }
  const city = CITIES[idx % CITIES.length], mascot = MASCOTS[(idx * 7) % MASCOTS.length];
  const suf = SUFFIX[level][idx % SUFFIX[level].length];
  const name = level === 'pro' ? `${city} ${mascot}` : `${city} ${suf}`;
  const letters = city.toUpperCase().replace(/[^A-Z]/g, '');
  const w = city.toUpperCase().split(' ');
  const opts = [w.length > 1 ? w[0][0] + w[1].slice(0, 2) : letters.slice(0, 3), letters.slice(0, 3), letters[0] + letters.slice(2, 4), letters[0] + letters[1] + letters[3]];
  let abbr = opts.find(a => a.length === 3 && !used?.has(a)) ?? letters.slice(0, 2) + idx;
  used?.add(abbr);
  return {
    id: `t${idx}-${uid}`, name, abbr, players,
    color: `hsl(${Math.round((idx * 137.5) % 360)} 65% 55%)`,
  };
}
