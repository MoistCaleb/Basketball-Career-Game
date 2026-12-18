import { useMemo, useState } from 'react';
import { clearSave, LEVEL_NAME, load, newLeague, save, type League } from '../league/league';
import { CONFIGS, simulateGame } from '../sim/engine';
import { genTeam, ovr } from '../sim/generate';
import { Rng } from '../sim/rng';
import type { GameResult, Level, Team } from '../sim/types';
import { BoxScore } from './BoxScore';
import { LeagueView } from './LeagueView';
import { CareerView } from './CareerView';
import { CreatePlayer } from './CreatePlayer';
import { clearCareer, loadCareer, parseCareer, saveCareer, serializeCareer, type Career } from '../career/career';
import { Viewer } from './Viewer';

const LEVELS: Level[] = ['hs', 'college', 'pro'];
const FORMAT: Record<Level, string> = {
  hs: '16 teams · 22 games · 8-team state tournament',
  college: '80 teams · 30 games · conference tournaments + 64-team bracket',
  pro: '30 teams · 82 games · best-of-7 playoffs',
};

export default function App() {
  const [lg, setLg] = useState<League | null>(() => load());
  const [career, setCareer] = useState<Career | null>(() => loadCareer());
  const [screen, setScreen] = useState<'menu' | 'league' | 'lab' | 'create' | 'career'>(() => (loadCareer() ? 'career' : 'menu'));
  const [confirm, setConfirm] = useState<Level | null>(null);
  const [msg, setMsg] = useState('');
  const [delC, setDelC] = useState(false), [delL, setDelL] = useState(false);
  if (screen === 'league' && lg) return <LeagueView key={lg.seed} lg={lg} onMenu={() => setScreen('menu')} />;
  if (screen === 'lab') return <SimLab onBack={() => setScreen('menu')} />;
  if (screen === 'career' && career) return <CareerView key={career.seed} c={career} onMenu={() => setScreen('menu')} />;
  if (screen === 'create') return <CreatePlayer onBack={() => setScreen('menu')} onDone={c => { saveCareer(c); setCareer(c); setScreen('career'); }} />;
  const start = (l: Level) => {
    if (lg && confirm !== l) { setConfirm(l); return; } // second tap confirms replacing the save
    const n = newLeague(l); save(n); setLg(n); setConfirm(null); setScreen('league');
  };
  return (
    <main className="shell solo menu">
      <header className="top"><div><h1>Basketball Career</h1><small>High school to the Hall of Fame</small></div></header>

      <h2>Career</h2>
      <div className="list">
        {career && (
          <button className="card pick hero" onClick={() => setScreen('career')}>
            <b>Continue · {career.player.name}</b>
            <small>{career.step === 'retired' ? 'Retired' : `${LEVEL_NAME[career.level]} · Year ${career.world.year}`} · {ovr(career.player)} OVR</small>
          </button>
        )}
        <button className={career ? 'card pick' : 'card pick hero'} onClick={() => setScreen('create')}>
          <b>New career</b><small>{career ? 'Replaces your current career' : 'Create a player and start as a high school freshman'}</small>
        </button>
      </div>

      <h2>Quick play</h2>
      <div className="list">
        {lg && <button className="card pick" onClick={() => setScreen('league')}><b>Continue {LEVEL_NAME[lg.level]} league</b><small>Season {lg.year}</small></button>}
        {LEVELS.map(l => (
          <button key={l} className="card pick" onClick={() => start(l)}>
            <b>New {LEVEL_NAME[l].toLowerCase()} league</b><small>{confirm === l ? 'Tap again to replace your current league' : FORMAT[l]}</small>
          </button>
        ))}
        <button className="card pick" onClick={() => setScreen('lab')}><b>Sim Lab</b><small>Play or watch a single game</small></button>
      </div>

      <h2>Save data</h2>
      <div className="list">
        {career && <button className="card pick" onClick={() => exportSave(career, setMsg)}><b>Export career</b><small>Save a backup file</small></button>}
        <label className="card pick filebtn"><b>Import career</b><small>Load a backup file</small><input type="file" accept=".json,application/json,text/plain" onChange={async e => {
          const f = e.target.files?.[0]; e.target.value = '';
          if (!f) return;
          const c = parseCareer(await f.text());
          if (!c) { setMsg('That file is not a career save.'); return; }
          saveCareer(c); setCareer(c); setMsg(`Imported ${c.player.name}.`);
        }} /></label>
        {msg && <p className="dim">{msg}</p>}
        {career && <button className="card pick danger" onClick={() => { if (!delC) { setDelC(true); return; } clearCareer(); setCareer(null); setDelC(false); }}><b>{delC ? 'Tap again to delete your career' : 'Delete career'}</b></button>}
        {lg && <button className="card pick danger" onClick={() => { if (!delL) { setDelL(true); return; } clearSave(); setLg(null); setDelL(false); }}><b>{delL ? 'Tap again to delete the league' : 'Delete quick league'}</b></button>}
      </div>
    </main>
  );
}

/** Share sheet on phones (Save to Files), a download elsewhere, the clipboard as a last resort. */
async function exportSave(c: Career, say: (s: string) => void) {
  const data = serializeCareer(c);
  const name = `${c.player.name.replace(/\W+/g, '-').toLowerCase()}-y${c.world.year}.json`;
  const file = new File([data], name, { type: 'application/json' });
  try {
    if (navigator.canShare?.({ files: [file] })) { await navigator.share({ files: [file], title: name }); say('Save exported.'); return; }
  } catch (e) { if ((e as Error).name === 'AbortError') return; }
  try {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(file); a.download = name; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    say(`Downloaded ${name} (${Math.round(data.length / 1024)} KB).`);
  } catch {
    try { await navigator.clipboard.writeText(data); say('Save copied to the clipboard.'); } catch { say('Export is blocked here.'); }
  }
}

const avg = (t: Team) => Math.round(t.players.slice(0, 8).reduce((a, p) => a + ovr(p), 0) / 8);

function SimLab({ onBack }: { onBack: () => void }) {
  const [level, setLevel] = useState<Level>('pro');
  const [seed, setSeed] = useState(() => Math.floor(Math.random() * 1e9));
  const [game, setGame] = useState<GameResult | null>(null);
  const [watch, setWatch] = useState(false);
  const teams = useMemo(() => {
    const r = new Rng(seed);
    const i = r.int(0, 29), j = (i + r.int(1, 28)) % 30;
    return [genTeam(r, level, r.int(-4, 4), i), genTeam(r, level, r.int(-4, 4), j)] as [Team, Team];
  }, [seed, level]);
  const play = (w: boolean) => { setGame(simulateGame(teams[0], teams[1], seed, CONFIGS[level])); setWatch(w); };

  if (game && watch) return <Viewer game={game} onExit={() => setWatch(false)} />;
  return (
    <main className="lab">
      <button className="ghost back" onClick={onBack}>‹ Menu</button>
      <h1>Sim Lab</h1>
      <div className="seg">
        {LEVELS.map(l => <button key={l} className={l === level ? 'on' : ''} onClick={() => { setLevel(l); setGame(null); }}>{LEVEL_NAME[l]}</button>)}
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
          <div className="final">{game.teams[0].abbr} <b>{game.score[0]}</b> – <b>{game.score[1]}</b> {game.teams[1].abbr}</div>
          <BoxScore teams={game.teams} box={game.box} showMin />
        </section>
      )}
    </main>
  );
}
