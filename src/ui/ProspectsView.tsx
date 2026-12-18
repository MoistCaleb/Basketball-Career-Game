import { useState } from 'react';
import type { League } from '../league/league';
import { potentialGrade } from '../career/career';
import { ovr } from '../sim/generate';
import { bigBoard, classRankings, mockDraft } from '../world/prospects';
import type { World } from '../world/world';

type Sub = 'class' | 'board' | 'mock';

/** High school class rankings, the college big board, and a mock draft. */
export function ProspectsView({ w, live, onPlayer }: { w: World; live?: League; onPlayer: (id: string) => void }) {
  const [sub, setSub] = useState<Sub>('class');
  const [grad, setGrad] = useState(w.year);
  const me = w.players.me;
  const name = (id: string, n: string) => <button className="linkbtn" onClick={() => onPlayer(id)}>{n}</button>;
  return (
    <div className="pcard">
      <div className="seg">{(['class', 'board', 'mock'] as Sub[]).map(k => <button key={k} className={sub === k ? 'on' : ''} onClick={() => setSub(k)}>{k === 'class' ? 'HS classes' : k === 'board' ? 'Big board' : 'Mock draft'}</button>)}</div>
      {sub === 'class' && <>
        <div className="chips">{[0, 1, 2, 3].map(k => <button key={k} className={grad === w.year + k ? 'on' : ''} onClick={() => setGrad(w.year + k)}>Class of Y{w.year + k}</button>)}</div>
        <div className="scroll"><table className="hist roster">
          <thead><tr><th>#</th><th className="name">Player</th><th className="name">School</th><th>Pos</th><th>OVR</th><th>Pot</th><th>★</th></tr></thead>
          <tbody>{classRankings(w, grad).slice(0, 50).map(x => (
            <tr key={x.p.id} className={x.p.id === 'me' ? 'mine' : ''}><td>{x.rank}</td><td className="name">{name(x.p.id, x.p.name)}</td><td className="name dim">{x.t.abbr}</td><td>{x.p.pos}</td><td><b>{ovr(x.p)}</b></td><td>{potentialGrade(x.p.pot)}</td><td className="stars">{x.stars}★</td></tr>
          ))}</tbody>
        </table></div>
      </>}
      {sub === 'board' && <>
        <small className="dim">Upperclassmen and likely early entrants. International prospects join on draft night.</small>
        <div className="scroll"><table className="hist roster">
          <thead><tr><th>#</th><th className="name">Player</th><th className="name">College</th><th>Pos</th><th>Age</th><th>OVR</th><th>Pot</th></tr></thead>
          <tbody>{bigBoard(w, me?.lv === 'college').map(x => (
            <tr key={x.p.id} className={x.p.id === 'me' ? 'mine' : ''}><td>{x.rank}</td><td className="name">{name(x.p.id, x.p.name)}</td><td className="name dim">{x.t.abbr}</td><td>{x.p.pos}</td><td>{x.p.age}</td><td><b>{ovr(x.p)}</b></td><td>{potentialGrade(x.p.pot)}</td></tr>
          ))}</tbody>
        </table></div>
      </>}
      {sub === 'mock' && <>
        <small className="dim">Order from {live?.level === 'pro' ? 'current standings' : 'last season'}; traded picks shown with the original team.</small>
        <div className="list">{mockDraft(w, live, me?.lv === 'college').map(x => {
          const t = w.teams.pro.find(y => y.id === x.own)!, o = w.teams.pro.find(y => y.id === x.orig)!;
          return (
            <div key={x.pick} className={`hrow${x.p.id === 'me' ? ' mine' : ''}`}>
              <b>{x.pick}</b><span className="dot" style={{ background: t.color }} /><span>{t.abbr}{x.own !== x.orig ? <small className="dim"> (via {o.abbr})</small> : null}</span>
              <span>{name(x.p.id, x.p.name)} <small className="dim">{x.p.pos} · {x.from.abbr} · {ovr(x.p)} OVR</small></span>
            </div>
          );
        })}</div>
      </>}
    </div>
  );
}
