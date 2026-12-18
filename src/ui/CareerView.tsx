import { useEffect, useState } from 'react';
import {
  afterDay, startBackgroundSim, careerTotals, chooseCollege, contractLabel, enterDraft, extensionOffer, ntcEligible, requestTrade, signExtension, finishSeason, myTeam, nextProSeason, retire, scoutGrade, returnToSchool, saveCareer, signOffer, signTwoWay, simOtherLeagues, stageLabel, type Career,
} from '../career/career';
import { money } from '../world/finance';
import { WorldView } from './WorldView';
import { ovr } from '../sim/generate';
import { LeagueView } from './LeagueView';
import { PlayerCard } from './PlayerCard';

export function CareerView({ c, onMenu }: { c: Career; onMenu: () => void }) {
  const [, setV] = useState(0);
  const [prog, setProg] = useState<number | null>(null);
  const [ntc, setNtc] = useState(false);
  useEffect(() => { if (c.step === 'season') startBackgroundSim(c); }, [c, c.season, c.step]);
  const act = (f: (c: Career) => void) => { f(c); saveCareer(c); setV(v => v + 1); };
  const endSeason = async () => {
    setProg(0);
    await simOtherLeagues(c, setProg);
    setProg(null);
    act(finishSeason);
  };

  if (c.step === 'retired') {
    const all = careerTotals(c), pro = careerTotals(c, 'pro');
    return (
      <main className="lab">
        <header className="lghead"><h1>Career complete</h1><button className="ghost" onClick={onMenu}>Menu</button></header>
        <div className="champ">{c.player.name} · {pro.seasons} pro seasons · {pro.pts.toFixed(1)} PPG · {all.titles} title{all.titles === 1 ? '' : 's'}</div>
        {c.earnings > 0 && <p className="dim">Career earnings {money(c.earnings)}</p>}
        <PlayerCard c={c} onChange={() => {}} />
        <WorldView w={c.world} level="pro" />
      </main>
    );
  }

  const t = myTeam(c);
  const projection = () => {
    const score = ovr(c.player) + (c.potential - ovr(c.player)) * 0.45 - (c.player.age - 19) * 1.2;
    return score >= 70 ? 'Lottery pick' : score >= 66 ? 'First round' : score >= 62 ? 'Second round' : 'Likely undrafted';
  };
  let panel: React.ReactNode = null;
  if (c.step === 'season') panel = (
    <div className="card col endp"><h3>Season over</h3><p className="dim">The rest of the basketball world finishes its season, then the offseason begins.</p>
      {prog === null ? <button className="primary" onClick={endSeason}>Continue to offseason</button>
        : <div className="prog"><em style={{ width: `${Math.round(prog * 100)}%` }} /><small>Simulating other leagues · {Math.round(prog * 100)}%</small></div>}</div>
  );
  else if (c.step === 'recruit') panel = (
    <div className="card col endp"><h3>College offers</h3><p className="dim">Pick where to play. Your role depends on who is already there.</p>
      {c.offers!.map(o => (
        <button key={o.idx} className="grow pickrow" onClick={() => act(x => chooseCollege(x, o.idx))}>
          <span className="dot" style={{ background: o.color }} /><div className="gteams"><b>{o.name}</b><small>Projected role: {o.role}</small></div>
          <span className="stars">{'★'.repeat(o.stars)}</span>
        </button>
      ))}</div>
  );
  else if (c.step === 'collegeChoice') panel = (
    <div className="card col endp"><h3>Stay or go?</h3><p className="dim">Draft projection: <b>{projection()}</b> · OVR {ovr(c.player)} · Potential {scoutGrade(c)}</p>
      <div className="actions"><button className="primary" onClick={() => act(enterDraft)}>Declare for the draft</button><button onClick={() => act(returnToSchool)}>Return to school</button></div></div>
  );
  else if (c.step === 'draft') panel = (
    <div className="card col endp"><h3>Draft night</h3><p className="dim">College eligibility is done. Projection: <b>{projection()}</b></p>
      <button className="primary" onClick={() => act(enterDraft)}>Enter the draft</button></div>
  );
  else if (c.step === 'ineligible') panel = (
    <div className="card col endp"><h3>Scholarship revoked</h3><p className="dim">GPA {c.dev.gpa.toFixed(2)}. You're academically ineligible, so your college career is over.</p>
      <button className="primary" onClick={() => act(signTwoWay)}>Sign a two-way pro contract</button></div>
  );
  else if (c.step === 'proChoice') panel = (
    <div className="card col endp"><h3>Offseason</h3><p className="dim">Age {c.player.age} · OVR {ovr(c.player)} · {contractLabel(c)}</p>
      {(() => { const e = extensionOffer(c); return e && (
        <div className="card col ext"><b>Extension offer from the {t.name}</b><small className="dim">{e.yrs} more years at {money(ntc ? e.amt * 0.95 : e.amt)}/yr, starting now. Or play out your last year and test free agency.</small>
          {ntcEligible(c) && <label className="chk"><input type="checkbox" checked={ntc} onChange={x => setNtc(x.target.checked)} /> Include a no-trade clause (5% less)</label>}
          <button onClick={() => act(x => signExtension(x, ntc))}>Sign extension</button></div>
      ); })()}
      <div className="actions"><button className="primary" onClick={() => act(nextProSeason)}>Next season</button>
        {c.player.c?.kind !== 'two-way' && <button onClick={() => act(x => requestTrade(x, !x.tradeReq))}>{c.tradeReq ? 'Withdraw trade request' : 'Request a trade'}</button>}
        {c.player.age >= 30 && <button onClick={() => act(retire)}>Retire</button>}</div></div>
  );
  else if (c.step === 'freeAgent') panel = (
    <div className="card col endp"><h3>Free agency</h3><p className="dim">Your contract is up. OVR {ovr(c.player)} · Age {c.player.age} · Cap {money(c.world.cba.cap)}</p>
      {ntcEligible(c) && <label className="chk"><input type="checkbox" checked={ntc} onChange={x => setNtc(x.target.checked)} /> Ask for a no-trade clause (5% less money)</label>}
      {c.faOffers!.map(o => (
        <button key={o.team} className="grow pickrow" onClick={() => act(x => signOffer(x, o.team, ntc && ntcEligible(x)))}>
          <span className="dot" style={{ background: o.color }} /><div className="gteams"><b>{o.name}{o.team === c.player.team ? ' (current)' : ''}</b><small>{o.yrs} yr{o.yrs > 1 ? 's' : ''} · {o.kind === 'mle' ? 'mid-level exception' : o.kind} · Projected role: {o.role}</small></div>
          <b>{money(ntc && ntcEligible(c) ? o.amt * 0.95 : o.amt)}</b>
        </button>
      ))}</div>
  );

  return (
    <LeagueView key={`${c.season}`} lg={c.league} onMenu={onMenu}
      career={{
        teamId: t.id, title: c.player.name, subtitle: `${stageLabel(c)} · ${t.name} · Y${c.world.year}`,
        tabs: [
          { key: 'me', label: 'My player', render: () => <PlayerCard c={c} onChange={() => { saveCareer(c); setV(v => v + 1); }} /> },
          { key: 'world', label: 'World', render: () => <WorldView w={c.world} myTeam={c.player.team ?? undefined} level={c.level} /> },
        ],
        afterDay: played => afterDay(c, played),
        endPanel: () => panel, persist: () => saveCareer(c),
      }} />
  );
}
