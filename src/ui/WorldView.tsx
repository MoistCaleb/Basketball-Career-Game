import { useState } from 'react';
import { potentialGrade } from '../career/career';
import { ovr } from '../sim/generate';
import type { Level } from '../sim/types';
import * as F from '../world/finance';
import { pickLabel } from '../world/trades';
import { depth, historyLines, payroll, teamRating, type World, type WPlayer, type WTeam } from '../world/world';
import { Ratings } from './PlayerCard';

const LVL: Record<Level, string> = { hs: 'HS', college: 'College', pro: 'Pro' };
const ft = (h: number) => `${Math.floor(h / 12)}'${h % 12}"`;
const f1 = (n: number) => n.toFixed(1);
const pct = (n: number) => (n ? (n * 100).toFixed(0) : '–');

export function WorldView({ w, myTeam, level }: { w: World; myTeam?: string; level: Level }) {
  const [sub, setSub] = useState<'teams' | 'fa' | 'office'>('teams');
  const [lv, setLv] = useState<Level>(level);
  const [teamId, setTeamId] = useState<string | null>(null);
  const [pid, setPid] = useState<string | null>(null);

  if (pid && w.players[pid]) return <PlayerPage w={w} p={w.players[pid]} onBack={() => setPid(null)} onTeam={id => { setPid(null); setTeamId(id); setSub('teams'); }} />;
  const t = teamId ? Object.values(w.teams).flat().find(x => x.id === teamId) : null;

  return (
    <section className="world">
      <div className="seg">
        {(['teams', 'fa', 'office'] as const).map(k => <button key={k} className={sub === k ? 'on' : ''} onClick={() => { setSub(k); setTeamId(null); }}>{k === 'teams' ? 'Teams' : k === 'fa' ? 'Free agents' : 'League office'}</button>)}
      </div>
      {sub === 'teams' && !t && <>
        <div className="seg">{(['pro', 'college', 'hs'] as Level[]).map(l => <button key={l} className={lv === l ? 'on' : ''} onClick={() => setLv(l)}>{LVL[l]}</button>)}</div>
        <TeamList w={w} lv={lv} mine={myTeam} onPick={setTeamId} />
      </>}
      {sub === 'teams' && t && <TeamPage w={w} t={t} onBack={() => setTeamId(null)} onPlayer={setPid} />}
      {sub === 'fa' && <Roster w={w} ps={w.fa.map(id => w.players[id]).filter(Boolean).sort((a, b) => ovr(b) - ovr(a)).slice(0, 60)} pro onPlayer={setPid} />}
      {sub === 'office' && <Office w={w} />}
    </section>
  );
}

function TeamList({ w, lv, mine, onPick }: { w: World; lv: Level; mine?: string; onPick: (id: string) => void }) {
  const rows = w.teams[lv].map(t => ({ t, r: teamRating(w, t), pay: payroll(w, t) })).sort((a, b) => b.r - a.r);
  const cap = w.cba.cap;
  return (
    <div className="list">
      {rows.map(({ t, r, pay }, i) => (
        <button key={t.id} className={`grow pickrow${t.id === mine ? ' mine' : ''}`} onClick={() => onPick(t.id)}>
          <span className="rank dim">{i + 1}</span><span className="dot" style={{ background: t.color }} />
          <div className="gteams"><b>{t.name}</b><small>Team OVR {Math.round(r)}{lv === 'pro' && ` · Payroll ${F.money(pay)}${pay > F.taxLine(w.cba) ? ' · Tax' : pay > cap ? ' · Over cap' : ''}`}</small></div>
        </button>
      ))}
    </div>
  );
}

function TeamPage({ w, t, onBack, onPlayer }: { w: World; t: WTeam; onBack: () => void; onPlayer: (id: string) => void }) {
  const ps = depth(w, t) as WPlayer[];
  const pro = t.lv === 'pro';
  const pay = payroll(w, t), cap = w.cba.cap, tax = F.taxLine(w.cba);
  const max = Math.max(tax * 1.15, pay);
  return (
    <div className="pcard">
      <button className="ghost back" onClick={onBack}>‹ Teams</button>
      <div className="phead"><span className="dot big" style={{ background: t.color }} /><div><h2>{t.name}</h2><small>Team OVR {Math.round(teamRating(w, t))} · {ps.length} players</small></div></div>
      {pro && (
        <div className="card col">
          <h3>Payroll {F.money(pay)} <small>· Cap {F.money(cap)} · Tax {F.money(tax)}</small></h3>
          <div className="capbar"><em style={{ width: `${(pay / max) * 100}%`, background: pay > tax ? '#ff6b6b' : pay > cap ? '#ffd23f' : '#7fd99a' }} /><i style={{ left: `${(cap / max) * 100}%` }} /><i className="tax" style={{ left: `${(tax / max) * 100}%` }} /></div>
          <small className="dim">{pay > tax ? `${F.money(pay - tax)} into the luxury tax` : pay > cap ? `${F.money(tax - pay)} under the tax` : `${F.money(cap - pay)} in cap space`}</small>
        </div>
      )}
      <Roster w={w} ps={ps} pro={pro} onPlayer={onPlayer} starters />
      {pro && <>
        <h3>Draft picks</h3>
        <div className="chips picks">{(w.picks ?? []).filter(p => p.own === t.id).sort((a, b) => a.y - b.y || a.r - b.r).map(p => <span key={`${p.y}${p.r}${p.orig}`} className={p.orig !== t.id ? 'via' : ''}>{pickLabel(w, p)}</span>)}</div>
        {(w.picks ?? []).some(p => p.orig === t.id && p.own !== t.id) && <small className="dim">Traded away: {(w.picks ?? []).filter(p => p.orig === t.id && p.own !== t.id).map(p => `Y${p.y} ${p.r === 1 ? '1st' : '2nd'} → ${w.teams.pro.find(x => x.id === p.own)?.abbr}`).join(', ')}</small>}
      </>}
    </div>
  );
}

function Roster({ w, ps, pro, onPlayer, starters }: { w: World; ps: WPlayer[]; pro: boolean; onPlayer: (id: string) => void; starters?: boolean }) {
  if (!ps.length) return <p className="dim">Nobody here.</p>;
  return (
    <div className="scroll">
      <table className="hist roster">
        <thead><tr><th className="name">Player</th><th>Pos</th><th>Age</th><th>OVR</th>{pro ? <><th>Salary</th><th>Yrs</th></> : <th>Pot</th>}<th>PPG</th></tr></thead>
        <tbody>{ps.map((p, i) => {
          const last = p.h.at(-1);
          return (
            <tr key={p.id} className={[starters && i === 4 ? 'cut' : '', p.id === 'me' ? 'mine' : ''].join(' ')} onClick={() => onPlayer(p.id)}>
              <td className="name"><span className="num">{p.num}</span>{p.name}</td><td>{p.pos}</td><td>{p.age}</td><td><b>{ovr(p)}</b></td>
              {pro ? <><td>{p.c ? F.money(p.c.amt) : '–'}</td><td>{p.c ? `${p.c.yrs}${p.c.kind === 'rookie' ? 'R' : p.c.kind === 'two-way' ? 'TW' : ''}` : '–'}</td></> : <td>{potentialGrade(p.pot)}</td>}
              <td>{last && last[3] ? f1(last[5] / last[3]) : '–'}</td>
            </tr>
          );
        })}</tbody>
      </table>
    </div>
  );
}

function PlayerPage({ w, p, onBack, onTeam }: { w: World; p: WPlayer; onBack: () => void; onTeam: (id: string) => void }) {
  const t = p.team ? Object.values(w.teams).flat().find(x => x.id === p.team) : undefined;
  const h = historyLines(p);
  const drafted = p.dr ? (p.dr[1] ? `Drafted Y${p.dr[0]} · pick ${p.dr[1]}` : `Undrafted Y${p.dr[0]}`) : '';
  const peak = h.reduce((a, x) => Math.max(a, x.o), 0);
  return (
    <section className="pcard">
      <button className="ghost back" onClick={onBack}>‹ Back</button>
      <div className="phead">
        <div className="ovr"><b>{ovr(p)}</b><small>OVR</small></div>
        <div><h2>#{p.num} {p.name}</h2><small>{p.pos} · {ft(p.height)} · Age {p.age}{p.ret ? ` · Retired Y${p.ret}` : ''}{p.age < 27 && !p.ret ? ` · Potential ${potentialGrade(p.pot)}` : ''}</small></div>
      </div>
      <div className="card col">
        {t ? <button className="ghost back" onClick={() => onTeam(t.id)}><span className="dot" style={{ background: t.color }} />{t.name} ›</button> : <span className="dim">{p.ret ? 'Retired' : 'Free agent'}</span>}
        {p.c && <small>Contract: {F.money(p.c.amt)}/yr · {p.c.yrs} yr{p.c.yrs === 1 ? '' : 's'} left · {p.c.kind}</small>}
        {(drafted || p.yos > 0) && <small>{[drafted, p.yos ? `${p.yos} pro season${p.yos === 1 ? '' : 's'}` : '', peak ? `Peak OVR ${peak}` : ''].filter(Boolean).join(' · ')}</small>}
      </div>
      <h3>Career</h3>
      {h.length ? (
        <div className="scroll">
          <table className="hist">
            <thead><tr><th className="name">Year</th><th className="name">Team</th><th>OVR</th><th>GP</th><th>MIN</th><th>PTS</th><th>REB</th><th>AST</th><th>STL</th><th>BLK</th><th>FG%</th><th>3P%</th><th>FT%</th></tr></thead>
            <tbody>{h.slice().reverse().map((x, i) => (
              <tr key={i}><td className="name">Y{x.y} <small className="dim">{LVL[x.lv]}</small></td><td className="name">{x.t}</td><td>{x.o}</td><td>{x.gp}</td><td>{f1(x.min)}</td><td>{f1(x.pts)}</td><td>{f1(x.reb)}</td><td>{f1(x.ast)}</td><td>{f1(x.stl)}</td><td>{f1(x.blk)}</td><td>{pct(x.fg)}</td><td>{pct(x.tp)}</td><td>{pct(x.ft)}</td></tr>
            ))}</tbody>
          </table>
        </div>
      ) : <p className="dim">No seasons played yet.</p>}
      <h3>Ratings</h3>
      <Ratings p={p} />
    </section>
  );
}

function Office({ w }: { w: World }) {
  const c = w.cba;
  const left = c.start + c.len - w.year;
  const terms: [string, string][] = [
    ['Salary cap', F.money(c.cap)], ['Luxury tax line', `${F.money(F.taxLine(c))} (${Math.round(c.taxRatio * 100)}%)`],
    ['Max salary', c.maxPct.map(x => F.money(c.cap * x)).join(' / ')], ['Minimum', `${F.money(F.minSalary(c, 0))} – ${F.money(F.minSalary(c, 10))}`],
    ['Mid-level exception', F.money(F.mle(c))], ['No. 1 pick scale', F.money(F.rookieScale(c, 1))], ['Two-way', F.money(F.twoWay(c))],
  ];
  return (
    <div className="pcard">
      <div className="card col">
        <h3>Collective bargaining agreement <small>· Year {w.year - c.start + 1} of {c.len}{left <= 1 ? ' · expires this summer' : ''}</small></h3>
        <table className="hist terms"><tbody>{terms.map(([k, v]) => <tr key={k}><td className="name dim">{k}</td><td>{v}</td></tr>)}</tbody></table>
        <small className="dim">Max tiers by service: 0–6 / 7–9 / 10+ years.</small>
      </div>
      <h3>Cap history</h3>
      <div className="list">
        {c.hist.slice().reverse().map(x => <div key={x.y} className="hrow"><b>Y{x.y}</b><span>{F.money(x.cap)}</span>{x.note && <small className="dim">{x.note}</small>}</div>)}
      </div>
      {w.champs.length > 0 && <>
        <h3>Champions</h3>
        <div className="list">{w.champs.slice().reverse().slice(0, 30).map(([y, l, n], i) => <div key={i} className="hrow"><b>Y{y}</b><span>{n}</span><small className="dim">{LVL[l]}</small></div>)}</div>
      </>}
      <h3>Transactions</h3>
      {w.log.length ? <ul className="news">{w.log.slice(0, 60).map(([y, s], i) => <li key={i}><b>Y{y}</b> {s}</li>)}</ul> : <p className="dim">Moves show up after the first offseason.</p>}
    </div>
  );
}
