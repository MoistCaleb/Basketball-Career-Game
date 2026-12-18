import { buy, signDeal } from './life';
import { simDay } from '../league/league';
import { ovr } from '../sim/generate';
import { afterDay, chooseCollege, contractLabel, extensionOffer, requestTrade, signExtension, enterDraft, finishSeason, newCareer, nextProSeason, retire, returnToSchool, signOffer, signTwoWay, simOtherLeagues, resolveEvent, goToCombine, doWorkout, type Career } from './career';
import { money } from '../world/finance';

test('a career runs from freshman year through the draft and pros', async () => {
  const c: Career = newCareer({ first: 'Test', last: 'Kid', num: 23, pos: 'SG', height: 77, arch: 'twoway', alloc: { shoot: 4, ath: 3, def: 3 } }, 3, 77);
  const log: string[] = [];
  for (let guard = 0; guard < 40 && c.step !== 'retired'; guard++) {
    while (c.league.phase !== 'done') { afterDay(c, simDay(c.league)); if (c.story?.pending) resolveEvent(c, c.season % 2); }
    if (c.history.length < 2 || c.level === 'pro') await simOtherLeagues(c);
    finishSeason(c);
    const h = c.history.at(-1)!;
    log.push(`${h.level} age ${h.age} ovr ${h.ovr} ${h.gp}gp ${h.min.toFixed(0)}min ${h.pts.toFixed(1)}ppg ${h.rec} ${h.result}`);
    if (c.step === 'recruit') { log.push('offers ' + c.offers!.map(o => `${o.name} ${o.stars}* ${o.role}`).join(', ')); chooseCollege(c, c.offers![0].idx); }
    else if (c.step === 'collegeChoice') { if (c.yearAtLevel >= 2) goToCombine(c); else returnToSchool(c); }
    else if (c.step === 'draft') goToCombine(c);
    if (c.step === 'combine') { doWorkout(c, c.world.teams.pro[0].id); expect(c.workouts!.length).toBe(1); enterDraft(c); }
    if (c.step === 'ineligible') signTwoWay(c);
    else if (c.step === 'proChoice') {
      if (extensionOffer(c)) { signExtension(c); log.push('  extension ' + contractLabel(c)); }
      if (c.yearAtLevel === 2) requestTrade(c);
      if (c.yearAtLevel >= 6) retire(c); else nextProSeason(c);
    }
    if (c.step === 'freeAgent') { log.push('FA ' + c.faOffers!.map(o => `${o.name} ${money(o.amt)}x${o.yrs} ${o.kind} ${o.role}`).join(', ')); signOffer(c, c.faOffers![0].team); }
    if (c.level === 'pro') { const l = c.life!; for (const d of [...(l.offers ?? [])]) signDeal(l, d.brand); for (const id of ['trainer', 'loft', 'coupe', 'house']) buy(l, id); log.push(`  cash ${money(l.cash)} fame ${l.fame.toFixed(1)} deals ${l.deals.length} owned ${l.owned.join(',')} media ${l.media.length}`); }
    if (c.level === 'pro') log.push('  ' + contractLabel(c) + ' earned ' + money(c.earnings) + ' team ' + c.player.team + ` morale ${Math.round(c.morale ?? 0)} trust ${Math.round(c.trust ?? 0)}`);
  }
  console.log(c.news.filter(n => /trade|Trade|Honors|All-Star|Hall|extension|traded/.test(n)).reverse().join('\n'));
  console.log(log.join('\n'), '\n', c.news.slice(0, 3).join(' | '), 'potential', c.potential, 'final ovr', ovr(c.player));
  expect(c.step).toBe('retired');
  expect(c.world.players.me.h.length).toBe(c.history.length);
  expect(c.summer?.some(r => r.kind === 'sl')).toBe(true);
  expect(c.story!.moments.length).toBeGreaterThan(3);
  expect(c.story!.seenEvents.length).toBeGreaterThan(3);
  console.log(c.story!.moments.map(m => `Y${m.y} ${m.text}`).join('\n'), c.story!.family, c.story!.ms);
  expect(c.world.intl?.length).toBeGreaterThan(3);
  console.log(c.summer?.map(r => r.note).join('\n'));
  console.log('FUN', JSON.stringify({ b: c.fun?.badges, sp: c.fun?.sp, recap: c.fun?.recap }), c.news.filter(n => /goals|badges|groove|cold|points|Game-winner/.test(n)).slice(0, 8));
  expect(c.fun?.recap).toBeTruthy();
}, 120000);
