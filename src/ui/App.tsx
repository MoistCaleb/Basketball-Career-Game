import { useMemo, useState } from 'react';
import { CONFIGS, simulateGame } from '../sim/engine';
import { genTeam, ovr } from '../sim/generate';
import { Rng } from '../sim/rng';
import type { GameResult, Level, Team } from '../sim/types';
import { BoxScore } from './BoxScore';
import { Viewer } from './Viewer';

const LEVELS: [Level, string][] = [['hs', 'High school'], ['college', 'College'], ['pro', 'Pro']];
const avg = (t: Team) => Math.round(t.players.slice(0, 8).reduce((a, p) => a + ovr(p), 0) / 8);

export default function App() {
  const [level, setLevel] = useState<Level>('pro');
  const [seed, setSeed] = useState(() => Math.floor(Math.random() * 1e9));
  const [game, setGame] = useState<GameResult | null>(null);
  const [watch, setWatch] = useState(false);
  const teams = useMemo(() => {
    const r = new Rng(seed);
    const i = r.int(0, 11), j = (i + r.int(1, 11)) % 12;
    return [genTeam(r, level, r.int(-4, 4), i), genTeam(r, level, r.int(-4, 4), j)] as [Team, Team];
  }, [seed, level]);
  const play = (w: boolean) => { setGame(simulateGame(teams[0], teams[1], seed, CONFIGS[level])); setWatch(w); };

  if (game && watch) return <Viewer game={game} onExit={() => setWatch(false)} />;
  return (
    <main className="lab">
      <h1>Sim Lab</h1>
      <div className="seg">
        {LEVELS.map(([l, n]) => <button key={l} className={l === level ? 'on' : ''} onClick={() => { setLevel(l); setGame(null); }}>{n}</button>)}
      </div>
      <section className="matchup">
        {teams.map((t, k) => (
          <div key={t.id} className="card">
            <span className={k ? 'dot ring' : 'dot'} style={k ? { borderColor: t.color } : { background: t.color }} />
            <div><b>{t.name}</b><small>{k ? 'Away' : 'Home'} · OVR {avg(t)}</small></div>
          </div>
        ))}
      </section>
      <div className="actions">
        <button className="primary" onClick={() => play(true)}>Watch</button>
        <button onClick={() => play(false)}>Sim instantly</button>
        <button className="ghost" onClick={() => { setSeed(Math.floor(Math.random() * 1e9)); setGame(null); }}>New matchup</button>
      </div>
      {game && (
        <section className="result">
          <div className="final">{game.teams[0].abbr} <b>{game.score[0]}</b> – <b>{game.score[1]}</b> {game.teams[1].abbr}{game.events.at(-1)!.period > game.config.periods ? ' (OT)' : ''}</div>
          <BoxScore teams={game.teams} box={game.box} showMin />
        </section>
      )}
    </main>
  );
}
