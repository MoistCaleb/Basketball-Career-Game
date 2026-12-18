import { simDay } from '../league/league';
import { ovr } from '../sim/generate';
import { afterDay, chooseCollege, enterDraft, finishSeason, newCareer, nextProSeason, retire, returnToSchool, type Career } from './career';

test('a career runs from freshman year through the draft and pros', () => {
  const c: Career = newCareer({ first: 'Test', last: 'Kid', num: 23, pos: 'SG', height: 77, arch: 'twoway', alloc: { shoot: 4, ath: 3, def: 3 } }, 3, 77);
  const log: string[] = [];
  for (let guard = 0; guard < 40 && c.step !== 'retired'; guard++) {
    while (c.league.phase !== 'done') afterDay(c, simDay(c.league));
    finishSeason(c);
    const h = c.history.at(-1)!;
    log.push(`${h.level} age ${h.age} ovr ${h.ovr} ${h.gp}gp ${h.min.toFixed(0)}min ${h.pts.toFixed(1)}ppg ${h.rec} ${h.result}`);
    if (c.step === 'recruit') { log.push('offers ' + c.offers!.map(o => `${o.name} ${o.stars}* ${o.role}`).join(', ')); chooseCollege(c, c.offers![0].idx); }
    else if (c.step === 'collegeChoice') { if (c.yearAtLevel >= 2) enterDraft(c); else returnToSchool(c); }
    else if (c.step === 'draft') enterDraft(c);
    else if (c.step === 'proChoice') { if (c.yearAtLevel >= 2) retire(c); else nextProSeason(c); }
  }
  console.log(c.news.filter(n => /Injured|Growth|recovered/.test(n)).reverse().join('\n'));
  console.log(log.join('\n'), '\n', c.news.slice(0, 3).join(' | '), 'potential', c.potential, 'final ovr', ovr(c.player));
  expect(c.step).toBe('retired');
}, 120000);
