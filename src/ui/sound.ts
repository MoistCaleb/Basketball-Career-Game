import { getSettings } from '../settings';

/** Small synthesized sound effects (no audio files), kept quiet and soft. Muted from Settings. */
let ctx: AudioContext | null = null, out: GainNode | null = null;
let brown: AudioBuffer | null = null, white: AudioBuffer | null = null;
function ac() {
  if (!getSettings().sound) return null;
  try {
    if (!ctx) {
      ctx = new AudioContext();
      const comp = ctx.createDynamicsCompressor(); comp.connect(ctx.destination);
      out = ctx.createGain(); out.gain.value = 0.5; out.connect(comp);
      const len = ctx.sampleRate * 3;
      white = ctx.createBuffer(1, len, ctx.sampleRate); brown = ctx.createBuffer(1, len, ctx.sampleRate);
      const w = white.getChannelData(0), b = brown.getChannelData(0);
      let last = 0;
      for (let i = 0; i < len; i++) { const r = Math.random() * 2 - 1; w[i] = r; last = (last + 0.02 * r) / 1.02; b[i] = last * 3.5; }
    }
    if (ctx.state === 'suspended') void ctx.resume();
    return ctx;
  } catch { return null; }
}
const src = (a: AudioContext, buf: AudioBuffer) => { const s = a.createBufferSource(); s.buffer = buf; s.loop = true; return s; };
/** gain envelope: attack, hold, release (seconds) */
function env(a: AudioContext, peak: number, att: number, hold: number, rel: number, at = a.currentTime) {
  const g = a.createGain();
  g.gain.setValueAtTime(0.0001, at);
  g.gain.linearRampToValueAtTime(peak, at + att);
  g.gain.setValueAtTime(peak, at + att + hold);
  g.gain.exponentialRampToValueAtTime(0.0001, at + att + hold + rel);
  g.connect(out!);
  return g;
}
const filt = (a: AudioContext, type: BiquadFilterType, f: number, q = 0.7) => { const x = a.createBiquadFilter(); x.type = type; x.frequency.value = f; x.Q.value = q; return x; };
let lastCrowd = 0;

export const sfx = {
  /** the net: a soft brush of high noise sweeping down */
  swish() {
    const a = ac(); if (!a) return;
    const t = a.currentTime, n = src(a, white!), bp = filt(a, 'bandpass', 7000, 1.2);
    bp.frequency.setValueAtTime(7000, t); bp.frequency.exponentialRampToValueAtTime(2200, t + 0.22);
    n.connect(filt(a, 'highpass', 1500)).connect(bp).connect(env(a, 0.09, 0.03, 0.04, 0.18));
    n.start(t, Math.random() * 2); n.stop(t + 0.35);
  },
  /** off the rim: a dull thud with a short metallic ring */
  clank() {
    const a = ac(); if (!a) return;
    const t = a.currentTime;
    const o = a.createOscillator(); o.frequency.setValueAtTime(160, t); o.frequency.exponentialRampToValueAtTime(70, t + 0.12);
    o.connect(env(a, 0.12, 0.004, 0, 0.14)); o.start(t); o.stop(t + 0.2);
    for (const [fq, v] of [[930, 0.018], [1520, 0.012], [2470, 0.007]] as const) {
      const r = a.createOscillator(); r.frequency.value = fq * (0.98 + Math.random() * 0.04);
      r.connect(env(a, v, 0.002, 0, 0.35)); r.start(t); r.stop(t + 0.4);
    }
  },
  /** arena horn: two detuned tones, filtered so it isn't harsh */
  buzzer() {
    const a = ac(); if (!a) return;
    const t = a.currentTime, lp = filt(a, 'lowpass', 1400); lp.connect(env(a, 0.06, 0.02, 0.55, 0.12));
    for (const fq of [233, 236.5, 466]) { const o = a.createOscillator(); o.type = 'square'; o.frequency.value = fq; o.connect(lp); o.start(t); o.stop(t + 0.75); }
  },
  /** crowd roar: low rumble plus a band of "voices" that swells and fades */
  crowd(len = 1.6) {
    const a = ac(); if (!a) return;
    const t = a.currentTime;
    if (t - lastCrowd < 1.2) return;
    lastCrowd = t;
    const rumble = src(a, brown!);
    rumble.connect(filt(a, 'lowpass', 500)).connect(env(a, 0.18, len * 0.3, len * 0.25, len * 0.6));
    const voices = src(a, white!), bp = filt(a, 'bandpass', 1100, 0.6);
    const trem = a.createGain(); trem.gain.value = 0.7;
    const lfo = a.createOscillator(), lfoG = a.createGain(); lfo.frequency.value = 5 + Math.random() * 3; lfoG.gain.value = 0.25; lfo.connect(lfoG).connect(trem.gain);
    voices.connect(bp).connect(trem).connect(env(a, 0.05, len * 0.25, len * 0.3, len * 0.6));
    for (const s of [rumble, voices]) { s.start(t, Math.random() * 2); s.stop(t + len * 1.3); }
    lfo.start(t); lfo.stop(t + len * 1.3);
  },
  /** unlock: two soft bell notes */
  chime() {
    const a = ac(); if (!a) return;
    [784, 1175].forEach((fq, i) => {
      const t = a.currentTime + i * 0.12;
      const o = a.createOscillator(); o.frequency.value = fq;
      o.connect(env(a, 0.07, 0.01, 0, 0.6, t)); o.start(t); o.stop(t + 0.7);
    });
  },
};
