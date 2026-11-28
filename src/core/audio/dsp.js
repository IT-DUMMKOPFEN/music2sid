// music2sid – basic signal processing: FFT, resampling, mono mix, windows
// (c) IT-DUMMKOPFEN, GPL-3.0

const fftCache = new Map();
function plan(n) {
  let p = fftCache.get(n);
  if (p) return p;
  const bits = Math.log2(n);
  if (bits % 1) throw new Error('FFT size must be a power of 2');
  const rev = new Uint32Array(n);
  for (let i = 0; i < n; i++) { let r = 0; for (let b = 0; b < bits; b++) r |= ((i >> b) & 1) << (bits - 1 - b); rev[i] = r; }
  const cos = new Float64Array(n / 2), sin = new Float64Array(n / 2);
  for (let i = 0; i < n / 2; i++) { cos[i] = Math.cos(2 * Math.PI * i / n); sin[i] = Math.sin(2 * Math.PI * i / n); }
  p = { rev, cos, sin };
  fftCache.set(n, p);
  return p;
}

// in-place complex FFT (sign -1 forward, +1 inverse without 1/n scaling)
export function fft(re, im, inverse = false) {
  const n = re.length, { rev, cos, sin } = plan(n);
  for (let i = 0; i < n; i++) {
    const j = rev[i];
    if (j > i) { let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; }
  }
  const s = inverse ? 1 : -1;
  for (let size = 2; size <= n; size <<= 1) {
    const half = size >> 1, step = n / size;
    for (let i = 0; i < n; i += size) {
      for (let j = 0, k = 0; j < half; j++, k += step) {
        const wr = cos[k], wi = s * sin[k];
        const a = i + j, b = a + half;
        const xr = re[b] * wr - im[b] * wi, xi = re[b] * wi + im[b] * wr;
        re[b] = re[a] - xr; im[b] = im[a] - xi;
        re[a] += xr; im[a] += xi;
      }
    }
  }
}

export function hann(n, periodic = true) {
  const w = new Float64Array(n), d = periodic ? n : n - 1;
  for (let i = 0; i < n; i++) w[i] = 0.5 - 0.5 * Math.cos(2 * Math.PI * i / d);
  return w;
}

export function toMono(channels) {
  if (channels.length === 1) return Float32Array.from(channels[0]);
  const n = channels[0].length, o = new Float32Array(n);
  for (const c of channels) for (let i = 0; i < n; i++) o[i] += c[i];
  for (let i = 0; i < n; i++) o[i] /= channels.length;
  return o;
}

// windowed-sinc resampler with a precomputed polyphase kernel table (rational ratios like 44100 -> 22050
// or 48000 -> 44100 have few distinct phases); good enough for analysis and model input
const gcd = (a, b) => { while (b) [a, b] = [b, a % b]; return a; };
export function resample(x, from, to) {
  if (from === to) return Float32Array.from(x);
  from = Math.round(from); to = Math.round(to);
  const g = gcd(from, to), P = to / g, Q = from / g; // output i sits at input position i * Q / P
  const n = Math.floor(x.length * P / Q), o = new Float32Array(n);
  const ratio = P / Q, cut = Math.min(1, ratio) * 0.95, half = 16, taps = 2 * half;
  const phases = P <= 4096 ? P : 0;
  let table = null;
  if (phases) {
    table = new Float32Array(phases * taps);
    for (let ph = 0; ph < phases; ph++) {
      const frac = ph / P; let ws = 0;
      for (let j = 0; j < taps; j++) {
        const d = frac - (j - half + 1), a = Math.PI * d * cut;
        const w = (d === 0 ? 1 : Math.sin(a) / a) * (0.5 + 0.5 * Math.cos(Math.PI * d / half));
        table[ph * taps + j] = w; ws += w;
      }
      for (let j = 0; j < taps; j++) table[ph * taps + j] /= ws;
    }
  }
  for (let i = 0; i < n; i++) {
    const num = i * Q, c = Math.floor(num / P), ph = num - c * P;
    let acc = 0;
    if (table) {
      const base = ph * taps, k0 = c - half + 1;
      if (k0 >= 0 && k0 + taps <= x.length) for (let j = 0; j < taps; j++) acc += x[k0 + j] * table[base + j];
      else for (let j = 0; j < taps; j++) { const k = k0 + j; if (k >= 0 && k < x.length) acc += x[k] * table[base + j]; }
    } else {
      const t = num / P; let ws = 0;
      for (let k = c - half + 1; k <= c + half; k++) {
        if (k < 0 || k >= x.length) continue;
        const d = t - k, a = Math.PI * d * cut;
        const w = (d === 0 ? 1 : Math.sin(a) / a) * (0.5 + 0.5 * Math.cos(Math.PI * d / half));
        acc += x[k] * w; ws += w;
      }
      acc = ws ? acc / ws : 0;
    }
    o[i] = acc;
  }
  return o;
}

export function rms(x, a = 0, b = x.length) {
  let s = 0; for (let i = a; i < b; i++) s += x[i] * x[i];
  return Math.sqrt(s / Math.max(1, b - a));
}

// magnitude spectrogram frames (for onset / drum analysis)
export function stftMag(x, n = 1024, hop = 256) {
  const w = hann(n), frames = Math.max(1, Math.floor((x.length - n) / hop) + 1), bins = n / 2 + 1;
  const out = new Array(frames), re = new Float64Array(n), im = new Float64Array(n);
  for (let f = 0; f < frames; f++) {
    const o = f * hop;
    for (let i = 0; i < n; i++) { re[i] = (x[o + i] || 0) * w[i]; im[i] = 0; }
    fft(re, im);
    const m = new Float32Array(bins);
    for (let k = 0; k < bins; k++) m[k] = Math.hypot(re[k], im[k]);
    out[f] = m;
  }
  return out;
}

export const midiHz = (m) => 440 * 2 ** ((m - 69) / 12);
export const hzMidi = (f) => 69 + 12 * Math.log2(f / 440);
