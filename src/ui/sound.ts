import { getSettings } from '../settings';

/** Tiny synthesized sound effects (no audio files). Muted from Settings. */
let ctx: AudioContext | null = null;
function ac() {
  if (!getSettings().sound) return null;
  try { ctx ??= new AudioContext(); if (ctx.state === 'suspended') void ctx.resume(); return ctx; } catch { return null; }
}
function noise(a: AudioContext, dur: number) {
  const b = a.createBuffer(1, Math.ceil(a.sampleRate * dur), a.sampleRate), d = b.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  const s = a.createBufferSource(); s.buffer = b; return s;
}
function env(a: AudioContext, peak: number, att: number, dur: number) {
  const g = a.createGain(), t = a.currentTime;
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(peak, t + att); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  g.connect(a.destination); return g;
}
export const sfx = {
  /** net swish: short filtered noise */
  swish() { const a = ac(); if (!a) return; const n = noise(a, 0.25), f = a.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 3200; f.Q.value = 0.8; n.connect(f).connect(env(a, 0.25, 0.02, 0.22)); n.start(); },
  /** rim clank */
  clank() { const a = ac(); if (!a) return; const o = a.createOscillator(); o.type = 'square'; o.frequency.value = 220; o.connect(env(a, 0.06, 0.005, 0.15)); o.start(); o.stop(a.currentTime + 0.16); },
  /** end-of-period horn */
  buzzer() { const a = ac(); if (!a) return; for (const fq of [180, 183]) { const o = a.createOscillator(); o.type = 'sawtooth'; o.frequency.value = fq; o.connect(env(a, 0.08, 0.02, 0.9)); o.start(); o.stop(a.currentTime + 0.95); } },
  /** crowd roar for big moments */
  crowd(len = 1.6) { const a = ac(); if (!a) return; const n = noise(a, len), f = a.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 900; n.connect(f).connect(env(a, 0.3, 0.25, len)); n.start(); },
  /** UI chime: unlocks and level-ups */
  chime() { const a = ac(); if (!a) return; [660, 880, 1320].forEach((fq, i) => { const o = a.createOscillator(); o.type = 'triangle'; o.frequency.value = fq; const g = a.createGain(), t = a.currentTime + i * 0.09; g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.15, t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.4); o.connect(g).connect(a.destination); o.start(t); o.stop(t + 0.45); }); },
};
