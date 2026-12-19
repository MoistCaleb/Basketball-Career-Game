import { useEffect, useRef, useState } from 'react';
import type { Career } from '../career/career';
import { contestResult, drill, funOf, negotiate, popToast } from '../career/career';
import * as FN from '../career/fun';
import { HONOR } from '../world/awards';
import { gameScene, sfx } from './sound';

/** Numbers that tick up to their value when they first appear. */
export function CountUp({ to, dec = 0, ms = 700 }: { to: number; dec?: number; ms?: number }) {
  const [v, setV] = useState(0);
  useEffect(() => {
    let raf = 0; const t0 = performance.now();
    const f = (now: number) => { const k = Math.min(1, (now - t0) / ms); setV(to * (1 - (1 - k) ** 3)); if (k < 1) raf = requestAnimationFrame(f); };
    raf = requestAnimationFrame(f);
    return () => cancelAnimationFrame(raf);
  }, [to, ms]);
  return <>{v.toFixed(dec)}</>;
}

/** Confetti burst: plain DOM pieces with CSS animation. */
function Confetti() {
  const cols = ['#ff8a2a', '#ffc23d', '#40c86e', '#6aa8ff', '#fff'];
  return <div className="confetti" aria-hidden="true">{Array.from({ length: 60 }, (_, i) => (
    <i key={i} style={{ left: `${(i * 37) % 100}%`, background: cols[i % 5], animationDelay: `${(i % 12) * 0.06}s`, animationDuration: `${1.6 + (i % 7) * 0.2}s`, transform: `rotate(${i * 29}deg)` }} />
  ))}</div>;
}

/** Pop-ups queued by the career: level-ups get the full screen, titles get confetti. */
export function Toasts({ c, bump }: { c: Career; bump: () => void }) {
  const t = c.fun?.toasts?.[0];
  useEffect(() => { if (!t) return; if (t.k === 'title') sfx.fanfare(); else if (t.k === 'level') sfx.levelUp(); else if (t.k === 'sig') sfx.whoosh(); else sfx.chime(); }, [t]);
  if (!t) return null;
  const close = () => { popToast(c); bump(); };
  const big = t.k === 'level' || t.k === 'title';
  return (
    <div className={`toastwrap ${big ? 'big' : ''}`} onClick={close}>
      {t.k === 'title' && <Confetti />}
      <div className={`toast t-${t.k}`} onClick={e => e.stopPropagation()}>
        <small>{t.k === 'ach' ? 'Achievement unlocked' : t.k === 'level' ? 'Level up' : t.k === 'sig' ? 'Signature move' : 'Champion'}</small>
        <b>{t.title.replace(/^Achievement: /, '')}</b>
        <span>{t.body}</span>
        <button className={big ? 'primary' : 'sm'} onClick={close}>{(c.fun?.toasts?.length ?? 0) > 1 ? 'Next' : 'Nice'}</button>
      </div>
    </div>
  );
}

/** A sweeping marker: tap to stop it. Quality is 1 dead-center, 0 at the edges. */
function Meter({ speed, sweet = 18, onStop, label }: { speed: number; sweet?: number; onStop: (q: number) => void; label: string }) {
  const [pos, setPos] = useState(0);
  const t0 = useRef(performance.now()), p = useRef(0);
  useEffect(() => {
    t0.current = performance.now();
    let raf = 0;
    const f = () => { p.current = (1 - Math.cos((performance.now() - t0.current) / 1000 * speed)) / 2; setPos(p.current); raf = requestAnimationFrame(f); };
    raf = requestAnimationFrame(f);
    return () => cancelAnimationFrame(raf);
  }, [speed]);
  const stop = () => onStop(Math.max(0, 1 - Math.abs(p.current - 0.5) * (100 / sweet) * 1.1 + 0.1));
  return <>
    <div className="meter"><i className="sweet" style={{ left: `${50 - sweet / 2}%`, width: `${sweet}%` }} /><em style={{ left: `${pos * 100}%` }} /></div>
    <button className="primary" onClick={stop}>{label}</button>
  </>;
}

/** Practice day: ten reps against the meter. Better reps, more growth. */
export function DrillCard({ c, bump }: { c: Career; bump: () => void }) {
  const [kind, setKind] = useState<'shoot' | 'handle' | null>(null);
  const [reps, setReps] = useState<boolean[]>([]);
  if (c.job || c.dayKind !== 'train' || c.league.phase === 'done' || funOf(c).drill === c.league.day) return null;
  const n = reps.length, makes = reps.filter(Boolean).length;
  const hit = (q: number) => {
    const ok = q >= 0.5; if (kind === 'handle') { sfx.dribble(); if (ok) sfx.squeak(); else sfx.clank(); } else ok ? sfx.swish() : sfx.clank();
    const next = [...reps, ok]; setReps(next);
    if (next.length === 10) setTimeout(() => { drill(c, next.filter(Boolean).length, kind!); setReps([]); setKind(null); bump(); }, 500);
  };
  return (
    <div className="card col drill">
      <small className="dim">Practice day · drill</small>
      {!kind ? <>
        <b>Get some extra reps in?</b>
        <div className="actions"><button onClick={() => setKind('shoot')}>Shooting</button><button onClick={() => setKind('handle')}>Ball handling</button></div>
      </> : <>
        <div className="teamline"><b>{kind === 'shoot' ? 'Spot-up shooting' : 'Cone drill'}</b><span className="dim">Rep {Math.min(10, n + 1)}/10 · {makes} clean</span></div>
        <div className="reps">{Array.from({ length: 10 }, (_, i) => <i key={i} className={i < n ? (reps[i] ? 'ok' : 'no') : ''} />)}</div>
        {n < 10 && <Meter key={n} speed={2.4 + n * 0.18} sweet={22 - n} onStop={hit} label={kind === 'shoot' ? 'Shoot' : 'Go'} />}
      </>}
    </div>
  );
}

/** All-Star Saturday invites on Home. */
export function ContestCard({ c, open }: { c: Career; open: (k: 'three' | 'dunk') => void }) {
  const ct = c.fun?.contest;
  if (!ct || ct.s !== c.season) return null;
  const left = (['three', 'dunk'] as const).filter(k => ct[k] && !ct.done?.includes(k));
  if (!left.length) return null;
  return (
    <div className="card col hypecard">
      <small>All-Star Saturday</small><b>You're in the field</b>
      <div className="actions">{left.map(k => <button key={k} className="primary" onClick={() => open(k)}>{k === 'three' ? '3-point contest' : 'Dunk contest'}</button>)}</div>
    </div>
  );
}

const DUNKS: [string, string, number, number, number][] = [['Two-hand jam', 'Safe', 34, 2.4, 26], ['Windmill', 'Risky', 43, 3.2, 18], ['Between the legs', 'Huge', 50, 4.2, 11]];
/** Full-screen contest. Three-point: 5 racks of 5, last ball of each rack worth 2. Dunk: three attempts, pick your difficulty. */
export function ContestScreen({ c, kind, onClose }: { c: Career; kind: 'three' | 'dunk'; onClose: () => void }) {
  const [field] = useState(() => (kind === 'three' ? FN.threeField(Math.random) : FN.dunkField(Math.random)));
  const [shots, setShots] = useState<number[]>([]);
  const [pick, setPick] = useState<number | null>(null);
  const [done, setDone] = useState(false);
  useEffect(() => { gameScene(true); return () => gameScene(false); }, []);
  const max = kind === 'three' ? 25 : 3;
  const score = shots.reduce((a, b) => a + b, 0);
  const best = Math.max(...field);
  const finish = (all: number[]) => { const tot = all.reduce((a, b) => a + b, 0); contestResult(c, kind, tot, field); setDone(true); sfx.buzzer(); setTimeout(() => (tot > best ? sfx.fanfare() : sfx.ooh()), 500); };
  const three = (q: number) => {
    const skill = (c.player.r.three - 60) / 200;
    const ok = q + skill >= 0.5, money = shots.length % 5 === 4;
    ok ? sfx.swish() : sfx.clank(); if (ok && money) sfx.cheer(0.4);
    const next = [...shots, ok ? (money ? 2 : 1) : 0]; setShots(next);
    if (next.length === max) setTimeout(() => finish(next), 400);
  };
  const dunk = (q: number) => {
    const d = DUNKS[pick!], jump = (c.player.r.spd - 60) / 300;
    const pts = q + jump < 0.25 ? 20 + Math.round(q * 20) : Math.round(d[2] * (0.62 + 0.38 * Math.min(1, q + jump)));
    sfx.dribble(); setTimeout(() => { pts >= 45 ? sfx.cheer(1) : pts > 30 ? sfx.cheer(0.5) : pts > 25 ? sfx.swish() : (sfx.clank(), sfx.ooh()); }, 250);
    const next = [...shots, pts]; setShots(next); setPick(null);
    if (next.length === max) setTimeout(() => finish(next), 500);
  };
  return (
    <main className="shell contest">
      <header className="top"><div><h1>{kind === 'three' ? '3-Point Contest' : 'Dunk Contest'}</h1><small>All-Star Saturday · Field best {best}</small></div><button className="ghost" onClick={onClose}>{done ? 'Done' : 'Leave'}</button></header>
      <section className="section">
        <div className="card col center"><small className="dim">Your score</small><b className="huge">{score}</b>
          {kind === 'three' ? <div className="racks">{[0, 1, 2, 3, 4].map(r => <div key={r}>{[0, 1, 2, 3, 4].map(i => { const j = r * 5 + i; return <i key={i} className={`${i === 4 ? 'mb ' : ''}${j < shots.length ? (shots[j] ? 'ok' : 'no') : ''}`} />; })}</div>)}</div>
            : <div className="teamline">{shots.map((s, i) => <span key={i} className="pill">{s}</span>)}</div>}
        </div>
        {done ? <div className="card col center"><b>{score > best ? '🏆 You win it!' : `Short by ${best - score + 1}`}</b><small className="dim">Field: {[...field].sort((a, b) => b - a).join(' · ')}</small><button className="primary" onClick={onClose}>Back</button></div>
          : kind === 'three' ? <div className="card col"><small className="dim">Rack {Math.floor(shots.length / 5) + 1} · {shots.length % 5 === 4 ? 'Money ball (2)' : `Ball ${shots.length % 5 + 1}`}</small>
            {shots.length < max && <Meter key={shots.length} speed={2.6 + Math.floor(shots.length / 5) * 0.4} sweet={20} onStop={three} label="Shoot" />}</div>
          : pick === null ? <div className="card col"><small className="dim">Dunk {shots.length + 1} of 3 · pick one</small>
            <div className="cplays">{DUNKS.map(([n, r, b], i) => <button key={n} onClick={() => setPick(i)}><b>{n}</b><small>{r} · up to {b}</small></button>)}</div></div>
          : shots.length < max && <div className="card col"><small className="dim">{DUNKS[pick][0]} · time the takeoff</small><Meter speed={DUNKS[pick][3]} sweet={DUNKS[pick][4]} onStop={dunk} label="Jump" /></div>}
      </section>
    </main>
  );
}

/** Fan and media posts. */
export function Feed({ c, n }: { c: Career; n?: number }) {
  const f = (c.fun?.feed ?? []).slice(0, n ?? 40);
  if (!f.length) return n ? null : <p className="dim">No posts yet. Play some games.</p>;
  return <div className="feed">{f.map((p, i) => (
    <div key={i} className={`post ${p.tone > 0 ? 'up' : p.tone < 0 ? 'down' : ''}`}><div><b>{p.who}</b> <small className="dim">{p.handle.startsWith('@media') ? 'Media' : p.handle}</small></div><span>{p.text}</span></div>
  ))}</div>;
}
export function FeedCard({ c, go }: { c: Career; go: () => void }) {
  if (c.job || !c.fun?.feed?.length) return null;
  return <div className="card col"><div className="teamline"><b>Feed</b><button className="ghost sm" onClick={go}>All ›</button></div><Feed c={c} n={2} /></div>;
}

/** Weekly MVP ladder. */
export function MvpCard({ c }: { c: Career }) {
  const m = c.fun?.mvp;
  if (c.job || !m || !m.top.length || c.league.phase === 'done') return null;
  return (
    <div className="card col">
      <div className="teamline"><b>{m.label}</b><span className="dim">{m.rank && m.rank <= 30 ? `You: #${m.rank}` : 'Not in the race'}</span></div>
      <ol className="ladder">{m.top.map(([id, name, v]) => <li key={id} className={id === 'me' ? 'me' : ''}><span>{name}</span><small className="dim">{v}</small></li>)}</ol>
    </div>
  );
}

/** Trophies, contest wins and the achievement grid. */
export function TrophyRoom({ c }: { c: Career }) {
  const aw = c.player.aw ?? [], got = c.fun?.ach ?? {};
  const counts = new Map<string, number[]>();
  for (const [y, k] of aw) counts.set(k, [...(counts.get(k) ?? []), y]);
  const titles = c.history.filter(h => h.result === 'Champion');
  return (
    <div className="col trophy">
      <h2>Trophy case</h2>
      {!counts.size && !titles.length ? <p className="dim">Empty for now. Go win something.</p> : <div className="shelf">
        {titles.length > 0 && <div className="tro gold"><span>🏆</span><b>{titles.length}× Champion</b><small className="dim">{titles.map(h => h.season).join(', ')}</small></div>}
        {[...counts].map(([k, ys]) => <div key={k} className="tro"><span>{k === 'MVP' || k === 'FMVP' ? '🥇' : k === 'DNK' ? '🔥' : k === 'TPC' ? '🎯' : k === 'AS' ? '⭐' : '🏅'}</span><b>{ys.length > 1 ? `${ys.length}× ` : ''}{HONOR[k] ?? k}</b><small className="dim">Y{ys.join(', Y')}</small></div>)}
      </div>}
      <h2>Achievements <small className="dim">{Object.keys(got).length}/{FN.ACH.length}</small></h2>
      <div className="achgrid">{FN.ACH.map(a => <div key={a.id} className={`ach ${got[a.id] ? 'on' : ''}`}><b>{got[a.id] ? a.name : '???'}</b><small>{a.desc}</small></div>)}</div>
      {!!c.fun?.sigs?.length && <><h2>Signature moves</h2><div className="achgrid">{FN.SIGS.filter(s => c.fun!.sigs!.includes(s.id)).map(s => <div key={s.id} className="ach on sig"><b>{s.name}</b><small>{s.desc}</small></div>)}</div></>}
    </div>
  );
}

/** Push back on a contract offer. */
export function Haggle({ c, which, bump }: { c: Career; which: string; bump: () => void }) {
  const n = c.neg?.which === which && c.neg.s === c.season ? c.neg : undefined;
  return (
    <div className="haggle">
      {n?.msg && <small className={n.msg.includes('walk') ? 'neg' : 'gmet'}>{n.msg}</small>}
      {!n?.done && <div className="actions"><small className="dim">Counter:</small>{[0.05, 0.1, 0.2].map(p => <button key={p} className="sm" onClick={e => { e.stopPropagation(); negotiate(c, which, p); bump(); }}>+{p * 100}%</button>)}</div>}
    </div>
  );
}
