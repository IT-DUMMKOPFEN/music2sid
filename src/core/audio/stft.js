// music2sid – STFT / iSTFT with the semantics of torch.stft / torch.istft
// (center = true with reflect padding, periodic Hann window, onesided, optional normalisation)
// (c) IT-DUMMKOPFEN, GPL-3.0
import { fft, hann } from './dsp.js';

const reflect = (i, n) => { while (i < 0 || i >= n) { if (i < 0) i = -i; if (i >= n) i = 2 * (n - 1) - i; } return i; };

// x: Float32Array -> { re, im } as Float32Array [bins * frames] (bin-major: k * frames + t), frames, bins
export function stft(x, { nfft, hop, normalized = false }) {
  const N = x.length, bins = nfft / 2 + 1, frames = 1 + Math.floor(N / hop);
  const w = hann(nfft), half = nfft / 2, g = normalized ? 1 / Math.sqrt(nfft) : 1;
  const re = new Float32Array(bins * frames), im = new Float32Array(bins * frames);
  const fr = new Float64Array(nfft), fi = new Float64Array(nfft);
  for (let t = 0; t < frames; t++) {
    const s = t * hop - half;
    for (let i = 0; i < nfft; i++) { const k = s + i; fr[i] = x[(k >= 0 && k < N) ? k : reflect(k, N)] * w[i]; fi[i] = 0; }
    fft(fr, fi);
    for (let k = 0; k < bins; k++) { re[k * frames + t] = fr[k] * g; im[k * frames + t] = fi[k] * g; }
  }
  return { re, im, frames, bins };
}

// inverse: re/im [bins * frames] -> Float32Array of `length` samples (centre padding removed)
export function istft(re, im, frames, { nfft, hop, normalized = false, length }) {
  const bins = nfft / 2 + 1, w = hann(nfft), half = nfft / 2;
  const total = nfft + hop * (frames - 1);
  const y = new Float64Array(total), env = new Float64Array(total);
  const fr = new Float64Array(nfft), fi = new Float64Array(nfft);
  const g = (normalized ? Math.sqrt(nfft) : 1) / nfft;
  for (let t = 0; t < frames; t++) {
    for (let k = 0; k < bins; k++) { fr[k] = re[k * frames + t]; fi[k] = im[k * frames + t]; }
    fi[0] = 0; fi[bins - 1] = 0;
    for (let k = 1; k < bins - 1; k++) { fr[nfft - k] = fr[k]; fi[nfft - k] = -fi[k]; }
    fft(fr, fi, true);
    const o = t * hop;
    for (let i = 0; i < nfft; i++) { y[o + i] += fr[i] * g * w[i]; env[o + i] += w[i] * w[i]; }
  }
  const L = length ?? (total - nfft), out = new Float32Array(L);
  for (let i = 0; i < L; i++) { const j = i + half; if (j < total) out[i] = env[j] > 1e-11 ? y[j] / env[j] : 0; }
  return out;
}
