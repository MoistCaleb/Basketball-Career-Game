import { RIM_X } from '../sim/engine';
import type { Replay } from '../sim/playback';
import type { GameResult } from '../sim/types';

export interface Fx { vt: number; text: string; color: string; at: string | [number, number]; tilt: number }

const WORDS = {
  rim: ['BUCKET!', 'SLAM!', 'KA-THUNK!'],
  mid: ['SWISH!', 'BUCKET!', 'NET!'],
  three: ['SPLASH!', 'SWISH!', 'BANG!'],
  miss: ['CLANK!', 'BRICK!', 'DOINK!'],
  block: ['SWAT!', 'REJECTED!', 'DENIED!'],
  steal: ['SNATCH!', 'PICKED!', 'YOINK!'],
};
const COLOR = { make: '#ffd23f', miss: '#b8c0cc', block: '#5ce1e6', steal: '#ff6b6b' };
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
    else if (e.type === 'steal') fx.push({ vt: v, text: pick(WORDS.steal), color: COLOR.steal, at: e.p!, tilt });
  });
  return fx.sort((a, b) => a.vt - b.vt);
}
