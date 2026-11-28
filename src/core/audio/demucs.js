// music2sid – stem separation with Demucs v4 (HTDemucs, ONNX)
// (c) IT-DUMMKOPFEN, GPL-3.0. Demucs model + algorithm: (c) Meta Platforms, MIT licence.
//
// The ONNX model (tools/models/export_demucs.py) contains the network only. This file does what
// demucs/spec.py, HTDemucs._spec/_ispec and demucs/apply.py do around it: STFT with the exact
// padding of HTDemucs, iSTFT, overlapping segments with triangular cross-fades, normalisation.
import { fft, hann } from './dsp.js';

const NFFT = 4096, HOP = 1024, BINS = 2048;
const WIN = hann(NFFT);
const SCALE = 1 / Math.sqrt(NFFT); // torch.stft(normalized=True)

function reflectIndex(i, n) {
  while (i < 0 || i >= n) { if (i < 0) i = -i; if (i >= n) i = 2 * (n - 1) - i; }
  return i;
}

// HTDemucs._spec for one segment: x = [left, right] of length L -> CaC tensor [4, 2048, le]
export function demucsSpec(x, L) {
  const le = Math.ceil(L / HOP), pad = (HOP >> 1) * 3;
  const padLen = L + pad + pad + le * HOP - L; // after HTDemucs reflect padding
  const frames = le; // we keep frames 2 .. 2+le of the centred STFT
  const out = new Float32Array(4 * BINS * frames);
  const re = new Float64Array(NFFT), im = new Float64Array(NFFT);
  for (let c = 0; c < 2; c++) {
    const src = x[c];
    // padded signal p[j] = src[reflect(j - pad)] for j in [0, padLen); stft centre pad: reflect again by NFFT/2
    const p = new Float64Array(padLen);
    for (let j = 0; j < padLen; j++) { const k = j - pad; p[j] = (k >= 0 && k < L) ? src[k] : src[reflectIndex(k, L)]; }
    for (let f = 0; f < frames; f++) {
      const start = (f + 2) * HOP - NFFT / 2;
      for (let i = 0; i < NFFT; i++) { re[i] = p[reflectIndex(start + i, padLen)] * WIN[i]; im[i] = 0; }
      fft(re, im);
      for (let k = 0; k < BINS; k++) {
        out[((c * 2) * BINS + k) * frames + f] = re[k] * SCALE;
        out[((c * 2 + 1) * BINS + k) * frames + f] = im[k] * SCALE;
      }
    }
  }
  return { data: out, frames };
}

// HTDemucs._ispec for one source: CaC [4, 2048, le] (offset into a bigger buffer) -> [left, right] length L
export function demucsISpec(spec, off, frames, L) {
  const n = frames + 4, pad = (HOP >> 1) * 3;
  const leOut = HOP * Math.ceil(L / HOP) + 2 * pad; // = HOP * (n - 1)
  const total = NFFT + HOP * (n - 1);
  const re = new Float64Array(NFFT), im = new Float64Array(NFFT);
  const env = new Float64Array(total);
  for (let t = 0; t < n; t++) for (let i = 0; i < NFFT; i++) env[t * HOP + i] += WIN[i] * WIN[i];
  const res = [];
  for (let c = 0; c < 2; c++) {
    const y = new Float64Array(total);
    for (let t = 0; t < n; t++) {
      const f = t - 2;
      re.fill(0); im.fill(0);
      if (f >= 0 && f < frames) {
        for (let k = 0; k < BINS; k++) {
          re[k] = spec[off + ((c * 2) * BINS + k) * frames + f];
          im[k] = spec[off + ((c * 2 + 1) * BINS + k) * frames + f];
        }
        // bin 2048 (Nyquist) is zero; Hermitian mirror
        for (let k = 1; k < BINS; k++) { re[NFFT - k] = re[k]; im[NFFT - k] = -im[k]; }
        im[0] = 0;
        fft(re, im, true);
        const g = Math.sqrt(NFFT) / NFFT; // normalized inverse + 1/N of the inverse FFT
        for (let i = 0; i < NFFT; i++) y[t * HOP + i] += re[i] * g * WIN[i];
      }
    }
    const o = new Float32Array(L), s = NFFT / 2 + pad;
    for (let i = 0; i < L; i++) { const e = env[s + i]; o[i] = e > 1e-11 ? y[s + i] / e : 0; }
    res.push(o);
    void leOut;
  }
  return res;
}

// Run the network on one segment (mix [2][L] already normalised). Returns sources [S][2][L].
export async function runSegment(session, Tensor, meta, mix) {
  const L = meta.segment_samples, S = meta.sources.length;
  const { data: mag, frames } = demucsSpec(mix, L);
  const m = new Float32Array(2 * L); m.set(mix[0], 0); m.set(mix[1], L);
  const out = await session.run({ mix: new Tensor('float32', m, [1, 2, L]), mag: new Tensor('float32', mag, [1, 4, BINS, frames]) });
  const spec = out.spec.data, wave = out.wave.data, res = [];
  for (let s = 0; s < S; s++) {
    const x = demucsISpec(spec, s * 4 * BINS * frames, frames, L);
    for (let c = 0; c < 2; c++) {
      const w = wave.subarray((s * 2 + c) * L, (s * 2 + c + 1) * L), xc = x[c];
      for (let i = 0; i < L; i++) xc[i] += w[i];
    }
    res.push(x);
  }
  return res;
}

// demucs.apply.apply_model with overlap 0.25 (no shifts): stereo [2][N] at 44.1 kHz -> { name: [2][N] }
export async function separate(session, Tensor, meta, stereo, { overlap = 0.25, onProgress = null } = {}) {
  const N = stereo[0].length, L = meta.segment_samples, S = meta.sources.length;
  // normalise like demucs/separate.py
  const ref = new Float32Array(N);
  for (let i = 0; i < N; i++) ref[i] = (stereo[0][i] + stereo[1][i]) / 2;
  let mean = 0; for (let i = 0; i < N; i++) mean += ref[i]; mean /= N;
  let v = 0; for (let i = 0; i < N; i++) v += (ref[i] - mean) ** 2;
  const std = Math.sqrt(v / Math.max(1, N - 1)) || 1;
  const x = stereo.map(ch => { const o = new Float32Array(N); for (let i = 0; i < N; i++) o[i] = (ch[i] - mean) / std; return o; });

  const stride = Math.floor((1 - overlap) * L);
  const weight = new Float32Array(L);
  const h = L >> 1;
  for (let i = 0; i < h; i++) weight[i] = i + 1;
  for (let i = h; i < L; i++) weight[i] = L - i;
  const wmax = Math.max(...[weight[h - 1], weight[h]]);
  for (let i = 0; i < L; i++) weight[i] /= wmax;
  const out = Array.from({ length: S }, () => [new Float32Array(N), new Float32Array(N)]);
  const wsum = new Float32Array(N);
  const offsets = []; for (let o = 0; o < N; o += stride) offsets.push(o);
  for (let si = 0; si < offsets.length; si++) {
    const off = offsets[si], le = Math.min(L, N - off), d = (L - le) >> 1, start = off - d;
    const seg = [new Float32Array(L), new Float32Array(L)];
    for (let c = 0; c < 2; c++) for (let i = 0; i < L; i++) { const k = start + i; if (k >= 0 && k < N) seg[c][i] = x[c][k]; }
    const res = await runSegment(session, Tensor, meta, seg);
    for (let s = 0; s < S; s++) for (let c = 0; c < 2; c++) {
      const r = res[s][c], o = out[s][c];
      for (let i = 0; i < le; i++) o[off + i] += r[d + i] * weight[i];
    }
    for (let i = 0; i < le; i++) wsum[off + i] += weight[i];
    if (onProgress) onProgress((si + 1) / offsets.length);
  }
  const stems = {};
  for (let s = 0; s < S; s++) {
    for (let c = 0; c < 2; c++) { const o = out[s][c]; for (let i = 0; i < N; i++) o[i] = o[i] / (wsum[i] || 1) * std + mean; }
    stems[meta.sources[s]] = out[s];
  }
  return stems;
}

// a Demucs model or bag of models (htdemucs_ft: one specialised network per source)
// loaded = { meta: { sources, models: [{ weights, segment_samples, frames }] }, sessions: [...] }
export async function separateDemucs(loaded, Tensor, stereo, { onProgress = null, overlap = 0.25, need = null } = {}) {
  const { meta, sessions } = loaded, srcs = meta.sources;
  // models that only contribute to sources nobody needs are skipped (htdemucs_ft: 'other' comes from htdemucs_6s)
  const run = meta.models.map((sm, i) => i).filter(i => !need || srcs.some((s, k) => need.includes(s) && (meta.models[i].weights || [])[k]));
  const n = run.length;
  const N = stereo[0].length, acc = {}, wsum = {};
  for (const s of srcs) { acc[s] = [new Float32Array(N), new Float32Array(N)]; wsum[s] = 0; }
  for (let r = 0; r < n; r++) {
    const i = run[r], sm = meta.models[i], w = sm.weights || srcs.map(() => 1);
    const res = await separate(sessions[i], Tensor, { ...sm, sources: sm.sources || srcs }, stereo,
      { overlap, onProgress: onProgress ? (p) => onProgress((r + p) / n) : null });
    srcs.forEach((s, k) => {
      if (!w[k]) return;
      for (let c = 0; c < 2; c++) { const a = acc[s][c], r = res[s][c]; for (let j = 0; j < N; j++) a[j] += r[j] * w[k]; }
      wsum[s] += w[k];
    });
  }
  for (const s of srcs) if (wsum[s] && wsum[s] !== 1) for (let c = 0; c < 2; c++) { const a = acc[s][c]; for (let j = 0; j < N; j++) a[j] /= wsum[s]; }
  return acc;
}
