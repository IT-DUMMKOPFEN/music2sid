// music2sid – drum transcription from the separated drum stem
// (c) IT-DUMMKOPFEN, GPL-3.0
// Three bands with their own onset detectors: low (bass drum), mid (snare, toms, claps) and high
// (hi-hats, cymbals). Every hit is described by spectrum and decay and gets a drum type.
import { stftMag, toMono } from './dsp.js';

const HOP_S = 0.005;

function bandEnvelopes(x, rate) {
  const n = 1024, hop = Math.round(rate * HOP_S), S = stftMag(x, n, hop), bin = rate / n;
  const bands = { low: [30, 150], mid: [180, 1000], um: [1000, 5000], high: [6000, 16000] };
  const out = {};
  for (const [k, [a, b]] of Object.entries(bands)) {
    const ka = Math.max(1, Math.floor(a / bin)), kb = Math.min(S[0].length - 1, Math.ceil(b / bin));
    const e = new Float32Array(S.length);
    for (let f = 0; f < S.length; f++) { let s = 0; for (let q = ka; q <= kb; q++) s += S[f][q] * S[f][q]; e[f] = Math.sqrt(s); }
    out[k] = e;
  }
  // spectral flatness 1-8 kHz (noise -> snare / hats) and centroid per frame
  const fa = Math.floor(1000 / bin), fb = Math.min(S[0].length - 1, Math.floor(8000 / bin));
  const flat = new Float32Array(S.length), cen = new Float32Array(S.length);
  for (let f = 0; f < S.length; f++) {
    let lg = 0, ar = 0, c = 0, t = 0;
    for (let q = fa; q <= fb; q++) { const m = S[f][q] + 1e-9; lg += Math.log(m); ar += m; }
    const cnt = fb - fa + 1;
    flat[f] = Math.exp(lg / cnt) / (ar / cnt);
    for (let q = 1; q < S[0].length; q++) { const p = S[f][q] * S[f][q]; c += q * bin * p; t += p; }
    cen[f] = t ? c / t : 0;
  }
  return { ...out, flat, cen, hop };
}

function pickOnsets(env, { minGap = 0.05, k = 1.4, floor = 0 } = {}) {
  const N = env.length, lg = new Float32Array(N);
  for (let i = 0; i < N; i++) lg[i] = Math.log(1e-4 + env[i]);
  const flux = new Float32Array(N);
  for (let i = 2; i < N; i++) flux[i] = Math.max(0, lg[i] - Math.min(lg[i - 1], lg[i - 2]));
  const W = Math.round(0.6 / HOP_S), gap = Math.round(minGap / HOP_S);
  let gmax = 0; for (let i = 0; i < N; i++) gmax = Math.max(gmax, env[i]);
  const hits = [];
  let last = -1e9;
  for (let i = 1; i < N - 1; i++) {
    if (!(flux[i] > flux[i - 1] && flux[i] >= flux[i + 1])) continue;
    let s = 0, s2 = 0, c = 0;
    for (let q = Math.max(0, i - W); q < Math.min(N, i + W); q += 2) { s += flux[q]; s2 += flux[q] * flux[q]; c++; }
    const m = s / c, sd = Math.sqrt(Math.max(0, s2 / c - m * m));
    if (flux[i] < m + k * sd || flux[i] < 0.6) continue;
    // level: peak of the band envelope just after the onset
    let pk = 0; for (let q = i; q < Math.min(N, i + 8); q++) pk = Math.max(pk, env[q]);
    if (pk < gmax * Math.max(0.05, floor)) continue;
    if (i - last < gap) { if (hits.length && pk > hits[hits.length - 1].peak) hits[hits.length - 1] = { f: i, peak: pk }; continue; }
    hits.push({ f: i, peak: pk }); last = i;
  }
  return hits;
}

function decayOf(env, f) {
  let pk = 0, pf = f;
  for (let q = f; q < Math.min(env.length, f + 10); q++) if (env[q] > pk) { pk = env[q]; pf = q; }
  for (let q = pf; q < env.length; q++) if (env[q] < pk * 0.1) return (q - pf) * HOP_S;
  return (env.length - pf) * HOP_S;
}

function deltaAt(env, f) {
  let pk = 0; for (let q = f; q < Math.min(env.length, f + 7); q++) pk = Math.max(pk, env[q]);
  let pre = 0, c = 0; for (let q = Math.max(0, f - 6); q <= Math.max(0, f - 2); q++) { pre += env[q]; c++; }
  return Math.max(0, pk - pre / Math.max(1, c));
}

function pct(a, p) { if (!a.length) return 1; const s = a.slice().sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor(p * s.length))] || 1; }

// stereo drum stem -> [{ t, type, level, dec, cen, flat }]
export function transcribeDrums(stereo, rate, { debug = false } = {}) {
  const x = toMono(stereo);
  const B = bandEnvelopes(x, rate);
  // candidate onsets of every band, merged within 25 ms
  const cand = [...pickOnsets(B.low, { minGap: 0.08, floor: 0.08 }), ...pickOnsets(B.mid, { minGap: 0.06, floor: 0.08 }),
    ...pickOnsets(B.um, { minGap: 0.06, floor: 0.08 }), ...pickOnsets(B.high, { minGap: 0.045, floor: 0.06 })].sort((a, b) => a.f - b.f);
  const on = [];
  for (const c of cand) { if (on.length && c.f - on[on.length - 1].f <= 5) continue; on.push({ f: c.f }); }
  for (const o of on) { o.dl = deltaAt(B.low, o.f); o.dm = deltaAt(B.mid, o.f); o.du = deltaAt(B.um, o.f); o.dh = deltaAt(B.high, o.f); }
  const nl = pct(on.map(o => o.dl), 0.95), nm = pct(on.map(o => o.dm), 0.95), nu = pct(on.map(o => o.du), 0.95), nh = pct(on.map(o => o.dh), 0.95);
  const hits = [];
  for (const o of on) {
    const L = o.dl / nl, M = o.dm / nm, U = o.du / nu, H = o.dh / nh, f = o.f;
    const flat = B.flat[f + 2] || 0, cen = B.cen[f + 2] || 0, t = f * HOP_S;
    if (debug) o.v = [L, M, U, H, flat, cen].map(v => +v.toFixed(2));
    // bass drum: strong low band, and the upper mids do not dominate
    const kick = L > 0.35 && L > 0.6 * U;
    // snare / clap: noisy upper mids clearly above what a bass-drum click gives
    const snare = U > 0.4 && (U > 1.1 * L || flat > 0.3) && M > 0.25;
    // tom: mids without noise and without a bass drum
    const tom = !kick && !snare && M > 0.5 && flat < 0.15 && U < 0.4;
    // hi-hat / cymbal: highs that are not just the top of a snare
    const hat = H > 0.3 && (!snare || H > 1.4 * U);
    // a snare body leaks into the low band: on a snare hit only a clearly separate bass drum counts
    if (kick && !(snare && !(L > 0.9 && L > U))) hits.push({ t, type: 'kick', level: Math.min(1, L), dec: decayOf(B.low, f), cen, flat });
    if (snare) hits.push({ t, type: 'snare', level: Math.min(1, U), dec: decayOf(B.um, f), cen, flat });
    if (tom) hits.push({ t, type: 'tom', level: Math.min(1, M), dec: decayOf(B.mid, f), cen, flat });
    if (hat) {
      const dec = decayOf(B.high, f);
      hits.push({ t, type: dec > 0.45 ? (H > 1 ? 'cymbal' : 'hihat_open') : 'hihat', level: Math.min(1, H), dec, cen, flat });
    }
  }
  if (debug) return { hits, on };
  return hits;
}
