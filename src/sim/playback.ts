import { RIM_X, orebReset } from './engine';
import { Rng } from './rng';
import type { GameEvent, GameResult, Player } from './types';

/**
 * Turns the event log into continuous player motion. A "director" schedules
 * intents (where each player wants to be) from the events: transition,
 * spacing, pick-and-rolls, cuts, catch-and-shoot, drives, crashing the glass.
 * A fixed-step steering sim then moves tokens toward their targets, and
 * defenders track their man live (on-ball pressure, sag, help, box-outs).
 */

export type XY = [number, number];
type Side = 0 | 1;
type Dir = 1 | -1;
interface World { pos: Record<string, XY>; holder: string | null; ball: XY; off: Side; dir: Dir; lineup: [string[], string[]] }
type Fn = (w: World) => XY;
interface Intent { vt: number; id: string; fn: Fn; spd: number; end?: number }
type BallAct = { vt: number; k: 'hold'; who: string } | { vt: number; k: 'fly'; to: string | XY; dur: number; arc: number };
type Misc = { vt: number; k: 'phase'; off: Side; dir: Dir } | { vt: number; k: 'sub'; out: string; inn: string } | { vt: number; k: 'tele'; pos: Record<string, XY> };

export interface Replay {
  dur: number; n: number;
  pos: Float32Array;     // n * 20 (10 slots: home 0-4, away 5-9)
  ball: Float32Array;    // n * 3 (x, y, height)
  hold: Int8Array;       // slot holding the ball, -1 if none
  lu: Uint16Array;       // index into lineups per tick
  lineups: string[][];
  evVt: number[];        // visual time of each event
}

export const TICK = 1 / 15;
const RUN = 30, JOG = 20, WALK = 10;
const GAP: Partial<Record<GameEvent['type'], number>> = {
  periodStart: 1.5, advance: 2, pass: 1.1, shot: 1.2, rebound: 1.4, ft: 2.3, foul: 1.4,
  turnover: 0.8, steal: 0.4, block: 0.3, sub: 0.3, periodEnd: 2.5, final: 1,
};
const SPOTS = { top: [25, 25], wl: [21, 6], wr: [21, 44], cl: [1.5, 3.5], cr: [1.5, 46.5], dl: [4, 16], dr: [4, 34], el: [14, 17], er: [14, 33] } as const;

const at = (dir: Dir, dx: number, y: number): XY => [RIM_X[dir] - dir * dx, y];
const rim = (dir: Dir): XY => [RIM_X[dir], 25];
const dist = (a: XY, b: XY) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const lerp = (a: XY, b: XY, k: number): XY => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k];
const toward = (a: XY, b: XY, d: number): XY => { const l = dist(a, b) || 1; return [a[0] + (b[0] - a[0]) / l * d, a[1] + (b[1] - a[1]) / l * d]; };

export function buildReplay(g: GameResult): Replay {
  const rng = new Rng(g.seed ^ 0x5bd1e995);
  const ev = g.events;
  const players = new Map<string, Player>([...g.teams[0].players, ...g.teams[1].players].map(p => [p.id, p]));
  const lineup: [string[], string[]] = [g.teams[0].players.slice(0, 5).map(p => p.id), g.teams[1].players.slice(0, 5).map(p => p.id)];
  const sideOf = (id: string): Side => (g.teams[0].players.some(p => p.id === id) ? 0 : 1);

  // 1. Visual time per event.
  const evVt: number[] = [];
  let vt = 0, lastGt = 0;
  for (const e of ev) { vt += Math.max(e.t - lastGt, GAP[e.type] ?? 0.3); lastGt = e.t; evVt.push(vt); }
  const dur = vt + 1;

  // 2. Director: schedule intents, ball actions and misc changes.
  const intents: Intent[] = [], balls: BallAct[] = [], misc: Misc[] = [];
  const busy = new Map<string, [number, number][]>();
  const go = (id: string, t: number, tgt: XY | Fn, spd: number, end?: number) => {
    intents.push({ vt: t, id, fn: typeof tgt === 'function' ? tgt : () => tgt, spd, end });
    (busy.get(id) ?? busy.set(id, []).get(id)!).push([t, end ?? t + 1.2]);
  };
  const free = (id: string, a: number, b: number) => !(busy.get(id) ?? []).some(([x, y]) => x < b && y > a);
  const fly = (t: number, to: string | XY, dur: number, arc: number) => balls.push({ vt: t, k: 'fly', to, dur, arc });
  const spotsBy: [Record<string, XY>, Record<string, XY>] = [{}, {}];

  const assignSpots = (side: Side, dir: Dir) => {
    const ids = lineup[side], flip = rng.chance(0.5);
    const big3 = (players.get(ids[3])?.r.three ?? 0) > 58;
    const keys = ['top', 'wl', 'cr', big3 ? 'wr' : 'er', 'dl'] as const;
    const s: Record<string, XY> = {};
    ids.forEach((id, k) => { const [dx, y] = SPOTS[keys[k]]; s[id] = at(dir, dx, flip ? 50 - y : y); });
    return (spotsBy[side] = s);
  };

  let lastShotLand = 0;

  /** Half-court choreography from a starting holder through the terminal event. */
  const halfCourt = (j: number, holder: string, t0: number, side: Side, dir: Dir) => {
    const spots = spotsBy[side];
    const team = () => lineup[side];
    let h = holder;
    for (let k = j; k < ev.length; k++) {
      const b = ev[k], vb = evVt[k], len = vb - t0;
      if (b.type === 'sub' || b.type === 'block') continue;
      if (b.type === 'foul') {
        if (ev[k + 1]?.type === 'ft') { go(h, Math.max(t0, vb - 1.2), at(dir, 4, 25 + rng.range(-3, 3)), RUN, vb + 0.4); return; }
        continue; // side-out: possession continues
      }
      if (b.type === 'pass') {
        const r = b.p2!;
        const nb = ev[k + 1];
        let catchAt = spots[r] ?? at(dir, 20, 25);
        const lastPass = !ev.slice(k + 1).some((x, n) => x.type === 'pass' && n < 3 && !ev.slice(k + 1, k + 1 + n).some(y => y.type === 'shot'));
        if (nb?.type === 'shot' && nb.p === r && nb.shot !== 'rim' && lastPass) catchAt = [nb.x!, nb.y!];
        else if (nb?.type === 'shot' && nb.p === r && nb.shot === 'rim' && rng.chance(0.5)) catchAt = at(dir, 7, 25 + rng.range(-5, 5)); // cutter
        spots[r] = catchAt;
        const screener = ballAction(h, t0, vb - 0.4, side, dir, r);
        // drive-and-kick
        if (!screener && len > 1.6 && nb?.type === 'shot' && nb.shot === 'three' && rng.chance(0.6))
          go(h, vb - 1.4, toward(spots[h] ?? at(dir, 20, 25), rim(dir), 10), RUN, vb + 0.6);
        // receiver gets open: V-cut then come to the ball
        if (len > 1.5) { go(r, vb - 1.4, toward(catchAt, rim(dir), 5), RUN, vb - 0.7); }
        go(r, vb - 0.7, catchAt, RUN);
        offBallCut(team().filter(x => x !== h && x !== r && x !== screener), t0, vb, dir, spots);
        team().forEach(id => drift(id, t0, vb, dir, spots, id === h));
        fly(vb - 0.4, r, 0.4, 0.8);
        h = r; t0 = vb;
        continue;
      }
      if (b.type === 'shot') {
        const loc: XY = [b.x!, b.y!];
        if (len > 2.8) ballAction(h, t0, vb - 1.3, side, dir, null);
        go(h, Math.max(t0, vb - (b.shot === 'rim' ? 1.4 : 0.9)), loc, b.shot === 'rim' ? RUN : JOG);
        offBallCut(team().filter(x => x !== h), t0, vb - 0.6, dir, spots);
        team().forEach(id => drift(id, t0, vb - 0.3, dir, spots, id === h));
        spots[h] = loc;
        const air = b.shot === 'rim' ? 0.45 : b.shot === 'three' ? 1.0 : 0.8;
        fly(vb, rim(dir), air, b.shot === 'rim' ? 2 : 6);
        lastShotLand = vb + air;
        // crash the glass / get back, defense boxes out
        const rb = ev.findIndex((x, n) => n > k && x.type !== 'block');
        const until = (ev[rb]?.type === 'rebound' ? evVt[rb] : vb + air) + 0.3;
        if (!b.made) {
          team().forEach((id, s) => {
            if (id === h && b.shot !== 'rim') return;
            if (s >= 3 || id === h) go(id, vb + 0.2, at(dir, rng.range(3, 7), 25 + rng.range(-7, 7)), RUN, until);
            else if (s === 0) go(id, vb + 0.2, at(dir, 32, 25), JOG, until);
          });
          lineup[1 - side].forEach((id, s) => go(id, vb + 0.2, w => {
            const m = w.pos[w.lineup[side][s]] ?? rim(dir); return toward(rim(dir), m, Math.min(6, dist(m, rim(dir)) * 0.6));
          }, RUN, until));
        }
        return;
      }
      if (b.type === 'turnover') {
        if (len > 2) ballAction(h, t0, vb, side, dir, null);
        team().forEach(id => drift(id, t0, vb, dir, spots, id === h));
        return;
      }
      return; // anything else ends the half-court sequence
    }
  };

  /** Pick-and-roll or a jab/hesitation for the ball handler. Returns screener id if any. */
  const ballAction = (h: string, t0: number, t1: number, side: Side, dir: Dir, receiver: string | null): string | null => {
    const len = t1 - t0, spots = spotsBy[side];
    const hs = spots[h] ?? at(dir, 22, 25);
    if (len > 2.4 && rng.chance(0.55)) {
      const cands = lineup[side].filter(x => x !== h && x !== receiver);
      const s = cands.sort((a, b) => (lineup[side].indexOf(b) - lineup[side].indexOf(a)))[rng.chance(0.75) ? 0 : 1];
      if (!s) return null;
      const lat = hs[1] < 25 ? 1 : -1; // screen pushes the handler toward the middle
      const contact = t0 + Math.min(1.4, len * 0.45);
      go(s, t0 + 0.1, w => { const hp = w.pos[h] ?? hs; const p = toward(hp, rim(dir), 2.5); return [p[0], p[1] - lat * 2.2]; }, RUN, contact + 0.5);
      const drive: XY = [hs[0] + dir * rng.range(6, 10), Math.max(8, Math.min(42, hs[1] + lat * rng.range(5, 9)))];
      go(h, contact, drive, RUN);
      spots[h] = drive;
      const big = (players.get(s)?.r.three ?? 0) < 55;
      const after: XY = big ? at(dir, 5, 25 + rng.range(-4, 4)) : at(dir, 22, hs[1] < 25 ? 8 : 42);
      go(s, contact + 0.5, after, RUN);
      spots[s] = after;
      return s;
    }
    if (len > 1.2) {
      go(h, t0 + 0.2, toward(hs, rim(dir), rng.range(2, 4)), WALK, t0 + Math.min(1, len * 0.5));
      go(h, t0 + 0.2, hs, WALK);
    }
    return null;
  };

  /** Keep everyone alive between scripted actions: relocate, probe, seal, flash. */
  const drift = (id: string, t0: number, t1: number, dir: Dir, spots: Record<string, XY>, holder: boolean) => {
    let t = t0 + rng.range(0, 0.3), prev: XY | null = null;
    while (t1 - t > 0.6) {
      const e = Math.min(t1 - 0.1, t + rng.range(0.8, 1.6));
      if (free(id, t, e)) {
        const base = spots[id] ?? at(dir, 20, 25), r = rim(dir), d = dist(base, r);
        let pt: XY;
        if (holder) pt = [base[0] + dir * rng.range(-2, 5), base[1] + rng.range(-8, 8)]; // probing dribble
        else if (d < 9) pt = rng.chance(0.5) ? [base[0], 25 + (base[1] < 25 ? -1 : 1) * rng.range(4, 10)] : at(dir, rng.range(10, 15), 25 + rng.range(-6, 6)); // seal / short corner / flash high
        else {
          const a = Math.atan2(base[1] - 25, (base[0] - r[0]) * -dir) + rng.range(-0.6, 0.6);
          const rr = d + rng.range(-5, 2);
          pt = [r[0] - dir * Math.cos(a) * rr, 25 + Math.sin(a) * rr]; // slide along the arc
        }
        pt = [Math.max(1, Math.min(93, pt[0])), Math.max(2, Math.min(48, pt[1]))];
        // pace it so they're still moving when the slice ends (no arrive-and-wait)
        const spd = Math.max(5, Math.min(RUN, (dist(prev ?? base, pt) / (e - t)) * 0.9));
        go(id, t, pt, spd, e);
        prev = pt;
      }
      t = e;
    }
  };

  const offBallCut = (ids: string[], t0: number, t1: number, dir: Dir, spots: Record<string, XY>) => {
    if (t1 - t0 < 2.4 || !ids.length) return;
    // Pin-down: a big screens a wing, who dips and curls up to the top.
    const bigs = ids.filter(x => (players.get(x)?.pos === 'PF' || players.get(x)?.pos === 'C'));
    const wings = ids.filter(x => !bigs.includes(x));
    if (bigs.length && wings.length && rng.chance(0.45)) {
      const b = rng.pick(bigs), w = rng.pick(wings), ws = spots[w] ?? at(dir, 20, 10), t = t0 + 0.3;
      if (!free(b, t, t + 1.8) || !free(w, t, t + 1.8)) return;
      const screenAt = toward(ws, rim(dir), 7);
      go(b, t, screenAt, RUN, t + 1.6);
      go(w, t, at(dir, 3, ws[1] < 25 ? 8 : 42), RUN, t + 1.0);
      const curl: XY = at(dir, rng.range(17, 23), 25 + (ws[1] < 25 ? -1 : 1) * rng.range(2, 9));
      go(w, t + 1.0, curl, RUN); spots[w] = curl;
      go(b, t + 1.6, spots[b] ?? at(dir, 5, 25), JOG);
      return;
    }
    if (!rng.chance(0.6)) return;
    const c = rng.pick(ids);
    const s = spots[c] ?? at(dir, 20, 25);
    const end = t0 + 0.4 + 1.6;
    go(c, t0 + 0.4, at(dir, 3, 25 + rng.range(-4, 4)), RUN, end);
    const refill: XY = [s[0], 50 - s[1]];
    go(c, end, refill, JOG);
    spots[c] = refill;
  };

  const center: Record<string, XY> = {};
  for (let i = 0; i < ev.length; i++) {
    const e = ev[i], v = evVt[i], prevV = i ? evVt[i - 1] : 0, dir = e.dir;
    switch (e.type) {
      case 'periodStart': {
        const home = [[44, 25], [40, 12], [40, 38], [43, 6], [43, 44]], away = home.map(([x, y]) => [94 - x, y]);
        lineup[0].forEach((id, k) => (center[id] = home[(k + 4) % 5] as XY));
        lineup[1].forEach((id, k) => (center[id] = away[(k + 4) % 5] as XY));
        misc.push({ vt: v - 1.4, k: 'tele', pos: { ...center } });
        [...lineup[0], ...lineup[1]].forEach(id => go(id, v - 1.4, center[id], WALK));
        misc.push({ vt: v - 1.4, k: 'phase', off: e.team, dir });
        fly(v - 1.4, [47, 25], 0.01, 0);
        fly(v - 0.9, lineup[e.team][0], 0.7, 4);
        break;
      }
      case 'advance': {
        const side = e.team, start = prevV + 0.2;
        misc.push({ vt: start, k: 'phase', off: side, dir });
        const prev = ev[i - 1];
        const deadBall = (prev.type === 'shot' && prev.made) || (prev.type === 'ft' && prev.made) || (prev.type === 'turnover') || prev.type === 'sub' || prev.type === 'foul';
        const holder = e.p!;
        if (deadBall) {
          const inb = at((-dir) as Dir, -7.5, 30); // just out of bounds under the other basket
          go(holder, start, inb, RUN, start + 1.1);
          fly(start + 0.9, holder, 0.4, 0.5);
        }
        const fastBreak = ev[i + 1]?.type === 'shot' && ev[i + 1].t === e.t;
        const spots = assignSpots(side, dir);
        lineup[side].forEach(id => {
          if (id === holder) return;
          const lane: XY = fastBreak ? at(dir, rng.range(6, 14), rng.chance(0.5) ? 6 : 44) : spots[id];
          go(id, start + rng.range(0, 0.5), lane, fastBreak ? RUN : rng.chance(0.5) ? RUN : JOG);
        });
        go(holder, deadBall ? start + 1.2 : start, [e.x!, e.y!], fastBreak ? RUN : JOG + 2);
        spots[holder] = [e.x!, e.y!];
        halfCourt(i + 1, holder, v, side, dir);
        break;
      }
      case 'rebound': {
        const r = e.p!;
        go(r, v - 0.9, [e.x!, e.y!], RUN, v + 0.4);
        fly(Math.max(lastShotLand, v - 0.6), r, Math.max(0.3, v - Math.max(lastShotLand, v - 0.6)), 2.5);
        if (e.off) {
          spotsBy[e.team][r] = [e.x!, e.y!];
          halfCourt(i + 1, r, v, e.team, dir);
        } else misc.push({ vt: v, k: 'phase', off: e.team, dir: (-dir) as Dir });
        break;
      }
      case 'block': fly(v, toward(rim(dir), [47, 25], rng.range(6, 12)), 0.5, 3); lastShotLand = v + 0.5; break;
      case 'steal': {
        fly(v - 0.3, e.p!, 0.3, 0.3);
        misc.push({ vt: v, k: 'phase', off: e.team, dir: (-dir) as Dir });
        break;
      }
      case 'ft': {
        if (ev[i - 1]?.type !== 'ft') {
          let last = i; while (ev[last + 1]?.type === 'ft') last++;
          const end = evVt[last] + 0.8, start = v - 1.8;
          const off = e.team, def = (1 - off) as Side;
          const L: XY[] = [[7, 17], [7, 33], [10, 17], [10, 33], [13, 17], [13, 33], [28, 12], [28, 38], [32, 25]];
          go(e.p!, start, at(dir, 15, 25), JOG, end);
          lineup[def].forEach((id, k) => { const [dx, y] = [L[0], L[1], L[4], L[5], L[8]][k]; go(id, start, at(dir, dx, y), JOG, end); });
          lineup[off].filter(id => id !== e.p).forEach((id, k) => { const [dx, y] = [L[2], L[3], L[6], L[7]][k]; go(id, start, at(dir, dx, y), JOG, end); });
          fly(start + 0.6, e.p!, 0.6, 1);
        }
        fly(v, rim(dir), 0.7, 3.5);
        lastShotLand = v + 0.7;
        if (ev[i + 1]?.type === 'ft') fly(v + 1.0, e.p!, 0.5, 1);
        break;
      }
      case 'sub': {
        const s = sideOf(e.p2!), k = lineup[s].indexOf(e.p2!);
        if (k >= 0) { lineup[s][k] = e.p!; misc.push({ vt: v, k: 'sub', out: e.p2!, inn: e.p! }); }
        break;
      }
    }
  }

  // 3. Steering sim.
  intents.sort((a, b) => a.vt - b.vt);
  balls.sort((a, b) => a.vt - b.vt);
  misc.sort((a, b) => a.vt - b.vt);
  const n = Math.ceil(dur / TICK);
  const pos = new Float32Array(n * 20), ballArr = new Float32Array(n * 3), hold = new Int8Array(n), lu = new Uint16Array(n);
  const lineups: string[][] = [];
  const cur: [string[], string[]] = [g.teams[0].players.slice(0, 5).map(p => p.id), g.teams[1].players.slice(0, 5).map(p => p.id)];
  const sp: XY[] = Array.from({ length: 10 }, (_, k) => [47 + (k < 5 ? -6 : 6), 10 + (k % 5) * 7.5]);
  const vel: XY[] = Array.from({ length: 10 }, () => [0, 0]);
  const pers = new Map<string, Intent>(), temp = new Map<string, Intent>();
  let ii = 0, bi = 0, mi = 0;
  let off: Side = 0, dir: Dir = 1, holder: string | null = null;
  let ballPos: XY = [47, 25], ballH = 0;
  let flight: { from: XY; to: string | XY; t0: number; dur: number; arc: number } | null = null;
  const snap = () => { lineups.push([...cur[0], ...cur[1]]); return lineups.length - 1; };
  let luIdx = snap();
  const accel = 1 - Math.exp(-TICK * 10);

  for (let t = 0; t < n; t++) {
    const now = t * TICK;
    const world: World = { pos: {}, holder, ball: ballPos, off, dir, lineup: cur };
    while (mi < misc.length && misc[mi].vt <= now) {
      const m = misc[mi++];
      if (m.k === 'phase') { off = m.off; dir = m.dir; }
      else if (m.k === 'sub') {
        for (const s of [0, 1] as Side[]) { const k = cur[s].indexOf(m.out); if (k >= 0) cur[s][k] = m.inn; }
        if (holder === m.out) holder = m.inn;
        luIdx = snap();
      } else for (const [id, p] of Object.entries(m.pos)) {
        const k = cur[0].indexOf(id) >= 0 ? cur[0].indexOf(id) : cur[1].indexOf(id) >= 0 ? 5 + cur[1].indexOf(id) : -1;
        if (k >= 0) { sp[k] = [...p] as XY; vel[k] = [0, 0]; }
      }
    }
    world.off = off; world.dir = dir;
    cur[0].forEach((id, k) => (world.pos[id] = sp[k]));
    cur[1].forEach((id, k) => (world.pos[id] = sp[5 + k]));
    while (ii < intents.length && intents[ii].vt <= now) {
      const it = intents[ii++];
      if (it.end !== undefined) temp.set(it.id, it); else { pers.set(it.id, it); temp.delete(it.id); }
    }
    while (bi < balls.length && balls[bi].vt <= now) {
      const b = balls[bi++];
      if (b.k === 'hold') { holder = b.who; flight = null; }
      else { flight = { from: [...ballPos] as XY, to: b.to, t0: b.vt, dur: b.dur, arc: b.arc }; holder = null; }
    }
    world.holder = holder; world.ball = ballPos;

    for (let k = 0; k < 10; k++) {
      const side: Side = k < 5 ? 0 : 1, id = cur[side][k % 5];
      let it = temp.get(id);
      if (it && it.end! <= now) { temp.delete(id); it = undefined; }
      it ??= pers.get(id);
      let target: XY, spd: number;
      if (side !== off && (!it || !temp.has(id))) {
        // defense: guard your man
        const man = cur[off][k % 5], m = world.pos[man], r = rim(dir);
        const onBall = holder === man;
        const dm = dist(m, r);
        let d = onBall ? 3.5 : 5 + 0.12 * dist(m, ballPos);
        d = Math.min(d, dm * 0.6);
        target = toward(m, r, d);
        const bd = dist(ballPos, r);
        if (!onBall && bd < 16) target = lerp(target, ballPos, 0.35 * (1 - bd / 16));
        target = [target[0] + Math.sin(now * 2.1 + k) * 1.2, target[1] + Math.cos(now * 1.7 + k * 1.3) * 1.6]; // stance slides
        spd = RUN;
      } else if (it) {
        target = it.fn(world); spd = it.spd;
        if (side === off && !temp.has(id)) {
          // never fully still on offense: slow sway around the spot
          target = [target[0] + Math.sin(now * 1.4 + k * 1.7) * 2.5, target[1] + Math.cos(now * 1.1 + k * 2.3) * 3.5];
          spd = Math.max(spd, 8);
        }
      }
      else { target = sp[k]; spd = 0; }
      const p = sp[k], v = vel[k];
      const dx = target[0] - p[0], dy = target[1] - p[1], dd = Math.hypot(dx, dy);
      const want = Math.min(spd, dd * 5);
      const vx = dd > 0.01 ? (dx / dd) * want : 0, vy = dd > 0.01 ? (dy / dd) * want : 0;
      v[0] += (vx - v[0]) * accel; v[1] += (vy - v[1]) * accel;
      p[0] = Math.max(-4, Math.min(98, p[0] + v[0] * TICK)); p[1] = Math.max(-3, Math.min(53, p[1] + v[1] * TICK));
    }

    if (flight) {
      const to = typeof flight.to === 'string' ? (world.pos[flight.to] ?? ballPos) : flight.to;
      const kk = Math.min(1, (now - flight.t0) / flight.dur);
      ballPos = lerp(flight.from, to, kk);
      ballH = flight.arc * 4 * kk * (1 - kk);
      if (kk >= 1) { if (typeof flight.to === 'string') holder = flight.to; flight = null; ballH = 0; }
    } else if (holder && world.pos[holder]) {
      const hp = world.pos[holder];
      ballPos = [hp[0] + 0.9, hp[1] + 0.9];
      ballH = Math.abs(Math.sin(now * 9)) * 0.8;
    }
    for (let k = 0; k < 10; k++) { pos[t * 20 + k * 2] = sp[k][0]; pos[t * 20 + k * 2 + 1] = sp[k][1]; }
    ballArr[t * 3] = ballPos[0]; ballArr[t * 3 + 1] = ballPos[1]; ballArr[t * 3 + 2] = ballH;
    const hk = holder ? (cur[0].indexOf(holder) >= 0 ? cur[0].indexOf(holder) : cur[1].indexOf(holder) >= 0 ? 5 + cur[1].indexOf(holder) : -1) : -1;
    hold[t] = hk; lu[t] = luIdx;
  }
  return { dur, n, pos, ball: ballArr, hold, lu, lineups, evVt };
}

export interface ReplayState { ids: string[]; pos: Record<string, XY>; ball: [number, number, number]; holder: string | null; gt: number; ev: number }

export function sampleReplay(g: GameResult, r: Replay, vt: number): ReplayState {
  const f = Math.max(0, Math.min(r.n - 1.001, vt / TICK));
  const a = Math.floor(f), b = Math.min(r.n - 1, a + 1), k = f - a;
  const ids = r.lineups[r.lu[a]];
  const pos: Record<string, XY> = {};
  ids.forEach((id, s) => {
    pos[id] = [r.pos[a * 20 + s * 2] + (r.pos[b * 20 + s * 2] - r.pos[a * 20 + s * 2]) * k,
      r.pos[a * 20 + s * 2 + 1] + (r.pos[b * 20 + s * 2 + 1] - r.pos[a * 20 + s * 2 + 1]) * k];
  });
  const ball: [number, number, number] = [0, 1, 2].map(j => r.ball[a * 3 + j] + (r.ball[b * 3 + j] - r.ball[a * 3 + j]) * k) as [number, number, number];
  let lo = 0, hi = r.evVt.length - 1;
  while (lo < hi) { const m = (lo + hi + 1) >> 1; if (r.evVt[m] <= vt) lo = m; else hi = m - 1; }
  const e0 = g.events[lo], e1 = g.events[Math.min(lo + 1, g.events.length - 1)];
  const v0 = r.evVt[lo], v1 = r.evVt[Math.min(lo + 1, r.evVt.length - 1)];
  // clock runs at game speed after the dead-ball gap, then waits for the next event
  const gap = Math.max(0, (v1 - v0) - (e1.t - e0.t));
  const gt = e1.t === e0.t ? e0.t : Math.min(e1.t, e0.t + Math.max(0, vt - v0 - gap));
  return { ids, pos, ball, holder: r.hold[a] >= 0 ? ids[r.hold[a]] : null, gt, ev: lo };
}

/** Seconds left in the period at game time gt. */
export function clockAt(g: GameResult, period: number, gt: number) {
  const { periods, periodSec, otSec } = g.config;
  const end = period <= periods ? period * periodSec : periods * periodSec + (period - periods) * otSec;
  return Math.max(0, end - gt);
}

const resets = new WeakMap<GameResult, { t: number; full: number }[]>();
/** Shot clock seconds at game time gt (null when off: dead ball or clock shorter than shot clock). */
export function shotClockAt(g: GameResult, ev: number, gt: number): number | null {
  let r = resets.get(g);
  if (!r) {
    r = [];
    let cur = { t: 0, full: g.config.shotClock };
    for (const e of g.events) {
      if (e.type === 'periodStart' || e.type === 'steal' || e.type === 'turnover' || (e.type === 'shot' && e.made) || (e.type === 'ft' && e.made)) cur = { t: e.t, full: g.config.shotClock };
      else if (e.type === 'rebound') cur = { t: e.t, full: e.off ? orebReset(g.config) : g.config.shotClock };
      r.push(cur);
    }
    resets.set(g, r);
  }
  const e = g.events[ev];
  if (e.type === 'periodEnd' || e.type === 'final') return null;
  const v = Math.max(0, r[ev].full - (gt - r[ev].t));
  return v > clockAt(g, e.period, gt) ? null : v;
}
