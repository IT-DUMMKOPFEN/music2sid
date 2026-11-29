// music2sid – AI process: stem separation (Demucs), note detection (Basic Pitch), drums, tempo
// (c) IT-DUMMKOPFEN, GPL-3.0
import { ort } from './ort.mjs';
import { makeLoader } from './models.mjs';
import { analyzeAudio } from '../core/music.js';
import fs from 'node:fs';
import path from 'node:path';
import { resample, toMono } from '../core/audio/dsp.js';

// runs as a child process (Electron binary with ELECTRON_RUN_AS_NODE=1): the ONNX Runtime outputs of
// Demucs are too big for the memory sandbox of the Electron main process and its worker threads
const DIRS = { builtinDir: process.env.M2S_MODELS, userDir: process.env.M2S_USER_MODELS };
const post = (m) => process.send(m);

// the separated parts of the last analysis in full quality (44.1 kHz stereo, 16 bit) for the WAV export
let last = null;
const toPcm = (st) => { const n = st[0].length, o = new Int16Array(n * 2); for (let i = 0; i < n; i++) for (let c = 0; c < 2; c++) o[i * 2 + c] = Math.max(-32768, Math.min(32767, Math.round(st[Math.min(c, st.length - 1)][i] * 32767))); return o; };
const DRUM_EN = { bombo: 'kick', redoblante: 'snare', platillos: 'cymbals' };
function writeWav(file, pcm, rate) {
  const h = Buffer.alloc(44), bytes = pcm.length * 2;
  h.write('RIFF', 0); h.writeUInt32LE(36 + bytes, 4); h.write('WAVEfmt ', 8); h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(2, 22);
  h.writeUInt32LE(rate, 24); h.writeUInt32LE(rate * 4, 28); h.writeUInt16LE(4, 32); h.writeUInt16LE(16, 34); h.write('data', 36); h.writeUInt32LE(bytes, 40);
  fs.writeFileSync(file, Buffer.concat([h, Buffer.from(pcm.buffer, pcm.byteOffset, bytes)]));
}

process.on('message', async (m) => {
  if (m.type === 'export') {
    // names: 'vocals', 'drums', … or 'd:kick' (a drum of the drum model)
    try {
      if (!last) throw new Error('no analysis');
      const files = [];
      for (const name of m.names) {
        const drum = name.startsWith('d:'), key = drum ? name.slice(2) : name;
        const pcm = drum ? last.drumStems[key] : last.stems[key];
        if (!pcm) continue;
        const f = path.join(m.dir, `${m.base}_${drum ? 'drums_' + (DRUM_EN[key] || key) : key}.wav`);
        writeWav(f, pcm, last.rate); files.push(f);
      }
      post({ type: 'result', id: m.id, result: { files } });
    } catch (e) { post({ type: 'error', id: m.id, message: String(e.message || e) }); }
    return;
  }
  if (m.type !== 'analyze') return;
  const load = makeLoader(DIRS);
  try {
    const ai = await analyzeAudio({ rate: m.rate, channels: m.channels }, load, ort.Tensor, {
      bpm: m.bpm || 0, ai: m.ai || {},
      onProgress: (stage, p, detail) => post({ type: 'progress', stage, p, detail }),
    });
    // the UI gets everything at 22050 Hz mono (stems for listening and for the instrument samples)
    const R = 22050;
    const mono = (st) => resample(toMono(st), ai.rate, R);
    const stems = {}, drumStems = {};
    for (const [k, v] of Object.entries(ai.stems)) stems[k] = mono(v);
    if (ai.drumStems) for (const [k, v] of Object.entries(ai.drumStems)) drumStems[k] = mono(v);
    const res = {
      rate: R, mix: mono(ai.mix), stems, drumStems, notes: ai.notes, drums: ai.drums, duration: ai.duration, used: ai.used,
      grid: { bpm: ai.grid.bpm, beatSec: ai.grid.beatSec, rowSec: ai.grid.rowSec, rowsPerBeat: ai.grid.rowsPerBeat, t0: ai.grid.t0, downbeat: ai.grid.downbeat },
    };
    last = { rate: ai.rate, stems: {}, drumStems: {} };
    for (const [k, v] of Object.entries(ai.stems)) last.stems[k] = toPcm(v);
    if (ai.drumStems) for (const [k, v] of Object.entries(ai.drumStems)) last.drumStems[k] = toPcm(v);
    post({ type: 'result', id: m.id, result: res });
  } catch (e) {
    post({ type: 'error', id: m.id, message: String((e && e.stack) || e) });
  } finally {
    await load.release();
  }
});
