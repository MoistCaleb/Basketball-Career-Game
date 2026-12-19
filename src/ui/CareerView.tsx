import { DraftNight } from './DraftNight';
import { CountUp, ContestCard, ContestScreen, DrillCard, Feed, FeedCard, Haggle, MvpCard, Toasts } from './Stim';
import { SIGS } from '../career/fun';
import type { Series } from '../league/league';
import { Banner, GoalsCard, HotTag, PowerCard, RecapCard, SeriesCard } from './FunViews';
import { Timeline, shareCard } from './Timeline';
import { useEffect, useState } from 'react';
import { gamesPerTeam, phaseLabel, standings, confOf, type Game } from '../league/league';
import {
  afterDay, lifeOf, resolveEvent, acceptJob, acceptTv, upcoming, type DayKind, jobNextSeason, startBackgroundSim, goToCombine, doWorkout, careerTotals, chooseCollege, contractLabel, enterDraft, extensionOffer, ntcEligible, storyOf, requestTrade, signExtension, finishSeason, myTeam, nextProSeason, retire, scoutGrade, returnToSchool, saveCareer, signOffer, signTwoWay, simOtherLeagues, stageLabel, type Career,
} from '../career/career';
import { money } from '../world/finance';
import { WorldView } from './WorldView';
import { ovr } from '../sim/generate';
import { Champ, GameItem, GameRow, SeasonTab, SimBar, useSeason, type SeasonSub } from './LeagueView';
import { LifeView } from './LifeView';
import { JobAlerts, JobOffseason, JobPanel } from './JobView';
import { applyTeam, officeOf } from '../career/office';
import { quitJob, ROLE } from '../career/job';
import { PlayerCard, type PlayerSub } from './PlayerCard';
import { leagueNav, type LeagueNav, type LeagueSub } from './WorldView';
import { AGENTS, fameLabel } from '../career/life';
import { eventDef, nextMilestone, STAT_WORD } from '../career/story';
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
  const [draftOpen, setDraftOpen] = useState(false);
  const [contest, setContest] = useState<'three' | 'dunk' | null>(null);
  const [ssub, setSsub] = useState<SeasonSub>('scores');
  const [lnav, setLnav] = useState<LeagueNav>(() => leagueNav(c.level));
  const openPlayer = (id: string) => { setLnav({ ...leagueNav(c.world.players[id]?.lv ?? c.level), pid: id }); setSec('league'); };
  useEffect(() => { if (c.step === 'season') startBackgroundSim(c); }, [c, c.season, c.step]);
  useEffect(() => { if (c.job) applyTeam(c); }, [c, c.step]);
  const act = (f: (c: Career) => void) => { f(c); saveCareer(c); setV(v => v + 1); setSec('home'); };
  const S = useSeason(c.league, { mine: c.job?.team ?? c.player.team ?? undefined, persist: () => saveCareer(c), afterDay: played => afterDay(c, played), halt: () => !!c.story?.pending || !!(c.job && c.step === 'job' && officeOf(c).ev), coach: c.job?.role === 'coach', player: c.job ? undefined : 'me', alert: () => { const a = c.alert; c.alert = undefined; return a; }, flair: item => flairFor(c, item) });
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
        <button className="primary" onClick={() => { act(enterDraft); setDraftOpen(true); }}>Go to draft night</button></div>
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
          <Haggle c={c} which="ext" bump={() => { saveCareer(c); setV(v => v + 1); }} />
          <button onClick={() => act(x => signExtension(x, ntc))}>Sign extension</button></div>
      ); })()}
      <div className="actions"><button className="primary" onClick={() => act(nextProSeason)}>Next season</button>
        {c.player.c?.kind !== 'two-way' && <button onClick={() => act(x => requestTrade(x, !x.tradeReq))}>{c.tradeReq ? 'Withdraw trade request' : 'Request a trade'}</button>}
        {c.player.age >= 30 && <button onClick={() => act(retire)}>Retire</button>}</div></div>
  );
  else if (c.step === 'freeAgent') panel = (
    <div className="card col endp"><h3>Free agency</h3><p className="dim">Your contract is up. OVR {ovr(c.player)} · Age {c.player.age} · Cap {money(c.world.cba.cap)}</p>
      {ntcEligible(c) && <label className="chk"><input type="checkbox" checked={ntc} onChange={x => setNtc(x.target.checked)} /> Ask for a no-trade clause (5% less money)</label>}
      {c.faOffers!.map(o => (<div key={o.team} className="col">
        <button className="grow pickrow" onClick={() => act(x => signOffer(x, o.team, ntc && ntcEligible(x)))}>
          <span className="dot" style={{ background: o.color }} /><div className="gteams"><b>{o.name}{o.team === c.player.team ? ' (current)' : ''}</b><small>{o.yrs} yr{o.yrs > 1 ? 's' : ''} · {o.kind === 'mle' ? 'mid-level exception' : o.kind} · Projected role: {o.role}</small></div>
          <b>{money(ntc && ntcEligible(c) ? o.amt * 0.95 : o.amt)}</b>
        </button>
        <Haggle c={c} which={o.team} bump={() => { saveCareer(c); setV(v => v + 1); }} />
      </div>))}</div>
  );

  const retired = c.step === 'retired';
  const lg = c.league, me = c.job?.team ?? c.player.team ?? t.id;
  const sections: Section[] = retired ? ['home', 'player', 'life', 'league'] : ['home', 'player', 'season', 'life', 'league'];
  const decision = (lg.phase === 'done' && !retired) || !!c.story?.pending;

  if (draftOpen && c.draftNight) return <DraftNight c={c} onClose={() => { saveCareer(c); setDraftOpen(false); }} />;
  if (contest) return <ContestScreen c={c} kind={contest} onClose={() => { saveCareer(c); setContest(null); setV(v => v + 1); }} />;
  if (S.overlay) return S.overlay;
  let body: React.ReactNode;
  if (sec === 'player') body = <PlayerCard c={c} view={psub} setView={setPsub} onPlayer={openPlayer} onChange={() => { saveCareer(c); setV(v => v + 1); }} />;
  else if (sec === 'season' && !retired) body = <SeasonTab s={S} sub={ssub} setSub={setSsub} onPlayer={openPlayer} />;
  else if (sec === 'life') body = <><LifeView c={c} onChange={() => { saveCareer(c); setV(v => v + 1); }} />{!c.job && <section className="section"><h2>Feed</h2><Feed c={c} /></section>}</>;
  else if (sec === 'league') body = <WorldView w={c.world} myTeam={c.job?.team ?? c.player.team ?? undefined} level={c.level} live={c.league} nav={lnav} setNav={setLnav} />;
  else body = retired ? <RetiredHome c={c} act={act} /> : <Home c={c} S={S} teamId={me} panel={lg.phase === 'done' && !retired ? panel : null} go={setSec} bump={() => { saveCareer(c); setV(v => v + 1); }} watchDraft={() => setDraftOpen(true)} openContest={setContest} />;

  return (
    <main className="shell career">
      <Side c={c} sec={sec} go={setSec} psub={psub} setPsub={setPsub} ssub={ssub} setSsub={setSsub} lnav={lnav} setLnav={setLnav} />
      <header className="top">
        <div><h1>{c.player.name}</h1><small>{retired ? 'Career complete' : `${stageLabel(c)} · ${t.name} · Y${c.world.year} · ${S.busy ?? phaseLabel(lg)}`}</small></div>
        <button className="ghost" onClick={onMenu}>Menu</button>
      </header>
      {!retired && <SimBar s={S} />}
      <div className="content">{body}</div>
      <Toasts c={c} bump={() => { saveCareer(c); setV(v => v + 1); }} />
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

/** Hype intro and signature-move flair for your own games. */
function flairFor(c: Career, item: { game: Game; series?: Series }) {
  const me = c.job ? undefined : 'me', mine = c.job?.team ?? c.player.team;
  const sig = SIGS.find(x => x.shot && c.fun?.sigs?.includes(x.id));
  const opp = item.game.home === mine ? item.game.away : item.game.home;
  const st = storyOf(c), rv = st.rival ? c.world.players[st.rival] : undefined;
  let hype: string | undefined;
  const s = item.series;
  if (s) {
    const n = s.wa + s.wb + 1, mineA = s.a === mine, w = mineA ? s.wa : s.wb, l = mineA ? s.wb : s.wa;
    hype = s.need > 1 && w === s.need - 1 && l === s.need - 1 ? `GAME ${n}` : l === s.need - 1 ? `Game ${n} · Elimination` : w === s.need - 1 ? `Game ${n} · Close it out` : `Playoffs · Game ${n}`;
  } else if (st.rivalTeam === opp) hype = 'Revenge game';
  else if (rv && rv.team === opp) hype = `Rivalry night: ${rv.name}`;
  return { hype, me, sig: sig && { shot: sig.shot!, name: sig.name } };
}

/** Home: what needs your attention, your team, your line, the news. */
function Home({ c, S, teamId, panel, go, bump, watchDraft, openContest }: { c: Career; S: ReturnType<typeof useSeason>; teamId: string; panel: React.ReactNode; go: (s: Section) => void; bump: () => void; watchDraft: () => void; openContest: (k: 'three' | 'dunk') => void }) {
  const lg = c.league, t = lg.teams.find(x => x.id === teamId)!, r = lg.rec[teamId];
  const conf = confOf(lg, teamId), rank = standings(lg, conf.teams).indexOf(teamId) + 1;
  const mineToday = S.today.filter(x => S.mine(x.game));
  const recent: Game | undefined = S.lastDay.find(g => S.mine(g) && g.score)
    ?? [...lg.days.slice(0, lg.day + 1)].reverse().flat().find(g => (g.home === teamId || g.away === teamId) && g.score);
  return (
    <section className="section home">
      {!c.job && <RecapCard c={c} bump={bump} />}
      {panel}
      <EventCard c={c} bump={bump} />
      <JobAlerts c={c} onChange={bump} />
      {!c.job && <Banner c={c} bump={bump} />}
      {c.draftNight && !c.draftNight.seen && (
        <div className="card"><div className="gteams"><b>Draft night is in the books</b><small className="dim">{c.draftNight.picks[0]?.name} went first overall.</small></div><button className="primary" onClick={watchDraft}>Watch it</button></div>
      )}
      {lg.phase === 'done' && lg.champ && <Champ lg={lg} />}
      <div className="card col">
        <div className="teamline"><span className="dot" style={{ background: t.color }} /><b>{t.name}</b><span className="dim">{r.w}-{r.l} · {rank}{['th', 'st', 'nd', 'rd'][rank % 10 < 4 && Math.floor(rank / 10) !== 1 ? rank % 10 : 0]} in {conf.name}</span></div>
        {mineToday.length ? mineToday.map(item => <GameItem key={item.game.id} s={S} item={item} />)
          : lg.phase !== 'done' && <small className="dim">No game today.</small>}
        {recent && !mineToday.some(x => x.game === recent) && <div className="wideoff col"><small className="dim">Last game</small><GameRow lg={lg} g={recent} mine action={<button onClick={() => S.openBox(recent)}>Box</button>} /></div>}
      </div>
      {S.why && <div className="card"><small>⏸ {S.why}</small></div>}
      <div className="half"><ContestCard c={c} open={openContest} /></div>
      <div className="half"><DrillCard c={c} bump={bump} /></div>
      <div className="half"><SeriesCard c={c} teamId={teamId} /></div>
      <Schedule c={c} teamId={teamId} />
      <div className="half"><PowerCard c={c} teamId={teamId} /></div>
      <div className="half"><MvpCard c={c} /></div>
      <div className="half">{!c.job && <GoalsCard c={c} bump={bump} />}</div>
      {c.job ? <JobPanel c={c} onChange={bump} /> : <div className="wideoff"><MeCard c={c} go={go} /></div>}
      <div className="wideoff"><Outlook c={c} /></div>
      {!c.job && <Storylines c={c} />}
      <div className="half"><FeedCard c={c} go={() => go('life')} /></div>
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

const KIND: Record<DayKind, string> = { game: '', b2b: 'Back-to-back', train: 'Train', travel: 'Travel', rest: 'Rest' };
/** The next week on the calendar: games, practice days, travel days. */
function Schedule({ c, teamId }: { c: Career; teamId: string }) {
  const lg = c.league, days = upcoming(lg, teamId, 7);
  if (!days.length) return null;
  const gp = lg.rec[teamId].w + lg.rec[teamId].l, fat = Math.round(c.fat ?? 0);
  return (
    <div className="card col">
      <div className="teamline"><small className="dim">Schedule · game {Math.min(gp + 1, gamesPerTeam(lg))} of {gamesPerTeam(lg)}</small>{!c.job && <small className="dim" style={{ marginLeft: 'auto' }}>Fatigue <b style={{ color: fat >= 70 ? '#ff5d5d' : fat >= 45 ? '#ffc23d' : 'var(--text)' }}>{fat}</b></small>}</div>
      <div className="cal">{days.map(x => {
        const opp = x.g && lg.teams.find(t => t.id === (x.g!.home === teamId ? x.g!.away : x.g!.home));
        return (
          <div key={x.d} className={`cday ${x.kind}`}>
            <small>{x.d === lg.day ? 'Today' : `Day ${x.d + 1}`}</small>
            {opp ? <b>{x.g!.home === teamId ? 'vs' : '@'} {opp.abbr}</b> : <b>{KIND[x.kind]}</b>}
            {x.kind === 'b2b' && <i>B2B</i>}
          </div>
        );
      })}</div>
    </div>
  );
}

function MeCard({ c, go }: { c: Career; go: (s: Section) => void }) {
  const st = c.league.stats['me'];
  const line = st?.gp ? <><CountUp to={st.pts / st.gp} dec={1} /> pts · <CountUp to={st.reb / st.gp} dec={1} /> reb · <CountUp to={st.ast / st.gp} dec={1} /> ast · {(st.min / st.gp).toFixed(0)} min</> : 'No games yet';
  return (
    <button className={`card pick ${(c.fun?.hot ?? 0) >= 2 ? 'onfire' : ''}`} onClick={() => go('player')}>
      <div className="teamline"><span className="ovrchip"><CountUp to={ovr(c.player)} ms={500} /></span><b>{c.player.name}</b><span className="dim">Morale {Math.round(c.morale ?? 60)} · Trust {Math.round(c.trust ?? 50)}</span></div>
      <small><HotTag c={c} />{c.fun?.sp ? <span className="hot up">{c.fun.sp} SP</span> : null}{line}{c.dev.injury ? ` · Injured (${c.dev.injury.name})` : ''}</small>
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

type SideProps = { c: Career; sec: Section; go: (s: Section) => void; psub: PlayerSub; setPsub: (v: PlayerSub) => void; ssub: SeasonSub; setSsub: (v: SeasonSub) => void; lnav: LeagueNav; setLnav: (n: LeagueNav) => void };
/** A vertical list of a tab's sections, like a sidebar. */
function SideNav<T extends string>({ items, on, set }: { items: [T, string, string?][]; on: T; set: (k: T) => void }) {
  return <nav className="sidenav">{items.map(([k, n, d]) => <button key={k} className={on === k ? 'on' : ''} onClick={() => set(k)}><b>{n}</b>{d && <small>{d}</small>}</button>)}</nav>;
}
function MiniStandings({ c }: { c: Career }) {
  const lg = c.league, teamId = lg.teams[c.teamIdx]?.id;
  if (!teamId || c.step === 'retired') return null;
  const conf = confOf(lg, teamId);
  return (
    <div className="card col">
      <small className="dim">{conf.name} standings</small>
      <table className="hist mini"><tbody>{standings(lg, conf.teams).map((id, i) => { const tt = lg.teams.find(x => x.id === id)!, rr = lg.rec[id]; return (
        <tr key={id} className={id === teamId ? 'mine' : ''}><td>{i + 1}</td><td className="name"><span className="dot" style={{ background: tt.color }} />{tt.name}</td><td>{rr.w}-{rr.l}</td></tr>
      ); })}</tbody></table>
    </div>
  );
}
const News = ({ items, n = 14 }: { items: string[]; n?: number }) => <><h2>News</h2><ul className="news">{items.slice(0, n).map((x, i) => <li key={i}>{x}</li>)}</ul></>;

/** Wide screens: a side panel that follows the tab — its sections as a list, plus the info that goes with it. */
function Side({ c, sec, go, psub, setPsub, ssub, setSsub, lnav, setLnav }: SideProps) {
  const retired = c.step === 'retired', w = c.world, l = lifeOf(c);
  const head = <div><h1>{c.player.name}</h1><small className="dim">{retired && !c.job ? 'Career complete' : `${stageLabel(c)} · Y${w.year}`}</small></div>;
  let body: React.ReactNode;
  if (sec === 'player') body = <>
    <SideNav<PlayerSub> on={psub} set={setPsub} items={[['overview', 'Overview', 'Season line, morale, contract'], ['training', 'Training', 'Focus, intensity, school'], ['ratings', 'Ratings', 'Every skill'], ['log', 'Games', 'Game log and career highs'], ['career', 'Career', 'Seasons, advanced, comparisons'], ['trophies', 'Trophies', 'Honors and achievements']]} />
    {!retired && !c.job && <MeCard c={c} go={go} />}
    <Outlook c={c} />
  </>;
  else if (sec === 'season') body = <>
    <SideNav<SeasonSub> on={ssub} set={setSsub} items={[['scores', 'Scores', 'Today and recent results'], ['standings', 'Standings'], ['playoffs', 'Playoffs', 'Brackets and series'], ['leaders', 'Leaders', 'Stat leaders']]} />
    <MiniStandings c={c} />
  </>;
  else if (sec === 'league') body = <>
    <SideNav<LeagueSub> on={lnav.sub} set={k => setLnav({ ...lnav, sub: k, teamId: null, pid: null, from: undefined })} items={[['teams', 'Teams', 'Rosters, coaches, picks'], ['fa', 'Free agents'], ['prospects', 'Prospects', 'Recruits, big board, mock draft'], ['history', 'History', 'Awards, records, Hall of Fame'], ['office', 'Office', 'CBA, cap, transactions']]} />
    <div className="card col"><small className="dim">Salary cap · Y{w.year}</small><b>{money(w.cba.cap)}</b><small className="dim">Tax line {money(w.cba.cap * w.cba.taxRatio)}</small></div>
    <h2>Transactions</h2><ul className="news">{w.log.slice(0, 10).map(([y, x], i) => <li key={i}><b>Y{y}</b> {x}</li>)}</ul>
  </>;
  else if (sec === 'life') body = <>
    <div className="card col"><small className="dim">Bank</small><b className="big">{money(l.cash)}</b>{l.broke && <small className="neg">Money trouble</small>}</div>
    <div className="card col"><div className="teamline"><b>Fame · {fameLabel(l.fame)}</b></div><div className="meter"><i style={{ width: `${l.fame}%` }} /></div></div>
    <div className="card col"><small className="dim">Agent</small><b>{AGENTS[l.agent].name}</b><small className="dim">{l.deals.length} active endorsement{l.deals.length === 1 ? '' : 's'} · {l.owned.length} things owned</small></div>
    {!!l.media.length && <><h2>Headlines</h2><ul className="news">{l.media.slice(0, 10).map((h, i) => <li key={i} className={h.tone < 0 ? 'neg' : ''}>{h.text}</li>)}</ul></>}
  </>;
  else body = <>
    {!c.job && !retired && <MeCard c={c} go={go} />}
    {!retired && <Outlook c={c} />}
    <MiniStandings c={c} />
    <News items={c.news} />
  </>;
  return <aside className="side">{head}{body}</aside>;
}

/** A locker-room moment or injury decision waiting on you. Simming pauses until you answer. */
function EventCard({ c, bump }: { c: Career; bump: () => void }) {
  const p = c.story?.pending;
  const def = p && eventDef(p, c.dev.injury);
  if (!p || !def) return null;
  return (
    <div className="card col endp"><small className="dim">{p.id === 'inj' ? 'Medical decision' : p.id === 'press' ? 'Press conference' : 'Locker room'}</small><b>{def.text(p.a ?? 'A teammate', p.b ?? 'another teammate')}</b>
      {def.opts.map((o, i) => <button key={i} className="grow pickrow" onClick={() => { resolveEvent(c, i); bump(); }}><div className="gteams"><b>{o.label}</b><small>{o.note}</small></div></button>)}
    </div>
  );
}

/** Rival, milestone watch and contract year. */
function Storylines({ c }: { c: Career }) {
  const st = c.story;
  if (!st || c.step === 'retired') return null;
  const rv = st.rival ? c.world.players[st.rival] : undefined;
  const ms = c.level === 'pro' ? nextMilestone(st, c.player, c.league) : undefined;
  const rt = st.rivalTeam ? c.league.teams.find(t => t.id === st.rivalTeam) : undefined;
  const cy = c.level === 'pro' && c.player.c?.yrs === 1 && c.player.c.kind !== 'two-way';
  if (!rv && !ms && !rt && !cy) return null;
  return (
    <div className="card col"><small className="dim">Storylines</small>
      {rv && <div className="teamline"><b>Rival: {rv.name}</b><small className="dim">{rv.pos} · {ovr(rv)} OVR · head-to-head {st.h2h[0]}-{st.h2h[1]}</small></div>}
      {rt && <div className="teamline"><b>Revenge watch: {rt.name}</b><small className="dim">ended your last season</small></div>}
      {ms && <div className="teamline"><b>{ms.left.toLocaleString()} {STAT_WORD[ms.s]} from {ms.n.toLocaleString()}</b><small className="dim">career milestone</small></div>}
      {cy && <div className="teamline"><b>Contract year</b><small className="dim">a big season means a big payday</small></div>}
    </div>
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
      <button className="sm" onClick={() => shareCard(c)}>Share career card</button>
      {c.tvOffer && <div className="card col endp"><h3>Broadcasting</h3><p className="dim">{c.tvOffer.net} offers a studio analyst seat: 3 years, {money(c.tvOffer.pay)} a year, paid up front.</p>
        <div style={{ display: "flex", gap: 8 }}><button className="primary grow" onClick={() => act(x => acceptTv(x, true))}>Take the job</button><button className="grow" onClick={() => act(x => acceptTv(x, false))}>Pass</button></div></div>}
      {c.story?.tvNet && <p className="dim">Studio analyst at {c.story.tvNet}.</p>}
      {!!c.jobOffers?.length && <div className="card col endp"><h3>Job offers</h3><p className="dim">Run a team from the bench or the front office. Expectations follow the roster.</p>
        {c.jobOffers.map((o, i) => (
          <button key={o.team + o.role} className="grow pickrow" onClick={() => act(x => acceptJob(x, i))}>
            <span className="dot" style={{ background: o.color }} /><div className="gteams"><b>{ROLE[o.role]} · {o.name}</b><small>{o.yrs} yrs · {money(o.salary)}/yr · expected ~{o.exp} wins</small></div>
          </button>
        ))}</div>}
      {c.pastJobs?.map((j, i) => { const t = c.world.teams.pro.find(x => x.id === j.team); const w = j.recs.reduce((a, r) => a + r[1], 0), l = j.recs.reduce((a, r) => a + r[2], 0); return (
        <div key={i} className="card col"><small className="dim">{ROLE[j.role]} · {t?.name}</small><b>{j.recs.length} season{j.recs.length === 1 ? '' : 's'} · {w}-{l}</b><small className="dim">{j.recs.map(r => `Y${r[0]} ${r[1]}-${r[2]}`).join(' · ')}</small></div>
      ); })}
      <Timeline c={c} />
      <h2>News</h2>
      <ul className="news">{c.news.slice(0, 12).map((n, i) => <li key={i}>{n}</li>)}</ul>
    </section>
  );
}
