// music2sid – AI process: stem separation (Demucs), note detection (Basic Pitch), drums, tempo
// (c) IT-DUMMKOPFEN, GPL-3.0
import { ort } from './ort.mjs';
import { makeLoader } from './models.mjs';
import { analyzeAudio } from '../core/music.js';
import { resample, toMono } from '../core/audio/dsp.js';

// runs as a child process (Electron binary with ELECTRON_RUN_AS_NODE=1): the ONNX Runtime outputs of
// Demucs are too big for the memory sandbox of the Electron main process and its worker threads
const DIRS = { builtinDir: process.env.M2S_MODELS, userDir: process.env.M2S_USER_MODELS };
const post = (m) => process.send(m);

process.on('message', async (m) => {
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
    post({ type: 'result', id: m.id, result: res });
  } catch (e) {
    post({ type: 'error', id: m.id, message: String((e && e.stack) || e) });
  } finally {
    await load.release();
  }
});
