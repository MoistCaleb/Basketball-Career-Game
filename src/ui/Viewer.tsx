import { useEffect, useMemo, useRef, useState } from 'react';
import { getSettings } from '../settings';
import { boxFromEvents } from '../sim/box';
import { buildReplay, clockAt, sampleReplay, shotClockAt } from '../sim/playback';
import type { GameResult } from '../sim/types';
import { BoxScore } from './BoxScore';
import { drawCourt } from './court';
import { buildFx } from './fx';

const SPEEDS = [2, 4, 8, 16];
const fmt = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

export function Viewer({ game, onExit }: { game: GameResult; onExit: () => void }) {
  const replay = useMemo(() => buildReplay(game), [game]);
  const fx = useMemo(() => buildFx(game, replay), [game, replay]);
  const nums = useMemo(() => new Map([...game.teams[0].players, ...game.teams[1].players].map(p => [p.id, p.num])), [game]);
  const cv = useRef<HTMLCanvasElement>(null);
  const vt = useRef(0);
  const [speed, setSpeed] = useState(() => getSettings().speed);
  const [playing, setPlaying] = useState(true);
  const [ev, setEv] = useState(0);
  const [gt, setGt] = useState(0);
  const [tab, setTab] = useState<'pbp' | 'box'>('pbp');
  const end = replay.dur;
  const done = vt.current >= end;

  useEffect(() => {
    let raf = 0, last = performance.now(), lastEv = -1, lastSec = -1;
    const loop = (now: number) => {
      const dt = Math.min(0.1, (now - last) / 1000); last = now;
      if (playing) vt.current = Math.min(end, vt.current + dt * speed);
      const st = sampleReplay(game, replay, vt.current);
      const life = 0.9 * speed; // callouts last ~0.9s on screen at any speed
      const lf = (f: { scale?: number }) => life * (f.scale ? 0.6 : 1); // small callouts fade faster
      const active = fx.filter(f => f.vt <= vt.current && vt.current < f.vt + lf(f)).map(f => ({ f, age: (vt.current - f.vt) / lf(f) }));
      if (cv.current) drawCourt(cv.current, st, game.teams, nums, active);
      if (st.ev !== lastEv) { lastEv = st.ev; setEv(st.ev); }
      const sec = Math.floor(st.gt);
      if (sec !== lastSec) { lastSec = sec; setGt(st.gt); }
      if (vt.current >= end) setPlaying(false);
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [replay, fx, playing, speed, end, game, nums]);

  const e = game.events[ev];
  const box = useMemo(() => (done ? game.box : boxFromEvents(game.events, ev + 1)), [ev, done, game]);
  const recent = game.events.slice(Math.max(0, ev - 30), ev + 1).filter(x => x.type !== 'pass' && x.type !== 'advance').reverse().slice(0, 12);
  const { periods } = game.config;
  const pLabel = e.period > periods ? `OT${e.period - periods}` : periods === 2 ? `H${e.period}` : `Q${e.period}`;
  const [h, a] = game.teams;
  const sc = shotClockAt(game, ev, gt);

  return (
    <div className="viewer">
      <header className="scoreboard">
        <button className="ghost" onClick={onExit} aria-label="Back">‹</button>
        <div className="team"><span className="dot" style={{ background: h.color }} />{h.abbr}<b>{e.score[0]}</b></div>
        <div className="clock">{e.type === 'final' ? 'FINAL' : <>{pLabel} <span>{fmt(clockAt(game, e.period, gt))}</span>{sc !== null && <em className={sc < 5 ? 'low' : ''}>{Math.ceil(sc)}</em>}</>}</div>
        <div className="team"><b>{e.score[1]}</b>{a.abbr}<span className="dot ring" style={{ borderColor: a.color }} /></div>
      </header>
      <div className="court"><canvas ref={cv} /></div>
      <div className="controls">
        <button onClick={() => { if (done) vt.current = 0; setPlaying(!playing || done); }}>{playing ? '❚❚' : '▶'}</button>
        <div className="seg">
          {SPEEDS.map(s => <button key={s} className={s === speed ? 'on' : ''} onClick={() => setSpeed(s)}>{s}x</button>)}
        </div>
        <button onClick={() => { vt.current = end; }}>End ›</button>
      </div>
      <aside className="panel">
        <div className="seg tabs">
          <button className={tab === 'pbp' ? 'on' : ''} onClick={() => setTab('pbp')}>Play-by-play</button>
          <button className={tab === 'box' ? 'on' : ''} onClick={() => setTab('box')}>Box score</button>
        </div>
        {tab === 'pbp' ? (
          <ol className="pbp">{recent.map((x, i) => <li key={ev - i} className={x.type === 'shot' && x.made ? 'made' : ''}><span>{fmt(clockAt(game, x.period, x.t))}</span>{x.text}</li>)}</ol>
        ) : <BoxScore teams={game.teams} box={box} showMin={done} />}
      </aside>
    </div>
  );
}
