// music2sid – instrument AI in a worker (sound matching, see core/soundmatch.js)
import { matchInstrument } from '../core/soundmatch.js';

self.onmessage = (e) => {
  const { id, targets, model, budget } = e.data;
  const out = [];
  targets.forEach((t, i) => {
    const r = matchInstrument(t, { model, budget, onProgress: (p) => self.postMessage({ type: 'progress', id, p: (i + p) / targets.length }) });
    out.push({ role: t.role, index: t.index, model, preset: r.preset, env: r.env, loss: r.loss, libLoss: r.libLoss, libId: r.libId });
    self.postMessage({ type: 'part', id, result: out[out.length - 1] });
  });
  self.postMessage({ type: 'done', id, results: out });
};
