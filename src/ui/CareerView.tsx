import { useEffect, useState } from 'react';
import { phaseLabel, standings, confOf, type Game } from '../league/league';
import {
  afterDay, acceptJob, jobNextSeason, startBackgroundSim, goToCombine, doWorkout, careerTotals, chooseCollege, contractLabel, enterDraft, extensionOffer, ntcEligible, requestTrade, signExtension, finishSeason, myTeam, nextProSeason, retire, scoutGrade, returnToSchool, saveCareer, signOffer, signTwoWay, simOtherLeagues, stageLabel, type Career,
} from '../career/career';
import { money } from '../world/finance';
import { WorldView } from './WorldView';
import { ovr } from '../sim/generate';
import { Champ, GameItem, GameRow, SeasonTab, SimBar, useSeason, type SeasonSub } from './LeagueView';
import { LifeView } from './LifeView';
import { JobOffseason, JobPanel } from './JobView';
import { quitJob, ROLE } from '../career/job';
import { PlayerCard, type PlayerSub } from './PlayerCard';
import { leagueNav, type LeagueNav } from './WorldView';
import { bigBoard, classRankings, mockDraft } from '../world/prospects';

type Section = 'home' | 'player' | 'season' | 'life' | 'league';
const ICON: Record<Section, string> = {
  home: 'M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z',
  player: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zm-8 9a8 8 0 0 1 16 0',
  season: 'M4 5h16v15H4zM4 9h16M9 3v4M15 3v4',
  life: 'M12 2v20M17 6H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6',
  league: 'M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z',
};
const LABEL: Record<Section, string> = { home: 'Home', player: 'Player', season: 'Season', life: 'Life', league: 'League' };

export function CareerView({ c, onMenu }: { c: Career; onMenu: () => void }) {
  const [, setV] = useState(0);
  const [prog, setProg] = useState<number | null>(null);
  const [ntc, setNtc] = useState(false);
  const [sec, setSec] = useState<Section>('home');
  const [psub, setPsub] = useState<PlayerSub>('overview');
  const [ssub, setSsub] = useState<SeasonSub>('scores');
  const [lnav, setLnav] = useState<LeagueNav>(() => leagueNav(c.level));
  const openPlayer = (id: string) => { setLnav({ ...leagueNav(c.world.players[id]?.lv ?? c.level), pid: id }); setSec('league'); };
  useEffect(() => { if (c.step === 'season') startBackgroundSim(c); }, [c, c.season, c.step]);
  const act = (f: (c: Career) => void) => { f(c); saveCareer(c); setV(v => v + 1); setSec('home'); };
  const S = useSeason(c.league, { mine: c.job?.team ?? c.player.team ?? undefined, persist: () => saveCareer(c), afterDay: played => afterDay(c, played) });
  const endSeason = async () => {
    setProg(0);
    await simOtherLeagues(c, setProg);
    setProg(null);
    act(finishSeason);
  };

  const t = myTeam(c);
  const projection = () => {
    const score = ovr(c.player) + (c.potential - ovr(c.player)) * 0.45 - (c.player.age - 19) * 1.2;
    return score >= 70 ? 'Lottery pick' : score >= 66 ? 'First round' : score >= 62 ? 'Second round' : 'Likely undrafted';
  };
  let panel: React.ReactNode = null;
  if (c.step === 'season' || c.step === 'job') panel = (
    <div className="card col endp"><h3>Season over</h3><p className="dim">The rest of the basketball world finishes its season, then the offseason begins.</p>
      {prog === null ? <button className="primary" onClick={endSeason}>Continue to offseason</button>
        : <div className="prog"><em style={{ width: `${Math.round(prog * 100)}%` }} /><small>Simulating other leagues · {Math.round(prog * 100)}%</small></div>}</div>
  );
  else if (c.step === 'jobOff') panel = (
    <div className="card col endp"><h3>Offseason</h3>
      <JobOffseason c={c} onChange={() => { saveCareer(c); setV(v => v + 1); }} />
      <div className="actions"><button className="primary" onClick={() => act(jobNextSeason)}>Start next season</button><button onClick={() => act(quitJob)}>Step down</button></div></div>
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
      <div className="actions"><button className="primary" onClick={() => act(goToCombine)}>Declare for the draft</button><button onClick={() => act(returnToSchool)}>Return to school</button></div></div>
  );
  else if (c.step === 'draft') panel = (
    <div className="card col endp"><h3>Draft night</h3><p className="dim">College eligibility is done. Projection: <b>{projection()}</b></p>
      <button className="primary" onClick={() => act(goToCombine)}>Head to the combine</button></div>
  );
  else if (c.step === 'combine') {
    const k = c.combine!;
    const mock = mockDraft(c.world, undefined, true);
    const at = mock.findIndex(x => x.p.id === 'me');
    const lo = Math.max(0, (at < 0 ? 45 : at) - 5);
    const teams = [...new Set(mock.slice(lo, lo + 12).map(x => x.own))].slice(0, 8);
    const done = c.workouts ?? [];
    const ft = (h: number) => `${Math.floor(h / 12)}'${Math.round((h % 12) * 4) / 4}"`;
    panel = (
      <div className="card col endp"><h3>Draft combine</h3>
        <p className="dim">Projected: <b>{at < 0 ? 'Undrafted' : `Pick ${at + 1}`}</b> · Stock {k.delta >= 1 ? 'rising' : k.delta <= -1 ? 'slipping' : 'steady'} ({k.delta > 0 ? "+" : ""}{Math.round(k.delta)})</p>
        <div className="highs">{[['Height (barefoot)', ft(k.barefoot)], ['Wingspan', ft(k.wingspan)], ['Standing reach', ft(k.reach)], ['Max vertical', `${k.vertical}"`], ['Lane agility', `${k.lane}s`], ['3/4 court sprint', `${k.sprint}s`], ['Shooting drill', `${k.shooting}/25`]].map(([a, b]) => <div key={a}><small>{a}</small><b>{b}</b></div>)}</div>
        <b>Private workouts <small className="dim">({done.length}/3) · teams picking near your range</small></b>
        <div className="list">{teams.map(id => {
          const t = c.world.teams.pro.find(x => x.id === id)!, r = done.find(x => x.team === id);
          return (
            <button key={id} className="grow pickrow" disabled={!!r || done.length >= 3} onClick={() => act(x => { doWorkout(x, id); x.step = 'combine'; })}>
              <span className="dot" style={{ background: t.color }} /><div className="gteams"><b>{t.name}</b><small>Picks {mock.filter(x => x.own === id).map(x => x.pick).join(', ')}</small></div>
              <b className={r ? (r.boost > 0 ? 'pos' : 'neg') : 'dim'}>{r ? r.grade : 'Work out'}</b>
            </button>
          );
        })}</div>
        <button className="primary" onClick={() => act(enterDraft)}>Go to draft night</button></div>
    );
  }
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

  const retired = c.step === 'retired';
  const lg = c.league, me = c.player.team ?? t.id;
  const sections: Section[] = retired ? ['home', 'player', 'life', 'league'] : ['home', 'player', 'season', 'life', 'league'];
  const decision = lg.phase === 'done' && !retired;

  if (S.overlay) return S.overlay;
  let body: React.ReactNode;
  if (sec === 'player') body = <PlayerCard c={c} view={psub} setView={setPsub} onPlayer={openPlayer} onChange={() => { saveCareer(c); setV(v => v + 1); }} />;
  else if (sec === 'season' && !retired) body = <SeasonTab s={S} sub={ssub} setSub={setSsub} onPlayer={openPlayer} />;
  else if (sec === 'life') body = <LifeView c={c} onChange={() => { saveCareer(c); setV(v => v + 1); }} />;
  else if (sec === 'league') body = <WorldView w={c.world} myTeam={c.job?.team ?? c.player.team ?? undefined} level={c.level} live={c.league} nav={lnav} setNav={setLnav} />;
  else body = retired ? <RetiredHome c={c} act={act} /> : <Home c={c} S={S} teamId={me} panel={decision ? panel : null} go={setSec} bump={() => { saveCareer(c); setV(v => v + 1); }} />;

  return (
    <main className="shell career">
      <Side c={c} go={setSec} />
      <header className="top">
        <div><h1>{c.player.name}</h1><small>{retired ? 'Career complete' : `${stageLabel(c)} · ${t.name} · Y${c.world.year} · ${S.busy ?? phaseLabel(lg)}`}</small></div>
        <button className="ghost" onClick={onMenu}>Menu</button>
      </header>
      {!retired && <SimBar s={S} />}
      <div className="content">{body}</div>
      <nav className="bnav">
        {sections.map(k => (
          <button key={k} className={sec === k ? 'on' : ''} onClick={() => { if (sec === k && k === 'league') setLnav(leagueNav(c.level)); setSec(k); }}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d={ICON[k]} /></svg>
            <span>{LABEL[k]}</span>{k === 'home' && decision && sec !== 'home' && <i className="badge" />}
          </button>
        ))}
        <button className="railmenu" onClick={onMenu} aria-label="Menu"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h.01M12 12h.01M19 12h.01" /></svg><span>Menu</span></button>
      </nav>
    </main>
  );
}

/** Home: what needs your attention, your team, your line, the news. */
function Home({ c, S, teamId, panel, go, bump }: { c: Career; S: ReturnType<typeof useSeason>; teamId: string; panel: React.ReactNode; go: (s: Section) => void; bump: () => void }) {
  const lg = c.league, t = lg.teams.find(x => x.id === teamId)!, r = lg.rec[teamId];
  const conf = confOf(lg, teamId), rank = standings(lg, conf.teams).indexOf(teamId) + 1;
  const mineToday = S.today.filter(x => S.mine(x.game));
  const recent: Game | undefined = S.lastDay.find(g => S.mine(g) && g.score)
    ?? [...lg.days.slice(0, lg.day + 1)].reverse().flat().find(g => (g.home === teamId || g.away === teamId) && g.score);
  return (
    <section className="section">
      {panel}
      {lg.phase === 'done' && lg.champ && <Champ lg={lg} />}
      <div className="card col">
        <div className="teamline"><span className="dot" style={{ background: t.color }} /><b>{t.name}</b><span className="dim">{r.w}-{r.l} · {rank}{['th', 'st', 'nd', 'rd'][rank % 10 < 4 && Math.floor(rank / 10) !== 1 ? rank % 10 : 0]} in {conf.name}</span></div>
        {mineToday.length ? mineToday.map(item => <GameItem key={item.game.id} s={S} item={item} />)
          : lg.phase !== 'done' && <small className="dim">No game today.</small>}
        {recent && !mineToday.some(x => x.game === recent) && <div className="wideoff col"><small className="dim">Last game</small><GameRow lg={lg} g={recent} mine action={<button onClick={() => S.openBox(recent)}>Box</button>} /></div>}
      </div>
      {c.job ? <JobPanel c={c} onChange={bump} /> : <div className="wideoff"><MeCard c={c} go={go} /></div>}
      <div className="wideoff"><Outlook c={c} /></div>
      {c.summer?.filter(r => r.s === c.season).map(r => (
        <div key={r.kind} className="card col"><small className="dim">{r.kind === 'sl' ? 'Summer league' : 'International tournament'}</small>
          <div className="teamline"><b>{r.line.pts.toFixed(1)} pts · {r.line.reb.toFixed(1)} reb · {r.line.ast.toFixed(1)} ast</b>{r.kind === 'sl' ? <small className="dim">{r.line.w}-{r.line.l}</small> : r.medal !== undefined && <span>{['🥇 Gold', '🥈 Silver', '🥉 Bronze'][r.medal]}</span>}</div>
          <small className="dim">{r.sub}</small></div>
      ))}
      <RecentGames S={S} teamId={teamId} />
      <div className="wideoff section"><h2>News</h2><ul className="news">{c.news.slice(0, 12).map((n, i) => <li key={i}>{n}</li>)}</ul></div>
    </section>
  );
}

function MeCard({ c, go }: { c: Career; go: (s: Section) => void }) {
  const st = c.league.stats['me'];
  const line = st?.gp ? `${(st.pts / st.gp).toFixed(1)} pts · ${(st.reb / st.gp).toFixed(1)} reb · ${(st.ast / st.gp).toFixed(1)} ast · ${(st.min / st.gp).toFixed(0)} min` : 'No games yet';
  return (
    <button className="card pick" onClick={() => go('player')}>
      <div className="teamline"><span className="ovrchip">{ovr(c.player)}</span><b>{c.player.name}</b><span className="dim">Morale {Math.round(c.morale ?? 60)} · Trust {Math.round(c.trust ?? 50)}</span></div>
      <small>{line}{c.dev.injury ? ` · Injured (${c.dev.injury.name})` : ''}</small>
    </button>
  );
}

/** Wide screens: the team's last five results, each one tappable for the box score. */
function RecentGames({ S, teamId }: { S: ReturnType<typeof useSeason>; teamId: string }) {
  const lg = S.lg;
  const games = lg.days.slice(0, lg.day + 1).flat().filter(g => (g.home === teamId || g.away === teamId) && g.score).slice(-5).reverse();
  if (!games.length) return null;
  return (
    <div className="card col wideonly"><small className="dim">Recent games</small>
      {games.map(g => <GameRow key={g.id} lg={lg} g={g} mine action={<button onClick={() => S.openBox(g)}>Box</button>} />)}
    </div>
  );
}

/** Wide screens: a persistent side panel with who you are, where your team stands and the news. */
function Side({ c, go }: { c: Career; go: (s: Section) => void }) {
  const lg = c.league, retired = c.step === 'retired';
  const teamId = lg.teams[c.teamIdx]?.id;
  const conf = teamId && !retired ? confOf(lg, teamId) : null;
  return (
    <aside className="side">
      <div><h1>{c.player.name}</h1><small className="dim">{retired && !c.job ? 'Career complete' : `${stageLabel(c)} · Y${c.world.year}`}</small></div>
      {!c.job && !retired && <MeCard c={c} go={go} />}
      {!retired && <Outlook c={c} />}
      {conf && (
        <div className="card col">
          <small className="dim">{conf.name} standings</small>
          <table className="hist mini"><tbody>{standings(lg, conf.teams).map((id, i) => { const tt = lg.teams.find(x => x.id === id)!, rr = lg.rec[id]; return (
            <tr key={id} className={id === teamId ? 'mine' : ''}><td>{i + 1}</td><td className="name"><span className="dot" style={{ background: tt.color }} />{tt.name}</td><td>{rr.w}-{rr.l}</td></tr>
          ); })}</tbody></table>
        </div>
      )}
      <h2>News</h2>
      <ul className="news">{c.news.slice(0, 14).map((n, i) => <li key={i}>{n}</li>)}</ul>
    </aside>
  );
}

/** Where scouts have you: recruiting rank in high school, draft range in college. */
function Outlook({ c }: { c: Career }) {
  const w = c.world;
  if (c.level === 'hs') {
    const grad = w.year + (4 - c.yearAtLevel);
    const r = classRankings(w, grad).find(x => x.p.id === 'me');
    return r ? <div className="card col"><small className="dim">Recruiting · Class of Y{grad}</small><div className="teamline"><b>#{r.rank} nationally</b><span className="stars">{'★'.repeat(r.stars)}</span></div></div> : null;
  }
  if (c.level === 'college') {
    const b = bigBoard(w, true).find(x => x.p.id === 'me');
    return <div className="card col"><small className="dim">Draft outlook</small><b>{b ? `#${b.rank} on the big board` : 'Not on draft boards yet'}</b><small className="dim">{b ? (b.rank <= 14 ? 'Lottery range' : b.rank <= 30 ? 'First round' : 'Second round') : 'Keep producing to get noticed'}</small></div>;
  }
  return null;
}

function RetiredHome({ c, act }: { c: Career; act: (f: (c: Career) => void) => void }) {
  const all = careerTotals(c), pro = careerTotals(c, 'pro');
  return (
    <section className="section">
      <div className="champ">{pro.seasons} pro seasons · {pro.pts.toFixed(1)} PPG · {all.titles} title{all.titles === 1 ? '' : 's'}{c.player.hof ? ' · Hall of Fame' : ''}</div>
      {c.earnings > 0 && <p className="dim">Career earnings {money(c.earnings)}</p>}
      {!!c.jobOffers?.length && <div className="card col endp"><h3>Job offers</h3><p className="dim">Run a team from the bench or the front office. Expectations follow the roster.</p>
        {c.jobOffers.map((o, i) => (
          <button key={o.team + o.role} className="grow pickrow" onClick={() => act(x => acceptJob(x, i))}>
            <span className="dot" style={{ background: o.color }} /><div className="gteams"><b>{ROLE[o.role]} · {o.name}</b><small>{o.yrs} yrs · {money(o.salary)}/yr · expected ~{o.exp} wins</small></div>
          </button>
        ))}</div>}
      {c.pastJobs?.map((j, i) => { const t = c.world.teams.pro.find(x => x.id === j.team); const w = j.recs.reduce((a, r) => a + r[1], 0), l = j.recs.reduce((a, r) => a + r[2], 0); return (
        <div key={i} className="card col"><small className="dim">{ROLE[j.role]} · {t?.name}</small><b>{j.recs.length} season{j.recs.length === 1 ? '' : 's'} · {w}-{l}</b><small className="dim">{j.recs.map(r => `Y${r[0]} ${r[1]}-${r[2]}`).join(' · ')}</small></div>
      ); })}
      <h2>News</h2>
      <ul className="news">{c.news.slice(0, 12).map((n, i) => <li key={i}>{n}</li>)}</ul>
    </section>
  );
}
