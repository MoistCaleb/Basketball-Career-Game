import { useState } from 'react';
import { CONFIGS, simulateGame } from '../sim/engine';
import type { GameResult } from '../sim/types';
import {
  advance, LEVEL_NAME, phaseLabel, record, save, simDay, simGame, standings, team, todayGames,
  type Bracket, type Game, type League,
} from '../league/league';
import { BoxScore } from './BoxScore';
import { Viewer } from './Viewer';

type Tab = string;
const tick = () => new Promise(r => setTimeout(r, 0));

export interface CareerHooks {
  teamId: string; title: string; subtitle: string;
  tabs: { key: string; label: string; render: () => React.ReactNode }[];
  endPanel: () => React.ReactNode; persist: () => void;
  afterDay: (played: Game[]) => void;
}

export function LeagueView({ lg, onMenu, career }: { lg: League; onMenu: () => void; career?: CareerHooks }) {
  const [, setV] = useState(0);
  const refresh = () => { (career ? career.persist() : save(lg)); setV(v => v + 1); };
  const [tab, setTab] = useState<Tab>(career ? 'me' : lg.phase === 'regular' ? 'games' : 'playoffs');
  const [busy, setBusy] = useState<string | null>(null);
  const [watch, setWatch] = useState<GameResult | null>(null);
  const [box, setBox] = useState<GameResult | null>(null);
  const [lastDay, setLastDay] = useState<Game[]>([]);

  const mine = (g: Game) => !!career && (g.home === career.teamId || g.away === career.teamId);
  const today = todayGames(lg).sort((a, b) => Number(mine(b.game)) - Number(mine(a.game)));
  const run = async (label: string, stop: () => boolean) => {
    setBusy(label);
    let played: Game[] = [];
    for (let n = 0; !stop() && lg.phase !== 'done' && n < 400; n++) {
      played = simDay(lg);
      career?.afterDay(played);
      if (n % 3 === 0) { setBusy(`${label} · ${phaseLabel(lg)}`); await tick(); }
    }
    setLastDay(played); setBusy(null); refresh();
  };
  const phaseNow = lg.phase;
  const watchGame = (item: (typeof today)[number]) => {
    const res = simGame(lg, item.game);
    record(lg, item, res);
    if (item.series) setLastDay(d => [item.game, ...d]);
    refresh();
    setWatch(res);
  };
  const openBox = (g: Game) => setBox(simulateGame(team(lg, g.home), team(lg, g.away), g.seed, CONFIGS[lg.level]));

  if (watch) return <Viewer game={watch} onExit={() => setWatch(null)} />;
  if (box) return (
    <main className="lab">
      <button className="ghost back" onClick={() => setBox(null)}>‹ Back</button>
      <div className="final">{box.teams[0].abbr} <b>{box.score[0]}</b> – <b>{box.score[1]}</b> {box.teams[1].abbr}</div>
      <div className="actions"><button className="primary" onClick={() => { setWatch(box); setBox(null); }}>Watch replay</button></div>
      <BoxScore teams={box.teams} box={box.box} showMin />
    </main>
  );

  const pendingToday = lg.phase === 'regular' ? today.filter(x => !x.game.score) : today;
  return (
    <main className="lab league">
      <header className="lghead">
        <div><h1>{career?.title ?? `${LEVEL_NAME[lg.level]} League`}</h1><small>{career ? `${career.subtitle} · ` : `Season ${lg.year} · `}{busy ?? phaseLabel(lg)}</small></div>
        <button className="ghost" onClick={onMenu}>Menu</button>
      </header>
      {lg.phase !== 'done' && (
        <div className="actions">
          <button className="primary" disabled={!!busy} onClick={() => run('Simming', (() => { let d = 0; return () => d++ >= 1; })())}>Sim day</button>
          <button disabled={!!busy} onClick={() => run('Simming', (() => { let d = 0; return () => d++ >= 7; })())}>Sim week</button>
          <button disabled={!!busy} onClick={() => run('Simming', () => lg.phase !== phaseNow)}>
            {lg.phase === 'regular' ? 'Sim to postseason' : 'Sim to end'}
          </button>
          {lg.phase === 'regular' && pendingToday.length === 0 && <button onClick={() => { const played = lg.days[lg.day]; advance(lg); career?.afterDay(played); refresh(); }}>Next day</button>}
        </div>
      )}
      {lg.phase === 'done' && career?.endPanel()}
      {lg.phase === 'done' && lg.champ && <div className="champ"><span className="dot" style={{ background: team(lg, lg.champ).color }} />{team(lg, lg.champ).name} win the title</div>}
      <div className="seg tabs">
        {[...(career?.tabs.slice(0, 1) ?? []).map(x => [x.key, x.label]), ...['games', 'standings', 'playoffs', 'leaders'].map(t => [t, t[0].toUpperCase() + t.slice(1)]), ...(career?.tabs.slice(1) ?? []).map(x => [x.key, x.label])].map(([k, l]) => <button key={k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{l}</button>)}
      </div>

      {tab === 'games' && (
        <section className="list">
          {today.length > 0 && <h2>Today</h2>}
          {today.map(item => (
            <GameRow key={item.game.id} lg={lg} g={item.game} mine={mine(item.game)} note={item.series ? seriesNote(lg, item.series) : undefined}
              action={item.game.score ? <button onClick={() => openBox(item.game)}>Box</button> : <button className="primary sm" onClick={() => watchGame(item)}>Watch</button>} />
          ))}
          {lastDay.length > 0 && <h2>Last results</h2>}
          {lastDay.filter(g => g.score).map(g => <GameRow key={g.id} lg={lg} g={g} action={<button onClick={() => openBox(g)}>Box</button>} />)}
          {!today.length && !lastDay.length && <p className="dim">No games today.</p>}
        </section>
      )}
      {career?.tabs.find(x => x.key === tab)?.render()}
      {tab === 'standings' && <Standings lg={lg} mine={career?.teamId} />}
      {tab === 'playoffs' && (lg.brackets.length ? lg.brackets.slice().reverse().map(b => <BracketView key={b.id} lg={lg} b={b} onBox={openBox} />) : <p className="dim">Postseason starts after the regular season.</p>)}
      {tab === 'leaders' && <Leaders lg={lg} />}
    </main>
  );
}

function seriesNote(lg: League, s: { a: string | null; b: string | null; wa: number; wb: number; need: number }) {
  if (s.need === 1) return undefined;
  const A = team(lg, s.a!).abbr, B = team(lg, s.b!).abbr;
  return s.wa === s.wb ? `Series tied ${s.wa}-${s.wb}` : s.wa > s.wb ? `${A} leads ${s.wa}-${s.wb}` : `${B} leads ${s.wb}-${s.wa}`;
}

function GameRow({ lg, g, action, note, mine }: { lg: League; g: Game; action: React.ReactNode; note?: string; mine?: boolean }) {
  const h = team(lg, g.home), a = team(lg, g.away), rec = (id: string) => `${lg.rec[id].w}-${lg.rec[id].l}`;
  const won = (k: number) => g.score && g.score[k] > g.score[1 - k];
  return (
    <div className={mine ? 'grow mine' : 'grow'}>
      <div className="gteams">
        <div className={won(1) ? 'w' : ''}><span className="dot" style={{ background: a.color }} />{a.name} <small>{rec(a.id)}</small><b>{g.score?.[1] ?? ''}</b></div>
        <div className={won(0) ? 'w' : ''}><span className="dot" style={{ background: h.color }} />{h.name} <small>{rec(h.id)}</small><b>{g.score?.[0] ?? ''}</b></div>
        {(note || g.ot) && <small className="dim">{[g.ot && 'OT', note].filter(Boolean).join(' · ')}</small>}
      </div>
      {action}
    </div>
  );
}

function Standings({ lg, mine }: { lg: League; mine?: string }) {
  const cut = lg.level === 'pro' ? 8 : 4;
  return (
    <section className="stand">
      {lg.confs.map(c => {
        const rows = standings(lg, c.teams), lead = lg.rec[rows[0]];
        return (
          <table key={c.name}>
            <thead><tr><th className="name">{c.name}</th><th>W</th><th>L</th><th>PCT</th><th>GB</th><th>CONF</th><th>DIFF</th><th>STRK</th></tr></thead>
            <tbody>{rows.map((id, i) => {
              const r = lg.rec[id], t = team(lg, id), gp = r.w + r.l;
              const gb = ((lead.w - r.w) + (r.l - lead.l)) / 2;
              return (
                <tr key={id} className={[lg.level !== 'college' && i === cut - 1 ? 'cut' : '', id === mine ? 'mine' : ''].join(' ')}>
                  <td className="name"><span className="rank">{i + 1}</span><span className="dot" style={{ background: t.color }} />{t.name}</td>
                  <td>{r.w}</td><td>{r.l}</td><td>{gp ? (r.w / gp).toFixed(3).replace(/^0/, '') : '.000'}</td><td>{gb ? gb.toFixed(1) : '–'}</td>
                  <td>{r.cw}-{r.cl}</td><td className={r.pf - r.pa >= 0 ? 'pos' : 'neg'}>{r.pf - r.pa > 0 ? '+' : ''}{gp ? ((r.pf - r.pa) / gp).toFixed(1) : '0'}</td>
                  <td>{r.strk ? `${r.strk > 0 ? 'W' : 'L'}${Math.abs(r.strk)}` : '–'}</td>
                </tr>
              );
            })}</tbody>
          </table>
        );
      })}
    </section>
  );
}

function BracketView({ lg, b, onBox }: { lg: League; b: Bracket; onBox: (g: Game) => void }) {
  return (
    <section className="bracket">
      <h2>{b.name}{b.champ && <small> · Champion: {team(lg, b.champ).name}</small>}</h2>
      <div className="rounds">
        {b.roundNames.map((name, r) => (
          <div key={name} className="round">
            <h3>{name}</h3>
            {(b.rounds[r] ?? []).map(s => {
              const done = s.wa >= s.need || s.wb >= s.need;
              const row = (id: string | null, seed: number | undefined, w: number, win: boolean) => id && (
                <div className={done && win ? 'w' : done ? 'l' : ''}><span className="seed">{seed}</span><span className="dot" style={{ background: team(lg, id).color }} />{team(lg, id).abbr}<b>{s.need > 1 ? w : s.games[0]?.score ? (s.games[0].home === id ? s.games[0].score![0] : s.games[0].score![1]) : ''}</b></div>
              );
              return (
                <button key={s.id} className="series" disabled={!s.games.length} onClick={() => s.games.length && onBox(s.games[s.games.length - 1])}>
                  {row(s.a, s.sa, s.wa, s.wa >= s.need)}
                  {row(s.b, s.sb, s.wb, s.wb >= s.need)}
                </button>
              );
            })}
          </div>
        ))}
      </div>
    </section>
  );
}

function Leaders({ lg }: { lg: League }) {
  const players = new Map(lg.teams.flatMap(t => t.players.map(p => [p.id, { p, t }] as const)));
  const maxGp = Math.max(1, ...Object.values(lg.rec).map(r => r.w + r.l));
  const elig = Object.entries(lg.stats).filter(([, s]) => s.gp >= maxGp * 0.5);
  const cats: [string, (s: (typeof elig)[number][1]) => number, number][] = [
    ['Points', s => s.pts / s.gp, 1], ['Rebounds', s => s.reb / s.gp, 1], ['Assists', s => s.ast / s.gp, 1],
    ['Steals', s => s.stl / s.gp, 1], ['Blocks', s => s.blk / s.gp, 1], ['3PT made', s => s.tpm / s.gp, 1],
  ];
  if (!elig.length) return <p className="dim">Leaders appear once games are played.</p>;
  return (
    <section className="leaders">
      {cats.map(([name, f, d]) => (
        <div key={name} className="card col">
          <h3>{name} <small>per game</small></h3>
          <ol>{elig.sort((a, b) => f(b[1]) - f(a[1])).slice(0, 5).map(([id, s]) => {
            const x = players.get(id)!;
            return <li key={id}><span className="dot" style={{ background: x.t.color }} />{x.p.name} <small>{x.t.abbr} · {x.p.pos}</small><b>{f(s).toFixed(d)}</b></li>;
          })}</ol>
        </div>
      ))}
    </section>
  );
}
