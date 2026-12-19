import { useState } from 'react';
import { TRADE_NEED, type Career } from '../career/career';
import { capRoom, coachCandidates, faTerms, hireCoach, jobTeam, moveInRotation, ROLE, setStyle, signFa, waive } from '../career/job';
import { ovr } from '../sim/generate';
import { money } from '../world/finance';
import { bigBoard, draftOrder } from '../world/prospects';
import { ensurePicks, evalTrade, execTrade, pickKey, pickLabel } from '../world/trades';
import { payroll, playersOf, type WPlayer } from '../world/world';
import { answerEvent, answerOffer, extendNow, extendTerms, FOCUS, goalState, officeOf, scout, scoutNext, scoutRead, setFocus, setPlan } from '../career/office';
import type { Defense } from '../sim/types';

type GmTab = 'roster' | 'trade' | 'fa' | 'coach' | 'draft';
const sty = (v: number) => (v > 0.25 ? 'High' : v < -0.25 ? 'Low' : 'Balanced');
const ctr = (p: WPlayer) => (p.c ? `${money(p.c.amt)} × ${p.c.yrs}` : '–');

/** Front office or bench: the tools for the user's job. */
export function JobPanel({ c, onChange }: { c: Career; onChange: () => void }) {
  const j = c.job!, t = jobTeam(c), lg = c.league, r = lg.rec[t.id], o = officeOf(c);
  return (
    <>
      <div className="card col">
        <div className="teamline"><span className="dot" style={{ background: t.color }} /><b>{ROLE[j.role]}</b><small className="dim">{j.yrs} yr{j.yrs === 1 ? '' : 's'} left · {money(j.salary)}/yr</small></div>
        <small className="dim">Owner expects about {j.exp} wins{r ? ` · on pace for ${Math.round((r.w / Math.max(1, r.w + r.l)) * 82)}` : ''}</small>
        <div className="teamline"><small className="dim">Job security</small><small className={j.sec < 30 ? 'neg' : 'dim'}>{j.sec >= 70 ? 'Safe' : j.sec >= 45 ? 'Stable' : j.sec >= 25 ? 'Warm seat' : 'Hot seat'}</small></div>
        <div className="meter"><i style={{ width: `${j.sec}%`, background: j.sec < 30 ? '#ff8f8f' : undefined }} /></div>
        <div className="teamline"><small className="dim">Locker room</small><small className={o.chem < 40 ? 'neg' : 'dim'}>{o.chem >= 75 ? 'Tight-knit' : o.chem >= 55 ? 'Good' : o.chem >= 40 ? 'Uneasy' : 'Fractured'} · {Math.round(o.chem)}</small></div>
        <div className="meter"><i style={{ width: `${o.chem}%`, background: o.chem < 40 ? '#ff8f8f' : '#6aa8ff' }} /></div>
      </div>
      {o.goals.length > 0 && <div className="card col">
        <div className="teamline"><b>Owner's goals</b><small className="dim">+4 security each, -3 if missed</small></div>
        {o.goals.map(g => { const st = goalState(c, g); return <div key={g.k} className="teamline"><small className={st.met ? 'gmet' : ''}>{st.met ? '✓' : '○'} {g.label}</small><small className="dim">{st.v}</small></div>; })}
      </div>}
      {j.role === 'coach' ? <CoachTools c={c} onChange={onChange} /> : <GmTools c={c} onChange={onChange} />}
    </>
  );
}

function CoachTools({ c, onChange }: { c: Career; onChange: () => void }) {
  const t = jobTeam(c), co = t.coach!, lt = c.league.teams[c.teamIdx];
  const live = c.step === 'job';
  const o = officeOf(c);
  return (
    <>
      {live && <div className="card col">
        <h3>Practice focus <small>· this week</small></h3>
        <div className="seg wrap">{FOCUS.map(([k, n]) => <button key={k} className={o.focus === k ? 'on' : ''} onClick={() => { setFocus(c, k); onChange(); }}>{n}</button>)}</div>
        <small className="dim">{FOCUS.find(f => f[0] === o.focus)![2]}</small>
      </div>}
      {live && <ScoutCard c={c} onChange={onChange} />}
      <div className="card col">
        <h3>Style</h3>
        {([['pace', 'Pace'], ['three', 'Three-point volume'], ['youth', 'Play the kids']] as const).map(([k, n]) => (
          <label key={k} className="slider"><span>{n} <small className="dim">{sty(co[k])}</small></span>
            <input type="range" min={-1} max={1} step={0.1} value={co[k]} onChange={e => { setStyle(c, k, +e.target.value); onChange(); }} /></label>
        ))}
      </div>
      {live && <div className="card col">
        <h3>Rotation <small>· top 5 start, minutes follow the order</small></h3>
        {lt.players.slice(0, 12).map((p, i) => (
          <div key={p.id} className="rot"><span className="dim">{i < 5 ? 'S' : i + 1}</span><b>{p.name}</b><small className="dim">{p.pos} · {ovr(p)}{p.inj ? ' · INJ' : ''}</small>
            <button disabled={i === 0} onClick={() => { moveInRotation(c, p.id, -1); onChange(); }}>↑</button>
            <button disabled={i === lt.players.length - 1} onClick={() => { moveInRotation(c, p.id, 1); onChange(); }}>↓</button></div>
        ))}
      </div>}
    </>
  );
}

function GmTools({ c, onChange }: { c: Career; onChange: () => void }) {
  const [tab, setTab] = useState<GmTab>('roster');
  const [msg, setMsg] = useState<string | null>(null);
  const w = c.world, t = jobTeam(c);
  const run = (f: () => string | null | undefined) => { setMsg(f() ?? null); onChange(); };
  const roster = playersOf(w, t).sort((a, b) => ovr(b) - ovr(a));
  return (
    <>
      <div className="seg">{([['roster', 'Roster'], ['trade', 'Trade'], ['fa', 'FAs'], ['coach', 'Coach'], ['draft', 'Draft']] as [GmTab, string][]).map(([k, n]) => <button key={k} className={tab === k ? 'on' : ''} onClick={() => { setTab(k); setMsg(null); }}>{n}</button>)}</div>
      <small className="dim">Payroll {money(payroll(w, t))} · Cap {money(w.cba.cap)} · Room {money(capRoom(c))} · {t.roster.length}/15</small>
      {msg && <p className="dim">{msg}</p>}
      {tab === 'roster' && <div className="list">{roster.map(p => (
        <div key={p.id} className="grow"><span className="ovrchip">{ovr(p)}</span><div className="fill"><b>{p.name}</b><small>{p.pos} · {p.age} · {ctr(p)}</small></div>
          {p.c && p.c.yrs <= 1 && c.step === 'job' && (() => { const e = extendTerms(c, p.id); return <button title={e.willing ? `${money(e.ask)} × ${e.yrs}` : 'Not willing yet'} onClick={() => run(() => extendNow(c, p.id))}>Extend</button>; })()}
          <button onClick={() => run(() => waive(c, p.id))}>Waive</button></div>
      ))}</div>}
      {tab === 'trade' && <TradeDesk c={c} onDone={m => run(() => m)} />}
      {tab === 'fa' && <div className="list">{w.fa.map(id => w.players[id]).filter(Boolean).sort((a, b) => ovr(b) - ovr(a)).slice(0, 25).map(p => {
        const f = faTerms(c, p.id);
        return (
          <div key={p.id} className="grow"><span className="ovrchip">{ovr(p)}</span><div className="fill"><b>{p.name}</b><small>{p.pos} · {p.age} · {f.ok ? `${money(f.amt)} · ${f.why}` : f.why}</small></div>
            <button className="primary" disabled={!f.ok} onClick={() => run(() => signFa(c, p.id))}>Sign</button></div>
        );
      })}</div>}
      {tab === 'coach' && <>
        {t.coach && <div className="card col"><b>{t.coach.name}</b><small className="dim">Age {t.coach.age} · {t.coach.w}-{t.coach.l} · Pace {sty(t.coach.pace)} · Threes {sty(t.coach.three)} · Youth {sty(t.coach.youth)}</small></div>}
        <h3>Candidates</h3>
        {coachCandidates(c).map((k, i) => (
          <div key={k.name} className="grow"><div className="fill"><b>{k.name}</b><small>Age {k.age} · Pace {sty(k.pace)} · Threes {sty(k.three)} · Youth {sty(k.youth)}</small></div>
            <button onClick={() => run(() => { hireCoach(c, i); return 'New coach hired.'; })}>Hire</button></div>
        ))}
      </>}
      {tab === 'draft' && <DraftBoard c={c} onChange={onChange} />}
    </>
  );
}

function TradeDesk({ c, onDone }: { c: Career; onDone: (m: string) => void }) {
  const w = c.world, t = jobTeam(c);
  ensurePicks(w);
  const others = w.teams.pro.filter(x => x !== t);
  const [oid, setOid] = useState(others[0].id);
  const [give, setGive] = useState<string[]>([]);
  const [get, setGet] = useState<string[]>([]);
  const o = others.find(x => x.id === oid)!;
  const assets = (tm: typeof t) => [
    ...playersOf(w, tm).sort((a, b) => ovr(b) - ovr(a)).map(p => ({ k: p.id, label: p.name, sub: `${p.pos} · ${ovr(p)} · ${p.age} · ${ctr(p)}` })),
    ...(w.picks ?? []).filter(p => p.own === tm.id).map(p => ({ k: pickKey(p), label: pickLabel(w, p), sub: 'Draft pick' })),
  ];
  const tog = (l: string[], set: (x: string[]) => void, k: string) => set(l.includes(k) ? l.filter(x => x !== k) : [...l, k]);
  const need = TRADE_NEED[c.diff?.trade ?? 'normal'];
  const e = give.length && get.length ? evalTrade(w, t, o, give, get, need) : null;
  const col = (tm: typeof t, l: string[], set: (x: string[]) => void) => (
    <div className="list">{assets(tm).map(a => (
      <label key={a.k} className={`grow chkrow${l.includes(a.k) ? ' on' : ''}`}><input type="checkbox" checked={l.includes(a.k)} onChange={() => tog(l, set, a.k)} /><div className="fill"><b>{a.label}</b><small>{a.sub}</small></div></label>
    ))}</div>
  );
  return (
    <>
      <select className="search" value={oid} onChange={e => { setOid(e.target.value); setGet([]); }}>{others.map(x => <option key={x.id} value={x.id}>{x.name} ({x.mode ?? 'middle'})</option>)}</select>
      {e && <div className={`card col${e.ok ? ' sel' : ''}`}><b>{e.why}</b>{e.ok && <button className="primary" onClick={() => { const r = execTrade(w, t, o, give, get, c.step === 'job' ? c.league : undefined, need); setGive([]); setGet([]); onDone(r.why); }}>Make the trade</button>}</div>}
      <div className="cols2"><div><h3>You send</h3>{col(t, give, setGive)}</div><div><h3>You get</h3>{col(o, get, setGet)}</div></div>
    </>
  );
}

function DraftBoard({ c, onChange }: { c: Career; onChange: () => void }) {
  const w = c.world, j = c.job!;
  const mine = draftOrder(w).filter(x => x.own === j.team).map(x => x.pick);
  const board = bigBoard(w).slice(0, 40);
  const tog = (id: string) => { j.board = j.board.includes(id) ? j.board.filter(x => x !== id) : [...j.board, id]; onChange(); };
  const o = officeOf(c);
  return (
    <>
      <small className="dim">Your picks: {mine.length ? mine.join(', ') : 'none this year'}. Star prospects in priority order; you take the first one still on the board.</small>
      <small className="dim">Scouting reports left this year: <b>{o.scoutPts}</b>. A report reveals a prospect's real ceiling.</small>
      <div className="list">{board.map(x => {
        const k = j.board.indexOf(x.p.id);
        return (
          <button key={x.p.id} className={`grow${k >= 0 ? ' mine' : ''}`} onClick={() => tog(x.p.id)}>
            <span className="dim">#{x.rank}</span><div className="fill"><b>{x.p.name}</b><small>{x.p.pos} · {x.p.age} · {ovr(x.p)} OVR · {x.t.abbr}{o.scouted.includes(x.p.id) ? (() => { const [lo, hi] = scoutRead(c, x.p); return ` · Ceiling ${lo}-${hi}`; })() : ''}</small></div>
            {!o.scouted.includes(x.p.id) && o.scoutPts > 0 && <span className="linkbtn sm" role="button" onClick={e => { e.stopPropagation(); scout(c, x.p.id); onChange(); }}>Scout</span>}
            <b>{k >= 0 ? `★${k + 1}` : '☆'}</b>
          </button>
        );
      })}</div>
    </>
  );
}

/** Between seasons: GMs choose who to re-sign. */
export function JobOffseason({ c, onChange }: { c: Career; onChange: () => void }) {
  const j = c.job!, w = c.world, t = jobTeam(c);
  const exp = playersOf(w, t).filter(p => p.c && p.c.yrs <= 1).sort((a, b) => ovr(b) - ovr(a));
  if (j.role !== 'gm') return <small className="dim">The front office handles contracts and the draft. Set your style and rotation once the season starts.</small>;
  return (
    <>
      <b>Expiring contracts</b>
      {exp.length ? exp.map(p => (
        <label key={p.id} className="chk"><input type="checkbox" checked={j.keep.includes(p.id)} onChange={() => { j.keep = j.keep.includes(p.id) ? j.keep.filter(x => x !== p.id) : [...j.keep, p.id]; onChange(); }} />
          {p.name} · {ovr(p)} OVR · age {p.age} · {p.c!.amt ? money(p.c!.amt) : ''}</label>
      )) : <small className="dim">No expiring deals.</small>}
      <small className="dim">Checked players re-sign at market value (Bird rights let you go over the cap). Set your draft board under Draft.</small>
    </>
  );
}

const DEFS: [Defense, string][] = [['man', 'Man'], ['zone', 'Zone'], ['press', 'Press']];
/** Next opponent: tendencies, their best scorer, and your game plan. */
function ScoutCard({ c, onChange }: { c: Career; onChange: () => void }) {
  const s = scoutNext(c), o = officeOf(c);
  if (!s) return null;
  const same = o.plan.def === s.sug.def && o.plan.pace === s.sug.pace;
  return (
    <div className="card col">
      <h3>Scouting report <small>· {s.home ? 'vs' : '@'} {s.opp.name} ({s.rec})</small></h3>
      <small>{s.notes.length ? s.notes.join(' · ') : 'No glaring tendencies.'}{s.star ? ` · Top scorer: ${s.star.name} (${s.star.ppg.toFixed(1)} ppg)` : ''}</small>
      <small className="dim">Staff says: {s.why}</small>
      <small className="dim">Defense</small>
      <div className="seg">{DEFS.map(([k, n]) => <button key={k} className={o.plan.def === k ? 'on' : ''} onClick={() => { setPlan(c, { def: k }); onChange(); }}>{n}</button>)}</div>
      <small className="dim">Tempo</small>
      <div className="seg">{([[-0.5, 'Slow'], [0, 'Normal'], [0.5, 'Push']] as [number, string][]).map(([k, n]) => <button key={n} className={o.plan.pace === k ? 'on' : ''} onClick={() => { setPlan(c, { pace: k }); onChange(); }}>{n}</button>)}</div>
      {!same && <button className="sm" onClick={() => { setPlan(c, s.sug); onChange(); }}>Use the staff's plan</button>}
    </div>
  );
}

/** Decisions waiting on you: locker room events and trade calls. */
export function JobAlerts({ c, onChange }: { c: Career; onChange: () => void }) {
  const [msg, setMsg] = useState<string | null>(null);
  if (!c.job || c.step !== 'job') return null;
  const o = officeOf(c), w = c.world, off = o.offer;
  const team = off && w.teams.pro.find(t => t.id === off.team);
  const line = (id: string) => { const p = w.players[id]; return p ? `${p.name} · ${p.pos} · ${p.age} · ${ovr(p)} OVR · ${ctr(p)}` : id; };
  return (
    <>
      {o.ev && <div className="card col endp">
        <small className="dim">{c.job.role === 'coach' ? 'Locker room' : 'Front office'}</small>
        <b>{o.ev.text}</b>
        {o.ev.opts.map((x, i) => <button key={i} className="grow pickrow" onClick={() => { answerEvent(c, i); onChange(); }}><div className="gteams"><b>{x.label}</b><small>{x.note}</small></div></button>)}
      </div>}
      {off && team && <div className="card col endp">
        <small className="dim">Trade call · {team.name}</small>
        <b>They want {w.players[off.give[0]]?.name}.</b>
        <small>You send: {off.give.map(line).join(', ')}</small>
        <small>You get: {off.get.map(line).join(', ')}</small>
        <div className="actions"><button className="primary" onClick={() => { setMsg(answerOffer(c, true)); onChange(); }}>Accept</button><button onClick={() => { setMsg(answerOffer(c, false)); onChange(); }}>Decline</button></div>
      </div>}
      {msg && <div className="card"><small>{msg}</small></div>}
    </>
  );
}
