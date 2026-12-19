import { useEffect, useMemo, useState } from 'react';
import { clearSave, LEVEL_NAME, load, newLeague, save, type League } from '../league/league';
import { CONFIGS, simulateGame } from '../sim/engine';
import { genTeam, ovr } from '../sim/generate';
import { Rng } from '../sim/rng';
import type { GameResult, Level, Team } from '../sim/types';
import { BoxScore } from './BoxScore';
import { LeagueView } from './LeagueView';
import { CareerView } from './CareerView';
import { CreatePlayer } from './CreatePlayer';
import { loadCareer, parseCareer, saveCareer, serializeCareer, PROG, TRADE_NEED, type Career, type Difficulty } from '../career/career';
import { deleteSlot, listSlots, MAX_SLOTS, newSlotId } from '../career/store';
import { getSettings, setSettings } from '../settings';
import { Viewer } from './Viewer';
import { music } from './sound';

const LEVELS: Level[] = ['hs', 'college', 'pro'];
const FORMAT: Record<Level, string> = {
  hs: '16 teams · 22 games · 8-team state tournament',
  college: '80 teams · 30 games · conference tournaments + 64-team bracket',
  pro: '30 teams · 82 games · best-of-7 playoffs',
};

export default function App() {
  const [lg, setLg] = useState<League | null>(() => load());
  const [career, setCareer] = useState<Career | null>(null);
  const [screen, setScreen] = useState<'menu' | 'league' | 'lab' | 'create' | 'career' | 'settings' | 'loading'>('loading');
  const [slots, setSlots] = useState(listSlots);
  const [delS, setDelS] = useState<string | null>(null);
  useEffect(() => { loadCareer().then(c => { setCareer(c); setSlots(listSlots()); setScreen(c ? 'career' : 'menu'); }); }, []);
  const open = async (id: string) => { const c = await loadCareer(id); if (c) { saveCareer(c); setCareer(c); setScreen('career'); } else setMsg('That save could not be loaded.'); };
  const [confirm, setConfirm] = useState<Level | null>(null);
  const [msg, setMsg] = useState('');
  const [delL, setDelL] = useState(false);
  if (screen === 'league' && lg) return <LeagueView key={lg.seed} lg={lg} onMenu={() => setScreen('menu')} />;
  if (screen === 'lab') return <SimLab onBack={() => setScreen('menu')} />;
  if (screen === 'loading') return <main className="shell solo menu"><p className="dim">Loading…</p></main>;
  if (screen === 'career' && career) return <CareerView key={career.slot ?? career.seed} c={career} onMenu={() => { setSlots(listSlots()); setScreen('menu'); }} />;
  if (screen === 'create') return <CreatePlayer onBack={() => setScreen('menu')} onDone={c => { c.slot = newSlotId(); saveCareer(c); setCareer(c); setSlots(listSlots()); setScreen('career'); }} />;
  if (screen === 'settings') return <SettingsView career={career} onBack={() => setScreen('menu')} />;
  const start = (l: Level) => {
    if (lg && confirm !== l) { setConfirm(l); return; } // second tap confirms replacing the save
    const n = newLeague(l); save(n); setLg(n); setConfirm(null); setScreen('league');
  };
  return (
    <main className="shell solo menu">
      <header className="top"><div><h1>Basketball Career</h1><small>High school to the Hall of Fame</small></div></header>

      <h2>Careers <small className="dim">{slots.length}/{MAX_SLOTS}</small></h2>
      <div className="list">
        {slots.map(m => (
          <div key={m.id} className={`card${career?.slot === m.id ? ' sel' : ''}`}>
            <button className="fill linkbtn" onClick={() => open(m.id)}><b>{career?.slot === m.id ? 'Continue · ' : ''}{m.name}</b><small>{m.sub} · {m.ovr} OVR</small></button>
            <button className={delS === m.id ? 'danger' : 'ghost'} onClick={async () => { if (delS !== m.id) { setDelS(m.id); return; } await deleteSlot(m.id); if (career?.slot === m.id) setCareer(null); setSlots(listSlots()); setDelS(null); }}>{delS === m.id ? 'Delete?' : '✕'}</button>
          </div>
        ))}
        {slots.length < MAX_SLOTS ? <button className={slots.length ? 'card pick' : 'card pick hero'} onClick={() => setScreen('create')}>
          <b>New career</b><small>Create a player and start as a high school freshman</small>
        </button> : <p className="dim">All {MAX_SLOTS} slots are full. Delete one to start another career.</p>}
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

      <h2>Settings</h2>
      <div className="list"><button className="card pick" onClick={() => setScreen('settings')}><b>Settings</b><small>Watch speed, play-by-play, sound, difficulty</small></button></div>

      <h2>Save data</h2>
      <div className="list">
        {career && <button className="card pick" onClick={() => exportSave(career, setMsg)}><b>Export {career.player.name}</b><small>Save a backup file</small></button>}
        <label className="card pick filebtn"><b>Import career</b><small>Load a backup file</small><input type="file" accept=".json,application/json,text/plain" onChange={async e => {
          const f = e.target.files?.[0]; e.target.value = '';
          if (!f) return;
          const c = parseCareer(await f.text());
          if (!c) { setMsg('That file is not a career save.'); return; }
          if (listSlots().length >= MAX_SLOTS) { setMsg('All slots are full. Delete a career first.'); return; }
          c.slot = newSlotId(); saveCareer(c); setCareer(c); setSlots(listSlots()); setMsg(`Imported ${c.player.name}.`);
        }} /></label>
        {msg && <p className="dim">{msg}</p>}
        {lg && <button className="card pick danger" onClick={() => { if (!delL) { setDelL(true); return; } clearSave(); setLg(null); setDelL(false); }}><b>{delL ? 'Tap again to delete the league' : 'Delete quick league'}</b></button>}
      </div>
    </main>
  );
}

function SettingsView({ career, onBack }: { career: Career | null; onBack: () => void }) {
  const [s, setS] = useState(getSettings);
  const [, bump] = useState(0);
  const upd = (x: Partial<typeof s>) => { setSettings(x); setS(getSettings()); };
  const d: Difficulty = career?.diff ?? { prog: 'normal', trade: 'normal' };
  const setD = (x: Partial<Difficulty>) => { if (!career) return; career.diff = { ...d, ...x }; saveCareer(career); bump(v => v + 1); };
  const seg = <T extends string | number>(vals: T[], on: T, set: (v: T) => void, label: (v: T) => string = String) =>
    <div className="seg">{vals.map(v => <button key={String(v)} className={v === on ? 'on' : ''} onClick={() => set(v)}>{label(v)}</button>)}</div>;
  return (
    <main className="shell solo menu">
      <button className="ghost back" onClick={onBack}>‹ Menu</button>
      <h1>Settings</h1>
      <h2>Watching games</h2>
      <div className="card col"><b>Default speed</b>{seg([2, 4, 8, 16], s.speed, v => upd({ speed: v }), v => `${v}x`)}</div>
      <div className="card col"><b>Play-by-play feed</b><small className="dim">Text feed beside the court while you watch.</small>{seg(['on', 'off'], s.pbp ? 'on' : 'off', v => upd({ pbp: v === 'on' }), v => (v === 'on' ? 'On' : 'Off'))}</div>
      <div className="card col"><b>Sound effects</b><small className="dim">Swishes, sneakers, whistles and the crowd.</small>{seg(['on', 'off'], s.sound ? 'on' : 'off', v => upd({ sound: v === 'on' }), v => (v === 'on' ? 'On' : 'Off'))}</div>
      <div className="card col"><b>Music</b><small className="dim">Lo-fi beats in the menus. Never the same twice.</small>{seg(['on', 'off'], s.music ? 'on' : 'off', v => { upd({ music: v === 'on' }); if (v === 'on') music.play(); else music.stop(); }, v => (v === 'on' ? 'On' : 'Off'))}</div>
      <h2>Difficulty {career ? <small className="dim">· {career.player.name}</small> : null}</h2>
      {career ? <>
        <div className="card col"><b>Progression</b><small className="dim">How fast your player develops ({Math.round(PROG[d.prog] * 100)}% speed).</small>{seg(['easy', 'normal', 'hard'] as const, d.prog, v => setD({ prog: v }), v => v[0].toUpperCase() + v.slice(1))}</div>
        <div className="card col"><b>Trade AI</b><small className="dim">How much other front offices demand in trades you propose (as a GM). {TRADE_NEED[d.trade] ? '' : 'Even swaps go through.'}</small>{seg(['soft', 'normal', 'tough'] as const, d.trade, v => setD({ trade: v }), v => v[0].toUpperCase() + v.slice(1))}</div>
      </> : <p className="dim">Open a career to set its difficulty.</p>}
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
