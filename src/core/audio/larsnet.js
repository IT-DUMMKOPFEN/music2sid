// music2sid – LarsNet drum separation (kick, snare, toms, hi-hat, cymbals)
// (c) IT-DUMMKOPFEN, GPL-3.0. LarsNet: A. I. Mezza et al., Politecnico di Milano; weights CC BY-NC 4.0
// (non-commercial use). One U-Net per drum predicts a magnitude mask (STFT 4096 / 1024, original phase).
import { stft, istft } from './stft.js';

// sessions: { kick, snare, toms, hihat, cymbals }; drums: [L, R] -> { kick: [L, R], ... }
export async function separateLarsnet(sessions, Tensor, meta, drums, { onProgress = null } = {}) {
  const nfft = meta.n_fft, hop = meta.hop, Fk = meta.F, Tk = meta.T;
  const N0 = drums[0].length;
  // pad_stft_input: (-(len - win) % hop) % win zeros at the end
  const pad = ((-(N0 - nfft) % hop) + hop) % hop % nfft;
  const x = drums.map(c => { const o = new Float32Array(N0 + pad); o.set(c); return o; });
  const S = x.map(c => stft(c, { nfft, hop }));
  const bins = S[0].bins, T = S[0].frames;
  const mag = S.map(s => { const m = new Float32Array(bins * T); for (let i = 0; i < m.length; i++) m[i] = Math.hypot(s.re[i], s.im[i]); return m; });
  const blocks = Math.ceil(T / Tk), out = {};
  let done = 0;
  for (const name of meta.sources) {
    const sess = sessions[name];
    const mask = [new Float32Array(bins * T), new Float32Array(bins * T)]; // rows >= Fk stay 0 (pad_freq_dim)
    for (let b = 0; b < blocks; b++) {
      const inp = new Float32Array(2 * Fk * Tk);
      for (let c = 0; c < 2; c++) for (let f = 0; f < Fk; f++) for (let t = 0; t < Tk; t++) {
        const tt = b * Tk + t; if (tt < T) inp[(c * Fk + f) * Tk + t] = mag[c][f * T + tt];
      }
      const r = await sess.run({ mag: new Tensor('float32', inp, [1, 2, Fk, Tk]) });
      const m = r.mask.data;
      for (let c = 0; c < 2; c++) for (let f = 0; f < Fk; f++) for (let t = 0; t < Tk; t++) {
        const tt = b * Tk + t; if (tt < T) mask[c][f * T + tt] = m[(c * Fk + f) * Tk + t];
      }
    }
    out[name] = [0, 1].map(c => {
      const re = new Float32Array(bins * T), im = new Float32Array(bins * T), s = S[c];
      for (let i = 0; i < re.length; i++) { re[i] = s.re[i] * mask[c][i]; im[i] = s.im[i] * mask[c][i]; }
      return istft(re, im, T, { nfft, hop, length: N0 });
    });
    if (onProgress) onProgress(++done / meta.sources.length);
  }
  return out;
}
