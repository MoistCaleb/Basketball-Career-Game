import type { StatLine, Team } from '../sim/types';

export function BoxScore({ teams, box, showMin }: { teams: [Team, Team]; box: Record<string, StatLine>; showMin: boolean }) {
  return (
    <div className="box">
      {teams.map(t => {
        const rows = t.players.filter(p => box[p.id] && (box[p.id].min > 0 || box[p.id].fga || box[p.id].pts || box[p.id].dreb || box[p.id].pf));
        const tot = rows.reduce((a, p) => { const s = box[p.id]; (Object.keys(s) as (keyof StatLine)[]).forEach(k => (a[k] = (a[k] ?? 0) + (s[k] ?? 0))); return a; }, {} as Record<keyof StatLine, number>);
        return (
          <table key={t.id}>
            <thead>
              <tr><th className="name"><span className="dot" style={{ background: t.color }} />{t.abbr}</th>{showMin && <th>MIN</th>}<th>PTS</th><th>REB</th><th>AST</th><th>STL</th><th>BLK</th><th>TO</th><th>FG</th><th>3P</th><th>FT</th><th>PF</th>{showMin && <th>+/-</th>}</tr>
            </thead>
            <tbody>
              {rows.map(p => { const s = box[p.id]; return (
                <tr key={p.id}><td className="name"><b>{p.num}</b> {p.name.split(' ')[1]} <i>{p.pos}</i></td>{showMin && <td>{Math.round(s.min)}</td>}<td>{s.pts}</td><td>{s.oreb + s.dreb}</td><td>{s.ast}</td><td>{s.stl}</td><td>{s.blk}</td><td>{s.tov}</td><td>{s.fgm}-{s.fga}</td><td>{s.tpm}-{s.tpa}</td><td>{s.ftm}-{s.fta}</td><td>{s.pf}</td>{showMin && <td className={(s.pm ?? 0) > 0 ? 'pos' : (s.pm ?? 0) < 0 ? 'neg' : ''}>{s.pm === undefined ? '' : `${s.pm > 0 ? '+' : ''}${s.pm}`}</td>}</tr>
              ); })}
              {rows.length > 0 && (
                <tr className="tot"><td className="name">Total</td>{showMin && <td />}<td>{tot.pts}</td><td>{tot.oreb + tot.dreb}</td><td>{tot.ast}</td><td>{tot.stl}</td><td>{tot.blk}</td><td>{tot.tov}</td><td>{tot.fgm}-{tot.fga}</td><td>{tot.tpm}-{tot.tpa}</td><td>{tot.ftm}-{tot.fta}</td><td>{tot.pf}</td>{showMin && <td />}</tr>
              )}
            </tbody>
          </table>
        );
      })}
    </div>
  );
}
