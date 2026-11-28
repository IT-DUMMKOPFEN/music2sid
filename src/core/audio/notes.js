// music2sid – polyphonic note detection with Basic Pitch (ONNX)
// (c) IT-DUMMKOPFEN, GPL-3.0. Basic Pitch model + note creation algorithm: (c) Spotify AB, Apache-2.0
// (port of basic_pitch/inference.py and basic_pitch/note_creation.py).
import { resample, toMono } from './dsp.js';

export const BP_RATE = 22050, BP_HOP = 256, BP_WIN = 43844, BP_FPS = Math.floor(BP_RATE / BP_HOP); // 86
const OVERLAP_FRAMES = 30, OVERLAP = OVERLAP_FRAMES * BP_HOP, HOP = BP_WIN - OVERLAP;
const MIDI_OFFSET = 21, NB = 88;

// run the model: mono audio at 22050 Hz -> { note, onset, contour } frame matrices (Float32Array rows)
export async function basicPitch(session, Tensor, audio22, { onProgress = null } = {}) {
  const n = audio22.length;
  const padded = new Float32Array(n + OVERLAP / 2); padded.set(audio22, OVERLAP / 2);
  const starts = []; for (let i = 0; i < padded.length; i += HOP) starts.push(i);
  const inName = session.inputNames[0];
  const outNote = 'StatefulPartitionedCall:1', outOnset = 'StatefulPartitionedCall:2', outContour = 'StatefulPartitionedCall:0';
  const res = { note: [], onset: [], contour: [] };
  const olap = OVERLAP_FRAMES / 2, BATCH = 8;
  for (let b = 0; b < starts.length; b += BATCH) {
    const chunk = starts.slice(b, b + BATCH), data = new Float32Array(chunk.length * BP_WIN);
    chunk.forEach((s, k) => data.set(padded.subarray(s, Math.min(padded.length, s + BP_WIN)), k * BP_WIN));
    const o = await session.run({ [inName]: new Tensor('float32', data, [chunk.length, BP_WIN, 1]) });
    for (const [key, name, bins] of [['note', outNote, NB], ['onset', outOnset, NB], ['contour', outContour, NB * 3]]) {
      const t = o[name], frames = t.dims[1];
      for (let k = 0; k < chunk.length; k++) for (let f = olap; f < frames - olap; f++) {
        res[key].push(t.data.slice((k * frames + f) * bins, (k * frames + f + 1) * bins));
      }
    }
    if (onProgress) onProgress(Math.min(1, (b + BATCH) / starts.length));
  }
  const nOut = Math.floor(n * (BP_FPS / BP_RATE));
  for (const k in res) res[k].length = Math.min(res[k].length, nOut);
  return res;
}

// basic_pitch.note_creation.output_to_notes_polyphonic (+ infer_onsets, melodia trick)
export function notesFromOutput(out, { onsetThresh = 0.5, frameThresh = 0.3, minNoteMs = 127.7, minMidi = 0, maxMidi = 127,
  inferOnsets = true, melodia = true, energyTol = 11 } = {}) {
  const T = out.note.length;
  if (!T) return [];
  const minLen = Math.round(minNoteMs / 1000 * (BP_RATE / BP_HOP));
  const frames = out.note.map(r => Float32Array.from(r)), onsets = out.onset.map(r => Float32Array.from(r));
  for (let t = 0; t < T; t++) for (let k = 0; k < NB; k++) {
    const m = k + MIDI_OFFSET;
    if (m < minMidi || m > maxMidi) { frames[t][k] = 0; onsets[t][k] = 0; }
  }
  if (inferOnsets) {
    let maxOn = 0, maxDiff = 0;
    const diff = Array.from({ length: T }, () => new Float32Array(NB));
    for (let t = 0; t < T; t++) for (let k = 0; k < NB; k++) {
      maxOn = Math.max(maxOn, onsets[t][k]);
      if (t < 2) continue;
      const d1 = frames[t][k] - frames[t - 1][k], d2 = frames[t][k] - frames[t - 2][k];
      const d = Math.max(0, Math.min(d1, d2));
      diff[t][k] = d; maxDiff = Math.max(maxDiff, d);
    }
    if (maxDiff > 0) for (let t = 0; t < T; t++) for (let k = 0; k < NB; k++) onsets[t][k] = Math.max(onsets[t][k], maxOn * diff[t][k] / maxDiff);
  }
  // local maxima over time
  const cand = [];
  for (let t = 1; t < T - 1; t++) for (let k = 0; k < NB; k++) {
    const v = onsets[t][k];
    if (v >= onsetThresh && v > onsets[t - 1][k] && v > onsets[t + 1][k]) cand.push([t, k]);
  }
  cand.sort((a, b) => b[0] - a[0] || b[1] - a[1]); // backwards in time
  const energy = frames.map(r => Float32Array.from(r));
  const notes = [];
  const mean = (t0, t1, k) => { let s = 0; for (let t = t0; t < t1; t++) s += frames[t][k]; return s / Math.max(1, t1 - t0); };
  for (const [start, k] of cand) {
    if (start >= T - 1) continue;
    let i = start + 1, c = 0;
    while (i < T - 1 && c < energyTol) { if (energy[i][k] < frameThresh) c++; else c = 0; i++; }
    i -= c;
    if (i - start <= minLen) continue;
    for (let t = start; t < i; t++) { energy[t][k] = 0; if (k < NB - 1) energy[t][k + 1] = 0; if (k > 0) energy[t][k - 1] = 0; }
    notes.push({ t0: start, t1: i, midi: k + MIDI_OFFSET, amp: mean(start, i, k) });
  }
  if (melodia) {
    // repeatedly take the strongest remaining frame activation (energy values only ever drop to 0,
    // so one descending sort replaces the argmax over the whole matrix in every step)
    const cells = [];
    for (let t = 0; t < T; t++) { const r = energy[t]; for (let k = 0; k < NB; k++) if (r[k] > frameThresh) cells.push(t * NB + k); }
    const val = new Float32Array(cells.length);
    cells.forEach((c, i) => { val[i] = energy[Math.floor(c / NB)][c % NB]; });
    const order = Array.from(cells.keys()).sort((a, b) => val[b] - val[a]);
    for (const oi of order) {
      const bt = Math.floor(cells[oi] / NB), bk = cells[oi] % NB;
      if (!(energy[bt][bk] > frameThresh)) continue;
      energy[bt][bk] = 0;
      const clear = (t) => { energy[t][bk] = 0; if (bk < NB - 1) energy[t][bk + 1] = 0; if (bk > 0) energy[t][bk - 1] = 0; };
      let i = bt + 1, c = 0;
      while (i < T - 1 && c < energyTol) { if (energy[i][bk] < frameThresh) c++; else c = 0; clear(i); i++; }
      const iEnd = i - 1 - c;
      i = bt - 1; c = 0;
      while (i > 0 && c < energyTol) { if (energy[i][bk] < frameThresh) c++; else c = 0; clear(i); i--; }
      const iStart = i + 1 + c;
      if (iEnd - iStart <= minLen) continue;
      notes.push({ t0: iStart, t1: iEnd, midi: bk + MIDI_OFFSET, amp: mean(iStart, iEnd, bk) });
    }
  }
  // seconds + fine pitch from the 3-bins-per-semitone contour (for slides / vibrato)
  for (const nt of notes) {
    nt.start = frameTime(nt.t0); nt.end = frameTime(nt.t1);
    nt.bend = pitchTrack(out.contour, nt);
  }
  notes.sort((a, b) => a.t0 - b.t0 || a.midi - b.midi);
  return notes;
}

// unwrapped frame index -> seconds (every window contributes 142 frames but advances only 141.27)
const WIN_FRAMES = 172 - OVERLAP_FRAMES;
export function frameTime(f) {
  const w = Math.floor(f / WIN_FRAMES);
  return (w * HOP + (f - w * WIN_FRAMES) * BP_HOP) / BP_RATE;
}

// per-frame pitch deviation in semitones around the note (contour bins: 3 per semitone, bin 0 = MIDI 21)
function pitchTrack(contour, nt) {
  const c0 = (nt.midi - MIDI_OFFSET) * 3, tr = [];
  for (let t = nt.t0; t < nt.t1; t++) {
    const r = contour[t]; if (!r) break;
    let bi = c0, bv = -1;
    for (let k = Math.max(0, c0 - 4); k <= Math.min(NB * 3 - 1, c0 + 4); k++) if (r[k] > bv) { bv = r[k]; bi = k; }
    tr.push((bi - c0) / 3);
  }
  return tr;
}

export async function detectNotes(session, Tensor, stereo, rate, opts = {}) {
  const mono = resample(toMono(stereo), rate, BP_RATE);
  const out = await basicPitch(session, Tensor, mono, opts);
  return notesFromOutput(out, opts);
}
