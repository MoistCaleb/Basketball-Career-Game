import { careerTotals, potentialGrade, type Career } from '../career/career';
import { GROUPS } from '../career/career';
import { ovr } from '../sim/generate';
import type { Player, RatingKey } from '../sim/types';

const LABEL: Record<RatingKey, string> = {
  ins: 'Inside', mid: 'Mid-range', three: 'Three', ft: 'Free throw', pass: 'Passing', handle: 'Handle', iq: 'IQ',
  perD: 'Perimeter D', intD: 'Interior D', stl: 'Steal', blk: 'Block', oreb: 'Off. reb', dreb: 'Def. reb', spd: 'Speed', stam: 'Stamina',
};
const ft = (h: number) => `${Math.floor(h / 12)}'${h % 12}"`;
const tone = (v: number) => (v >= 80 ? '#7fd99a' : v >= 65 ? '#ffd23f' : v >= 50 ? '#ffb37a' : '#ff8f8f');

export function Ratings({ p }: { p: Player }) {
  return (
    <div className="ratings">
      {GROUPS.map(g => (
        <div key={g.key}>
          <h4>{g.label}</h4>
          {g.keys.map(k => (
            <div key={k} className="bar"><span>{LABEL[k]}</span><i><em style={{ width: `${p.r[k]}%`, background: tone(p.r[k]) }} /></i><b>{p.r[k]}</b></div>
          ))}
        </div>
      ))}
    </div>
  );
}

export function PlayerCard({ c }: { c: Career }) {
  const p = c.player, s = c.league.stats['me'];
  const t = careerTotals(c);
  return (
    <section className="pcard">
      <div className="phead">
        <div className="ovr"><b>{ovr(p)}</b><small>OVR</small></div>
        <div><h2>#{p.num} {p.name}</h2><small>{p.pos} · {ft(p.height)} · Age {p.age} · Potential {potentialGrade(c.potential)}</small></div>
      </div>
      <div className="statrow">
        {[['GP', s?.gp ?? 0], ['MIN', s ? (s.min / s.gp).toFixed(1) : '–'], ['PTS', s ? (s.pts / s.gp).toFixed(1) : '–'], ['REB', s ? (s.reb / s.gp).toFixed(1) : '–'], ['AST', s ? (s.ast / s.gp).toFixed(1) : '–'], ['FG%', s?.fga ? ((s.fgm / s.fga) * 100).toFixed(0) : '–'], ['3P%', s?.tpa ? ((s.tpm / s.tpa) * 100).toFixed(0) : '–']].map(([k, v]) => (
          <div key={k as string}><small>{k}</small><b>{v}</b></div>
        ))}
      </div>
      <Ratings p={p} />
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
