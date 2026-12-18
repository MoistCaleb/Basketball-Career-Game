import type { Team } from '../sim/types';
import type { Fx } from './fx';

type XY = [number, number];
export interface CourtState { ids: string[]; pos: Record<string, XY>; ball: [number, number, number]; holder: string | null; }

const FLOOR = '#1a1e26', LINE = '#3b4352', PAINT = '#20252f';

/** Draws a top-down court; vertical when the canvas is taller than wide. */
/** fx: active callouts with age 0..1 */
export function drawCourt(cv: HTMLCanvasElement, st: CourtState | null, teams: [Team, Team], nums: Map<string, number>, fx: { f: Fx; age: number }[] = []) {
  const dpr = window.devicePixelRatio || 1;
  const w = cv.clientWidth, h = cv.clientHeight;
  if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) {
    cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr);
  }
  const ctx = cv.getContext('2d')!;
  const vertical = h > w;
  const L = vertical ? h : w, W = vertical ? w : h;
  const pad = 6;
  const s = Math.min((L - pad * 2) / 94, (W - pad * 2) / 50);
  const ox = vertical ? (w - 50 * s) / 2 : (w - 94 * s) / 2;
  const oy = vertical ? (h - 94 * s) / 2 : (h - 50 * s) / 2;
  const toScreen = ([x, y]: XY): XY => (vertical ? [ox + y * s, oy + x * s] : [ox + x * s, oy + y * s]);

  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, cv.width, cv.height);
  if (vertical) ctx.setTransform(0, s * dpr, s * dpr, 0, ox * dpr, oy * dpr);
  else ctx.setTransform(s * dpr, 0, 0, s * dpr, ox * dpr, oy * dpr);

  ctx.fillStyle = FLOOR; ctx.fillRect(0, 0, 94, 50);
  ctx.strokeStyle = LINE; ctx.lineWidth = 0.25;
  ctx.strokeRect(0, 0, 94, 50);
  ctx.beginPath(); ctx.moveTo(47, 0); ctx.lineTo(47, 50); ctx.stroke();
  ctx.beginPath(); ctx.arc(47, 25, 6, 0, Math.PI * 2); ctx.stroke();
  for (const side of [0, 1]) {
    ctx.save();
    if (side) { ctx.translate(94, 0); ctx.scale(-1, 1); }
    ctx.fillStyle = PAINT; ctx.fillRect(0, 17, 19, 16); ctx.strokeRect(0, 17, 19, 16);
    ctx.beginPath(); ctx.arc(19, 25, 6, -Math.PI / 2, Math.PI / 2); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(0, 3); ctx.lineTo(14, 3); ctx.moveTo(0, 47); ctx.lineTo(14, 47); ctx.stroke();
    const a = Math.asin(22 / 23.75);
    ctx.beginPath(); ctx.arc(5.25, 25, 23.75, -a, a); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(4, 22); ctx.lineTo(4, 28); ctx.stroke();
    ctx.strokeStyle = '#e07b39';
    ctx.beginPath(); ctx.arc(5.25, 25, 0.75, 0, Math.PI * 2); ctx.stroke();
    ctx.restore();
  }

  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  if (!st) return;
  const r = Math.max(9, 1.6 * s);
  ctx.font = `600 ${Math.round(r * 1.05)}px ui-sans-serif, system-ui, -apple-system`;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  st.ids.forEach((id, i) => {
    const p = st.pos[id]; if (!p) return;
    const [x, y] = toScreen(p);
    const home = i < 5, c = teams[home ? 0 : 1].color;
    ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fillStyle = home ? c : '#f2f2f2'; ctx.fill();
    ctx.lineWidth = 2; ctx.strokeStyle = home ? 'rgba(0,0,0,.35)' : c; ctx.stroke();
    if (id === st.holder) { ctx.beginPath(); ctx.arc(x, y, r + 3, 0, Math.PI * 2); ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.5; ctx.stroke(); }
    ctx.fillStyle = home ? '#fff' : '#111';
    ctx.fillText(String(nums.get(id) ?? ''), x, y + 0.5);
  });
  const [bx, by] = toScreen([st.ball[0], st.ball[1]]);
  const hgt = st.ball[2], br = Math.max(3, r * 0.42) * (1 + hgt * 0.09);
  if (hgt > 0.3) { ctx.beginPath(); ctx.arc(bx + hgt * 0.6, by + hgt * 0.9, br * 0.8, 0, Math.PI * 2); ctx.fillStyle = 'rgba(0,0,0,.45)'; ctx.fill(); }
  ctx.beginPath(); ctx.arc(bx, by - hgt * 0.4, br, 0, Math.PI * 2);
  ctx.fillStyle = '#ff8a2a'; ctx.fill();
  ctx.lineWidth = 1; ctx.strokeStyle = '#000'; ctx.stroke();

  // Comic callouts: small accent, pop in then fade.
  for (const { f, age } of fx) {
    const p = typeof f.at === 'string' ? st.pos[f.at] : f.at;
    if (!p) continue;
    const [x, y] = toScreen(p);
    const pop = age < 0.15 ? 0.6 + (age / 0.15) * 0.5 : age < 0.25 ? 1.1 - (age - 0.15) : 1;
    const size = Math.round(Math.max(13, r * 1.35) * (f.scale ?? 1) * pop);
    ctx.save();
    ctx.globalAlpha = age > 0.7 ? 1 - (age - 0.7) / 0.3 : 1;
    ctx.translate(x, y - r * 1.8 - age * r);
    ctx.rotate(f.tilt);
    ctx.font = `${size}px Bangers, "Arial Black", Impact, sans-serif`;
    ctx.lineJoin = 'round'; ctx.lineWidth = Math.max(3, size * 0.22);
    ctx.strokeStyle = '#0b0d11'; ctx.strokeText(f.text, 0, 0);
    ctx.fillStyle = f.color; ctx.fillText(f.text, 0, 0);
    ctx.restore();
  }
}
