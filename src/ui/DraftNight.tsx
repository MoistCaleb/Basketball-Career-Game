import { useEffect, useState } from 'react';
import { markDraftSeen, potentialGrade, type Career, type DraftPick } from '../career/career';

/** Draft night: picks come in one at a time; it stops for yours. */
export function DraftNight({ c, onClose }: { c: Career; onClose: () => void }) {
  const d = c.draftNight!;
  const picks = d.picks;
  const mine = picks.findIndex(p => p.id === 'me');
  const [shown, setShown] = useState(0);
  const [on, setOn] = useState(true);
  const [stage, setStage] = useState<'clock' | 'pick'>('clock');
  const done = shown >= picks.length;
  const cur = picks[shown] as DraftPick | undefined;
  const pausedForMe = cur?.id === 'me' && stage === 'pick';

  useEffect(() => {
    if (!on || done || pausedForMe) return;
    const t = setTimeout(() => {
      if (stage === 'clock') setStage('pick');
      else { setShown(n => n + 1); setStage('clock'); }
    }, stage === 'clock' ? (cur?.id === 'me' ? 2200 : 700) : shown < 5 ? 1500 : 900);
    return () => clearTimeout(t);
  }, [on, done, stage, shown, pausedForMe, cur]);

  const close = () => { markDraftSeen(c); onClose(); };
  const jump = (n: number) => { setShown(Math.min(n, picks.length)); setStage(n < picks.length ? 'pick' : 'clock'); };
  const round = (n: number) => (n <= picks.length / 2 ? 1 : 2);
  const revealed = picks.slice(0, shown + (stage === 'pick' && !done ? 1 : 0));

  return (
    <main className="lab draftnight">
      <div className="lghead"><button className="ghost back" onClick={close}>‹ Done</button><small>Draft night · Year {d.y}</small></div>
      {!done && cur && (
        <div className={`card col dstage${cur.id === 'me' && stage === 'pick' ? ' me' : ''}`} style={{ borderColor: cur.color }}>
          <small className="dim">Round {round(cur.n)} · Pick {cur.n}</small>
          <div className="teamline"><span className="dot" style={{ background: cur.color }} /><b>The {cur.tname}</b><span className="dim">{stage === 'clock' ? 'are on the clock…' : 'select'}</span></div>
          {stage === 'pick' && (cur.id === 'me'
            ? <><h2 className="dme">YOU. {cur.name}</h2><small>{cur.pos} · {cur.from} · Age {cur.age} · OVR {cur.ovr}</small><button className="primary" onClick={() => { setShown(n => n + 1); setStage('clock'); }}>Walk up to the stage</button></>
            : <><h2>{cur.name}</h2><small className="dim">{cur.pos} · {cur.from} · Age {cur.age} · OVR {cur.ovr} · Potential {potentialGrade(cur.pot)}</small></>)}
        </div>
      )}
      {done && <div className="card col dstage"><b>The draft is over.</b><small className="dim">{d.me && mine < 0 ? 'Your name was never called. A two-way deal is waiting.' : `${picks.length} players drafted.`}</small><button className="primary" onClick={close}>Done</button></div>}
      {!done && <div className="simbar">
        <button onClick={() => setOn(!on)}>{on ? '❚❚ Pause' : '▶ Resume'}</button>
        {mine > shown && <button onClick={() => jump(mine)}>Skip to my pick</button>}
        <button onClick={() => jump(picks.length)}>Skip to end</button>
      </div>}
      <ol className="dlist">{[...revealed].reverse().map(p => (
        <li key={p.n} className={p.id === 'me' ? 'mine' : ''}>
          <span className="dn">{p.n}</span><span className="dot" style={{ background: p.color }} /><span className="dt">{p.team}</span>
          <b>{p.name}</b><small className="dim">{p.pos} · {p.from} · {p.ovr}</small>
        </li>
      ))}</ol>
    </main>
  );
}
