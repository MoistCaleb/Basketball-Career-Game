import { useState } from 'react';
import { lifeOf, myWTeam, setAgent, storyOf, type Career } from '../career/career';
import { portfolio, VENTURES } from '../career/story';
import { AGENTS, buy, fameLabel, ITEMS, marketLabel, resale, sell, signDeal, TAX, upkeep, type Slot } from '../career/life';
import { money } from '../world/finance';

const SLOTS: [Slot, string][] = [['home', 'Homes'], ['car', 'Cars'], ['staff', 'Staff'], ['extra', 'Extras']];
const fx = (it: (typeof ITEMS)[number]) => [it.morale && `+${it.morale} morale`, it.fame && `+${it.fame} fame`, it.dev && `+${Math.round(it.dev * 100)}% development`, it.inj && `-${Math.round(it.inj * 100)}% injury risk`].filter(Boolean).join(' · ');

/** Life: money, fame, agent, endorsements and the store. */
export function LifeView({ c, onChange }: { c: Career; onChange: () => void }) {
  const l = lifeOf(c);
  const [slot, setSlot] = useState<Slot>('home');
  const [err, setErr] = useState<string | null>(null);
  const act = (f: () => string | null | void) => { setErr(f() || null); onChange(); };
  const pro = c.level === 'pro' && c.step !== 'retired';
  const salary = c.job ? c.job.salary : pro ? c.player.c?.amt ?? 0 : 0;
  const ends = l.deals.reduce((a, d) => a + d.amt, 0);
  const fee = AGENTS[l.agent].fee;
  const net = (salary * (1 - fee) + ends * (1 - fee * 2)) * (1 - TAX);
  const up = upkeep(l);
  return (
    <section className="section col">
      <div className="card col">
        <small className="dim">Bank</small>
        <div className="teamline"><b className="big">{money(l.cash)}</b>{l.broke && <span className="neg">Money trouble</span>}</div>
        <div className="highs">
          <div><small>Salary</small><b>{money(salary)}</b></div>
          <div><small>Endorsements</small><b>{money(ends)}</b></div>
          <div><small>Take-home / yr</small><b>{money(net)}</b></div>
          <div><small>Upkeep / yr</small><b className={up > net ? 'neg' : ''}>{money(up)}</b></div>
        </div>
        <small className="dim">After {Math.round(TAX * 100)}% tax and agent fees. Paid at the start of each season.</small>
      </div>

      <div className="card col wideoff">
        <div className="teamline"><b>Fame · {fameLabel(l.fame)}</b><small className="dim">{c.level === 'pro' ? marketLabel(myWTeam(c)) : c.level === 'college' ? 'College' : 'High school'}</small></div>
        <div className="meter"><i style={{ width: `${l.fame}%` }} /></div>
        <small className="dim">Big games, honors and a big market raise it. Fame brings endorsements and better offers.</small>
      </div>

      <h2>Agent</h2>
      <div className="list">{AGENTS.map((a, i) => (
        <button key={a.name} className={`card pick${l.agent === i ? ' sel' : ''}`} disabled={l.agentSet === c.season && l.agent !== i} onClick={() => act(() => setAgent(c, i))}>
          <div className="teamline"><b>{a.name}</b><small className="dim">{Math.round(a.fee * 100)}% fee</small></div><small>{a.desc}</small>
        </button>
      ))}</div>
      {l.agentSet === c.season && <small className="dim">You can change agents again next season.</small>}

      <h2>Endorsements</h2>
      {c.level === 'hs' && <p className="dim">Endorsements open up in college (NIL) and the pros.</p>}
      {l.offers?.map(d => (
        <div key={d.brand} className="card"><div className="fill"><b>{d.brand}</b><small>{money(d.amt)}/yr · {d.yrs} yr{d.yrs > 1 ? 's' : ''}</small></div>
          <button className="primary" onClick={() => act(() => signDeal(l, d.brand))}>Sign</button></div>
      ))}
      {l.deals.map(d => <div key={d.brand} className="card"><div className="fill"><b>{d.brand}</b><small>{money(d.amt)}/yr · {d.yrs} yr{d.yrs > 1 ? 's' : ''} left</small></div><small className="dim">Active</small></div>)}
      {c.level !== 'hs' && !l.offers?.length && !l.deals.length && <p className="dim">No brands calling yet. Build some fame.</p>}

      <h2>Investments <small className="dim">{money(portfolio(c.story))}</small></h2>
      {VENTURES.map(v => { const amt = c.story?.invest[v.id] ?? 0; return (
        <div key={v.id} className="card"><div className="fill"><b>{v.name}</b><small>{v.desc}{amt ? ` · holding ${money(amt)}` : ''}</small></div>
          {[1e5, 1e6, 5e6].filter(x => x <= l.cash).slice(-1).map(x => <button key={x} onClick={() => act(() => { const st = storyOf(c); st.invest[v.id] = (st.invest[v.id] ?? 0) + x; l.cash -= x; })}>+{money(x)}</button>)}
          {amt > 0 && <button onClick={() => act(() => { const st = storyOf(c); l.cash += st.invest[v.id]; delete st.invest[v.id]; })}>Sell</button>}
        </div>
      ); })}
      <small className="dim">Returns land at the start of each season. Some years are ugly.</small>

      {c.story && (c.story.family.partner || c.story.jerseys.length > 0) && <div className="card col"><small className="dim">Family</small>
        <b>{c.story.family.married ? `Married to ${c.story.family.partner}` : c.story.family.partner ? `Dating ${c.story.family.partner}` : 'Single'}{c.story.family.kids ? ` · ${c.story.family.kids} kid${c.story.family.kids > 1 ? 's' : ''}` : ''}</b></div>}

      <h2>Lifestyle</h2>
      <div className="seg">{SLOTS.map(([k, n]) => <button key={k} className={slot === k ? 'on' : ''} onClick={() => setSlot(k)}>{n}</button>)}</div>
      {err && <p className="neg">{err}</p>}
      <div className="list">{ITEMS.filter(it => it.slot === slot).map(it => {
        const own = l.owned.includes(it.id), swap = slot === 'home' || slot === 'car';
        return (
          <div key={it.id} className={`card${own ? ' sel' : ''}`}>
            <div className="fill"><b>{it.name}</b><small>{it.desc}</small>
              <small>{[it.price ? money(it.price) : '', it.upkeep ? `${money(it.upkeep)}/yr` : ''].filter(Boolean).join(' + ') || 'Free'}{fx(it) && ` · ${fx(it)}`}</small></div>
            {own ? (swap ? <small className="dim">Yours</small> : <button onClick={() => act(() => sell(l, it.id))}>{it.price ? `Sell ${money(resale(it))}` : 'Drop'}</button>)
              : <button className="primary" disabled={c.step === 'retired' && !!it.dev} onClick={() => act(() => buy(l, it.id))}>{it.price ? 'Buy' : swap ? 'Switch' : 'Hire'}</button>}
          </div>
        );
      })}</div>

      {!!l.media.length && <div className="wideoff section">
        <h2>Headlines</h2>
        <ul className="news">{l.media.slice(0, 12).map((h, i) => <li key={i} className={h.tone < 0 ? 'neg' : ''}>{h.text}</li>)}</ul>
      </div>}
    </section>
  );
}
