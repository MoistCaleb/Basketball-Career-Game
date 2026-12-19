import { useEffect, useMemo, useRef, useState } from 'react';
import { getSettings } from '../settings';
import { boxFromEvents } from '../sim/box';
import { buildReplay, clockAt, sampleReplay, shotClockAt } from '../sim/playback';
import type { Defense, GameEvent, GameResult, Play, Tactic } from '../sim/types';
import { BoxScore } from './BoxScore';
import { drawCourt } from './court';
import { buildFx } from './fx';
import { crowdBed, gameScene, sfx } from './sound';

const SPEEDS = [2, 4, 8, 16];
const fmt = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
const BASE: Tactic = { from: 0, def: 'man', pace: 0, three: 0 };
const TIMEOUTS = 4;

/** Live coaching for the user's games: change the plan mid-game and the rest of the game re-plays from there. */
export interface Coach { side: 0 | 1; plan: Tactic[]; change: (plan: Tactic[]) => GameResult }

/** Key plays for highlights mode: threes, blocks, steals, and-ones, lead changes and crunch time. */
function highlights(g: GameResult, evVt: number[]) {
  const per = g.config.periods, len = g.config.periodSec;
  const win: [number, number][] = [];
  let lead = 0;
  g.events.forEach((e, i) => {
    const s = e.score[0] - e.score[1], nl = Math.sign(s);
    const crunch = e.period >= per && e.t > per * len - 120 && Math.abs(s) <= 6;
    const key = (e.type === 'shot' && e.made && (e.pts === 3 || crunch)) || e.type === 'block' || e.type === 'steal' || (e.type === 'shot' && e.made && nl !== 0 && nl !== lead && lead !== 0);
    if (nl !== 0) lead = nl;
    if (key || e.type === 'final') win.push([evVt[i] - 3.5, evVt[i] + 1.2]);
  });
  const out: [number, number][] = [];
  for (const w of win) { const l = out[out.length - 1]; if (l && w[0] <= l[1]) l[1] = Math.max(l[1], w[1]); else out.push([Math.max(0, w[0]), w[1]]); }
  return out;
}

/** Extras for your own games: a hype intro, your id and your signature move's shot type. */
export interface Flair { hype?: string; me?: string; sig?: { shot: string; name: string } }

export function Viewer({ game: initial, onExit, coach, clutch, flair }: { game: GameResult; onExit: (final: GameResult) => void; coach?: Coach; clutch?: Coach & { id: string }; flair?: Flair }) {
  const [hype, setHype] = useState(!!flair?.hype);
  const [pop, setPop] = useState<{ text: string; k: number } | null>(null);
  const [game, setGame] = useState(initial);
  const [plan, setPlan] = useState<Tactic[]>(coach?.plan ?? clutch?.plan ?? []);
  const [cl, setCl] = useState<{ ev: number; kind?: Play['kind'] } | null>(null);
  const clSeen = useRef({ n: 0, lastT: -99, ev: -1 });
  const replay = useMemo(() => buildReplay(game), [game]);
  const fx = useMemo(() => buildFx(game, replay), [game, replay]);
  const hl = useMemo(() => highlights(game, replay.evVt), [game, replay]);
  const nums = useMemo(() => new Map([...game.teams[0].players, ...game.teams[1].players].map(p => [p.id, p.num])), [game]);
  const cv = useRef<HTMLCanvasElement>(null);
  const vt = useRef(0);
  const set = getSettings();
  const [speed, setSpeed] = useState(set.speed);
  const [playing, setPlaying] = useState(!flair?.hype);
  const [hlOn, setHlOn] = useState(false);
  const [ev, setEv] = useState(0);
  const [gt, setGt] = useState(0);
  const [tab, setTab] = useState<'pbp' | 'box' | 'shots' | 'coach'>(coach ? 'coach' : set.pbp ? 'pbp' : 'box');
  const [tos, setTos] = useState(TIMEOUTS);
  const end = replay.dur;
  const done = vt.current >= end;

  useEffect(() => {
    let raf = 0, last = performance.now(), lastEv = -1, lastSec = -1;
    const loop = (now: number) => {
      const dt = Math.min(0.1, (now - last) / 1000); last = now;
      if (playing) {
        vt.current = Math.min(end, vt.current + dt * speed);
        if (hlOn && !hl.some(([a, b]) => vt.current >= a && vt.current < b)) vt.current = Math.min(end, hl.find(([a]) => a > vt.current)?.[0] ?? end);
      }
      const st = sampleReplay(game, replay, vt.current);
      const life = 0.9 * speed;
      const lf = (f: { scale?: number }) => life * (f.scale ? 0.6 : 1);
      const active = fx.filter(f => f.vt <= vt.current && vt.current < f.vt + lf(f)).map(f => ({ f, age: (vt.current - f.vt) / lf(f) }));
      if (cv.current) drawCourt(cv.current, st, game.teams, nums, active);
      if (st.ev !== lastEv) {
        // crunch time with the ball coming up the floor for your team: you make the call
        const cs = clSeen.current;
        if (clutch && playing && cs.n < 3) for (let i = Math.max(lastEv + 1, cs.ev + 1); i <= st.ev; i++) {
          const x = game.events[i];
          if (x?.type === 'advance' && x.team === clutch.side && x.t - cs.lastT > 25 && x.period >= game.config.periods
            && clockAt(game, x.period, x.t) <= 120 && Math.abs(x.score[0] - x.score[1]) <= 5 && x.p !== undefined
            && sampleReplay(game, replay, replay.evVt[i]).ids.includes(clutch.id)) {
            cs.n++; cs.lastT = x.t; cs.ev = i;
            vt.current = replay.evVt[i];
            setPlaying(false); setCl({ ev: i });
            break;
          }
        }
        if (playing && st.ev > lastEv && st.ev - lastEv < 6) for (let i = lastEv + 1; i <= st.ev; i++) {
          const x = game.events[i];
          const close = x.period >= game.config.periods && clockAt(game, x.period, x.t) <= 90 && Math.abs(x.score[0] - x.score[1]) <= 4;
          const home = x.team === 0, slow = speed <= 4;
          if (x.type === 'shot') {
            if (x.made) {
              sfx.swish();
              if (home && (close || x.pts === 3 || Math.random() < 0.25)) sfx.cheer(close ? 1 : x.pts === 3 ? 0.55 : 0.35);
              else if (!home && close) sfx.ooh();
              if (flair?.me && x.p === flair.me) {
                if (flair.sig && x.shot === flair.sig.shot) { setPop({ text: flair.sig.name, k: i }); sfx.whoosh(); }
                else if (close) setPop({ text: 'CLUTCH', k: i });
              }
            } else if (slow && Math.random() < 0.7) sfx.clank();
          } else if (x.type === 'ft') { if (x.made && slow) sfx.swish(); }
          else if (x.type === 'block') { home ? sfx.cheer(0.5) : sfx.ooh(); }
          else if (x.type === 'steal') { if (home) sfx.cheer(0.4); }
          else if (x.type === 'foul') sfx.whistle();
          else if (x.type === 'advance' && slow) { sfx.dribble(); setTimeout(sfx.dribble, 380); if (Math.random() < 0.35) setTimeout(sfx.squeak, 200 + Math.random() * 500); }
          else if (x.type === 'rebound' && slow && Math.random() < 0.3) sfx.squeak();
          else if (x.type === 'periodEnd') sfx.buzzer();
          else if (x.type === 'final') { sfx.buzzer(); if (x.score[0] > x.score[1]) setTimeout(() => sfx.cheer(1), 300); }
        }
        lastEv = st.ev; setEv(st.ev);
      }
      const sec = Math.floor(st.gt);
      if (sec !== lastSec) { lastSec = sec; setGt(st.gt); }
      if (vt.current >= end) setPlaying(false);
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [replay, fx, playing, speed, end, game, nums, hlOn, hl, clutch, coach, flair]);
  useEffect(() => { gameScene(true); return () => gameScene(false); }, []);
  useEffect(() => { if (!pop) return; const t = setTimeout(() => setPop(null), 1600); return () => clearTimeout(t); }, [pop]);

  const e = game.events[Math.min(ev, game.events.length - 1)];
  const box = useMemo(() => (done ? game.box : boxFromEvents(game.events, ev + 1)), [ev, done, game]);
  const recent = game.events.slice(Math.max(0, ev - 30), ev + 1).filter(x => x.type !== 'pass' && x.type !== 'advance').reverse().slice(0, 12);
  const { periods } = game.config;
  const pLabel = e.period > periods ? `OT${e.period - periods}` : periods === 2 ? `H${e.period}` : `Q${e.period}`;
  const [h, a] = game.teams;
  const sc = shotClockAt(game, ev, gt);
  const left = clockAt(game, e.period, gt), margin = Math.abs(e.score[0] - e.score[1]);
  const crowd = e.period >= periods && left <= 240 && margin <= 8 ? Math.round(Math.min(100, (1 - left / 240) * 55 + (8 - margin) * 6)) : 0;
  useEffect(() => { crowdBed.level(!playing || done ? 0.08 : 0.25 + crowd / 133); }, [crowd, playing, done]);
  const cur = plan[plan.length - 1] ?? BASE;
  const apply = (x: Partial<Tactic>) => {
    if (!coach || done) return;
    const t = { ...cur, ...x, from: Math.ceil(e.t) + 1 };
    const next = [...plan.filter(p => p.from < t.from), t];
    setPlan(next);
    setGame(coach.change(next));
  };
  const callPlay = (kind: Play['kind'], q: number) => {
    if (!clutch || !cl) return;
    const x = game.events[cl.ev];
    const from = x.t + 0.001;
    const t: Tactic = { ...(plan[plan.length - 1] ?? BASE), from, play: { id: clutch.id, kind, q } };
    const next = [...plan.filter(p => p.from < from), t];
    setPlan(next); setGame(clutch.change(next)); setCl(null); setPlaying(true);
  };
  const timeout = () => { if (tos > 0 && !done) { setTos(tos - 1); setPlaying(false); setTab('coach'); } };

  return (
    <div className="viewer">
      <header className="scoreboard">
        <button className="ghost" onClick={() => onExit(game)} aria-label="Back">‹</button>
        <div className="team"><span className="dot" style={{ background: h.color }} />{h.abbr}<b>{e.score[0]}</b></div>
        <div className="clock">{e.type === 'final' ? 'FINAL' : <>{pLabel} <span>{fmt(clockAt(game, e.period, gt))}</span>{sc !== null && <em className={sc < 5 ? 'low' : ''}>{Math.ceil(sc)}</em>}</>}</div>
        <div className="team"><b>{e.score[1]}</b>{a.abbr}<span className="dot ring" style={{ borderColor: a.color }} /></div>
      </header>
      <div className="court"><canvas ref={cv} />
        {hype && <div className="hype" onClick={() => { setHype(false); setPlaying(true); sfx.stinger(); }}><small>{h.name} vs {a.name}</small><b>{flair!.hype}</b><button className="primary">Tip off</button></div>}
        {pop && <div key={pop.k} className="sigpop">{pop.text}</div>}
        {crowd > 0 && !done && <div className="crowd" title="Crowd"><i style={{ height: `${crowd}%` }} /><small>🔊</small></div>}{cl && <ClutchPrompt g={game} e={game.events[cl.ev]} side={clutch!.side} kind={cl.kind} pick={k => setCl({ ...cl, kind: k })} go={callPlay} skip={() => { setCl(null); setPlaying(true); }} />}</div>
      <div className="controls">
        <button onClick={() => { if (done) vt.current = 0; setPlaying(!playing || done); }}>{playing ? '❚❚' : '▶'}</button>
        <div className="seg">
          {SPEEDS.map(s => <button key={s} className={s === speed ? 'on' : ''} onClick={() => setSpeed(s)}>{s}x</button>)}
        </div>
        <button className={hlOn ? 'primary' : ''} onClick={() => setHlOn(!hlOn)} title="Highlights only">★</button>
        <button onClick={() => { if (done) { onExit(game); return; } clSeen.current.n = 99; vt.current = end; }}>{done ? 'Exit ›' : 'End ›'}</button>
      </div>
      <aside className="panel">
        <div className="seg tabs">
          {coach && <button className={tab === 'coach' ? 'on' : ''} onClick={() => setTab('coach')}>Coach</button>}
          <button className={tab === 'pbp' ? 'on' : ''} onClick={() => setTab('pbp')}>Plays</button>
          <button className={tab === 'box' ? 'on' : ''} onClick={() => setTab('box')}>Box</button>
          <button className={tab === 'shots' ? 'on' : ''} onClick={() => setTab('shots')}>Shots</button>
        </div>
        {tab === 'pbp' ? <ol className="pbp">{recent.map((x, i) => <li key={ev - i} className={x.type === 'shot' && x.made ? 'made' : ''}><span>{fmt(clockAt(game, x.period, x.t))}</span>{x.text}</li>)}</ol>
          : tab === 'box' ? <BoxScore teams={game.teams} box={box} showMin={done} />
          : tab === 'shots' ? <ShotChart g={game} upTo={ev} />
          : coach && <CoachPanel g={game} side={coach.side} cur={cur} apply={apply} done={done} tos={tos} timeout={timeout} resume={() => setPlaying(true)} playing={playing} />}
      </aside>
    </div>
  );
}

const PLAYS: [Play['kind'], string, string][] = [['drive', 'Drive', 'Attack the rim'], ['pull', 'Pull-up', 'Mid-range jumper'], ['three', 'Three', 'From deep'], ['pass', 'Kick out', 'Find the open shooter']];
/** Crunch time: pick the play, then stop the meter in the green for a clean release. */
function ClutchPrompt({ g, e, side, kind, pick, go, skip }: { g: GameResult; e: GameEvent; side: 0 | 1; kind?: Play['kind']; pick: (k: Play['kind']) => void; go: (k: Play['kind'], q: number) => void; skip: () => void }) {
  const t0 = useRef(performance.now());
  const [pos, setPos] = useState(0);
  const [res, setRes] = useState<string | null>(null);
  useEffect(() => {
    if (!kind || res) return;
    t0.current = performance.now();
    let raf = 0;
    const f = () => { setPos((1 - Math.cos((performance.now() - t0.current) / 1000 * 2.6)) / 2); raf = requestAnimationFrame(f); };
    raf = requestAnimationFrame(f);
    return () => cancelAnimationFrame(raf);
  }, [kind, res]);
  const diff = e.score[side] - e.score[1 - side];
  const left = clockAt(g, e.period, e.t);
  const stop = () => {
    const q = Math.max(0, 1 - Math.abs(pos - 0.5) * 2.4);
    setRes(q > 0.85 ? 'Perfect release' : q > 0.55 ? 'Good look' : q > 0.25 ? 'A little rushed' : 'Off-balance');
    setTimeout(() => go(kind!, q), 650);
  };
  return (
    <div className="clutch">
      <small>Crunch time · {fmt(left)} left · {diff === 0 ? 'tied' : diff > 0 ? `up ${diff}` : `down ${-diff}`}</small>
      {!kind ? <>
        <b>Ball's in your hands. Your call.</b>
        <div className="cplays">{PLAYS.map(([k, n, d]) => <button key={k} onClick={() => pick(k)}><b>{n}</b><small>{d}</small></button>)}</div>
        <button className="ghost sm" onClick={skip}>Let it play out</button>
      </> : <>
        <b>{res ?? 'Tap in the green'}</b>
        <div className="meter"><i className="sweet" /><em style={{ left: `${pos * 100}%` }} /></div>
        {!res && <button className="primary" onClick={stop}>{kind === 'pass' ? 'Pass!' : 'Shoot!'}</button>}
      </>}
    </div>
  );
}

function CoachPanel({ g, side, cur, apply, done, tos, timeout, resume, playing }: { g: GameResult; side: 0 | 1; cur: Tactic; apply: (x: Partial<Tactic>) => void; done: boolean; tos: number; timeout: () => void; resume: () => void; playing: boolean }) {
  const ps = g.teams[side].players;
  const seg = <T extends string | number>(vals: [T, string][], on: T, f: (v: T) => void) =>
    <div className="seg">{vals.map(([v, n]) => <button key={String(v)} disabled={done} className={v === on ? 'on' : ''} onClick={() => f(v)}>{n}</button>)}</div>;
  return (
    <div className="coach">
      {done ? <small className="dim">Final. Your calls are locked in.</small> : (
        <div className="teamline">
          {playing ? <button className="primary" disabled={!tos} onClick={timeout}>Timeout ({tos} left)</button> : <button className="primary" onClick={resume}>Resume play</button>}
          <small className="dim">Changes take effect from the next possession.</small>
        </div>
      )}
      <small className="dim">Defense</small>{seg<Defense>([['man', 'Man'], ['zone', 'Zone'], ['press', 'Press']], cur.def, v => apply({ def: v }))}
      <small className="dim">Tempo</small>{seg<number>([[-1, 'Slow'], [0, 'Normal'], [1, 'Push']], cur.pace, v => apply({ pace: v }))}
      <small className="dim">Shot mix</small>{seg<number>([[-1, 'Inside'], [0, 'Balanced'], [1, 'Threes']], cur.three, v => apply({ three: v }))}
      <label className="pick2"><small className="dim">Feed the hot hand</small>
        <select className="search" disabled={done} value={cur.star ?? ''} onChange={e => apply({ star: e.target.value || undefined })}><option value="">Nobody in particular</option>{ps.map(p => <option key={p.id} value={p.id}>#{p.num} {p.name}</option>)}</select></label>
      <label className="pick2"><small className="dim">Last shot in a close game</small>
        <select className="search" disabled={done} value={cur.last ?? ''} onChange={e => apply({ last: e.target.value || undefined })}><option value="">Whoever is open</option>{ps.map(p => <option key={p.id} value={p.id}>#{p.num} {p.name}</option>)}</select></label>
      <small className="dim">Zone protects the paint but gives up threes. The press forces turnovers but tires your players and allows easy baskets.</small>
    </div>
  );
}

/** Every shot so far, folded onto one half court: filled = make, ring = miss. */
function ShotChart({ g, upTo }: { g: GameResult; upTo: number }) {
  const shots = g.events.slice(0, upTo + 1).filter((e): e is GameEvent & { x: number; y: number } => e.type === 'shot' && e.x !== undefined && e.y !== undefined);
  return (
    <div className="shots">{g.teams.map((t, side) => {
      const mine = shots.filter(s => s.team === side);
      const made = mine.filter(s => s.made).length;
      const zone = (k: string) => { const z = mine.filter(s => s.shot === k); return `${z.filter(s => s.made).length}/${z.length}`; };
      return (
        <div key={t.id} className="shotcol">
          <b>{t.abbr} <small className="dim">{made}/{mine.length} · rim {zone('rim')} · mid {zone('mid')} · 3PT {zone('three')}</small></b>
          <svg viewBox="0 0 50 47" className="half">
            <rect x="0" y="0" width="50" height="47" className="hc" />
            <rect x="17" y="0" width="16" height="19" className="hc" />
            <circle cx="25" cy="19" r="6" className="hc" />
            <path d="M3 0 V14 A23.75 23.75 0 0 0 47 14 V0" className="hc" />
            <circle cx="25" cy="5.25" r="0.9" className="hc" />
            {mine.map((s, i) => {
              const fx = s.x > 47 ? 94 - s.x : s.x, fy = s.x > 47 ? 50 - s.y : s.y;
              return s.made ? <circle key={i} cx={fy} cy={fx} r="0.9" fill={t.color} /> : <circle key={i} cx={fy} cy={fx} r="0.8" fill="none" stroke={t.color} strokeWidth="0.3" opacity=".7" />;
            })}
          </svg>
        </div>
      );
    })}</div>
  );
}
