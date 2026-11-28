// music2sid – BS-RoFormer / Mel-Band RoFormer separation (ONNX network, STFT here)
// (c) IT-DUMMKOPFEN, GPL-3.0. Models and chunking scheme: ZFTurbo/Music-Source-Separation-Training (MIT),
// lucidrains/BS-RoFormer (MIT); weights see models.js.
import { stft, istft } from './stft.js';

// one chunk [L, R] (length = chunk) -> sources [N][2][chunk]
async function runChunk(session, Tensor, meta, part) {
  const C = meta.chunk_size, o = { nfft: meta.n_fft, hop: meta.hop, normalized: meta.normalized };
  const S = [stft(part[0], o), stft(part[1], o)];
  const F = S[0].bins, T = S[0].frames;
  const inp = new Float32Array(F * 2 * T * 2);
  for (let f = 0; f < F; f++) for (let s = 0; s < 2; s++) {
    const row = (f * 2 + s) * T * 2, re = S[s].re, im = S[s].im;
    for (let t = 0; t < T; t++) { inp[row + t * 2] = re[f * T + t]; inp[row + t * 2 + 1] = im[f * T + t]; }
  }
  const out = await session.run({ stft: new Tensor('float32', inp, [1, F * 2, T, 2]) });
  const m = out.mask.data, N = out.mask.dims[1];
  const res = [];
  for (let n = 0; n < N; n++) {
    const ch = [];
    for (let s = 0; s < 2; s++) {
      const re = new Float32Array(F * T), im = new Float32Array(F * T);
      for (let f = 0; f < F; f++) {
        const row = ((n * F * 2) + f * 2 + s) * T * 2, xr = S[s].re, xi = S[s].im;
        for (let t = 0; t < T; t++) {
          const a = xr[f * T + t], b = xi[f * T + t], c = m[row + t * 2], d = m[row + t * 2 + 1];
          re[f * T + t] = a * c - b * d; im[f * T + t] = a * d + b * c;
        }
      }
      if (meta.zero_dc) for (let t = 0; t < T; t++) { re[t] = 0; im[t] = 0; }
      ch.push(istft(re, im, T, { ...o, length: C }));
    }
    res.push(ch);
  }
  return res;
}

const reflectPad = (x, a, b) => {
  const n = x.length, o = new Float32Array(n + a + b);
  for (let i = 0; i < o.length; i++) { let k = i - a; while (k < 0 || k >= n) { if (k < 0) k = -k; if (k >= n) k = 2 * (n - 1) - k; } o[i] = x[k]; }
  return o;
};

// stereo [2][N] at 44.1 kHz -> { source: [2][N] } (single-source models also give 'rest' = mix - source)
export async function separateRoformer(session, Tensor, meta, stereo, { onProgress = null } = {}) {
  const C = meta.chunk_size, NO = Math.max(1, meta.num_overlap || 2), step = Math.floor(C / NO), fade = Math.floor(C / 10), border = C - step;
  const N0 = stereo[0].length;
  const doPad = N0 > 2 * border && border > 0;
  const mix = doPad ? stereo.map(c => reflectPad(c, border, border)) : stereo.map(c => Float32Array.from(c));
  const N = mix[0].length;
  const win = new Float32Array(C).fill(1);
  for (let i = 0; i < fade; i++) { win[i] = fade > 1 ? i / (fade - 1) : 1; win[C - fade + i] = fade > 1 ? 1 - i / (fade - 1) : 1; }
  const NS = meta.sources.length;
  const acc = Array.from({ length: NS }, () => [new Float32Array(N), new Float32Array(N)]);
  const cnt = new Float32Array(N);
  const starts = []; for (let i = 0; i < N; i += step) starts.push(i);
  for (let si = 0; si < starts.length; si++) {
    const i = starts[si], len = Math.min(C, N - i);
    const part = mix.map(c => {
      const p = c.subarray(i, i + len);
      if (len === C) return p;
      if (len > C / 2 + 1) return reflectPad(p, 0, C - len);
      const z = new Float32Array(C); z.set(p); return z;
    });
    const res = await runChunk(session, Tensor, meta, part);
    const w = Float32Array.from(win);
    if (i === 0) w.fill(1, 0, fade); else if (i + C >= N) w.fill(1, C - fade);
    for (let s = 0; s < NS; s++) for (let c = 0; c < 2; c++) { const a = acc[s][c], r = res[s][c]; for (let k = 0; k < len; k++) a[i + k] += r[k] * w[k]; }
    for (let k = 0; k < len; k++) cnt[i + k] += w[k];
    if (onProgress) onProgress((si + 1) / starts.length);
  }
  const off = doPad ? border : 0, out = {};
  for (let s = 0; s < NS; s++) out[meta.sources[s]] = acc[s].map(a => { const o = new Float32Array(N0); for (let k = 0; k < N0; k++) o[k] = a[off + k] / (cnt[off + k] || 1); return o; });
  if (NS === 1) { const v = out[meta.sources[0]]; out.rest = stereo.map((c, ch) => { const o = new Float32Array(N0); for (let k = 0; k < N0; k++) o[k] = c[k] - v[ch][k]; return o; }); }
  return out;
}
