import type { GameEvent, StatLine } from './types';

export const emptyLine = (): StatLine => ({
  min: 0, pts: 0, fgm: 0, fga: 0, tpm: 0, tpa: 0, ftm: 0, fta: 0,
  oreb: 0, dreb: 0, ast: 0, stl: 0, blk: 0, tov: 0, pf: 0,
});

/** Counting stats from the event log (minutes come from the engine). */
export function boxFromEvents(events: GameEvent[], upto = events.length) {
  const box: Record<string, StatLine> = {};
  const s = (id: string) => (box[id] ??= emptyLine());
  for (let i = 0; i < upto; i++) {
    const e = events[i];
    if (!e.p) continue;
    const a = s(e.p);
    switch (e.type) {
      case 'shot':
        a.fga++;
        if (e.shot === 'three') a.tpa++;
        if (e.made) {
          a.fgm++; a.pts += e.pts!;
          if (e.shot === 'three') a.tpm++;
          if (e.p2) s(e.p2).ast++;
        }
        break;
      case 'ft': a.fta++; if (e.made) { a.ftm++; a.pts++; } break;
      case 'rebound': e.off ? a.oreb++ : a.dreb++; break;
      case 'block': a.blk++; break;
      case 'steal': a.stl++; break;
      case 'turnover': a.tov++; break;
      case 'foul': a.pf++; break;
    }
  }
  return box;
}
