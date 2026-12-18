import { useState } from 'react';
import {
  afterDay, careerTotals, chooseCollege, enterDraft, finishSeason, myTeam, nextProSeason, retire, scoutGrade, returnToSchool, saveCareer, signTwoWay, stageLabel, type Career,
} from '../career/career';
import { ovr } from '../sim/generate';
import { LeagueView } from './LeagueView';
import { PlayerCard } from './PlayerCard';

export function CareerView({ c, onMenu }: { c: Career; onMenu: () => void }) {
  const [, setV] = useState(0);
  const act = (f: (c: Career) => void) => { f(c); saveCareer(c); setV(v => v + 1); };

  if (c.step === 'retired') {
    const all = careerTotals(c), pro = careerTotals(c, 'pro');
    return (
      <main className="lab">
        <header className="lghead"><h1>Career complete</h1><button className="ghost" onClick={onMenu}>Menu</button></header>
        <div className="champ">{c.player.name} · {pro.seasons} pro seasons · {pro.pts.toFixed(1)} PPG · {all.titles} title{all.titles === 1 ? '' : 's'}</div>
        <PlayerCard c={c} onChange={() => {}} />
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
    <div className="card col endp"><h3>Season over</h3><p className="dim">Head into the offseason to develop and see what's next.</p>
      <button className="primary" onClick={() => act(finishSeason)}>Continue to offseason</button></div>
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
    <div className="card col endp"><h3>Offseason</h3><p className="dim">Age {c.player.age} · OVR {ovr(c.player)}</p>
      <div className="actions"><button className="primary" onClick={() => act(nextProSeason)}>Next season</button>{c.player.age >= 30 && <button onClick={() => act(retire)}>Retire</button>}</div></div>
  );

  return (
    <LeagueView key={`${c.season}`} lg={c.league} onMenu={onMenu}
      career={{
        teamId: t.id, title: c.player.name, subtitle: `${stageLabel(c)} · ${t.name}`,
        tab: { label: 'My player', render: () => <PlayerCard c={c} onChange={() => { saveCareer(c); setV(v => v + 1); }} /> },
        afterDay: played => afterDay(c, played),
        endPanel: () => panel, persist: () => saveCareer(c),
      }} />
  );
}
