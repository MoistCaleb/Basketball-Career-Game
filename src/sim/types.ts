export type Pos = 'PG' | 'SG' | 'SF' | 'PF' | 'C';
export const POSITIONS: Pos[] = ['PG', 'SG', 'SF', 'PF', 'C'];
export type Level = 'hs' | 'college' | 'pro';

export interface Ratings {
  ins: number; mid: number; three: number; ft: number;
  pass: number; handle: number; oreb: number; dreb: number;
  perD: number; intD: number; stl: number; blk: number;
  spd: number; stam: number; iq: number;
}
export type RatingKey = keyof Ratings;

export interface Player {
  id: string; name: string; num: number; pos: Pos;
  age: number; height: number; r: Ratings;
  inj?: number;         // >0: injured, unavailable
  mb?: number;          // coach's minutes priority boost (young prospects, lottery picks)
  /** make-chance bonuses from streaks and badges (fractions, e.g. 0.02) */
  fx?: Fx;
  /** the user's pre-game instruction */
  ins?: Instruction;
}
export interface Fx { rim?: number; mid?: number; three?: number; def?: number; pass?: number; clutch?: number; reb?: number }
export type Instruction = 'rim' | 'three' | 'pass' | 'lock';
/** A called play in crunch time: who takes it, what kind, and how well the timing tap went (0..1). */
export interface Play { id: string; kind: 'drive' | 'pull' | 'three' | 'pass'; q: number }

/** players[0..4] are starters in PG..C order; rest is bench by depth. */
export interface Team {
  id: string; name: string; abbr: string; color: string; players: Player[];
  /** coaching style, -1..1: faster pace, more threes */
  style?: { pace: number; three: number };
  /** game plan changes during a game, by game second (the user's live decisions) */
  tactics?: Tactic[];
}
export type Defense = 'man' | 'zone' | 'press';
export interface Tactic { from: number; def: Defense; pace: number; three: number; star?: string; last?: string; play?: Play }

export interface SimConfig {
  level: Level; periods: number; periodSec: number; otSec: number;
  shotClock: number; foulLimit: number; bonus: number;
}

export type ShotType = 'rim' | 'mid' | 'three';
export type EvType =
  | 'periodStart' | 'advance' | 'pass' | 'shot' | 'block' | 'rebound'
  | 'turnover' | 'steal' | 'foul' | 'ft' | 'sub' | 'periodEnd' | 'final';

export interface GameEvent {
  t: number;            // game seconds elapsed since tip
  period: number;
  type: EvType;
  team: 0 | 1;          // team performing the action
  dir: 1 | -1;          // basket the offense attacks: 1 = right, -1 = left
  p?: string; p2?: string;
  x?: number; y?: number;   // court feet, x 0..94, y 0..50
  made?: boolean; pts?: number; shot?: ShotType; off?: boolean;
  score: [number, number];
  text: string;
}

export interface StatLine {
  min: number; pts: number; fgm: number; fga: number; tpm: number; tpa: number;
  ftm: number; fta: number; oreb: number; dreb: number; ast: number;
  stl: number; blk: number; tov: number; pf: number;
  /** on-court plus-minus (final box only) */ pm?: number;
}

export interface GameResult {
  seed: number;
  config: SimConfig;
  teams: [Team, Team];
  score: [number, number];
  events: GameEvent[];
  box: Record<string, StatLine>;
}
