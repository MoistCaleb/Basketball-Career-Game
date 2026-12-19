import { Badges, Legacy, SkillPoints } from './FunViews';
import { TrophyRoom } from './Stim';
import { Timeline, shareCard } from './Timeline';
import { storyOf } from '../career/career';
import { AdvTable, Similar } from './Advanced';
import { careerHighs, careerTotals, contractLabel, gamesPerWeek, requestTrade, scoutGrade, type Career } from '../career/career';
import { HONOR } from '../world/awards';
import { money } from '../world/finance';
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

export type PlayerSub = 'overview' | 'training' | 'ratings' | 'log' | 'career' | 'trophies';
export function PlayerCard({ c, onChange, view = 'overview', setView, onPlayer }: { c: Career; onChange: () => void; view?: PlayerSub; setView?: (v: PlayerSub) => void; onPlayer?: (id: string) => void }) {
  const show = (v: PlayerSub) => !setView || view === v;
  const d = c.dev;
  const p = c.player, s = c.league.stats['me'];
  const t = careerTotals(c);
  return (
    <section className="pcard">
      <div className="phead">
        <div className="ovr"><b>{ovr(p)}</b><small>OVR</small></div>
        <div><h2>#{p.num} {p.name}</h2><small>{p.pos} · {ft(p.height)} · Age {p.age} · Potential {scoutGrade(c)} · {curveHint(d, p.age)}</small></div>
      </div>
      {setView && <div className="seg subnav">{(['overview', 'training', 'ratings', 'log', 'career', 'trophies'] as PlayerSub[]).map(k => <button key={k} className={view === k ? 'on' : ''} onClick={() => setView(k)}>{k === 'log' ? 'Games' : k[0].toUpperCase() + k.slice(1)}</button>)}</div>}
      {show('overview') && <>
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
            {meter('Team chemistry', Math.round(c.story?.chem ?? 55))}
            {meter('Freshness', 100 - Math.round(c.fat ?? 0))}
            {(c.story?.mentor || c.story?.nag) && <small className="dim">{[c.story.mentor && `Mentored by ${c.story.mentor} (faster growth)`, c.story.nag && `Nagging ${c.story.nag.name}: higher injury risk for ${c.story.nag.games} more games`].filter(Boolean).join(' · ')}</small>}
            {<label className="chk"><input type="checkbox" checked={!!c.story?.load} onChange={e => { storyOf(c).load = e.target.checked; onChange(); }} /> Load management: sit out every fourth day (30% less injury risk)</label>}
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
      </>}
      {show('overview') && c.step !== 'retired' && !c.job && <Badges c={c} />}
      {show('overview') && d.injury && <div className="inj">Injured: {d.injury.name} · out about {injuryGames(d.injury, gamesPerWeek(c.level))} more game{injuryGames(d.injury, gamesPerWeek(c.level)) === 1 ? '' : 's'}</div>}
      {show('training') && c.step !== 'retired' && (
        <div className="train">
          <SkillPoints c={c} bump={onChange} />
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
      {show('ratings') && <><h3>Ratings <small>changes this season shown beside each rating</small></h3>
      <Ratings p={p} gains={d.gains} /></>}
      {show('log') && setView && <GameLog c={c} />}
      {show('career') && c.earnings > 0 && <p className="dim">Career earnings {money(c.earnings)}</p>}
      {show('career') && c.history.length === 0 && <p className="dim">Your season lines show up here after your first season.</p>}
      {show('career') && c.history.length > 0 && (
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
          <Legacy c={c} />
          <button className="sm" onClick={() => shareCard(c)}>Share career card</button>
          <Timeline c={c} />
          <AdvTable p={c.world.players.me ?? c.player} />
          {onPlayer && <Similar w={c.world} p={c.world.players.me ?? c.player} onPlayer={onPlayer} />}
        </>
      )}
      {show('trophies') && <TrophyRoom c={c} />}
    </section>
  );
}

/** Every game this season, newest first, plus career highs. */
function GameLog({ c }: { c: Career }) {
  const rows = (c.league.log ?? []).slice().reverse();
  const pct = (m: number, a: number) => (a ? `${m}-${a}` : '–');
  return (
    <>
      <h3>Career highs</h3>
      <div className="highs">{careerHighs(c).map(h => <div key={h.name}><small>{h.name}</small><b>{h.v > 0 && h.name === 'Plus-minus' ? `+${h.v}` : h.v}</b><small className="dim">{h.where}</small></div>)}</div>
      <h3>This season <small>{rows.length} games</small></h3>
      {rows.length ? (
        <div className="scroll">
          <table className="hist">
            <thead><tr><th className="name">Opp</th><th className="name">Result</th><th>MIN</th><th>PTS</th><th>REB</th><th>AST</th><th>STL</th><th>BLK</th><th>TO</th><th>FG</th><th>3P</th><th>FT</th><th>+/-</th></tr></thead>
            <tbody>{rows.map((r, i) => (
              <tr key={i} className={r[20] ? 'po' : ''}>
                <td className="name">{r[2] ? 'vs' : '@'} {r[1]}</td><td className={`name ${r[3] ? 'pos' : 'neg'}`}>{r[3] ? 'W' : 'L'} {r[4]}-{r[5]}</td>
                <td>{Math.round(r[6])}</td><td><b>{r[7]}</b></td><td>{r[8]}</td><td>{r[9]}</td><td>{r[10]}</td><td>{r[11]}</td><td>{r[12]}</td>
                <td>{pct(r[13], r[14])}</td><td>{pct(r[15], r[16])}</td><td>{pct(r[17], r[18])}</td><td className={r[19] > 0 ? 'pos' : r[19] < 0 ? 'neg' : ''}>{r[19] > 0 ? '+' : ''}{r[19]}</td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      ) : <p className="dim">No games played yet this season.</p>}
    </>
  );
}
