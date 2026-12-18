import { useMemo, useState } from 'react';
import { applyStart, ARCHETYPES, BONUS_POINTS, buildPlayer, GROUPS, HEIGHTS, newCareer, potentialGrade, STARTS, type Archetype, type Career, type CreateInput, type Start } from '../career/career';
import { rating } from '../league/league';
import { genWorld, leagueFor } from '../world/world';
import { ovr } from '../sim/generate';
import { POSITIONS, type Pos } from '../sim/types';
import { Ratings } from './PlayerCard';

const ft = (h: number) => `${Math.floor(h / 12)}'${h % 12}"`;

export function CreatePlayer({ onDone, onBack }: { onDone: (c: Career) => void; onBack: () => void }) {
  const [seed] = useState(() => Math.floor(Math.random() * 2 ** 31));
  const [step, setStep] = useState<1 | 2>(1);
  const [start, setStart] = useState<Start>('standard');
  const make = (idx: number) => { const c = newCareer(inp, idx, seed, world); if (start !== 'standard') applyStart(c, start); onDone(c); };
  const [inp, setInp] = useState<CreateInput>({ first: '', last: '', num: 23, pos: 'SG', height: 76, arch: 'shot', alloc: {} });
  const set = (p: Partial<CreateInput>) => setInp(x => ({ ...x, ...p }));
  const used = Object.values(inp.alloc).reduce((a, b) => a + b, 0);
  const { player, potential } = useMemo(() => buildPlayer(inp, seed), [inp, seed]);
  const world = useMemo(() => genWorld((seed * 7 + 1) >>> 0), [seed]);
  const hs = useMemo(() => leagueFor(world, 'hs', 1), [world]);

  const pickPos = (pos: Pos) => {
    const [lo, hi] = HEIGHTS[pos];
    const arch = ARCHETYPES[inp.arch].pos.includes(pos) ? inp.arch : (Object.keys(ARCHETYPES) as Archetype[]).find(a => ARCHETYPES[a].pos.includes(pos))!;
    set({ pos, arch, height: Math.round((lo + hi) / 2) });
  };
  const bump = (k: string, d: number) => {
    const v = (inp.alloc[k] ?? 0) + d;
    if (v < 0 || v > 5 || (d > 0 && used >= BONUS_POINTS)) return;
    set({ alloc: { ...inp.alloc, [k]: v } });
  };

  if (step === 2) return (
    <main className="lab">
      <button className="ghost back" onClick={() => setStep(1)}>‹ Back</button>
      <h1>Choose your high school</h1>
      <p className="dim">Stronger programs win more; weaker ones give you minutes sooner.</p>
      <section className="list">
        {hs.teams.map((t, idx) => ({ t, idx, r: rating(t) })).sort((a, b) => b.r - a.r).map(({ t, idx, r }) => {
          const starter = ovr(t.players[POSITIONS.indexOf(inp.pos)]);
          const role = ovr(player) >= starter ? 'Starter' : ovr(player) >= starter - 6 ? 'Rotation' : 'Bench';
          return (
            <button key={t.id} className="grow pickrow" onClick={() => make(idx)}>
              <span className="dot" style={{ background: t.color }} />
              <div className="gteams"><b>{t.name}</b><small>{hs.confs.find(c => c.teams.includes(t.id))!.name} · Team OVR {Math.round(r)} · Projected role: {role}</small></div>
              <span className="stars">{'★'.repeat(Math.max(1, Math.min(5, Math.round((r - 30) / 4))))}</span>
            </button>
          );
        })}
      </section>
    </main>
  );

  return (
    <main className="lab create">
      <button className="ghost back" onClick={onBack}>‹ Menu</button>
      <h1>Create your player</h1>
      <div className="row2">
        <label>First name<input id="first" value={inp.first} maxLength={16} placeholder="First" onChange={e => set({ first: e.target.value })} /></label>
        <label>Last name<input id="last" value={inp.last} maxLength={16} placeholder="Last" onChange={e => set({ last: e.target.value })} /></label>
      </div>
      <label>Jersey number<input id="num" type="number" inputMode="numeric" min={0} max={99} value={inp.num} onChange={e => set({ num: Math.max(0, Math.min(99, +e.target.value || 0)) })} /></label>
      <div className="field"><span>Position</span>
        <div className="seg">{POSITIONS.map(p => <button key={p} className={p === inp.pos ? 'on' : ''} onClick={() => pickPos(p)}>{p}</button>)}</div>
      </div>
      <label>Height (at 14) <b>{ft(inp.height)}</b>
        <input id="height" type="range" min={HEIGHTS[inp.pos][0]} max={HEIGHTS[inp.pos][1]} value={inp.height} onChange={e => set({ height: +e.target.value })} />
        <small className="dim">Taller: better inside, rebounding and blocks. Shorter: quicker, better handle.</small>
      </label>
      <div className="field"><span>Archetype</span>
        <div className="archs">
          {(Object.keys(ARCHETYPES) as Archetype[]).filter(a => ARCHETYPES[a].pos.includes(inp.pos)).map(a => (
            <button key={a} className={a === inp.arch ? 'card on' : 'card'} onClick={() => set({ arch: a })}>
              <b>{ARCHETYPES[a].label}</b><small>{ARCHETYPES[a].desc}</small>
            </button>
          ))}
        </div>
      </div>
      <div className="field"><span>Skill points <b>{BONUS_POINTS - used} left</b></span>
        {GROUPS.map(g => (
          <div key={g.key} className="stepper">
            <span>{g.label}</span>
            <button onClick={() => bump(g.key, -1)} aria-label={`Less ${g.label}`}>−</button>
            <b>{inp.alloc[g.key] ?? 0}</b>
            <button onClick={() => bump(g.key, 1)} aria-label={`More ${g.label}`}>+</button>
          </div>
        ))}
      </div>
      <section className="card col">
        <h3>Preview <small>OVR {ovr(player)} · Potential {potentialGrade(potential - 6)} to {potentialGrade(potential + 6)} (scout grade)</small></h3>
        <Ratings p={player} />
      </section>
      <section className="col">
        <h3>Starting point</h3>
        <div className="chips">{STARTS.map(([k, n]) => <button key={k} className={start === k ? 'on' : ''} onClick={() => setStart(k)}>{n}</button>)}</div>
        <small className="dim">{STARTS.find(x => x[0] === start)![2]}</small>
      </section>
      {start === 'overseas' || start === 'second'
        ? <button className="primary big" onClick={() => make(0)}>{start === 'overseas' ? 'Start: enter the draft' : 'Start: rookie season'}</button>
        : <button className="primary big" onClick={() => setStep(2)}>Next: choose high school</button>}
    </main>
  );
}
