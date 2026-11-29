// music2sid – core self-test without the AI models (runs in CI)
// synthetic stems + notes + drum hits -> virtual module -> instruments -> SID for every SID count,
// plus STFT/iSTFT round trip of the Demucs wrapper and a run of the 6502 player.
import fs from 'fs'; import path from 'path';
import { demucsSpec, demucsISpec } from '../../src/core/audio/demucs.js';
import { buildModule, analyzeMusic, convertMusic, SID_CHOICES } from '../../src/core/music.js';
import { setModel } from '../../src/core/classifier.js';
import { SIDPlayer, parsePSID } from '../../src/core/sid.js';
import { notesFromOutput, frameTime } from '../../src/core/audio/notes.js';
import { transcribeDrums } from '../../src/core/audio/drums.js';
import { analyzeTempo } from '../../src/core/audio/tempo.js';

const ROOT = path.join(path.dirname(new URL(import.meta.url).pathname), '../..');
let fails = 0;
// deterministic noise (the test must not depend on luck)
let seed = 12345;
Math.random = () => { seed = (seed * 1103515245 + 12345) >>> 0; return seed / 4294967296; };
const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };

// 1. STFT round trip (spec -> ispec with the 4 CaC channels = identity)
{
  const L = 44100; const x = [new Float32Array(L), new Float32Array(L)];
  for (let i = 0; i < L; i++) { x[0][i] = Math.sin(i * 0.05) * 0.3 + (Math.random() - 0.5) * 0.05; x[1][i] = Math.cos(i * 0.031) * 0.2; }
  const { data, frames } = demucsSpec(x, L);
  const y = demucsISpec(data, 0, frames, L);
  let e = 0; for (let c = 0; c < 2; c++) for (let i = 2048; i < L - 2048; i++) e = Math.max(e, Math.abs(y[c][i] - x[c][i]));
  ok(e < 2e-3, `Demucs STFT/iSTFT round trip (without the edges) (max error ${e.toExponential(2)})`);
}

// 2. synthetic song: 120 BPM, bass on 8ths, kick on beats, snare on 2+4, hats on 8ths, lead melody
const rate = 44100, dur = 16, N = rate * dur, beat = 0.5;
const mk = () => new Float32Array(N);
const stems = { drums: mk(), bass: mk(), vocals: mk(), guitar: mk(), piano: mk(), other: mk() };
const notes = { bass: [], vocals: [], guitar: [], piano: [], other: [] };
const hz = (m) => 440 * 2 ** ((m - 69) / 12);
const addTone = (arr, t0, t1, m, a, kind = 'saw') => {
  const f = hz(m); for (let i = Math.floor(t0 * rate); i < Math.min(N, t1 * rate); i++) {
    const t = i / rate - t0, ph = (t * f) % 1, env = Math.min(1, t * 200) * Math.exp(-t * 1.5);
    arr[i] += a * env * (kind === 'saw' ? 2 * ph - 1 : Math.sin(2 * Math.PI * ph));
  }
};
const bassLine = [40, 40, 43, 45, 40, 40, 47, 45];
for (let k = 0; k < dur / (beat / 2); k++) {
  const t = 0.2 + k * beat / 2, m = bassLine[k % 8];
  addTone(stems.bass, t, t + 0.22, m, 0.4); notes.bass.push({ start: t, end: t + 0.22, midi: m, amp: 0.6, bend: [] });
}
const mel = [64, 67, 69, 71, 72, 71, 69, 67];
for (let k = 0; k < dur / beat; k++) {
  const t = 0.2 + k * beat, m = mel[k % 8];
  addTone(stems.vocals, t, t + 0.45, m, 0.3, 'sine'); notes.vocals.push({ start: t, end: t + 0.45, midi: m, amp: 0.5 + 0.2 * (k % 2), bend: [] });
  if (k % 4 === 0) for (const d of [0, 4, 7]) { addTone(stems.other, t, t + 1.9, 52 + d, 0.15); notes.other.push({ start: t, end: t + 1.9, midi: 52 + d, amp: 0.45, bend: [] }); }
}
for (let k = 0; k < dur / beat * 2; k++) {
  const t = 0.2 + k * beat / 2, i0 = Math.floor(t * rate);
  { let p1 = 0, p2 = 0; for (let i = 0; i < rate * 0.05; i++) { const w = Math.random() - 0.5, h = w - 2 * p1 + p2; p2 = p1; p1 = w; stems.drums[i0 + i] += h * 0.2 * Math.exp(-i / 400); } } // hat (high-passed noise)
  if (k % 2 === 0) for (let i = 0; i < rate * 0.15; i++) stems.drums[i0 + i] += 0.8 * Math.sin(2 * Math.PI * 55 * i / rate * (1 + 2 * Math.exp(-i / 300))) * Math.exp(-i / 1500); // kick
  if (k % 4 === 2) for (let i = 0; i < rate * 0.12; i++) stems.drums[i0 + i] += (Math.random() - 0.5) * 0.9 * Math.exp(-i / 900); // snare
}
const mix = mk(); for (const s of Object.values(stems)) for (let i = 0; i < N; i++) mix[i] += s[i];
const drums = transcribeDrums([stems.drums], rate);
const types = {}; for (const h of drums) types[h.type] = (types[h.type] || 0) + 1;
ok((types.kick || 0) >= 22 && (types.snare || 0) >= 12 && (types.hihat || 0) >= 35, `drum transcription ${JSON.stringify(types)}`);
const grid = analyzeTempo(mix, rate, { drums: stems.drums, bass: stems.bass });
ok(Math.abs(grid.bpm - 120) < 1.5, `tempo ${grid.bpm.toFixed(2)} BPM (expected 120)`);
ok(Math.abs(frameTime(142) - 36164 / 22050) < 1e-9, 'Basic Pitch frame times');
// note creation on a fake activation matrix (one note at MIDI 60, frames 10-40)
{
  const T = 80, row = () => new Float32Array(88), out = { note: [], onset: [], contour: [] };
  for (let t = 0; t < T; t++) { const n = row(), o = row(); if (t >= 10 && t < 40) n[39] = 0.8; if (t === 10) o[39] = 0.9; out.note.push(n); out.onset.push(o); out.contour.push(new Float32Array(264)); }
  const ns = notesFromOutput(out);
  ok(ns.length === 1 && ns[0].midi === 60 && ns[0].t0 === 10 && ns[0].t1 === 40, `note creation ${JSON.stringify(ns.map(n => [n.midi, n.t0, n.t1]))}`);
}

// 3. module + SID for every SID count
setModel(JSON.parse(fs.readFileSync(path.join(ROOT, 'src/core/model.json'))));
const wrap = (x) => [x];
const ai = { rate, mix: [mix], stems: Object.fromEntries(Object.entries(stems).map(([k, v]) => [k, wrap(v)])), notes, drums, grid, duration: dur };
const ctx = buildModule(ai, { title: 'selftest' });
ok(ctx.parts.some(p => p.role === 'bass') && ctx.parts.some(p => p.role === 'vocal_lead') && ctx.parts.some(p => p.role === 'kick'), `parts: ${ctx.parts.map(p => p.role).join(', ')}`);
const an = analyzeMusic(ctx, {});
const bassA = an.samples.find(a => a.role === 'bass');
ok(bassA && bassA.cls === 'bass', 'bass part gets a bass instrument');
for (const sids of SID_CHOICES) {
  const r = convertMusic(ctx, an, { sids, title: 'selftest' });
  const tune = parsePSID(r.sid);
  const pl = new SIDPlayer(44100); pl.load(r.sid);
  const buf = new Float32Array(44100 * 4); pl.generate(buf);
  let e = 0; for (const v of buf) e += v * v;
  ok(r.voices === sids * 3 && tune.sids.length === sids && e > 1 && r.songs[0].ext === (sids > 2 ? 'ggt' : 'sng'),
    `${sids} SID(s): .sid ${r.sidInfo.size} bytes, .${r.songs[0].ext}, preview energy ${e.toFixed(0)}`);
}
// only some parts into the SID (bass + kick)
{
  const c2 = buildModule(ai, { title: 'selftest', use: { stems: ['bass', 'drums'], drums: ['kick'] } });
  const roles = c2.parts.map(p => p.role).sort().join(',');
  const r = convertMusic(c2, analyzeMusic(c2, {}), { sids: 1 });
  ok(roles === 'bass,kick' && r.sid.length > 0, `part selection bass + kick -> ${roles}`);
}
// instrument AI: a note of a known SID instrument must be found again (much closer than a wrong preset)
{
  const { matchInstrument, renderNote, toInstrument } = await import('../../src/core/soundmatch.js');
  const truth = toInstrument({ w: 2, atk: 0, A: 0, D: 9, S: 4, Rl: 8, pw: 4, pws: 0, ft: 1, res: 8, cut: 12, cs: 0, oct: 0 }, false);
  const audio = renderNote(truth.preset, truth.env, { note: 36, gateSec: 0.4, totalSec: 0.8, model: '8580' });
  const wrong = toInstrument({ w: 0, atk: 0, A: 9, D: 9, S: 15, Rl: 9, pw: 8, pws: 0, ft: 0, res: 0, cut: 16, cs: 0, oct: 0 }, false);
  const r = matchInstrument({ audio, note: 36, gateSec: 0.4, cls: 'bass', info: {}, library: [{ id: 'wrong', ...wrong }] }, { model: '8580', budget: 120 });
  ok(r.loss < r.libLoss * 0.5, `instrument AI finds a SID sound again (distance ${r.loss.toFixed(2)} vs wrong preset ${r.libLoss.toFixed(2)})`);
}
// instrument AI for drums: an electronic bass drum (falling sine, 80 ms) must become a short, low SID drum
// that dies away by itself (no sustain: in the song the gate stays open until the next hit)
{
  const { matchInstrument, renderNote } = await import('../../src/core/soundmatch.js');
  const R = 22050, audio = new Float32Array(R * 0.6);
  let ph = 0; for (let i = 0; i < audio.length; i++) { const t = i / R; ph += 2 * Math.PI * (50 + 100 * Math.exp(-t / 0.03)) / R; audio[i] = Math.sin(ph) * Math.exp(-t / 0.08); }
  const r = matchInstrument({ audio, note: 48, gateSec: 0.05, endSec: 0.3, drum: true, cls: 'kick', info: {}, library: [] }, { model: '8580', budget: 120 });
  const x = renderNote(r.preset, r.env, { note: 48, gateSec: 0.6, totalSec: 0.6, model: '8580' });
  const pk = x.reduce((m, v) => Math.max(m, Math.abs(v)), 0), tail = x.subarray(Math.round(0.45 * R)).reduce((m, v) => Math.max(m, Math.abs(v)), 0);
  ok((r.env.sr >> 4) === 0 && tail < pk * 0.1 && r.params.bw > 0, `instrument AI drum: kick with body, no sustain (tail ${(tail / pk).toFixed(3)}, loss ${r.loss.toFixed(2)})`);
}
console.log(fails ? `${fails} test(s) failed` : 'all tests passed');
process.exit(fails ? 1 : 0);
