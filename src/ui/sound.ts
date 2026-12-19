import { getSettings } from '../settings';

/**
 * All audio is synthesized with WebAudio (no files):
 * sfx with a shared arena reverb, a live crowd bed for games, and a generative lo-fi music loop for menus.
 */
let A: AudioContext | null = null;
let master: GainNode, sfxBus: GainNode, musicBus: GainNode, verb: ConvolverNode, verbSend: GainNode;
let white: AudioBuffer, brown: AudioBuffer;

function init() {
  if (A) return A;
  try { A = new AudioContext(); } catch { return null; }
  const a = A;
  const comp = a.createDynamicsCompressor(); comp.threshold.value = -16; comp.ratio.value = 4; comp.connect(a.destination);
  master = a.createGain(); master.gain.value = 0.9; master.connect(comp);
  sfxBus = a.createGain(); sfxBus.gain.value = 0.8; sfxBus.connect(master);
  musicBus = a.createGain(); musicBus.gain.value = 0; musicBus.connect(master);
  // arena reverb: decaying stereo noise impulse
  verb = a.createConvolver();
  const len = Math.floor(a.sampleRate * 2.2), ir = a.createBuffer(2, len, a.sampleRate);
  for (let ch = 0; ch < 2; ch++) { const d = ir.getChannelData(ch); for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3.2); }
  verb.buffer = ir;
  verbSend = a.createGain(); verbSend.gain.value = 0.35; verbSend.connect(verb).connect(master);
  // noise sources
  const n = a.sampleRate * 3;
  white = a.createBuffer(1, n, a.sampleRate); brown = a.createBuffer(1, n, a.sampleRate);
  const w = white.getChannelData(0), b = brown.getChannelData(0); let last = 0;
  for (let i = 0; i < n; i++) { const r = Math.random() * 2 - 1; w[i] = r; last = (last + 0.02 * r) / 1.02; b[i] = last * 3.5; }
  void renderCrowd(22050).then(() => { if (inGame > 0) { crowdBed.stop(); crowdBed.start(); } });
  return a;
}
/** Context for sound effects, or null when muted. */
function ac() {
  if (!getSettings().sound) return null;
  const a = init(); if (!a) return null;
  if (a.state === 'suspended') void a.resume();
  return a;
}
const noise = (a: AudioContext, buf: AudioBuffer, at: number, dur: number) => { const s = a.createBufferSource(); s.buffer = buf; s.loop = true; s.start(at, Math.random() * 2); s.stop(at + dur); return s; };
const filt = (a: AudioContext, type: BiquadFilterType, f: number, q = 0.7) => { const x = a.createBiquadFilter(); x.type = type; x.frequency.value = f; x.Q.value = q; return x; };
/** Envelope into a bus (with optional reverb send). */
function env(a: AudioContext, peak: number, att: number, hold: number, rel: number, at = a.currentTime, bus: AudioNode = sfxBus, wet = 0) {
  const g = a.createGain();
  g.gain.setValueAtTime(0.0001, at);
  g.gain.linearRampToValueAtTime(peak, at + att);
  g.gain.setValueAtTime(peak, at + att + hold);
  g.gain.exponentialRampToValueAtTime(0.0001, at + att + hold + rel);
  g.connect(bus);
  if (wet) { const s = a.createGain(); s.gain.value = wet; g.connect(s).connect(verbSend); }
  return g;
}
function osc(a: AudioContext, type: OscillatorType, f: number, at: number, dur: number) { const o = a.createOscillator(); o.type = type; o.frequency.setValueAtTime(f, at); o.start(at); o.stop(at + dur); return o; }
const last: Record<string, number> = {};
/** Drop repeats that come too close together. */
const gate = (k: string, gap: number) => { const t = performance.now() / 1000; if (t - (last[k] ?? -9) < gap) return false; last[k] = t; return true; };

export const sfx = {
  swish() {
    const a = ac(); if (!a || !gate('swish', 0.12)) return;
    const t = a.currentTime, bp = filt(a, 'bandpass', 7500, 1.4);
    bp.frequency.setValueAtTime(7500, t); bp.frequency.exponentialRampToValueAtTime(2400, t + 0.25);
    noise(a, white, t, 0.4).connect(filt(a, 'highpass', 1800)).connect(bp).connect(env(a, 0.24, 0.025, 0.05, 0.2, t, sfxBus, 0.5));
  },
  clank() {
    const a = ac(); if (!a || !gate('clank', 0.12)) return;
    const t = a.currentTime;
    const o = osc(a, 'sine', 170, t, 0.25); o.frequency.exponentialRampToValueAtTime(70, t + 0.14); o.connect(env(a, 0.2, 0.003, 0, 0.16, t));
    for (const [fq, v] of [[880, 0.03], [1414, 0.02], [2390, 0.012], [3170, 0.006]] as const) osc(a, 'sine', fq * (0.97 + Math.random() * 0.06), t, 0.6).connect(env(a, v, 0.002, 0, 0.45, t, sfxBus, 0.6));
  },
  dribble() {
    const a = ac(); if (!a || !gate('dribble', 0.22)) return;
    const t = a.currentTime;
    const o = osc(a, 'sine', 110, t, 0.15); o.frequency.exponentialRampToValueAtTime(48, t + 0.08); o.connect(env(a, 0.22, 0.002, 0, 0.09, t, sfxBus, 0.25));
    noise(a, white, t, 0.04).connect(filt(a, 'bandpass', 900, 1)).connect(env(a, 0.05, 0.001, 0, 0.03, t));
  },
  squeak() {
    const a = ac(); if (!a || !gate('squeak', 0.5)) return;
    const t = a.currentTime, f0 = 1700 + Math.random() * 900, d = 0.07 + Math.random() * 0.08;
    const o = osc(a, 'sawtooth', f0, t, d + 0.05); o.frequency.linearRampToValueAtTime(f0 * (1.15 + Math.random() * 0.3), t + d);
    const v = osc(a, 'sine', 38, t, d + 0.05), vg = a.createGain(); vg.gain.value = 60; v.connect(vg).connect(o.frequency);
    o.connect(filt(a, 'bandpass', f0 * 1.2, 4)).connect(env(a, 0.1, 0.01, d * 0.6, 0.04, t, sfxBus, 0.4));
  },
  whistle() {
    const a = ac(); if (!a || !gate('whistle', 0.8)) return;
    const t = a.currentTime, o = osc(a, 'sine', 2950, t, 0.5);
    const trill = osc(a, 'square', 34, t, 0.5), tg = a.createGain(); tg.gain.value = 110; trill.connect(tg).connect(o.frequency);
    o.connect(env(a, 0.06, 0.015, 0.28, 0.08, t, sfxBus, 0.5));
    noise(a, white, t, 0.4).connect(filt(a, 'bandpass', 3000, 3)).connect(env(a, 0.02, 0.015, 0.25, 0.08, t));
  },
  buzzer() {
    const a = ac(); if (!a || !gate('buzzer', 1)) return;
    const t = a.currentTime, lp = filt(a, 'lowpass', 1600); lp.connect(env(a, 0.09, 0.015, 0.75, 0.15, t, sfxBus, 0.8));
    for (const fq of [196, 198.5, 392, 294]) osc(a, 'sawtooth', fq, t, 1).connect(lp);
  },
  /** cheer: a crowd of voices and claps; size 0..1 */
  cheer(size = 0.6) {
    const a = ac(); if (!a || !CROWD.cheer || !gate('cheer', 0.9)) return;
    play(a, CROWD.cheer, 0.35 + size * 0.65, 0.5, 0.92 + Math.random() * 0.16);
  },
  /** "ooooh": voices that fall in pitch (blocks, near misses, losses) */
  ooh() {
    const a = ac(); if (!a || !CROWD.ooh || !gate('ooh', 1.2)) return;
    play(a, CROWD.ooh, 0.8, 0.5, 0.95 + Math.random() * 0.1);
  },
  /** small UI tick */
  tap() {
    const a = ac(); if (!a || !gate('tap', 0.04)) return;
    const t = a.currentTime;
    osc(a, 'sine', 1800, t, 0.05).connect(env(a, 0.025, 0.002, 0, 0.03, t));
  },
  /** soft bell pair: achievements */
  chime() {
    const a = ac(); if (!a) return;
    [784, 1175].forEach((f, i) => bell(a, f, a.currentTime + i * 0.12, 0.08));
  },
  /** rising arpeggio: level up */
  levelUp() {
    const a = ac(); if (!a) return;
    [523, 659, 784, 1047, 1319].forEach((f, i) => bell(a, f, a.currentTime + i * 0.075, 0.07));
  },
  /** brass-ish fanfare + crowd: titles */
  fanfare() {
    const a = ac(); if (!a) return;
    const t = a.currentTime;
    const notes: [number, number, number][] = [[392, 0, 0.18], [523, 0.18, 0.18], [659, 0.36, 0.18], [784, 0.54, 0.9]];
    for (const [f, at, d] of notes) for (const det of [0, 4, -4]) {
      const o = osc(a, 'sawtooth', f, t + at, d + 0.4); o.detune.value = det;
      const lp = filt(a, 'lowpass', 600); lp.frequency.setValueAtTime(600, t + at); lp.frequency.linearRampToValueAtTime(2600, t + at + 0.08);
      o.connect(lp).connect(env(a, 0.035, 0.04, d * 0.7, 0.3, t + at, sfxBus, 0.6));
    }
    setTimeout(() => sfx.cheer(1), 350);
  },
  /** tip-off stinger: boom + riser */
  stinger() {
    const a = ac(); if (!a) return;
    const t = a.currentTime;
    const k = osc(a, 'sine', 90, t, 1); k.frequency.exponentialRampToValueAtTime(32, t + 0.6); k.connect(env(a, 0.5, 0.004, 0.05, 0.7, t, sfxBus, 0.5));
    noise(a, white, t, 0.6).connect(filt(a, 'lowpass', 2500)).connect(env(a, 0.08, 0.002, 0.02, 0.4, t, sfxBus, 0.9));
    sfx.cheer(1);
  },
  /** whoosh: signature moves */
  whoosh() {
    const a = ac(); if (!a) return;
    const t = a.currentTime, bp = filt(a, 'bandpass', 400, 2);
    bp.frequency.setValueAtTime(400, t); bp.frequency.exponentialRampToValueAtTime(4000, t + 0.35);
    noise(a, white, t, 0.5).connect(bp).connect(env(a, 0.16, 0.25, 0, 0.2, t, sfxBus, 0.5));
  },
};
function bell(a: AudioContext, f: number, at: number, v: number) {
  const c = osc(a, 'sine', f, at, 1.2), m = osc(a, 'sine', f * 3.5, at, 1.2), mg = a.createGain();
  mg.gain.setValueAtTime(f * 1.2, at); mg.gain.exponentialRampToValueAtTime(1, at + 0.8);
  m.connect(mg).connect(c.frequency);
  c.connect(env(a, v, 0.004, 0, 0.9, at, sfxBus, 0.6));
}

/** Crowd ambience during games: a calm babble and an excited layer, crossfaded by level 0..1. */
let bed: { calm: GainNode; hot: GainNode; stop: () => void } | null = null;
export const crowdBed = {
  start() {
    const a = ac(); if (!a || bed || !CROWD.calm) return;
    const mk = (buf: AudioBuffer) => {
      const g = a.createGain(); g.gain.value = 0.0001; g.connect(sfxBus);
      const w = a.createGain(); w.gain.value = 0.35; g.connect(w).connect(verbSend);
      const n = a.createBufferSource(); n.buffer = buf; n.loop = true; n.start(0, Math.random() * buf.duration); n.connect(g);
      return { g, n };
    };
    const c = mk(CROWD.calm), h = mk(CROWD.hot ?? CROWD.calm);
    bed = { calm: c.g, hot: h.g, stop: () => { const t = a.currentTime; for (const g of [c.g, h.g]) { g.gain.cancelScheduledValues(t); g.gain.setTargetAtTime(0.0001, t, 0.3); } setTimeout(() => { c.n.stop(); h.n.stop(); }, 1500); } };
    crowdBed.level(0.2);
  },
  level(x: number) {
    if (!bed || !A) return;
    const t = A.currentTime;
    bed.calm.gain.setTargetAtTime(0.16 + 0.12 * (1 - x), t, 0.6);
    bed.hot.gain.setTargetAtTime(Math.max(0.0001, (x - 0.3) * 0.65), t, 0.6);
  },
  stop() { bed?.stop(); bed = null; },
};

// ---------- crowd voices: pre-rendered once from hundreds of synthetic vowel "voices" ----------
const VOWEL: Record<string, [number, number, number]> = { a: [800, 1150, 2900], e: [450, 1700, 2600], i: [320, 2200, 3000], o: [480, 820, 2800], u: [340, 720, 2500] };
type Grain = { t: number; dur: number; f0: number; glide: number; v: string; amp: number; att: number };
const CROWD: { calm?: AudioBuffer; hot?: AudioBuffer; cheer?: AudioBuffer; ooh?: AudioBuffer } = {};
let rendering = false;
async function render(len: number, grains: Grain[], claps: number[], wrap: boolean, sr: number) {
  const extra = wrap ? 1 : 0, o = new OfflineAudioContext(2, Math.ceil((len + extra) * sr), sr);
  const outG = o.createGain(); outG.connect(o.destination);
  const voice = (g: Grain, t0: number) => {
    const src = o.createOscillator(); src.type = 'sawtooth';
    src.frequency.setValueAtTime(g.f0, t0);
    src.frequency.linearRampToValueAtTime(g.f0 * g.glide, t0 + g.dur);
    const vib = o.createOscillator(), vg = o.createGain(); vib.frequency.value = 4 + Math.random() * 3; vg.gain.value = g.f0 * 0.02; vib.connect(vg).connect(src.frequency);
    const env = o.createGain(), pan = o.createStereoPanner(); pan.pan.value = Math.random() * 1.8 - 0.9;
    env.gain.setValueAtTime(0, t0); env.gain.linearRampToValueAtTime(g.amp, t0 + g.att); env.gain.setValueAtTime(g.amp, t0 + g.dur * 0.6); env.gain.linearRampToValueAtTime(0, t0 + g.dur);
    const [f1, f2, f3] = VOWEL[g.v], sh = 0.9 + Math.random() * 0.25;
    for (const [f, gain] of [[f1, 1], [f2, 0.6], [f3, 0.2]] as const) { const bp = o.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = f * sh; bp.Q.value = 7; const fg = o.createGain(); fg.gain.value = gain; src.connect(bp).connect(fg).connect(env); }
    env.connect(pan).connect(outG);
    const st = t0, en = t0 + g.dur + 0.05;
    src.start(st); vib.start(st); src.stop(en); vib.stop(en);
  };
  for (const g of grains) voice(g, g.t);
  // claps: short bright noise bursts
  const nb = o.createBuffer(1, Math.ceil(sr * 0.03), sr), d = nb.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / d.length, 4);
  for (const t of claps) {
    const s = o.createBufferSource(); s.buffer = nb; s.playbackRate.value = 0.8 + Math.random() * 0.5;
    const bp = o.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 1100 + Math.random() * 1400; bp.Q.value = 1.2;
    const g = o.createGain(); g.gain.value = 0.25 + Math.random() * 0.35; const pan = o.createStereoPanner(); pan.pan.value = Math.random() * 1.8 - 0.9;
    s.connect(bp).connect(g).connect(pan).connect(outG); s.start(t);
  }
  let buf = await o.startRendering();
  if (wrap) { // fold the overhang onto the start so the loop is seamless
    const n = Math.ceil(len * sr), cut = new AudioBuffer({ numberOfChannels: 2, length: n, sampleRate: sr });
    for (let ch = 0; ch < 2; ch++) { const src = buf.getChannelData(ch), dst = cut.getChannelData(ch); dst.set(src.subarray(0, n)); for (let i = n; i < src.length; i++) dst[i - n] += src[i]; }
    buf = cut;
  }
  let peak = 0; for (let ch = 0; ch < 2; ch++) for (const v of buf.getChannelData(ch)) peak = Math.max(peak, Math.abs(v));
  if (peak > 0) for (let ch = 0; ch < 2; ch++) { const c = buf.getChannelData(ch); for (let i = 0; i < c.length; i++) c[i] *= 0.9 / peak; }
  return buf;
}
const R = (a: number, b: number) => a + Math.random() * (b - a);
const pick = <T,>(xs: T[]) => xs[Math.floor(Math.random() * xs.length)];
async function renderCrowd(sr: number) {
  if (rendering) return; rendering = true;
  try {
    const V = Object.keys(VOWEL);
    // ooh: everyone at once, falling
    const ooh: Grain[] = Array.from({ length: 120 }, () => ({ t: R(0, 0.18), dur: R(0.9, 1.5), f0: R(180, 340), glide: R(0.62, 0.78), v: pick(['o', 'u', 'o']), amp: R(0.3, 0.7), att: R(0.08, 0.2) }));
    CROWD.ooh = await render(1.8, ooh, [], false, sr);
    // cheer: a burst of rising "yeah"s and "woo"s plus applause
    const cheer: Grain[] = Array.from({ length: 170 }, () => { const t = Math.abs(R(-0.25, 0.5)); return { t, dur: R(0.8, 2.4), f0: R(190, 480), glide: R(1.05, 1.35), v: pick(['a', 'e', 'o', 'u', 'a']), amp: R(0.25, 0.7), att: R(0.08, 0.3) }; });
    CROWD.cheer = await render(3.4, cheer, Array.from({ length: 240 }, () => R(0.3, 3.1)), false, sr);
    // calm: sparse chatter, short syllables at speaking pitch
    const calm: Grain[] = Array.from({ length: 260 }, () => ({ t: R(0, 6), dur: R(0.12, 0.35), f0: R(95, 240), glide: R(0.85, 1.12), v: pick(V), amp: R(0.2, 0.6), att: 0.03 }));
    CROWD.calm = await render(6, calm, Array.from({ length: 10 }, () => R(0, 6)), true, sr);
    if (inGame > 0) crowdBed.start();
    // hot: dense, longer, higher shouts, steady clapping
    const hot: Grain[] = Array.from({ length: 300 }, () => ({ t: R(0, 5), dur: R(0.3, 0.9), f0: R(170, 420), glide: R(0.95, 1.2), v: pick(['a', 'e', 'o', 'a', 'u']), amp: R(0.2, 0.6), att: R(0.05, 0.15) }));
    CROWD.hot = await render(5, hot, Array.from({ length: 180 }, () => R(0, 5)), true, sr);
  } catch (e) { console.warn('crowd render failed', e); }
}
/** Play a pre-rendered clip. */
function play(a: AudioContext, buf: AudioBuffer, vol: number, wet: number, rate = 1) {
  const s = a.createBufferSource(); s.buffer = buf; s.playbackRate.value = rate;
  const g = a.createGain(); g.gain.value = vol * 0.5; g.connect(sfxBus);
  const w = a.createGain(); w.gain.value = wet; g.connect(w).connect(verbSend);
  s.connect(g); s.start();
}
// ---------- music: generative lo-fi beat ----------
const CH: Record<string, number[]> = { M7: [0, 4, 7, 11], m7: [0, 3, 7, 10], m9: [0, 3, 10, 14], M9: [0, 4, 11, 14], d9: [0, 4, 10, 14], m11: [0, 3, 10, 17] };
const PROGS: [number, string][][] = [
  [[2, 'm9'], [7, 'd9'], [0, 'M9'], [9, 'm7']],
  [[5, 'M9'], [4, 'm7'], [2, 'm9'], [0, 'M7']],
  [[9, 'm9'], [5, 'M7'], [0, 'M9'], [7, 'd9']],
  [[0, 'M9'], [9, 'm11'], [5, 'M9'], [7, 'd9']],
  [[4, 'm7'], [9, 'm9'], [2, 'm11'], [7, 'd9']],
];
const PENTA = [0, 2, 4, 7, 9];
const hz = (m: number) => 440 * Math.pow(2, (m - 69) / 12);
let mus: { timer: number; step: number; next: number; key: number; prog: [number, string][]; bar: number; bus: GainNode } | null = null;

function ep(a: AudioContext, m: number, at: number, v: number, bus: AudioNode) {
  const f = hz(m), c = osc(a, 'sine', f, at, 2.4), mod = osc(a, 'sine', f, at, 2.4), mg = a.createGain();
  mg.gain.setValueAtTime(f * 1.8, at); mg.gain.exponentialRampToValueAtTime(f * 0.15, at + 0.9);
  mod.connect(mg).connect(c.frequency);
  const tine = osc(a, 'sine', f * 4, at, 0.4); tine.connect(env(a, v * 0.12, 0.002, 0, 0.25, at, bus));
  c.connect(env(a, v, 0.006, 0.05, 1.9, at, bus, 0.3));
}
function tick(a: AudioContext) {
  if (!mus) return;
  const spb = 60 / 82 / 4; // 16th at 82 bpm
  while (mus.next < a.currentTime + 0.15) {
    const s = mus.step % 16, at = mus.next + (s % 2 ? spb * 0.2 : 0), b = mus.bus;
    if (s === 0) {
      mus.bar++;
      if (mus.bar % 8 === 0) { mus.prog = PROGS[Math.floor(Math.random() * PROGS.length)]; if (Math.random() < 0.4) mus.key = [0, 2, 5, 7, -3, -5][Math.floor(Math.random() * 6)]; }
    }
    const [root, q] = mus.prog[mus.bar % 4], drums = mus.bar % 16 < 14 || mus.bar < 2;
    const base = 48 + ((root + mus.key + 12) % 12);
    // keys
    if (s === 0 || (s === 10 && Math.random() < 0.5)) CH[q].forEach((iv, i) => ep(a, base + iv + (i === 0 ? 12 : 0) - (base + iv > 66 ? 12 : 0), at + i * 0.012, s === 0 ? 0.05 : 0.03, b));
    // bass
    if (s === 0 || (s === 7 && Math.random() < 0.6) || (s === 10 && Math.random() < 0.4)) {
      const n = base - 12 + (s === 7 ? 7 : 0), o = osc(a, 'triangle', hz(n), at, 0.6);
      o.connect(filt(a, 'lowpass', 300)).connect(env(a, 0.16, 0.01, 0.2, 0.25, at, b));
    }
    // sparse melody
    if ((s === 6 || s === 14 || s === 3) && Math.random() < 0.22) ep(a, 72 + ((mus.key + 12) % 12) + PENTA[Math.floor(Math.random() * 5)] - 12 * (Math.random() < 0.5 ? 1 : 0), at, 0.035, b);
    if (drums) {
      if (s === 0 || s === 10 || (s === 7 && Math.random() < 0.3)) { const k = osc(a, 'sine', 120, at, 0.4); k.frequency.exponentialRampToValueAtTime(42, at + 0.12); k.connect(env(a, 0.38, 0.003, 0.02, 0.22, at, b)); }
      if (s === 4 || s === 12) {
        noise(a, white, at, 0.3).connect(filt(a, 'bandpass', 1900, 0.8)).connect(env(a, 0.1, 0.002, 0.01, 0.16, at, b, 0.5));
        osc(a, 'triangle', 190, at, 0.15).connect(env(a, 0.06, 0.002, 0, 0.08, at, b));
      }
      if (s % 2 === 0 || Math.random() < 0.15) noise(a, white, at, 0.08).connect(filt(a, 'highpass', 7500)).connect(env(a, s % 4 === 2 ? 0.035 : 0.02, 0.001, 0, 0.04 + (s === 14 && Math.random() < 0.3 ? 0.15 : 0), at, b));
    }
    // vinyl crackle
    if (Math.random() < 0.3) noise(a, white, at, 0.01).connect(filt(a, 'highpass', 3000)).connect(env(a, 0.01 + Math.random() * 0.02, 0.0005, 0, 0.006, at, b));
    mus.step++; mus.next += spb;
  }
}
export const music = {
  /** start (or keep) the menu music; safe to call often */
  play() {
    if (!getSettings().music || mus || inGame > 0) return;
    const a = init(); if (!a) return;
    if (a.state === 'suspended') void a.resume();
    const bus = a.createGain(); bus.gain.value = 1;
    const lp = filt(a, 'lowpass', 3800); bus.connect(lp).connect(musicBus);
    musicBus.gain.cancelScheduledValues(a.currentTime); musicBus.gain.setTargetAtTime(0.5, a.currentTime, 1.2);
    mus = { timer: 0, step: 0, next: a.currentTime + 0.1, key: [0, 2, 5, 7, -3][Math.floor(Math.random() * 5)], prog: PROGS[Math.floor(Math.random() * PROGS.length)], bar: -1, bus };
    mus.timer = window.setInterval(() => tick(a), 30);
  },
  stop() {
    if (!mus || !A) return;
    const m = mus; mus = null;
    musicBus.gain.setTargetAtTime(0.0001, A.currentTime, 0.4);
    setTimeout(() => { clearInterval(m.timer); m.bus.disconnect(); }, 1500);
  },
};

/** Game screens swap the music for the crowd. */
let inGame = 0;
export function gameScene(on: boolean) {
  inGame = Math.max(0, inGame + (on ? 1 : -1));
  if (on) { music.stop(); crowdBed.start(); } else if (!inGame) { crowdBed.stop(); music.play(); }
}
/** Hook up on app start: first touch unlocks audio and starts music; buttons tick. */
export function initAudio() {
  window.addEventListener('pointerdown', e => {
    music.play();
    if ((e.target as Element)?.closest?.('button')) sfx.tap();
  }, { capture: true });
  document.addEventListener('visibilitychange', () => { if (document.hidden) { music.stop(); } else music.play(); });
}
export const crowdReady = () => Object.keys(CROWD).filter(k => CROWD[k as keyof typeof CROWD]);
