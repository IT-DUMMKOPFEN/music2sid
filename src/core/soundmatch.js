// music2sid – instrument AI: builds a SID instrument for every part by sound matching
// (c) IT-DUMMKOPFEN, GPL-3.0
//
// Analysis by synthesis: a candidate GoatTracker instrument (waveform sequence, pulse width and its
// modulation, ADSR, filter type/resonance/cutoff sweep; for drums noise/body/pitch-drop steps) is played
// in the 6502 + SID emulation and compared with a real note of the separated part (log-mel spectrogram
// over time, gain-independent). An evolution strategy improves the candidate; the best library preset
// is the reference that a generated instrument has to beat.
import { GTSong, REST, KEYOFF } from './gtsong.js';
import { buildSID } from './sidbuild.js';
import { SIDPlayer } from './sid.js';
import { fft, hann } from './audio/dsp.js';

export const MATCH_RATE = 22050;
// typical decay of a drum (dB per 11.6 ms frame), used where the next hit covers the matched one
const DECAY = { kick: -1.2, tom: -1, snare: -1.5, hihat: -2.5, cymbal: -0.5 };
const NFFT = 1024, HOP = 256, BANDS = 40, FLOOR = -60;
const ROW_SEC = 3 / 50.1245; // tempo 3

// ---------------------------------------------------------------- rendering one note
export function renderNote(preset, env, { note, gateSec, totalSec, model = '8580' }) {
  const song = new GTSong();
  song.name = 'match';
  const wv = song.addWave(preset.wave);
  const pu = song.addPulse(preset.pulse);
  const fi = preset.filter ? song.addFilter(preset.filter, 1) : 0;
  let vp = 0, vd = 0;
  if (preset.vib) { vp = song.addSpeed(preset.vib[0], preset.vib[1]); vd = preset.vib[2] || 1; }
  const ins = song.addInstrument({ ad: env.ad, sr: env.sr, wv, pu, fi, vp, vd, gt: preset.gate ?? 2, fw: preset.fw ?? 0x09, name: 'm' });
  const nRows = Math.min(127, Math.ceil(totalSec / ROW_SEC) + 2);
  const rows = Array.from({ length: nRows + 1 }, () => [REST, 0, 0, 0]);
  rows[0][2] = 0x0F; rows[0][3] = 3;
  rows[1][0] = 0x60 + Math.max(0, Math.min(95, note)); rows[1][1] = ins;
  const off = 1 + Math.max(1, Math.round(gateSec / ROW_SEC));
  if (off < rows.length) rows[off][0] = KEYOFF;
  const p = song.addPattern(rows), empty = song.addPattern(Array.from({ length: rows.length }, () => [REST, 0, 0, 0]));
  song.orders = [[p], [empty], [empty]];
  const psid = buildSID(song, { initTempo: 3, gate: 2, model, name: 'match' }).psid;
  const pl = new SIDPlayer(MATCH_RATE, model);
  pl.load(psid);
  const out = new Float32Array(Math.round((totalSec + 2 * ROW_SEC) * MATCH_RATE));
  pl.generate(out);
  return out;
}

// ---------------------------------------------------------------- features
let MEL = null, MEL_HZ = null;
function melBank() {
  if (MEL) return MEL;
  const bins = NFFT / 2 + 1, mel = (f) => 2595 * Math.log10(1 + f / 700), inv = (m) => 700 * (10 ** (m / 2595) - 1);
  const lo = mel(40), hi = mel(10000), pts = Array.from({ length: BANDS + 2 }, (_, i) => inv(lo + (hi - lo) * i / (BANDS + 1)) / (MATCH_RATE / NFFT));
  MEL_HZ = Array.from({ length: BANDS }, (_, b) => pts[b + 1] * MATCH_RATE / NFFT);
  MEL = Array.from({ length: BANDS }, (_, b) => { const w = new Float32Array(bins); for (let k = 0; k < bins; k++) { const a = (k - pts[b]) / (pts[b + 1] - pts[b]), c = (pts[b + 2] - k) / (pts[b + 2] - pts[b + 1]); w[k] = Math.max(0, Math.min(a, c)); } return w; });
  return MEL;
}
const WIN = hann(NFFT);
// log-mel frames from the onset on (first frame above -35 dB of the loudest), normalised to 0 dB max
// band: [loHz, hiHz] – mainly that range counts (a kick taken from the whole drum part: its low end)
export function features(x, maxSec, band = null) {
  const nf = Math.max(1, Math.floor((x.length - NFFT) / HOP) + 1), bank = melBank();
  const re = new Float64Array(NFFT), im = new Float64Array(NFFT), frames = [], energy = [];
  for (let f = 0; f < nf; f++) {
    let e = 0;
    for (let i = 0; i < NFFT; i++) { const v = x[f * HOP + i] || 0; re[i] = v * WIN[i]; im[i] = 0; e += v * v; }
    energy.push(e);
    fft(re, im);
    const p = new Float32Array(NFFT / 2 + 1); for (let k = 0; k < p.length; k++) p[k] = re[k] * re[k] + im[k] * im[k];
    // (outside the band: 20 dB quieter, so other drums hardly count but a hiss tail of the candidate still does)
    frames.push(bank.map((w, b) => { let s = 1e-12; for (let k = 0; k < w.length; k++) s += w[k] * p[k]; return 10 * Math.log10(s) - (band && (MEL_HZ[b] < band[0] || MEL_HZ[b] > band[1]) ? 20 : 0); }));
    if (band) { let s = 0; for (const v of frames[f]) s += 10 ** (v / 10); energy[f] = s; }
  }
  const emax = Math.max(...energy, 1e-20);
  let on = energy.findIndex(e => e > emax * 10 ** (-3.5)); if (on < 0) on = 0;
  const n = Math.min(frames.length - on, Math.round(maxSec * MATCH_RATE / HOP));
  const out = frames.slice(on, on + n);
  let mx = -1e9; for (const fr of out) for (const v of fr) mx = Math.max(mx, v);
  const res = out.map(fr => fr.map(v => Math.max(FLOOR, v - mx)));
  res.on = on;
  return res;
}
// A.valid (frames): after it the target is covered by other sounds (the next drum hit): there only its
// loudness counts, as an upper bound (other hits only add sound): louder is wrong, quieter likely right
export function distance(A, B) {
  const n = Math.max(A.length, B.length); if (!n) return 99;
  const nv = A.valid ?? n;
  let s = 0, c = 0;
  for (let t = 0; t < Math.min(n, nv); t++) {
    const a = A[t], b = B[t];
    for (let k = 0; k < BANDS; k++) {
      const va = a ? a[k] : FLOOR, vb = b ? b[k] : FLOOR;
      if (va <= FLOOR && vb <= FLOOR) continue;
      // early frames (attack) count more: the onset defines the character of a sound
      const w = t < 8 ? 2 : 1;
      // drums: added sound (buzz, hiss) is worse than a partial the SID cannot make
      s += w * (A.under && vb < va ? A.under * (va - vb) : Math.abs(va - vb)); c += w;
    }
  }
  if (!c) return 99;
  // loudness contour over the whole window (also where both are quiet): length of the decay,
  // ringing tails and held tones count even when they are far below the attack
  let e = 0;
  const eAt = (X, t) => X[t] ? Math.max(...X[t]) : FLOOR;
  for (let t = 0; t < n; t++) {
    const eb = eAt(B, t);
    if (t < nv) { e += Math.abs(eAt(A, t) - eb); continue; }
    // ... and at most what the hit would still have with the typical decay of its kind of drum
    const ea = Math.min(eAt(A, t), Math.max(FLOOR, eAt(A, nv - 1) + (A.decay || -1) * (t - nv + 1)));
    e += eb > ea ? eb - ea : 0.15 * (ea - eb);
  }
  return s / c + 0.5 * e / n;
}

// ---------------------------------------------------------------- parameter space -> GoatTracker instrument
const WAVES = [0x11, 0x21, 0x41, 0x51, 0x31, 0x61];
const FT = [null, 'lp', 'bp', 'hp'];
const PW = (w) => [0x80 | ((w >> 8) & 15), w & 0xFF];
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const R0 = {
  melodic: { w: [0, 5], atk: [0, 3], A: [0, 15], D: [0, 15], S: [0, 15], Rl: [0, 15], pw: [1, 15], pws: [-6, 6], ft: [0, 3], res: [0, 15], cut: [2, 30], cs: [-8, 8], oct: [0, 2] },
  // drums decay to silence (S = 0): in the song the gate stays open until the next hit, a sustain
  // level would turn every drum into a held tone
  // and they do without the filter: a SID has one filter, in the song it belongs to one voice only
  drum: { nf: [0, 4], nn: [70, 95], bw: [0, 2], bn: [20, 72], bd: [0, 8], bl: [1, 8], tail: [0, 2], tn: [60, 95], A: [0, 1], D: [0, 10], S: [0, 0], Rl: [0, 8], ft: [0, 0], res: [0, 0], cut: [16, 16] },
};
let R = R0;
// musical limits: one matched note must not lead to an instrument that fails in the song
// (e.g. a slow attack that a single long note allows, but that swallows fast bass lines)
function ranges(drum, info, cls) {
  if (drum) return R0;
  const m = { ...R0.melodic };
  const slowOk = ['pad', 'strings', 'choir'].includes(cls) || (['lead', 'brass', 'wood'].includes(cls) && (info.attack || 0) > 0.15);
  m.A = [0, slowOk ? 11 : 3];
  m.oct = [0, ['pad', 'strings', 'choir', 'keys', 'bell'].includes(cls) ? 2 : 1];
  if (['bass', 'guitar', 'keys', 'bell'].includes(cls)) m.S = [0, 15];
  return { melodic: m, drum: R0.drum };
}
export function toInstrument(v, drum) {
  const env = { ad: (v.A << 4) | v.D, sr: (v.S << 4) | v.Rl };
  let filter = null;
  if (v.ft) filter = [['T', FT[v.ft], v.res], ['C', v.cut * 8], ...(v.cs ? [['M', 0x20, v.cs]] : []), ['S']];
  if (drum) {
    const wave = [];
    for (let k = 0; k < v.nf; k++) wave.push([0x81, { a: v.nn }]);
    const bw = [null, 0x11, 0x41][v.bw];
    if (bw) for (let k = 0; k < v.bl; k++) wave.push([bw, { a: clamp(v.bn - k * v.bd, 0, 95) }]);
    if (v.tail === 1) wave.push([0x81, { a: v.tn }]);
    if (v.tail === 2) wave.push([0x80, { a: v.tn }]);
    if (!wave.length) wave.push([0x81, { a: v.nn }]);
    wave.push(['S']);
    return { preset: { wave, pulse: [PW(0x800), ['S']], filter, vib: null, gate: 2, fw: 0x09, drum: true }, env };
  }
  const W = WAVES[v.w], wave = [];
  if (v.atk === 1) wave.push([0x81, { a: 88 }]);
  if (v.atk === 2) wave.push([W, 12]);
  if (v.atk === 3) wave.push([0x81, { a: 92 }], [W, 12]);
  wave.push([W, v.oct === 1 ? 12 : 0]);
  if (v.oct === 2) wave.push([W, 12], ['J', wave.length - 2]); else wave.push(['S']);
  const pw = v.pw * 0x100;
  const pulse = (W & 0x40) ? (v.pws ? [PW(pw), [0x40, v.pws * 4], [0x40, -v.pws * 4], ['J', 1]] : [PW(pw), ['S']]) : null;
  return { preset: { wave, pulse, filter, vib: null, gate: 2, fw: 0x09 }, env };
}
function random(rng, drum) { const sp = R[drum ? 'drum' : 'melodic'], v = {}; for (const [k, [a, b]] of Object.entries(sp)) v[k] = a + Math.floor(rng() * (b - a + 1)); return v; }
function mutate(v, rng, drum, strength) {
  const sp = R[drum ? 'drum' : 'melodic'], keys = Object.keys(sp), o = { ...v };
  const n = 1 + Math.floor(rng() * 3);
  for (let i = 0; i < n; i++) {
    const k = keys[Math.floor(rng() * keys.length)], [a, b] = sp[k];
    const step = Math.max(1, Math.round((b - a) * strength * (rng() * 2 - 1)));
    o[k] = clamp(o[k] + (rng() < 0.15 ? Math.round((rng() - 0.5) * (b - a)) : step), a, b);
  }
  return o;
}
// start values from the analysed sample (attack / decay / sustain / brightness)
// classic C64 drum recipes (noise click, falling triangle/pulse body, noise tail) as start points
const D0 = { nf: 0, nn: 90, bw: 0, bn: 40, bd: 0, bl: 1, tail: 0, tn: 90, A: 0, D: 4, S: 0, Rl: 2, ft: 0, res: 0, cut: 16 };
const DRUM_SEEDS = {
  kick: [{ nf: 1, nn: 80, bw: 1, bn: 50, bd: 5, bl: 6, D: 5 }, { bw: 2, bn: 44, bd: 4, bl: 5, D: 4 }, { nf: 1, nn: 92, bw: 1, bn: 36, bd: 2, bl: 4, D: 6 },
    { nf: 1, nn: 86, bw: 1, bn: 56, bd: 8, bl: 5, D: 3 }, { bw: 1, bn: 30, bd: 1, bl: 3, D: 7 }],
  snare: [{ nf: 1, nn: 90, bw: 2, bn: 50, bd: 3, bl: 2, tail: 1, tn: 84, D: 5 }, { nf: 3, nn: 88, tail: 1, tn: 80, D: 4 }, { nf: 1, nn: 92, bw: 1, bn: 45, bd: 2, bl: 2, tail: 1, tn: 82, D: 6 },
    { nf: 2, nn: 94, tail: 1, tn: 86, D: 3 }, { nf: 1, nn: 84, bw: 2, bn: 56, bd: 1, bl: 3, tail: 1, tn: 78, D: 5 }],
  tom: [{ nf: 1, nn: 88, bw: 1, bn: 50, bd: 1, bl: 8, D: 6 }, { nf: 1, nn: 84, bw: 1, bn: 40, bd: 1, bl: 6, D: 7 }, { bw: 2, bn: 46, bd: 2, bl: 6, D: 5 }],
  hihat: [{ nf: 1, nn: 95, tail: 1, tn: 94, D: 1 }, { nf: 1, nn: 95, tail: 2, tn: 95, D: 2, Rl: 2 }, { nf: 2, nn: 93, tail: 1, tn: 90, D: 3 },
    { nf: 1, nn: 95, tail: 1, tn: 94, D: 6 }, { nf: 1, nn: 89, tail: 1, tn: 95, D: 0, Rl: 1 }],
};
DRUM_SEEDS.cymbal = [...DRUM_SEEDS.hihat, { nf: 1, nn: 95, tail: 1, tn: 93, D: 9 }];
function drumSeeds(cls) { return (DRUM_SEEDS[cls] || [...DRUM_SEEDS.kick, ...DRUM_SEEDS.snare, ...DRUM_SEEDS.hihat]).map(x => ({ ...D0, ...x })); }
function initial(info, drum, cls) {
  if (drum) return drumSeeds(cls)[0];
  const near = (t, tab) => { let b = 0; for (let i = 0; i < tab.length; i++) if (Math.abs(tab[i] - t) < Math.abs(tab[b] - t)) b = i; return b; };
  const AT = [0.002, 0.008, 0.016, 0.024, 0.038, 0.056, 0.068, 0.08, 0.1, 0.25, 0.5, 0.8, 1, 3, 5, 8];
  const DT = [0.006, 0.024, 0.048, 0.072, 0.114, 0.168, 0.204, 0.24, 0.3, 0.75, 1.5, 2.4, 3, 9, 15, 24];
  const b = info.bright ?? 0.5;
  return { w: b < 0.25 ? 0 : b > 0.7 ? 1 : 2, atk: 0, A: Math.min(R.melodic.A[1], near(info.attack || 0.005, AT)), D: near(Math.max(0.05, info.decay || 0.3), DT), S: Math.round(clamp(info.sustain ?? 0.5, 0, 1) * 15),
    Rl: near(0.3, DT), pw: 8, pws: 0, ft: 0, res: 0, cut: 16, cs: 0, oct: 0 };
}

function mulberry(seed) { return () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

// target: { audio (Float32Array at MATCH_RATE, starts at the note), note (GT note), gateSec, drum, cls, info,
//           library: [{ id, preset, env }] } -> { preset, env, loss, libLoss, libId }
export function matchInstrument(target, { model = '8580', budget = 320, seed = 1, onProgress = null } = {}) {
  const totalSec = Math.min(target.drum ? 0.6 : 1.4, Math.max(0.25, target.audio.length / MATCH_RATE));
  if (target.endSec && !target.drum) {
    // only the matched note (and its release): later notes of the part are not part of the sound
    const a = Float32Array.from(target.audio), e = Math.round(target.endSec * MATCH_RATE), f = Math.round(0.03 * MATCH_RATE);
    for (let i = e; i < a.length; i++) a[i] = i < e + f ? a[i] * (1 - (i - e) / f) : 0;
    target = { ...target, audio: a };
  }
  const band = target.band || null;
  const T = features(target.audio, totalSec, band);
  if (target.drum && target.endSec) {
    // a drum hit is only clean until the next hit: compare the spectrum up to there, after it the loudness
    // (a frame reaches NFFT samples ahead: the last NFFT/HOP frames before the next hit already hear it)
    const nv = Math.max(2, Math.min(T.length, Math.round(target.endSec * MATCH_RATE / HOP) - T.on - (NFFT / HOP - 1)));
    T.valid = nv; T.under = 0.6; T.decay = DECAY[target.cls] ?? -1.2;
  }
  const opts = { note: target.note, gateSec: target.drum ? totalSec : Math.min(target.gateSec, totalSec), totalSec, model };
  const cost = (preset, env) => { try { return distance(T, features(renderNote(preset, env, opts), totalSec, band)); } catch { return 99; } };
  let libLoss = 99, libId = null;
  for (const l of target.library || []) { const c = cost(l.preset, l.env); if (c < libLoss) { libLoss = c; libId = l.id; } }
  const rng = mulberry(seed * 7919 + target.note);
  const drum = !!target.drum;
  R = ranges(drum, target.info || {}, target.cls);
  const evalV = (v) => { const { preset, env } = toInstrument(v, drum); return { v, loss: cost(preset, env) }; };
  let pop = drum ? drumSeeds(target.cls).map(evalV) : [evalV(initial(target.info || {}, drum, target.cls))];
  pop.sort((a, b) => a.loss - b.loss);
  for (let i = 0, n = pop.length; i < Math.max(3, 8 - n); i++) pop.push(evalV(i < 3 ? mutate(pop[0].v, rng, drum, 0.3) : random(rng, drum)));
  let used = pop.length;
  const MU = 4, LAMBDA = 12;
  while (used < budget) {
    pop.sort((a, b) => a.loss - b.loss); pop = pop.slice(0, MU);
    const strength = 0.35 * (1 - used / budget) + 0.05;
    for (let i = 0; i < LAMBDA && used < budget; i++, used++) pop.push(evalV(mutate(pop[i % MU].v, rng, drum, strength)));
    if (onProgress) onProgress(used / budget);
  }
  pop.sort((a, b) => a.loss - b.loss);
  const best = pop[0], { preset, env } = toInstrument(best.v, drum);
  return { preset, env, params: best.v, loss: best.loss, libLoss, libId };
}
