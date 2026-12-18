import { useState } from 'react';
import type { Career } from '../career/career';
import { careerTotals } from '../career/career';
import { HONOR } from '../world/awards';

const LV = { hs: 'HS', college: 'College', pro: 'Pro' } as const;
const DOT: Record<string, string> = { award: '#ffc23d', big: '#ff8a2a', move: '#6aa8ff', life: '#c48cff', low: '#ff5d5d' };

/** OVR and PPG by season as two lines on one chart, plus the moments of the career. */
export function Timeline({ c }: { c: Career }) {
  const h = c.history;
  const [sel, setSel] = useState<number | null>(null);
  if (h.length < 2) return null;
  const W = 320, H = 130, L = 22, R = 22, T = 10, B = 18;
  const x = (i: number) => L + (i * (W - L - R)) / (h.length - 1);
  const oLo = Math.min(...h.map(r => r.ovr)) - 3, oHi = Math.max(...h.map(r => r.ovr)) + 3;
  const pHi = Math.max(10, ...h.map(r => r.pts)) * 1.1;
  const yo = (v: number) => T + (1 - (v - oLo) / (oHi - oLo)) * (H - T - B);
  const yp = (v: number) => T + (1 - v / pHi) * (H - T - B);
  const path = (f: (i: number) => number) => h.map((_, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${f(i).toFixed(1)}`).join('');
  const s = sel ?? h.length - 1, r = h[s];
  const moments = c.story?.moments ?? [];
  return (
    <div className="timeline">
      <h3>Timeline <small><span style={{ color: 'var(--accent)' }}>━ OVR</span> · <span style={{ color: '#6aa8ff' }}>━ PPG</span></small></h3>
      <svg viewBox={`0 0 ${W} ${H}`} className="tchart" onPointerMove={e => {
        const b = (e.currentTarget as SVGSVGElement).getBoundingClientRect();
        const px = ((e.clientX - b.left) / b.width) * W;
        setSel(Math.max(0, Math.min(h.length - 1, Math.round(((px - L) / (W - L - R)) * (h.length - 1)))));
      }}>
        {h.map((row, i) => i > 0 && row.level !== h[i - 1].level && <line key={i} x1={x(i - 0.5)} x2={x(i - 0.5)} y1={T} y2={H - B} stroke="var(--line)" strokeDasharray="3 3" />)}
        {h.map((row, i) => (i === 0 || row.level !== h[i - 1].level) && <text key={'l' + i} x={x(i)} y={H - 4} className="tlab" textAnchor={i === 0 ? 'start' : x(i) > W - 50 ? 'end' : 'middle'}>{LV[row.level]}</text>)}
        <text x={2} y={yo(oHi - 3) + 3} className="tlab">{oHi - 3}</text>
        <text x={2} y={yo(oLo + 3) + 3} className="tlab">{oLo + 3}</text>
        <text x={W - 2} y={yp(pHi / 1.1) + 3} className="tlab" textAnchor="end">{(pHi / 1.1).toFixed(0)}</text>
        <path d={path(i => yp(h[i].pts))} fill="none" stroke="#6aa8ff" strokeWidth={2} />
        <path d={path(i => yo(h[i].ovr))} fill="none" stroke="var(--accent)" strokeWidth={2} />
        <line x1={x(s)} x2={x(s)} y1={T} y2={H - B} stroke="var(--dim)" strokeWidth={0.5} />
        <circle cx={x(s)} cy={yo(r.ovr)} r={3.5} fill="var(--accent)" />
        <circle cx={x(s)} cy={yp(r.pts)} r={3.5} fill="#6aa8ff" />
      </svg>
      <small className="dim">{LV[r.level]} {r.season} · age {r.age} · {r.team} · OVR {r.ovr} · {r.pts.toFixed(1)} pts · {r.reb.toFixed(1)} reb · {r.ast.toFixed(1)} ast{r.result ? ` · ${r.result}` : ''}</small>
      {moments.length > 0 && <ul className="moments">{[...moments].reverse().map((m, i) => (
        <li key={i}><span className="dot" style={{ background: DOT[m.k] }} /><small className="dim">Age {m.age}</small> {m.text}</li>
      ))}</ul>}
    </div>
  );
}

/** Draws a shareable career card and hands it to the share sheet (or downloads it). */
export async function shareCard(c: Career) {
  const p = c.player, all = careerTotals(c), pro = careerTotals(c, 'pro');
  const peak = Math.max(...c.history.map(h => h.ovr), 0);
  const S = 2, W = 600, H = 800;
  const cv = document.createElement('canvas'); cv.width = W * S; cv.height = H * S;
  const g = cv.getContext('2d')!; g.scale(S, S);
  const acc = '#ff8a2a', dim = '#8a91a0', fg = '#e8eaee';
  g.fillStyle = '#0f1115'; g.fillRect(0, 0, W, H);
  g.fillStyle = acc; g.fillRect(0, 0, W, 8);
  const font = (w: number, s: number) => (g.font = `${w} ${s}px -apple-system, system-ui, sans-serif`);
  const txt = (t: string, x: number, y: number, col = fg, al: CanvasTextAlign = 'left') => { g.fillStyle = col; g.textAlign = al; g.fillText(t, x, y); };
  font(600, 18); txt('CAREER CARD', 40, 60, dim);
  font(800, 44); txt(p.name, 40, 112);
  font(500, 20); txt(`#${p.num} · ${p.pos} · ${[...c.world.teams.pro, ...c.world.teams.college, ...c.world.teams.hs].find(t => t.id === p.team)?.name ?? c.history.at(-1)?.team ?? ''}${p.hof ? ' · Hall of Fame' : ''}`, 40, 146, dim);
  const box = (x: number, y: number, k: string, v: string) => {
    g.fillStyle = '#171a21'; g.beginPath(); g.roundRect(x, y, 160, 92, 14); g.fill();
    font(800, 36); txt(v, x + 80, y + 52, fg, 'center'); font(600, 14); txt(k, x + 80, y + 76, dim, 'center');
  };
  const T = pro.gp ? pro : all;
  [['PEAK OVR', String(peak)], ['PPG', T.pts.toFixed(1)], ['RPG', T.reb.toFixed(1)], ['APG', T.ast.toFixed(1)], ['GAMES', String(T.gp)], ['TITLES', String(all.titles)]]
    .forEach(([k, v], i) => box(40 + (i % 3) * 180, 180 + Math.floor(i / 3) * 110, k, v));
  font(600, 14); txt(pro.gp ? `${pro.seasons} PRO SEASONS` : `${c.history.length} SEASONS`, 40, 420, dim);
  const counts = Object.entries((p.aw ?? []).reduce<Record<string, number>>((a, [, k]) => ((a[k] = (a[k] ?? 0) + 1), a), {}))
    .sort((a, b) => b[1] - a[1]).slice(0, 9);
  font(600, 18);
  counts.forEach(([k, n], i) => txt(`${n > 1 ? n + '× ' : ''}${HONOR[k] ?? k}`, 40, 460 + i * 30, i < 3 ? acc : fg));
  if (!counts.length) txt('No major honors yet', 40, 460, dim);
  // OVR sparkline
  const h = c.history;
  if (h.length > 1) {
    font(600, 14); txt('OVR BY SEASON', 40, 680, dim);
    const lo = Math.min(...h.map(r => r.ovr)), hi = Math.max(...h.map(r => r.ovr)) + 1;
    g.strokeStyle = acc; g.lineWidth = 3; g.beginPath();
    h.forEach((r, i) => { const X = 40 + (i * 520) / (h.length - 1), Y = 760 - ((r.ovr - lo) / (hi - lo)) * 60; i ? g.lineTo(X, Y) : g.moveTo(X, Y); });
    g.stroke();
  }
  font(600, 13); txt('Basketball Career', W - 40, 60, dim, 'right');
  const blob: Blob = await new Promise(r => cv.toBlob(b => r(b!), 'image/png'));
  const file = new File([blob], `${p.name.replace(/\W+/g, '-')}-career.png`, { type: 'image/png' });
  const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean };
  if (nav.canShare?.({ files: [file] })) { try { await nav.share({ files: [file], title: `${p.name} career` }); return; } catch { /* cancelled */ return; } }
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = file.name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}
