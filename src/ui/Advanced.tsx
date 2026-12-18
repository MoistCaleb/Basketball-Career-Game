import { useState } from 'react';
import { adv, careerBox, rowBox, similar, simScore } from '../world/advanced';
import { LV, type World, type WPlayer } from '../world/world';
import { ovr } from '../sim/generate';

const LVL = { hs: 'HS', college: 'College', pro: 'Pro' } as const;
const pct = (x: number) => (x ? (x * 100).toFixed(1) : '–');
const f1 = (x: number) => x.toFixed(1);
const sgn = (x: number) => `${x > 0 ? '+' : ''}${x.toFixed(1)}`;

/** Season-by-season efficiency and impact. */
export function AdvTable({ p }: { p: WPlayer }) {
  const rows = p.h.filter(r => r[3] > 0);
  if (!rows.length) return null;
  return (
    <>
      <h3>Advanced <small className="dim">TS% true shooting · Impact = est. points per 36 above average</small></h3>
      <div className="scroll"><table className="hist">
        <thead><tr><th className="name">Year</th><th>TS%</th><th>eFG%</th><th>3PAr</th><th>FTr</th><th>PTS/36</th><th>REB/36</th><th>AST/36</th><th>Impact</th></tr></thead>
        <tbody>{rows.slice().reverse().map((r, i) => { const a = adv(rowBox(r)); return (
          <tr key={i}><td className="name">Y{r[0]} <small className="dim">{LVL[LV[r[1]]]}</small></td><td>{pct(a.ts)}</td><td>{pct(a.efg)}</td><td>{pct(a.tpr)}</td><td>{pct(a.ftr)}</td><td>{f1(a.p36)}</td><td>{f1(a.r36)}</td><td>{f1(a.a36)}</td><td className={a.impact >= 0 ? 'pos' : 'neg'}>{sgn(a.impact)}</td></tr>
        ); })}</tbody>
      </table></div>
    </>
  );
}

/** Closest statistical matches, plus a side-by-side compare against anyone. */
export function Similar({ w, p, onPlayer }: { w: World; p: WPlayer; onPlayer: (id: string) => void }) {
  const [cmp, setCmp] = useState<string | null>(null);
  const [q, setQ] = useState('');
  const sim = similar(w, p);
  const found = q.length >= 2 ? Object.values(w.players).filter(x => x !== p && x.name.toLowerCase().includes(q.toLowerCase())).slice(0, 6) : [];
  return (
    <>
      {sim.lv && <>
        <h3>Similar players <small className="dim">{LVL[sim.lv]} careers</small></h3>
        <div className="list">{sim.list.map(({ p: x, d }) => (
          <div key={x.id} className="grow">
            <button className="linkbtn fill" onClick={() => onPlayer(x.id)}><b>{x.name}</b><small className="dim">{x.pos} · {x.ret ? `retired Y${x.ret}` : `age ${x.age}`}{x.hof ? ' · HOF' : ''}</small></button>
            <small className="dim">{simScore(d)}%</small>
            <button className={cmp === x.id ? 'primary' : ''} onClick={() => setCmp(cmp === x.id ? null : x.id)}>Compare</button>
          </div>
        ))}</div>
      </>}
      <h3>Compare</h3>
      <input className="search" placeholder="Search any player…" value={q} onChange={e => setQ(e.target.value)} />
      {found.map(x => <button key={x.id} className="grow" onClick={() => { setCmp(x.id); setQ(''); }}><b>{x.name}</b><small className="dim">{x.pos} · OVR {ovr(x)}</small></button>)}
      {cmp && w.players[cmp] && <Compare w={w} a={p} b={w.players[cmp]} />}
    </>
  );
}

function Compare({ a, b }: { w: World; a: WPlayer; b: WPlayer }) {
  const lvi = Math.max(...[a, b].map(p => p.h.reduce((m, r) => (r[3] > 0 ? Math.max(m, r[1]) : m), 0)));
  const side = (p: WPlayer) => {
    const bx = careerBox(p, lvi), x = adv(bx), g = bx.gp || 1;
    const peak = p.h.filter(r => r[1] === lvi).reduce((m, r) => Math.max(m, r[16]), 0);
    const hon = (k: string) => (p.aw ?? []).filter(h => h[1] === k).length;
    return { seasons: p.h.filter(r => r[1] === lvi && r[3] > 0).length, gp: bx.gp, peak, pts: bx.pts / g, reb: bx.reb / g, ast: bx.ast / g, stl: bx.stl / g, blk: bx.blk / g, ts: x.ts, impact: x.impact, tot: bx.pts, mvp: hon('MVP') + hon('POY'), as: hon('AS'), ch: hon('CH') + hon('NC') + hon('SC') };
  };
  const A = side(a), B = side(b);
  const rows: [string, keyof typeof A, (v: number) => string][] = [
    ['Seasons', 'seasons', String], ['Games', 'gp', String], ['Peak OVR', 'peak', String],
    ['PTS', 'pts', f1], ['REB', 'reb', f1], ['AST', 'ast', f1], ['STL', 'stl', f1], ['BLK', 'blk', f1],
    ['TS%', 'ts', pct], ['Impact', 'impact', sgn], ['Total points', 'tot', v => v.toLocaleString()],
    [lvi === 2 ? 'MVPs' : 'Player of the Year', 'mvp', String], ['All-Star', 'as', String], ['Titles', 'ch', String],
  ];
  return (
    <div className="card col">
      <h3>{LVL[LV[lvi]]} careers</h3>
      <table className="hist cmp"><thead><tr><th className="name">{a.name}</th><th></th><th>{b.name}</th></tr></thead>
        <tbody>{rows.map(([n, k, f]) => { const x = A[k], y = B[k]; return (
          <tr key={n}><td className={`name${x > y ? ' pos' : ''}`}>{f(x)}</td><td className="dim">{n}</td><td className={y > x ? 'pos' : ''}>{f(y)}</td></tr>
        ); })}</tbody>
      </table>
      <small className="dim">{[a, b].map(p => `${p.name}: ${(p.aw ?? []).length ? `${(p.aw ?? []).length} honors` : 'no honors'}${p.hof ? ', Hall of Fame' : ''}`).join(' · ')}</small>
    </div>
  );
}
