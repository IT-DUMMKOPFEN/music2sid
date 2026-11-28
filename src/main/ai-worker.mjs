// music2sid – AI process: stem separation (Demucs), note detection (Basic Pitch), drums, tempo
// (c) IT-DUMMKOPFEN, GPL-3.0
import fs from 'node:fs';
import path from 'node:path';
import { ort, createSession } from './ort.mjs';
import { analyzeAudio } from '../core/music.js';
import { resample, toMono } from '../core/audio/dsp.js';

// runs as a child process (Electron binary with ELECTRON_RUN_AS_NODE=1): the ONNX Runtime outputs of
// Demucs are too big for the memory sandbox of the Electron main process and its worker threads
const MODELS = process.env.M2S_MODELS;
const post = (m) => process.send(m);
let models = null;

async function loadModels() {
  if (models) return models;
  const meta = JSON.parse(fs.readFileSync(path.join(MODELS, 'htdemucs_6s.json'), 'utf8'));
  models = {
    demucs: { session: await createSession(path.join(MODELS, 'htdemucs_6s.onnx')), meta },
    pitch: { session: await createSession(path.join(MODELS, 'basic_pitch.onnx')) },
  };
  return models;
}

process.on('message', async (m) => {
  if (m.type !== 'analyze') return;
  try {
    post({ type: 'progress', stage: 'models', p: 0 });
    const md = await loadModels();
    const ai = await analyzeAudio({ rate: m.rate, channels: m.channels }, md, ort.Tensor, {
      bpm: m.bpm || 0,
      onProgress: (stage, p, detail) => post({ type: 'progress', stage, p, detail }),
    });
    // the UI gets everything at 22050 Hz mono (stems for listening and for the instrument samples)
    const R = 22050;
    const mono = (st) => resample(toMono(st), ai.rate, R);
    const stems = {};
    for (const [k, v] of Object.entries(ai.stems)) stems[k] = mono(v);
    const res = {
      rate: R, mix: mono(ai.mix), stems, notes: ai.notes, drums: ai.drums, duration: ai.duration,
      grid: { bpm: ai.grid.bpm, beatSec: ai.grid.beatSec, rowSec: ai.grid.rowSec, rowsPerBeat: ai.grid.rowsPerBeat, t0: ai.grid.t0, downbeat: ai.grid.downbeat },
    };
    post({ type: 'result', id: m.id, result: res });
  } catch (e) {
    post({ type: 'error', id: m.id, message: String((e && e.stack) || e) });
  }
});
