import { careerTotals, contractLabel, gamesPerWeek, requestTrade, scoutGrade, type Career } from '../career/career';
import { HONOR } from '../world/awards';
import { coachStyle } from '../world/world';
import { curveHint, FOCUS_LABEL, injuryGames, INTENSITY, practiceShare, SCHOOL, type Focus, type Intensity, type School } from '../career/dev';
import { GROUPS } from '../career/career';
import { ovr } from '../sim/generate';
import type { Player, RatingKey } from '../sim/types';

const LABEL: Record<RatingKey, string> = {
  ins: 'Inside', mid: 'Mid-range', three: 'Three', ft: 'Free throw', pass: 'Passing', handle: 'Handle', iq: 'IQ',
  perD: 'Perimeter D', intD: 'Interior D', stl: 'Steal', blk: 'Block', oreb: 'Off. reb', dreb: 'Def. reb', spd: 'Speed', stam: 'Stamina',
};
const ft = (h: number) => `${Math.floor(h / 12)}'${h % 12}"`;
const tone = (v: number) => (v >= 80 ? '#7fd99a' : v >= 65 ? '#ffd23f' : v >= 50 ? '#ffb37a' : '#ff8f8f');

export function Ratings({ p, gains }: { p: Player; gains?: Partial<Record<RatingKey, number>> }) {
  return (
    <div className="ratings">
      {GROUPS.map(g => (
        <div key={g.key}>
          <h4>{g.label}</h4>
          {g.keys.map(k => (
            <div key={k} className="bar"><span>{LABEL[k]}</span><i><em style={{ width: `${p.r[k]}%`, background: tone(p.r[k]) }} /></i><b>{p.r[k]}</b>{gains && <small className={(gains[k] ?? 0) > 0 ? 'up' : (gains[k] ?? 0) < 0 ? 'down' : 'flat'}>{(gains[k] ?? 0) > 0 ? `+${gains[k]}` : gains[k] || ''}</small>}</div>
          ))}
        </div>
      ))}
    </div>
  );
}

export function PlayerCard({ c, onChange }: { c: Career; onChange: () => void }) {
  const d = c.dev;
  const p = c.player, s = c.league.stats['me'];
  const t = careerTotals(c);
  return (
    <section className="pcard">
      <div className="phead">
        <div className="ovr"><b>{ovr(p)}</b><small>OVR</small></div>
        <div><h2>#{p.num} {p.name}</h2><small>{p.pos} · {ft(p.height)} · Age {p.age} · Potential {scoutGrade(c)} · {curveHint(d, p.age)}</small></div>
      </div>
      <div className="statrow">
        {[['GP', s?.gp ?? 0], ['MIN', s ? (s.min / s.gp).toFixed(1) : '–'], ['PTS', s ? (s.pts / s.gp).toFixed(1) : '–'], ['REB', s ? (s.reb / s.gp).toFixed(1) : '–'], ['AST', s ? (s.ast / s.gp).toFixed(1) : '–'], ['FG%', s?.fga ? ((s.fgm / s.fga) * 100).toFixed(0) : '–'], ['3P%', s?.tpa ? ((s.tpm / s.tpa) * 100).toFixed(0) : '–']].map(([k, v]) => (
          <div key={k as string}><small>{k}</small><b>{v}</b></div>
        ))}
      </div>
      {c.step !== 'retired' && (() => {
        const m = Math.round(c.morale ?? 60), tr = Math.round(c.trust ?? 50);
        const wt = c.world.teams[c.level].find(x => x.id === c.player.team);
        const meter = (label: string, v: number) => (
          <div className="bar"><span>{label}</span><i><em style={{ width: `${v}%`, background: tone(v + 15) }} /></i><b>{v}</b><small className="dim" /></div>
        );
        return (
          <div className="card col">
            {meter('Morale', m)}
            {meter('Coach trust', tr)}
            <small className="dim">{m < 35 ? 'Unhappy with your role.' : m > 75 ? 'Loving it here.' : 'Content.'} {tr >= 70 ? 'The coach leans on you late in games.' : tr < 35 ? 'The coach has you on a short leash.' : 'Earn more trust with efficient production.'}</small>
            {wt?.coach && <small className="dim">Coach {wt.coach.name} · {coachStyle(wt.coach)}{wt.mode ? ` · Team is ${wt.mode === 'contend' ? 'contending' : wt.mode === 'rebuild' ? 'rebuilding' : 'in the middle'}` : ''}</small>}
            {c.level === 'pro' && <small className="dim">Contract: {contractLabel(c)}</small>}
            {c.level === 'pro' && c.player.c?.kind !== 'two-way' && (
              <button className={c.tradeReq ? 'on sm' : 'sm'} onClick={() => { requestTrade(c, !c.tradeReq); onChange(); }}>{c.tradeReq ? 'Trade requested · withdraw' : 'Request a trade'}</button>
            )}
          </div>
        );
      })()}
      {(p.aw?.length ?? 0) > 0 && (
        <div className="chips picks">{Object.entries((p.aw ?? []).reduce<Record<string, number>>((a, [, k]) => ((a[k] = (a[k] ?? 0) + 1), a), {})).map(([k, n]) => <span key={k} className="via">{n > 1 ? `${n}× ` : ''}{HONOR[k]}</span>)}</div>
      )}
      {d.injury && <div className="inj">Injured: {d.injury.name} · out about {injuryGames(d.injury, gamesPerWeek(c.level))} more game{injuryGames(d.injury, gamesPerWeek(c.level)) === 1 ? '' : 's'}</div>}
      {c.step !== 'retired' && (
        <div className="train">
          <h3>Training <small>{Math.round(practiceShare(c.level, d.school) * 100)}% of practice time on skills{c.level !== 'pro' ? `, ${Math.round((1 - practiceShare(c.level, d.school)) * 100)}% on school` : ''}</small></h3>
          <div className="seg">{(Object.keys(INTENSITY) as Intensity[]).map(k => (
            <button key={k} className={k === d.intensity ? 'on' : ''} onClick={() => { d.intensity = k; onChange(); }}>{INTENSITY[k].label}</button>
          ))}</div>
          <small className="dim">{d.intensity === 'hard' ? 'Faster growth and a rising ceiling, but more injuries.' : d.intensity === 'light' ? 'Fewer injuries, slower growth, and scouts notice the effort.' : 'Steady growth, normal injury risk.'}</small>
          <div className="chips">{(Object.keys(FOCUS_LABEL) as Focus[]).map(f => (
            <button key={f} className={f === d.focus ? 'on' : ''} onClick={() => { d.focus = f; onChange(); }}>{FOCUS_LABEL[f]}</button>
          ))}</div>
          {c.level === 'hs' && <p className="dim">School is mandatory: IQ grows every week, but skills get half the practice time.</p>}
          {c.level === 'college' && (
            <>
              <div className="seg">{(Object.keys(SCHOOL) as School[]).map(k => (
                <button key={k} className={k === d.school ? 'on' : ''} onClick={() => { d.school = k; onChange(); }}>{SCHOOL[k].label}</button>
              ))}</div>
              <p className={d.gpa < 2.2 ? 'gpa warn' : 'gpa'}>GPA <b>{d.gpa.toFixed(2)}</b> · {d.gpa < 2.0 ? 'Ineligible risk: under 2.0 at season’s end can cost your scholarship' : d.gpa < 2.2 ? 'Academic warning' : 'Eligible'}</p>
            </>
          )}
        </div>
      )}
      <h3>Ratings <small>changes this season shown beside each rating</small></h3>
      <Ratings p={p} gains={d.gains} />
      {c.history.length > 0 && (
        <>
          <h3>Career <small>{t.gp} games · {t.pts.toFixed(1)} pts · {t.reb.toFixed(1)} reb · {t.ast.toFixed(1)} ast{t.titles ? ` · ${t.titles} title${t.titles > 1 ? 's' : ''}` : ''}</small></h3>
          <div className="scroll">
            <table className="hist">
              <thead><tr><th className="name">Season</th><th>Age</th><th>OVR</th><th>GP</th><th>MIN</th><th>PTS</th><th>REB</th><th>AST</th><th>Team</th><th className="name">Result</th></tr></thead>
              <tbody>{c.history.map(h => (
                <tr key={h.season}><td className="name"><span className="dot" style={{ background: h.color }} />{h.level === 'hs' ? 'HS' : h.level === 'college' ? 'College' : 'Pro'} {h.season}</td>
                  <td>{h.age}</td><td>{h.ovr}</td><td>{h.gp}</td><td>{h.min.toFixed(1)}</td><td>{h.pts.toFixed(1)}</td><td>{h.reb.toFixed(1)}</td><td>{h.ast.toFixed(1)}</td><td>{h.team} {h.rec}</td><td className="name">{h.result}</td></tr>
              ))}</tbody>
            </table>
          </div>
        </>
      )}
      {c.news.length > 0 && <ul className="news">{c.news.slice(0, 6).map((n, i) => <li key={i}>{n}</li>)}</ul>}
    </section>
  );
}
