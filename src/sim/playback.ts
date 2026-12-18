import { RIM_X } from './engine';
import { Rng } from './rng';
import type { GameEvent, GameResult } from './types';

type XY = [number, number];
export interface Frame {
  vt: number;               // visual timeline seconds (1x speed)
  gt: number;               // game seconds elapsed
  ids: string[];            // 10 on-court ids: home slots 0-4, away slots 0-4
  pos: Record<string, XY>;
  ball: XY;
  ev: number;               // index of last event applied
}

const OFF: XY[] = [[24, 25], [21, 7], [21, 43], [12, 36], [5, 16]];
const LANE: XY[] = [[7, 17], [7, 33], [10, 17], [10, 33], [13, 17], [13, 33], [26, 12], [26, 38], [30, 25]];
const MIN_GAP: Partial<Record<GameEvent['type'], number>> = {
  ft: 1.6, foul: 1.2, sub: 0.4, shot: 1.0, rebound: 0.6, turnover: 0.8, steal: 0.3,
  periodEnd: 2, periodStart: 1.5, block: 0.3, pass: 0.8, advance: 1.2,
};

/** Turns the event log into keyframes for a top-down replay. */
export function buildFrames(g: GameResult): Frame[] {
  const rng = new Rng(g.seed ^ 0x9e3779b9);
  const lineup: [string[], string[]] = [g.teams[0].players.slice(0, 5).map(p => p.id), g.teams[1].players.slice(0, 5).map(p => p.id)];
  const frames: Frame[] = [];
  let pos: Record<string, XY> = {};
  let ball: XY = [47, 25];
  let vt = 0, lastT = 0;
  const j = (v: number) => rng.range(-v, v);
  const ids = () => [...lineup[0], ...lineup[1]];

  const formation = (off: 0 | 1, dir: 1 | -1, squeeze = 1, holder?: string, at?: XY) => {
    const bx = RIM_X[dir];
    const def = (1 - off) as 0 | 1;
    lineup[off].forEach((id, i) => {
      const [dx, y] = OFF[i];
      pos[id] = id === holder && at ? at : [bx - dir * (dx * squeeze + j(2)), 25 + (y - 25) * squeeze + j(2.5)];
    });
    lineup[def].forEach((id, i) => {
      const [ox, oy] = pos[lineup[off][i]];
      pos[id] = [ox + (bx - ox) * 0.3 + j(1), oy + (25 - oy) * 0.25 + j(1)];
    });
  };

  const push = (e: GameEvent, i: number, extra = 0) => {
    vt += Math.max((e.t - lastT) || 0, MIN_GAP[e.type] ?? 0.4) + extra;
    lastT = e.t;
    frames.push({ vt, gt: e.t, ids: ids(), pos: { ...pos }, ball: [...ball] as XY, ev: i });
  };

  g.events.forEach((e, i) => {
    const off = e.team;
    const bx = RIM_X[e.dir];
    const atk = (lineup[0].includes(e.p ?? '') ? 0 : lineup[1].includes(e.p ?? '') ? 1 : off) as 0 | 1;
    switch (e.type) {
      case 'periodStart': {
        lineup[0].forEach((id, k) => (pos[id] = [47 - 4 - k * 1.5, 14 + k * 5.5]));
        lineup[1].forEach((id, k) => (pos[id] = [47 + 4 + k * 1.5, 14 + k * 5.5]));
        ball = [47, 25];
        push(e, i);
        break;
      }
      case 'advance': {
        formation(atk, e.dir, 1, e.p, [e.x!, e.y!]);
        ball = [e.x!, e.y!];
        push(e, i);
        break;
      }
      case 'pass': {
        formation(off, e.dir, 1, e.p2, [e.x!, e.y!]);
        ball = [e.x!, e.y!];
        push(e, i);
        break;
      }
      case 'shot': {
        formation(off, e.dir, 0.9, e.p, [e.x!, e.y!]);
        ball = [e.x!, e.y!];
        push(e, i, 0.2);
        ball = [bx, 25];
        frames.push({ ...frames[frames.length - 1], vt: (vt += 0.6), ball: [...ball] as XY, pos: { ...pos } });
        break;
      }
      case 'rebound': {
        const shooting = e.off ? off : ((1 - off) as 0 | 1);
        formation(shooting, e.dir, 0.55);
        pos[e.p!] = [e.x!, e.y!];
        ball = [e.x!, e.y!];
        push(e, i);
        break;
      }
      case 'ft': {
        if (e.p) {
          const prev = g.events[i - 1];
          const first = prev?.type !== 'ft';
          if (first) {
            const all = [...lineup[0], ...lineup[1]].filter(id => id !== e.p);
            all.forEach((id, k) => (pos[id] = [bx - e.dir * LANE[k][0], LANE[k][1]]));
            pos[e.p] = [bx - e.dir * 15, 25];
          }
          ball = [bx - e.dir * 15, 25];
          push(e, i);
          ball = [bx, 25];
          frames.push({ ...frames[frames.length - 1], vt: (vt += 0.5), ball: [...ball] as XY, pos: { ...pos } });
          if (e.made) ball = [bx, 25];
        }
        break;
      }
      case 'steal': {
        if (e.p) ball = [...(pos[e.p] ?? ball)] as XY;
        push(e, i);
        break;
      }
      case 'sub': {
        const side = lineup[0].includes(e.p2!) ? 0 : 1;
        const k = lineup[side].indexOf(e.p2!);
        if (k >= 0) {
          lineup[side][k] = e.p!;
          pos[e.p!] = pos[e.p2!] ?? [47, side ? 49 : 1];
          delete pos[e.p2!];
        }
        push(e, i);
        break;
      }
      default:
        push(e, i);
    }
  });
  return frames;
}

const ease = (t: number) => t * t * (3 - 2 * t);

/** Interpolated state at visual time vt. */
export function sample(frames: Frame[], vt: number) {
  let lo = 0, hi = frames.length - 1;
  while (lo < hi) { const m = (lo + hi + 1) >> 1; if (frames[m].vt <= vt) lo = m; else hi = m - 1; }
  const a = frames[lo], b = frames[Math.min(lo + 1, frames.length - 1)];
  const span = b.vt - a.vt;
  const k = span > 0 ? Math.min(1, Math.max(0, (vt - a.vt) / span)) : 0;
  const e = ease(k);
  const pos: Record<string, XY> = {};
  for (const id of b.ids) {
    const p0 = a.pos[id] ?? b.pos[id], p1 = b.pos[id] ?? p0;
    if (p0 && p1) pos[id] = [p0[0] + (p1[0] - p0[0]) * e, p0[1] + (p1[1] - p0[1]) * e];
  }
  const ball: XY = [a.ball[0] + (b.ball[0] - a.ball[0]) * k, a.ball[1] + (b.ball[1] - a.ball[1]) * k];
  return { ids: b.ids, pos, ball, gt: a.gt + (b.gt - a.gt) * k, ev: a.ev, idx: lo };
}

/** Seconds left in the period at game time gt. */
export function clockAt(g: GameResult, period: number, gt: number) {
  const { periods, periodSec, otSec } = g.config;
  const end = period <= periods ? period * periodSec : periods * periodSec + (period - periods) * otSec;
  return Math.max(0, end - gt);
}
