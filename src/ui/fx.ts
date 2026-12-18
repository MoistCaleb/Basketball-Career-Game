import { RIM_X } from '../sim/engine';
import { TICK, type Replay } from '../sim/playback';
import type { GameResult } from '../sim/types';

export interface Fx { vt: number; text: string; color: string; at: string | [number, number]; tilt: number; scale?: number }

const WORDS = {
  rim: ['BUCKET!', 'SLAM!', 'KA-THUNK!'],
  mid: ['SWISH!', 'BUCKET!', 'NET!'],
  three: ['SPLASH!', 'SWISH!', 'BANG!'],
  miss: ['CLANK!', 'BRICK!', 'DOINK!'],
  block: ['SWAT!', 'REJECTED!', 'DENIED!'],
  steal: ['SNATCH!', 'PICKED!', 'YOINK!'],
  pass: ['ZIP!', 'WHIP!', 'FWIP!', 'SNAP!'],
  dribble: ['BAP', 'THUMP', 'BOUNCE', 'BAP BAP'],
};
const COLOR = { make: '#ffd23f', miss: '#b8c0cc', block: '#5ce1e6', steal: '#ff6b6b', pass: '#9be7a0', dribble: '#ffb37a' };
const AIR = { rim: 0.45, mid: 0.8, three: 1.0 };

/** Comic-style callouts timed to when the action lands. */
export function buildFx(g: GameResult, r: Replay): Fx[] {
  const fx: Fx[] = [];
  g.events.forEach((e, i) => {
    const v = r.evVt[i], pick = (a: string[]) => a[i % a.length], tilt = ((i * 37) % 17 - 8) * Math.PI / 180;
    const rimAt: [number, number] = [RIM_X[e.dir] - e.dir * 3, 25 - 4];
    if (e.type === 'shot' && e.shot) {
      const blocked = g.events[i + 1]?.type === 'block';
      if (!blocked) fx.push({ vt: v + AIR[e.shot], text: e.made ? pick(WORDS[e.shot]) : pick(WORDS.miss), color: e.made ? COLOR.make : COLOR.miss, at: rimAt, tilt });
    } else if (e.type === 'block') fx.push({ vt: v, text: pick(WORDS.block), color: COLOR.block, at: e.p!, tilt });
    else if (e.type === 'pass') fx.push({ vt: v, text: pick(WORDS.pass), color: COLOR.pass, at: e.p2!, tilt, scale: 0.8 });
    else if (e.type === 'steal') fx.push({ vt: v, text: pick(WORDS.steal), color: COLOR.steal, at: e.p!, tilt });
  });
  // Dribbles: while one player keeps the ball, a small beat every ~2.4s.
  let who = '', since = 0, n = 0;
  for (let t = 0; t < r.n; t++) {
    const slot = r.hold[t], id = slot >= 0 ? r.lineups[r.lu[t]][slot] : '';
    const now = t * TICK;
    if (id !== who) { who = id; since = now; continue; }
    if (id && now - since >= 0.9) {
      fx.push({ vt: now, text: WORDS.dribble[n % 4], color: COLOR.dribble, at: id, tilt: ((n * 29) % 13 - 6) * Math.PI / 180, scale: 0.7 });
      since = now + 2.2; n++;
    }
  }
  return fx.sort((a, b) => a.vt - b.vt);
}
