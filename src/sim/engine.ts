import { Rng } from './rng';
import { boxFromEvents, emptyLine } from './box';
import { LEVEL_OFFSET, ovr } from './generate';
import { POSITIONS, type Tactic, type GameEvent, type GameResult, type Level, type Player, type RatingKey, type ShotType, type SimConfig, type Team } from './types';

export const CONFIGS: Record<Level, SimConfig> = {
  hs: { level: 'hs', periods: 4, periodSec: 480, otSec: 240, shotClock: 35, foulLimit: 5, bonus: 7 },
  college: { level: 'college', periods: 2, periodSec: 1200, otSec: 300, shotClock: 30, foulLimit: 5, bonus: 7 },
  pro: { level: 'pro', periods: 4, periodSec: 720, otSec: 300, shotClock: 24, foulLimit: 6, bonus: 5 },
};

export const RIM_X = { 1: 88.75, [-1]: 5.25 } as Record<1 | -1, number>;
type Side = 0 | 1;
type Start = 'inbound' | 'steal' | 'dreb' | 'oreb';
const SHOT_LABEL: Record<ShotType, string> = { rim: 'layup', mid: 'jumper', three: '3PT' };

export function simulateGame(home: Team, away: Team, seed: number, cfg: SimConfig): GameResult {
  return new Game(available(home), available(away), seed, cfg).run();
}

/** Drop injured players; a healthy bench player at the same position fills an injured starter's slot. */
function available(t: Team): Team {
  if (!t.players.some(p => p.inj)) return t;
  const bench = t.players.slice(5).filter(p => !p.inj);
  const starters = t.players.slice(0, 5).map(p => {
    if (!p.inj) return p;
    if (!bench.length) return p; // nobody left: he plays hurt
    const k = Math.max(0, bench.findIndex(b => b.pos === p.pos));
    return bench.splice(k, 1)[0];
  });
  return { ...t, players: [...starters, ...bench] };
}

class Game {
  rng: Rng;
  t = 0; period = 1; periodEnd = 0;
  score: [number, number] = [0, 0];
  on: [Player[], Player[]];
  energy = new Map<string, number>();
  fouls = new Map<string, number>();
  minutes = new Map<string, number>();
  teamFouls = [0, 0];
  events: GameEvent[] = [];
  used = new Set<object>();
  bonus = 0;
  pace: number;

  constructor(public home: Team, public away: Team, public seed: number, public cfg: SimConfig) {
    this.rng = new Rng(seed);
    this.on = [home.players.slice(0, 5), away.players.slice(0, 5)];
    for (const p of [...home.players, ...away.players]) {
      this.energy.set(p.id, 100); this.fouls.set(p.id, 0); this.minutes.set(p.id, 0);
    }
    this.pace = Math.sqrt(cfg.shotClock / 24);
  }

  get teams(): [Team, Team] { return [this.home, this.away]; }

  dir(side: Side): 1 | -1 {
    const firstHalf = this.period <= this.cfg.periods / 2;
    return (side === 0) === firstHalf ? 1 : -1;
  }

  emit(e: Omit<GameEvent, 't' | 'period' | 'score' | 'dir'>, t = this.t) {
    const ev = e as GameEvent;
    ev.t = Math.min(t, this.periodEnd); ev.period = this.period; ev.dir = this.dir(this.offense ?? 0); ev.score = [this.score[0], this.score[1]];
    this.events.push(ev);
  }
  offense: Side | null = null;

  /** The plan in force for a side right now (live coaching decisions), if any. */
  tac(side: Side): Tactic | undefined {
    const ts = this.teams[side].tactics;
    if (!ts) return undefined;
    let cur: Tactic | undefined;
    for (const x of ts) if (x.from <= this.t) cur = x;
    return cur;
  }
  pc(side: Side) {
    const d = this.tac((1 - side) as Side)?.def === 'press' ? -0.6 : 0;
    return this.pace * (1 - 0.1 * ((this.teams[side].style?.pace ?? 0) + (this.tac(side)?.pace ?? 0) * 2 - d));
  }
  private ovCache = new Map<Player, number>();
  ovc(p: Player) { let v = this.ovCache.get(p); if (v === undefined) { v = ovr(p); this.ovCache.set(p, v); } return v; }
  f(p: Player) { return 0.88 + 0.12 * (this.energy.get(p.id)! / 100); }
  get off() { return LEVEL_OFFSET[this.cfg.level]; }
  r(p: Player, k: RatingKey) { return (p.r[k] - this.off) * this.f(p); }
  private pm = new Map<string, number>();
  plus(side: Side, pts: number) {
    for (const p of this.on[side]) this.pm.set(p.id, (this.pm.get(p.id) ?? 0) + pts);
    for (const p of this.on[1 - side]) this.pm.set(p.id, (this.pm.get(p.id) ?? 0) - pts);
  }
  private tags = new Map<Player, string>();
  tag(p: Player) { let t = this.tags.get(p); if (!t) { t = `#${p.num} ${p.name.split(' ')[1]}`; this.tags.set(p, t); } return t; }

  run(): GameResult {
    let poss: Side = this.rng.chance(0.5) ? 0 : 1;
    const firstPoss = poss;
    const totalReg = this.cfg.periods;
    for (this.period = 1; ; this.period++) {
      const len = this.period <= totalReg ? this.cfg.periodSec : this.cfg.otSec;
      this.periodEnd = this.t + len;
      this.teamFouls = [0, 0];
      if (this.period > 1) {
        const rest = this.period === totalReg / 2 + 1 ? 45 : 25;
        for (const [id, e] of this.energy) this.energy.set(id, Math.min(100, e + rest));
        poss = (this.period % 2 === 0 ? 1 - firstPoss : firstPoss) as Side;
        this.subs();
      }
      this.offense = poss;
      this.emit({ type: 'periodStart', team: poss, text: this.period <= totalReg ? `Start of ${this.periodName()}` : `Start of OT${this.period - totalReg}` });
      let start: Start = 'inbound';
      while (this.periodEnd - this.t > 0.3) {
        if (start === 'inbound') this.subs();
        const t0 = this.t;
        this.offense = poss;
        const res = this.possession(poss, start);
        this.tick(this.t - t0);
        poss = res.next; start = res.start;
      }
      this.t = this.periodEnd;
      this.offense = poss;
      this.emit({ type: 'periodEnd', team: poss, text: `End of ${this.period <= totalReg ? this.periodName() : 'OT'}` });
      if (this.period >= totalReg && this.score[0] !== this.score[1]) break;
    }
    this.emit({ type: 'final', team: 0, text: `Final: ${this.home.abbr} ${this.score[0]} – ${this.away.abbr} ${this.score[1]}` });
    const box = boxFromEvents(this.events);
    for (const [id, s] of this.minutes) if (s > 0) { const b = (box[id] ??= emptyLine()); b.min = Math.round(s / 6) / 10; b.pm = this.pm.get(id) ?? 0; }
    return { seed: this.seed, config: this.cfg, teams: this.teams, score: this.score, events: this.events, box };
  }

  periodName() {
    return this.cfg.periods === 2 ? `${this.period === 1 ? '1st' : '2nd'} half` : `Q${this.period}`;
  }

  tick(dt: number) {
    for (const side of [0, 1] as Side[]) {
      const on = this.on[side];
      for (const p of this.teams[side].players) {
        const e = this.energy.get(p.id)!;
        if (on.includes(p)) {
          this.minutes.set(p.id, this.minutes.get(p.id)! + dt);
          this.energy.set(p.id, Math.max(0, e - dt * (0.115 - p.r.stam * 0.0004)));
        } else this.energy.set(p.id, Math.min(100, e + dt * 0.12));
      }
    }
  }

  /** Dead-ball substitutions: swap tired/fouled-out players for fresher, better options. */
  subs() {
    for (const side of [0, 1] as Side[]) {
      const team = this.teams[side];
      // garbage time: late blowout, empty the bench
      const left = this.periodEnd - this.t, margin = Math.abs(this.score[0] - this.score[1]);
      const garbage = this.period >= this.cfg.periods && ((left < 360 && margin >= 15) || (left < 540 && margin >= 22));
      // in garbage time the coach empties the bench: whoever has played least goes in, starters sit
      const vals = new Map<Player, number>();
      team.players.forEach((p, k) => vals.set(p, garbage ? (k < 5 ? -1e4 : 0) - this.minutes.get(p.id)! : (this.ovc(p) + (p.mb ?? 0)) * (0.3 + 0.7 * this.energy.get(p.id)! / 100)));
      const value = (p: Player) => vals.get(p)!;
      // fast path: nobody fouled out and no bench player clearly better than anyone on the floor
      const on = this.on[side];
      let benchMax = -Infinity, onMin = Infinity, fouledOut = false;
      for (const p of team.players) {
        if (on.includes(p)) { onMin = Math.min(onMin, vals.get(p)!); if (this.fouls.get(p.id)! >= this.cfg.foulLimit) fouledOut = true; }
        else if (this.fouls.get(p.id)! < this.cfg.foulLimit) benchMax = Math.max(benchMax, vals.get(p)!);
      }
      if (!fouledOut && benchMax <= onMin + (garbage ? 60 : 2)) continue;
      for (let i = 0; i < 5; i++) {
        const cur = this.on[side][i];
        const out = this.fouls.get(cur.id)! >= this.cfg.foulLimit;
        const slotPos = POSITIONS.indexOf(POSITIONS[i]);
        const bench = team.players.filter(p =>
          !this.on[side].includes(p) && this.fouls.get(p.id)! < this.cfg.foulLimit &&
          (out || garbage || (Math.abs(POSITIONS.indexOf(p.pos) - slotPos) <= 2 && this.energy.get(p.id)! >= 65)));
        if (!bench.length) continue;
        const best = bench.reduce((a, b) => (value(b) > value(a) ? b : a));
        if (out || value(best) > value(cur) + (garbage ? 60 : 2)) {
          this.on[side][i] = best;
          this.emit({ type: 'sub', team: side, p: best.id, p2: cur.id, text: `${team.abbr} sub: ${this.tag(best)} in for ${this.tag(cur)}${out ? ' (fouled out)' : ''}` });
        }
      }
    }
  }

  spot(side: Side, slot: number, d = 1): [number, number] {
    const dir = this.dir(side), bx = RIM_X[dir];
    const S: [number, number][] = [[24, 25], [21, 7], [21, 43], [12, 36], [5, 16]];
    const [dx, y] = S[slot];
    return [bx - dir * dx * d, y];
  }

  shotLoc(side: Side, type: ShotType): [number, number] {
    const dir = this.dir(side), bx = RIM_X[dir];
    const d = type === 'rim' ? this.rng.range(0.5, 4) : type === 'mid' ? this.rng.range(8, 20) : this.rng.range(23.8, 26);
    const a = this.rng.range(-1.35, 1.35);
    let y = 25 + d * Math.sin(a);
    if (type === 'three' && Math.abs(y - 25) > 22) y = 25 + Math.sign(y - 25) * 22.5;
    return [bx - dir * Math.max(0.5, d * Math.cos(a)), Math.max(2, Math.min(48, y))];
  }

  usage(p: Player) {
    const side: Side = this.on[0].includes(p) ? 0 : 1;
    const ins = p.ins === 'rim' ? 1.3 : p.ins === 'three' ? 1.2 : p.ins === 'pass' ? 0.75 : p.ins === 'lock' ? 0.85 : 1;
    return Math.pow(Math.max(p.r.ins, p.r.mid, p.r.three) / 50, 3) * this.f(p) * (this.tac(side)?.star === p.id ? 2.2 : 1) * ins;
  }

  possession(off: Side, start: Start): { next: Side; start: Start } {
    const def = (1 - off) as Side;
    const O = this.on[off], D = this.on[def];
    const rng = this.rng;
    const left = () => this.periodEnd - this.t;
    const t0 = this.t, full = start === 'oreb' ? orebReset(this.cfg) : this.cfg.shotClock;
    const sc = () => full - (this.t - t0);
    let holder: Player;
    let slot: number;
    let passer: Player | null = null;
    let fast = false;

    if (start === 'oreb') {
      holder = this.lastRebounder!; slot = O.indexOf(holder);
      this.t += rng.range(0.5, 2);
      if (rng.chance(0.4)) return this.shoot(off, holder, 'rim', null, false);
    } else {
      fast = (start === 'steal' && rng.chance(0.55)) || (start === 'dreb' && rng.chance(0.15));
      holder = rng.weighted(O, p => (p.r.handle / 50) ** 3 * (p.pos === 'PG' ? 3 : 1));
      slot = O.indexOf(holder);
      if (left() < 4) { // end-of-period heave or quick shot
        this.t = this.periodEnd - rng.range(0.1, Math.max(0.2, left() - 0.3));
        return this.shoot(off, holder, 'three', null, false, true);
      }
      this.t += fast ? rng.range(2, 4) : rng.range(5, 8) * this.pc(off);
      const [x, y] = fast ? this.shotLoc(off, 'rim') : this.spot(off, slot);
      this.emit({ type: 'advance', team: off, p: holder.id, x, y, text: `${this.tag(holder)} brings it up` });
      if (fast) return this.shoot(off, holder, 'rim', null, true);
      if (start === 'inbound' && this.tac(def)?.def === 'press') {
        for (const d of D) this.energy.set(d.id, Math.max(0, this.energy.get(d.id)! - 0.6)); // pressing wears you out
        if (rng.chance(0.045 + (this.r(D[slot], 'stl') - this.r(holder, 'handle')) * 0.0005)) return this.turnover(off, holder, D[slot], 'press');
      }
    }

    const nPass = start === 'oreb' ? rng.int(0, 2) : rng.weighted([0, 1, 2, 3, 4], n => [0.15, 0.3, 0.3, 0.17, 0.08][n]);
    for (let i = 0; i < nPass; i++) {
      const dt = rng.range(2.2, 4.5) * this.pc(off);
      if (left() < dt + 2 || sc() < dt + 3) break;
      const stealer = D[slot];
      const pTO = 0.028 + (this.r(stealer, 'stl') - this.r(holder, 'pass')) * 0.0004;
      if (rng.chance(pTO)) { this.t += dt / 2; return this.turnover(off, holder, stealer, 'bad pass'); }
      const recv = rng.weighted(O.filter(p => p !== holder), p => this.usage(p));
      this.t += dt;
      passer = holder; holder = recv; slot = O.indexOf(recv);
      const [x, y] = this.spot(off, slot);
      this.emit({ type: 'pass', team: off, p: passer.id, p2: recv.id, x, y, text: `${this.tag(passer)} → ${this.tag(recv)}` });
    }

    // A called play in crunch time (the user's clutch decision)
    const cp = this.tac(off)?.play;
    if (cp && !this.used.has(cp) && this.t >= this.tac(off)!.from) {
      this.used.add(cp);
      const me = O.find(p => p.id === cp.id);
      if (me) {
        this.t += Math.min(rng.range(2, 4), Math.max(0.2, left() - 0.3));
        this.bonus = (cp.q - 0.5) * 0.24;
        if (cp.kind === 'pass') {
          const mate = [...O].filter(p => p !== me).sort((a, b) => this.r(b, 'three') - this.r(a, 'three'))[0];
          this.bonus += 0.06 + (this.r(me, 'pass') - 70) * 0.002;
          return this.shoot(off, mate, this.r(mate, 'three') >= 60 ? 'three' : 'mid', me, false);
        }
        return this.shoot(off, me, cp.kind === 'drive' ? 'rim' : cp.kind === 'pull' ? 'mid' : 'three', passer !== me ? passer : null, false);
      }
    }
    // Live-ball turnover on the drive
    const defender = D[slot];
    if (rng.chance(0.095 + (this.r(defender, 'stl') - this.r(holder, 'handle')) * 0.0006)) {
      this.t += rng.range(1, 3);
      return this.turnover(off, holder, rng.chance(0.55) ? defender : null, rng.pick(['lost ball', 'travel', 'offensive foul', 'out of bounds']));
    }
    // Non-shooting foul
    if (rng.chance(0.075)) {
      this.t += rng.range(1, 4);
      const fouler = rng.weighted(D, p => 110 - p.r.iq);
      this.foul(def, fouler, `${this.tag(fouler)} reaching foul`);
      if (this.teamFouls[def] >= this.cfg.bonus) return this.freeThrows(off, holder, 2);
    }
    if (sc() < 0.6 && left() > full) { this.t = t0 + full; return this.turnover(off, holder, null, 'shot clock violation'); }
    this.t += Math.min(rng.range(2, 4.5) * this.pc(off), Math.max(0.2, sc() - 0.4));
    if (this.t > this.periodEnd - 0.2) this.t = this.periodEnd - 0.2;
    const to = this.tac(off);
    if (to?.last && this.period >= this.cfg.periods && left() < 24 && Math.abs(this.score[0] - this.score[1]) <= 3) {
      const go = O.find(p => p.id === to.last);
      if (go && go !== holder) { passer = holder; holder = go; slot = O.indexOf(go); }
    }
    const r = holder.r;
    const zone = this.tac(def)?.def === 'zone';
    const th = (1 + 0.25 * (this.teams[off].style?.three ?? 0) + 0.35 * (to?.three ?? 0)) * (zone ? 1.2 : 1);
    const lean = (k: ShotType) => (holder.ins === 'rim' && k === 'rim') || (holder.ins === 'three' && k === 'three') ? 1.8 : 1;
    const type = rng.weighted<ShotType>(['rim', 'mid', 'three'], k =>
      (k === 'rim' ? 0.36 * ((r.ins + r.spd * 0.3) / 65) ** 3 : k === 'mid' ? 0.18 * (r.mid / 50) ** 3 / th : 0.4 * (r.three / 50) ** 3 * th) * lean(k));
    return this.shoot(off, holder, type, passer, false);
  }

  lastRebounder: Player | null = null;

  shoot(off: Side, sh: Player, type: ShotType, passer: Player | null, fast: boolean, heave = false): { next: Side; start: Start } {
    const def = (1 - off) as Side, rng = this.rng;
    const slot = this.on[off].indexOf(sh);
    const dfd = this.on[def][slot];
    let [x, y] = this.shotLoc(off, type);
    let p: number;
    if (heave) {
      const dir = this.dir(off);
      x = RIM_X[dir] - dir * rng.range(28, 45); p = 0.04;
    } else if (type === 'rim') p = 0.6 + (this.r(sh, 'ins') - 70) * 0.006 - (this.r(dfd, 'intD') - 70) * 0.004 + (fast ? 0.12 : 0);
    else if (type === 'mid') p = 0.41 + (this.r(sh, 'mid') - 70) * 0.005 - (this.r(dfd, 'perD') - 70) * 0.003;
    else p = 0.355 + (this.r(sh, 'three') - 70) * 0.005 - (this.r(dfd, 'perD') - 70) * 0.003;
    const dz = this.tac(def)?.def;
    if (!heave && dz === 'zone') p += type === 'rim' ? -0.045 : type === 'three' ? 0.012 : 0.01;
    if (!heave && dz === 'press' && fast) p += 0.03;
    if (!heave) {
      p += (sh.fx?.[type] ?? 0) - (dfd?.fx?.def ?? 0) - (dfd?.ins === 'lock' ? 0.03 : 0) + (passer?.fx?.pass ?? 0) + this.bonus;
      if (this.period >= this.cfg.periods && this.periodEnd - this.t < 120 && Math.abs(this.score[0] - this.score[1]) <= 5) p += sh.fx?.clutch ?? 0;
    }
    this.bonus = 0;
    p = Math.max(0.03, Math.min(0.85, p));
    const pts = type === 'three' ? 3 : 2;
    const fouled = !heave && rng.chance(type === 'rim' ? 0.15 : type === 'mid' ? 0.05 : 0.02);
    const blockChance = type === 'rim' ? 0.05 + (Math.max(...this.on[def].map(d => this.r(d, 'blk'))) - 65) * 0.002 : type === 'mid' ? 0.015 : 0.005;
    const blocked = !fouled && !heave && rng.chance(blockChance);
    const made = !blocked && rng.chance(fouled ? p * 0.45 : p);
    const assisted = made && passer && rng.chance(type === 'mid' ? 0.55 : 0.75) ? passer : null;
    if (made) { this.score[off] += pts; this.plus(off, pts); }
    const desc = heave ? 'heave' : SHOT_LABEL[type];
    this.emit({
      type: 'shot', team: off, p: sh.id, p2: assisted?.id, x, y, made, pts, shot: type,
      text: `${this.tag(sh)} ${made ? 'makes' : 'misses'} ${desc}${assisted ? ` (ast ${this.tag(assisted)})` : ''}`,
    });
    if (blocked) {
      const blk = rng.weighted(this.on[def], d => (d.r.blk / 50) ** 3);
      this.emit({ type: 'block', team: def, p: blk.id, p2: sh.id, text: `Blocked by ${this.tag(blk)}` });
    }
    if (fouled) {
      const fouler = rng.weighted(this.on[def], d => (d === dfd ? 3 : 1) * (110 - d.r.iq));
      this.foul(def, fouler, `Shooting foul on ${this.tag(fouler)}`);
      return this.freeThrows(off, sh, made ? 1 : pts);
    }
    if (made) return { next: def, start: 'inbound' };
    return this.rebound(off);
  }

  rebound(off: Side): { next: Side; start: Start } {
    const def = (1 - off) as Side, rng = this.rng;
    if (this.periodEnd - this.t < 0.3) return { next: def, start: 'inbound' };
    this.t += rng.range(0.5, 1.5);
    const o = this.on[off].reduce((a, p) => a + this.r(p, 'oreb'), 0);
    const d = this.on[def].reduce((a, p) => a + this.r(p, 'dreb'), 0);
    const isOff = rng.chance(Math.max(0.1, Math.min(0.45, 0.26 * (o / d) ** 2)));
    const side = isOff ? off : def;
    const reb = rng.weighted(this.on[side], p => ((isOff ? p.r.oreb : p.r.dreb) / 50) ** 3 * (1 + (p.fx?.reb ?? 0)));
    const dir = this.dir(off);
    this.emit({ type: 'rebound', team: side, p: reb.id, off: isOff, x: RIM_X[dir] - dir * rng.range(2, 9), y: 25 + rng.range(-8, 8), text: `${this.tag(reb)} ${isOff ? 'offensive' : 'defensive'} rebound` });
    this.lastRebounder = reb;
    return isOff ? { next: off, start: 'oreb' } : { next: def, start: 'dreb' };
  }

  turnover(off: Side, who: Player, stealer: Player | null, how: string): { next: Side; start: Start } {
    const def = (1 - off) as Side;
    this.emit({ type: 'turnover', team: off, p: who.id, text: `${this.tag(who)} turnover (${stealer ? 'stolen' : how})` });
    if (stealer) this.emit({ type: 'steal', team: def, p: stealer.id, p2: who.id, text: `Steal by ${this.tag(stealer)}` });
    return { next: def, start: stealer ? 'steal' : 'inbound' };
  }

  foul(side: Side, who: Player, text: string) {
    this.fouls.set(who.id, this.fouls.get(who.id)! + 1);
    this.teamFouls[side]++;
    this.emit({ type: 'foul', team: side, p: who.id, text });
  }

  freeThrows(off: Side, sh: Player, n: number): { next: Side; start: Start } {
    let made = false;
    const p = Math.max(0.3, Math.min(0.95, 0.3 + (sh.r.ft - this.off) * 0.006));
    for (let i = 1; i <= n; i++) {
      made = this.rng.chance(p);
      if (made) { this.score[off]++; this.plus(off, 1); }
      this.emit({ type: 'ft', team: off, p: sh.id, made, text: `${this.tag(sh)} ${made ? 'makes' : 'misses'} FT ${i} of ${n}` });
    }
    this.subs();
    return made ? { next: (1 - off) as Side, start: 'inbound' } : this.rebound(off);
  }
}


/** Shot clock after an offensive rebound. */
export const orebReset = (cfg: SimConfig) => Math.min(cfg.shotClock, cfg.level === 'pro' ? 14 : cfg.level === 'college' ? 20 : cfg.shotClock);
