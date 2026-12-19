import { useState } from 'react';
import { CONFIGS, simulateGame } from '../sim/engine';
import type { GameResult, Tactic } from '../sim/types';
import { clockAt } from '../sim/playback';
import {
  advance, LEVEL_NAME, phaseLabel, record, save, simDay, simGame, standings, team, todayGames,
  type Bracket, type Game, type League, type Series,
} from '../league/league';
import { BoxScore } from './BoxScore';
import { Viewer, type Flair } from './Viewer';

const tick = () => new Promise(r => setTimeout(r, 0));
export type SeasonSub = 'scores' | 'standings' | 'playoffs' | 'leaders';

/** Simulation state shared by the quick league and the career shell. */
export function useSeason(lg: League, opts: { mine?: string; persist: () => void; afterDay?: (played: Game[]) => void; halt?: () => boolean; coach?: boolean; player?: string; alert?: () => string | undefined; flair?: (item: { game: Game; series?: Series }) => Flair }) {
  const [, setV] = useState(0);
  const [busy, setBusy] = useState<string | null>(null);
  const [watch, setWatch] = useState<GameResult | null>(null);
  const [flair, setFlair] = useState<Flair | undefined>();
  const [box, setBox] = useState<GameResult | null>(null);
  const [last, setLast] = useState<{ lg: League; games: Game[] }>({ lg, games: [] });
  const lastDay = last.lg === lg ? last.games : [];
  const setLastDay = (f: Game[] | ((g: Game[]) => Game[])) => setLast({ lg, games: typeof f === 'function' ? f(lastDay) : f });
  const refresh = () => { opts.persist(); setV(v => v + 1); };
  const mine = (g: Game) => !!opts.mine && (g.home === opts.mine || g.away === opts.mine);
  const today = todayGames(lg).sort((a, b) => Number(mine(b.game)) - Number(mine(a.game)));
  const run = async (stop: () => boolean) => {
    setBusy('Simming');
    let played: Game[] = [];
    for (let n = 0; !opts.halt?.() && !stop() && lg.phase !== 'done' && n < 400; n++) {
      played = simDay(lg);
      opts.afterDay?.(played);
      if (n % 3 === 0) { setBusy(phaseLabel(lg)); await tick(); }
    }
    setLastDay(played); setBusy(null); refresh();
  };
  const myGameToday = () => !!opts.mine && todayGames(lg).some(x => !x.game.score && mine(x.game));
  const [why, setWhy] = useState<string | null>(null);
  /** Will today's game for my team come down to the wire? (Simmed ahead, nothing recorded.) */
  const closeGame = () => {
    const it = todayGames(lg).find(x => !x.game.score && mine(x.game));
    if (!it || !opts.player) return false;
    const r = simGame(lg, it.game), P = r.config.periods;
    return r.events.some(e => e.period >= P && clockAt(r, e.period, e.t) <= 120 && Math.abs(e.score[0] - e.score[1]) <= 3) && !!r.box[opts.player]?.min;
  };
  const sim = (kind: 'day' | 'week' | 'phase' | 'mine' | 'event') => {
    const phase = lg.phase;
    let d = 0;
    setWhy(null);
    if (kind === 'event') return run(() => {
      if (d++ === 0) return false;
      const a = opts.alert?.();
      const w = a ?? (lg.phase !== phase ? 'A new phase begins.' : closeGame() ? 'Your next game goes down to the wire. Watch it to take the big shots.' : undefined);
      if (w) setWhy(w);
      return !!w || d > 60;
    });
    // "my game": play through to the next day my team plays, and stop there so I can watch it
    return run(kind === 'day' ? () => d++ >= 1 : kind === 'week' ? () => d++ >= 7 : kind === 'mine' ? () => d++ > 0 && myGameToday() : () => lg.phase !== phase);
  };
  const nextDay = () => { const played = lg.days[lg.day]; advance(lg); opts.afterDay?.(played); refresh(); };
  // a head coach's games are coached live and only recorded when you leave the game
  const [live, setLive] = useState<{ item: (typeof today)[number]; side: 0 | 1 } | null>(null);
  const finish = (item: (typeof today)[number], res: GameResult) => {
    record(lg, item, res);
    setLastDay(d => [item.game, ...d.filter(g => g !== item.game)]);
    refresh();
  };
  const watchGame = (item: (typeof today)[number]) => {
    const res = simGame(lg, item.game);
    setFlair(mine(item.game) ? opts.flair?.(item) : undefined);
    if ((opts.coach || opts.player) && mine(item.game)) { setLive({ item, side: item.game.home === opts.mine ? 0 : 1 }); setWatch(res); return; }
    finish(item, res);
    setWatch(res);
  };
  const openBox = (g: Game) => setBox(simGame(lg, g));
  const coach = live && { side: live.side, plan: live.item.game.tac?.[live.side] ?? lg.teams.find(t => t.id === (live.side === 0 ? live.item.game.home : live.item.game.away))?.tactics ?? [], change: (plan: Tactic[]) => {
    const g = live.item.game; g.tac = live.side === 0 ? [plan, g.tac?.[1]] : [g.tac?.[0], plan];
    return simGame(lg, g);
  } };
  const overlay = watch ? <Viewer game={watch} flair={flair} coach={opts.coach ? coach ?? undefined : undefined} clutch={opts.player && coach ? { ...coach, id: opts.player } : undefined} onExit={res => { if (live) { finish(live.item, res); setLive(null); } setWatch(null); }} />
    : box ? (
      <main className="lab">
        <button className="ghost back" onClick={() => setBox(null)}>‹ Back</button>
        <div className="final">{box.teams[0].abbr} <b>{box.score[0]}</b> – <b>{box.score[1]}</b> {box.teams[1].abbr}</div>
        <div className="actions"><button className="primary" onClick={() => { setWatch(box); setBox(null); }}>Watch replay</button></div>
        <BoxScore teams={box.teams} box={box.box} showMin />
      </main>
    ) : null;
  const pending = lg.phase === 'regular' ? today.filter(x => !x.game.score) : today;
  return { lg, why, event: !!opts.alert, mineId: opts.mine, myGameToday, busy, today, pending, lastDay, mine, sim, nextDay, watchGame, openBox, overlay, refresh };
}
export type SeasonState = ReturnType<typeof useSeason>;

/** Compact sim controls. */
export function SimBar({ s }: { s: SeasonState }) {
  const lg = s.lg;
  if (lg.phase === 'done') return null;
  return (
    <div className="simbar">
      <button className="primary" disabled={!!s.busy} onClick={() => s.sim('day')}>Sim day</button>
      {s.event && <button disabled={!!s.busy} onClick={() => s.sim('event')}>Next event</button>}
      {s.mineId && <button disabled={!!s.busy || s.myGameToday()} onClick={() => s.sim('mine')}>My game</button>}
      <button disabled={!!s.busy} onClick={() => s.sim('week')}>Week</button>
      <button disabled={!!s.busy} onClick={() => s.sim('phase')}>{lg.phase === 'regular' ? 'To playoffs' : 'To end'}</button>
      {lg.phase === 'regular' && s.pending.length === 0 && !s.busy && <button onClick={s.nextDay}>Next day</button>}
    </div>
  );
}

/** One game: who, score, and an action (watch or box score). */
export function GameItem({ s, item }: { s: SeasonState; item: SeasonState['today'][number] }) {
  return (
    <GameRow lg={s.lg} g={item.game} mine={s.mine(item.game)} note={item.series ? seriesNote(s.lg, item.series) : undefined}
      action={item.game.score ? <button onClick={() => s.openBox(item.game)}>Box</button> : <button className="primary sm" onClick={() => s.watchGame(item)}>Watch</button>} />
  );
}

/** Scores, standings, bracket and leaders under one tab. */
export function SeasonTab({ s, sub, setSub, onPlayer }: { s: SeasonState; sub: SeasonSub; setSub: (x: SeasonSub) => void; onPlayer?: (id: string) => void }) {
  const lg = s.lg;
  return (
    <section className="section">
      <div className="seg subnav">{(['scores', 'standings', 'playoffs', 'leaders'] as SeasonSub[]).map(k => <button key={k} className={sub === k ? 'on' : ''} onClick={() => setSub(k)}>{k[0].toUpperCase() + k.slice(1)}</button>)}</div>
      {sub === 'scores' && (
        <div className="list">
          {s.today.length > 0 && <h2>Today</h2>}
          {s.today.map(item => <GameItem key={item.game.id} s={s} item={item} />)}
          {s.lastDay.length > 0 && <h2>Last results</h2>}
          {s.lastDay.filter(g => g.score).map(g => <GameRow key={g.id} lg={lg} g={g} action={<button onClick={() => s.openBox(g)}>Box</button>} />)}
          {!s.today.length && !s.lastDay.length && <p className="dim">No games today.</p>}
        </div>
      )}
      {sub === 'standings' && <Standings lg={lg} mine={s.mineId} />}
      {sub === 'playoffs' && (lg.brackets.length ? lg.brackets.slice().reverse().map(b => <BracketView key={b.id} lg={lg} b={b} onBox={s.openBox} />) : <p className="dim">Postseason starts after the regular season.</p>)}
      {sub === 'leaders' && <Leaders lg={lg} onPlayer={onPlayer} />}
    </section>
  );
}

/** Quick league (no career): header, sim bar, season tab. */
export function LeagueView({ lg, onMenu }: { lg: League; onMenu: () => void }) {
  const s = useSeason(lg, { persist: () => save(lg) });
  const [sub, setSub] = useState<SeasonSub>(lg.phase === 'regular' ? 'scores' : 'playoffs');
  if (s.overlay) return s.overlay;
  return (
    <main className="shell solo">
      <header className="top">
        <div><h1>{LEVEL_NAME[lg.level]} League</h1><small>Season {lg.year} · {s.busy ?? phaseLabel(lg)}</small></div>
        <button className="ghost" onClick={onMenu}>Menu</button>
      </header>
      <SimBar s={s} />
      {lg.phase === 'done' && lg.champ && <Champ lg={lg} />}
      <SeasonTab s={s} sub={sub} setSub={setSub} />
    </main>
  );
}

export const Champ = ({ lg }: { lg: League }) => <div className="champ"><span className="dot" style={{ background: team(lg, lg.champ!).color }} />{team(lg, lg.champ!).name} win the title</div>;

export function seriesNote(lg: League, s: { a: string | null; b: string | null; wa: number; wb: number; need: number }) {
  if (s.need === 1) return undefined;
  const A = team(lg, s.a!).abbr, B = team(lg, s.b!).abbr;
  return s.wa === s.wb ? `Series tied ${s.wa}-${s.wb}` : s.wa > s.wb ? `${A} leads ${s.wa}-${s.wb}` : `${B} leads ${s.wb}-${s.wa}`;
}

export function GameRow({ lg, g, action, note, mine }: { lg: League; g: Game; action: React.ReactNode; note?: string; mine?: boolean }) {
  const h = team(lg, g.home), a = team(lg, g.away), rec = (id: string) => `${lg.rec[id].w}-${lg.rec[id].l}`;
  const won = (k: number) => g.score && g.score[k] > g.score[1 - k];
  return (
    <div className={mine ? 'grow mine' : 'grow'}>
      <div className="gteams">
        <div className={won(1) ? 'w' : ''}><span className="dot" style={{ background: a.color }} /><span className="tn">{a.name}</span><small>{rec(a.id)}</small><b>{g.score?.[1] ?? ''}</b></div>
        <div className={won(0) ? 'w' : ''}><span className="dot" style={{ background: h.color }} /><span className="tn">{h.name}</span><small>{rec(h.id)}</small><b>{g.score?.[0] ?? ''}</b></div>
        {(note || g.ot) && <small className="dim">{[g.ot && 'OT', note].filter(Boolean).join(' · ')}</small>}
      </div>
      {action}
    </div>
  );
}

export function Standings({ lg, mine }: { lg: League; mine?: string }) {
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

function Leaders({ lg, onPlayer }: { lg: League; onPlayer?: (id: string) => void }) {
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
            return <li key={id}><span className="dot" style={{ background: x.t.color }} />{onPlayer ? <button className="linkbtn" onClick={() => onPlayer(id)}>{x.p.name}</button> : x.p.name} <small>{x.t.abbr} · {x.p.pos}</small><b>{f(s).toFixed(d)}</b></li>;
          })}</ol>
        </div>
      ))}
    </section>
  );
}
