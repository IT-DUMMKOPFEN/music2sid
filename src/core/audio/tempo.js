// music2sid – tempo, beat and downbeat detection -> constant tracker row grid
// (c) IT-DUMMKOPFEN, GPL-3.0
// Onset strength: log-spectral flux (100 frames/s). Tempo: autocorrelation with a log-normal
// tempo prior around 120 BPM. Beats: dynamic programming (D. Ellis, "Beat Tracking by Dynamic
// Programming", 2007). The SID plays a constant tempo, so the beats are fitted with one period.
import { stftMag } from './dsp.js';

export const FPS = 100;

export function onsetStrength(mono, rate) {
  const hop = Math.round(rate / FPS), n = 2048;
  const S = stftMag(mono, n, hop), bins = S[0].length;
  const lim = Math.min(bins, Math.round(8000 / (rate / n)));
  const env = new Float32Array(S.length);
  let prev = null;
  for (let f = 0; f < S.length; f++) {
    const cur = new Float32Array(lim);
    for (let k = 0; k < lim; k++) cur[k] = Math.log1p(1000 * S[f][k]);
    if (prev) { let s = 0; for (let k = 0; k < lim; k++) { const d = cur[k] - prev[k]; if (d > 0) s += d; } env[f] = s; }
    prev = cur;
  }
  // remove the slow trend, normalise
  const w = 20, out = new Float32Array(env.length);
  let acc = 0; const q = [];
  for (let i = 0; i < env.length; i++) {
    let s = 0, c = 0; for (let k = Math.max(0, i - w); k <= Math.min(env.length - 1, i + w); k++) { s += env[k]; c++; }
    out[i] = Math.max(0, env[i] - s / c);
    acc += out[i]; q.push(out[i]);
  }
  const sd = Math.sqrt(q.reduce((a, v) => a + v * v, 0) / Math.max(1, q.length)) || 1;
  for (let i = 0; i < out.length; i++) out[i] /= sd;
  void acc;
  return out;
}

export function estimateTempo(env, { minBpm = 60, maxBpm = 200, prior = 120 } = {}) {
  const maxLag = Math.round(FPS * 60 / minBpm), minLag = Math.round(FPS * 60 / maxBpm);
  const ac = new Float64Array(4 * maxLag + 2);
  for (let l = Math.max(1, (minLag >> 1) - 1); l <= Math.min(env.length - 1, 4 * maxLag + 1); l++) { let s = 0; for (let i = l; i < env.length; i++) s += env[i] * env[i - l]; ac[l] = s / (env.length - l); }
  let best = minLag, bv = -1;
  const cands = [];
  for (let l = minLag; l <= maxLag; l++) {
    const bpm = 60 * FPS / l;
    // comb: a real beat period also shows at 2 and 4 beats (half bar, bar) and at the half beat;
    // syncopated 3-3-2 patterns peak at the dotted eighth but not at its multiples
    // (the true period is fractional: look for the multiples' peaks in a small window)
    const pk = (c, r) => { let m = 0; for (let d = -r; d <= r; d++) m = Math.max(m, ac[c + d] || 0); return m; };
    const h = ac[l] + pk(2 * l, 1) + pk(4 * l, 2) + 0.5 * pk(Math.round(l / 2), 1);
    const w = Math.exp(-0.5 * (Math.log2(bpm / prior) / 0.9) ** 2);
    const v = h * w;
    cands.push({ l, v });
    if (v > bv) { bv = v; best = l; }
  }
  // parabolic refinement of the lag
  const a = ac[best - 1], b = ac[best], c = ac[best + 1], den = a - 2 * b + c;
  const lag = Math.abs(den) > 1e-12 ? best + 0.5 * (a - c) / den : best;
  return 60 * FPS / lag;
}

export function trackBeats(env, bpm, { tightness = 100 } = {}) {
  const P = 60 * FPS / bpm, N = env.length;
  const score = new Float64Array(N), back = new Int32Array(N).fill(-1);
  for (let t = 0; t < N; t++) {
    let bv = 0, bi = -1;
    const lo = Math.max(0, Math.round(t - 2 * P)), hi = Math.round(t - P / 2);
    for (let p = lo; p <= hi; p++) {
      const v = score[p] - tightness * Math.log((t - p) / P) ** 2;
      if (bi < 0 || v > bv) { bv = v; bi = p; }
    }
    score[t] = env[t] + (bi >= 0 ? Math.max(0, bv) : 0);
    back[t] = bi >= 0 && bv > 0 ? bi : -1;
  }
  // best end in the last beat period
  let end = N - 1, ev = -1e9;
  for (let t = Math.max(0, Math.round(N - P)); t < N; t++) if (score[t] > ev) { ev = score[t]; end = t; }
  const beats = [];
  for (let t = end; t >= 0; t = back[t]) { beats.push(t / FPS); if (back[t] < 0) break; }
  return beats.reverse();
}

// fit one period + phase to the tracked beats (robust least squares)
export function fitGrid(beats, bpm) {
  if (beats.length < 4) return { period: 60 / bpm, phase: beats[0] || 0 };
  let P = 60 / bpm;
  let idx = beats.map(b => Math.round((b - beats[0]) / P));
  for (let it = 0; it < 3; it++) {
    const n = beats.length; let sx = 0, sy = 0, sxx = 0, sxy = 0;
    for (let i = 0; i < n; i++) { sx += idx[i]; sy += beats[i]; sxx += idx[i] * idx[i]; sxy += idx[i] * beats[i]; }
    const den = n * sxx - sx * sx;
    if (!den) break;
    P = (n * sxy - sx * sy) / den;
    idx = beats.map(b => Math.round((b - beats[0]) / P));
  }
  const ph = beats.map((b, i) => b - idx[i] * P - beats[0]).sort((a, b) => a - b);
  return { period: P, phase: beats[0] + ph[ph.length >> 1] };
}

// downbeat: the beat of the bar (0..3) with the strongest low-frequency / bass onsets
export function findDownbeat(lowEnv, grid, beatsPerBar = 4) {
  const sc = new Float64Array(beatsPerBar);
  for (let k = 0; ; k++) {
    const t = grid.phase + k * grid.period;
    const f = Math.round(t * FPS);
    if (f >= lowEnv.length) break;
    let m = 0; for (let d = -3; d <= 3; d++) m = Math.max(m, lowEnv[f + d] || 0);
    sc[k % beatsPerBar] += m;
  }
  let best = 0; for (let i = 1; i < beatsPerBar; i++) if (sc[i] > sc[best]) best = i;
  return best;
}

// whole analysis: mix (mono) + optional drum / bass stems -> row grid
export function analyzeTempo(mono, rate, { drums = null, bass = null, rowsPerBeat = 4, bpmOverride = 0 } = {}) {
  const envMix = onsetStrength(mono, rate);
  let env = envMix;
  if (drums) {
    const e2 = onsetStrength(drums, rate);
    const n = Math.min(env.length, e2.length);
    env = new Float32Array(n); for (let i = 0; i < n; i++) env[i] = 0.6 * e2[i] + 0.4 * envMix[i];
  }
  let bpm = bpmOverride || estimateTempo(env);
  const beats = trackBeats(env, bpm);
  const grid = fitGrid(beats, bpm);
  bpm = 60 / grid.period;
  const lowEnv = bass ? onsetStrength(bass, rate) : env;
  const db = findDownbeat(lowEnv, grid);
  const bar = grid.period * 4;
  let t0 = grid.phase + db * grid.period;
  while (t0 > 0) t0 -= bar;
  return { bpm, beatSec: grid.period, rowSec: grid.period / rowsPerBeat, rowsPerBeat, t0, beats, downbeat: db, envelope: env };
}
