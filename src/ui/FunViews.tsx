import type { Career } from '../career/career';
import { dismiss, funOf, setInstruction, spendSp } from '../career/career';
import * as FN from '../career/fun';
import type { RatingKey } from '../sim/types';

const RATING_NAME: Record<RatingKey, string> = {
  ins: 'Inside', mid: 'Mid-range', three: 'Three', ft: 'Free throw', pass: 'Passing', handle: 'Handles', oreb: 'Off. reb', dreb: 'Def. reb',
  perD: 'Perimeter D', intD: 'Interior D', stl: 'Steals', blk: 'Blocks', spd: 'Speed', stam: 'Stamina', iq: 'IQ',
};

/** Season recap: shown once when a season ends. */
export function RecapCard({ c, bump }: { c: Career; bump: () => void }) {
  const r = c.fun?.recap;
  if (!r) return null;
  return (
    <div className="card col recap">
      <small className="dim">Season recap · {r.title}</small>
      {r.lines.map((l, i) => <b key={i} className={i ? 'rl' : ''}>{l}</b>)}
      {r.goals.length > 0 && <div className="col">{r.goals.map(g => <small key={g.label} className={g.met ? 'gmet' : 'dim'}>{g.met ? '✓' : '✗'} {g.label}</small>)}</div>}
      {r.badges.length > 0 && <small>New badges: {r.badges.join(', ')}</small>}
      {r.sp > 0 && <small>+{r.sp} skill points to spend (Player › Training)</small>}
      <button className="sm" onClick={() => { dismiss(c, 'recap'); bump(); }}>Close</button>
    </div>
  );
}

/** A big night, front and center until you close it. */
export function Banner({ c, bump }: { c: Career; bump: () => void }) {
  const b = c.fun?.banner;
  if (!b || b.s !== c.season) return null;
  return (
    <div className="card banner"><span>🔥</span><b>{b.text}</b><button className="ghost sm" onClick={() => { dismiss(c, 'banner'); bump(); }}>✕</button></div>
  );
}

/** Season goals with live progress, plus the pre-game instruction. */
export function GoalsCard({ c, bump }: { c: Career; bump: () => void }) {
  const f = funOf(c), lg = c.league, s = lg.stats['me'];
  const t = lg.teams[c.teamIdx], w = lg.rec[t.id]?.w ?? 0;
  const hon = (c.player.aw ?? []).slice(f.awStart ?? 0).map(x => x[1]).filter(k => FN.STAR_HONORS.includes(k));
  if (!f.goals?.length) return null;
  return (
    <div className="card col">
      <div className="teamline"><small className="dim">Season goals</small><small className="dim" style={{ marginLeft: 'auto' }}>2 skill points each · all 3: +2</small></div>
      {f.goals.map(g => {
        const v = FN.goalValue(g, s, w, hon), pct = Math.min(100, (v / g.target) * 100);
        return (
          <div key={g.label} className="bar"><span>{g.label}</span><i><em style={{ width: `${pct}%`, background: pct >= 100 ? '#40c86e' : 'var(--accent)' }} /></i><b>{g.k === 'star' ? (v ? '✓' : '–') : g.k === 'wins' ? v : v.toFixed(1)}</b><small className="dim" /></div>
        );
      })}
      <small className="dim">Game plan</small>
      <div className="chips">{FN.INSTRUCTIONS.map(([k, n]) => <button key={n} className={f.ins === k ? 'on' : ''} onClick={() => { setInstruction(c, k); bump(); }}>{n}</button>)}</div>
      <small className="dim">{FN.INSTRUCTIONS.find(x => x[0] === f.ins)?.[2]}</small>
    </div>
  );
}

export function HotTag({ c }: { c: Career }) {
  const h = c.fun?.hot ?? 0, l = FN.hotLabel(h);
  if (!l) return null;
  return <span className={`hot ${h > 0 ? 'up' : 'down'}`}>{h > 0 ? '🔥' : '🧊'} {l}</span>;
}

export function Badges({ c }: { c: Career }) {
  const f = funOf(c);
  return (
    <div className="col">
      <h3>Badges <small>earned at season's end from what you actually do</small></h3>
      <div className="badges">{FN.BADGES.map(b => {
        const t = f.badges[b.id] ?? 0;
        return (
          <div key={b.id} className={`badge${t ? '' : ' off'}`} style={{ borderColor: t ? FN.TIER_COLOR[t] : undefined }}>
            <b style={{ color: t ? FN.TIER_COLOR[t] : undefined }}>{b.name}</b>
            <small>{t ? FN.TIER[t] : 'Locked'} · {b.what} {b.id === 'sniper' ? b.tiers.map(x => `${Math.round(x * 100)}%`).join('/') : b.id === 'iron' ? b.tiers.map(x => `${Math.round(x * 100)}%`).join('/') : b.tiers.join('/')}</small>
          </div>
        );
      })}</div>
    </div>
  );
}

export function SkillPoints({ c, bump }: { c: Career; bump: () => void }) {
  const f = funOf(c);
  return (
    <div className="col">
      <h3>Skill points <small>{f.sp} to spend · earn them with season goals</small></h3>
      {f.sp > 0 && <div className="sp">{(Object.keys(RATING_NAME) as RatingKey[]).map(k => {
        const v = c.player.r[k], cost = FN.spCost(v);
        return <button key={k} disabled={f.sp < cost || v >= 99} onClick={() => { spendSp(c, k); bump(); }}><span>{RATING_NAME[k]}</span><b>{v}</b><small>+1 · {cost} SP</small></button>;
      })}</div>}
    </div>
  );
}

/** Where you stand all-time: résumé rank and career scoring rank among pros. */
export function Legacy({ c }: { c: Career }) {
  const me = c.world.players.me ?? c.player;
  if (!me.h?.some(r => r[1] === 2)) return null;
  const L = FN.legacy(c.world, me), P = FN.careerRecordRank(c.world, me, 5);
  return (
    <div className="card col">
      <small className="dim">Legacy</small>
      <b>#{L.rank} all-time résumé{L.next ? <small className="dim"> · next to pass: {L.next}</small> : <small className="dim"> · the greatest ever</small>}</b>
      {P.rank > 0 && <small>#{P.rank} in career points ({P.total.toLocaleString()}){P.next ? ` · ${(P.nextVal - P.total + 1).toLocaleString()} more to pass ${P.next}` : ' · the all-time leader'}</small>}
    </div>
  );
}

/** Playoff series: where it stands and what's at stake tonight. */
export function SeriesCard({ c, teamId }: { c: Career; teamId: string }) {
  const lg = c.league;
  if (lg.phase !== 'conf' && lg.phase !== 'playoffs') return null;
  let found: { s: import('../league/league').Series; rd: string; br: string } | undefined;
  for (const b of lg.brackets) b.rounds.forEach((r, i) => { for (const s of r) if (s.a === teamId || s.b === teamId) found = { s, rd: b.roundNames[i], br: b.name }; });
  if (!found) return null;
  const { s, rd } = found, mineA = s.a === teamId;
  const w = mineA ? s.wa : s.wb, l = mineA ? s.wb : s.wa, oppId = mineA ? s.b : s.a;
  const opp = lg.teams.find(t => t.id === oppId);
  const over = Math.max(s.wa, s.wb) >= s.need;
  const stake = over ? (w > l ? `Series won ${w}-${l}` : `Eliminated ${l}-${w}`)
    : s.need === 1 ? 'Win or go home'
    : w === s.need - 1 && l === s.need - 1 ? `Game ${2 * s.need - 1}. Everything on the line.`
    : l === s.need - 1 ? 'Elimination game'
    : w === s.need - 1 ? 'Close-out chance'
    : w === l ? `Series tied ${w}-${l}` : w > l ? `You lead ${w}-${l}` : `You trail ${w}-${l}`;
  const hot = !over && (l === s.need - 1 || w === s.need - 1);
  return (
    <div className={`card col${hot ? ' banner' : ''}`}>
      <small className="dim">{rd}{s.need > 1 ? ` · best of ${2 * s.need - 1}` : ''}</small>
      <div className="teamline"><b>vs {opp?.name ?? 'TBD'}</b>{!over && s.need > 1 && <span className="dim">Game {w + l + 1}</span>}</div>
      <b style={{ color: hot ? '#ffc23d' : undefined }}>{stake}</b>
    </div>
  );
}

/** This week's power rankings: your spot and the top five. */
export function PowerCard({ c, teamId }: { c: Career; teamId: string }) {
  const pr = c.fun?.pr, lg = c.league;
  if (!pr || lg.phase !== 'regular') return null;
  const r = pr.ranks.indexOf(teamId) + 1, p = pr.prev ? pr.prev.indexOf(teamId) + 1 : 0;
  if (r === 0) return null;
  const mv = p ? p - r : 0;
  return (
    <div className="card col">
      <div className="teamline"><small className="dim">Power rankings</small><b style={{ marginLeft: 'auto' }}>#{r}</b>{mv !== 0 && <small style={{ color: mv > 0 ? '#40c86e' : '#ff5d5d' }}>{mv > 0 ? '▲' : '▼'}{Math.abs(mv)}</small>}</div>
      <small className="dim">{pr.ranks.slice(0, 5).map((id, i) => `${i + 1}. ${lg.teams.find(t => t.id === id)?.abbr}`).join('  ')}</small>
    </div>
  );
}
