// music2sid – model files on disk: built-in models (app resources) and downloaded optional models
// (c) IT-DUMMKOPFEN, GPL-3.0
import fs from 'node:fs';
import path from 'node:path';
import { MODELS } from '../core/models.js';
import { createSession } from './ort.mjs';

export function modelDirFor(id, { builtinDir, userDir }) {
  const m = MODELS[id];
  if (!m) return null;
  for (const d of (m.builtin ? [builtinDir, userDir] : [userDir, builtinDir])) {
    if (d && m.files.every(f => fs.existsSync(path.join(d, f)))) return d;
  }
  return null;
}

export const isInstalled = (id, dirs) => !!modelDirFor(id, dirs);

// loader with cache: id -> { meta, sessions }
export function makeLoader(dirs) {
  const cache = new Map();
  const load = async (id) => {
    if (cache.has(id)) return cache.get(id);
    const dir = modelDirFor(id, dirs);
    if (!dir) throw new Error(`KI-Modell fehlt / AI model missing: ${id}`);
    const m = MODELS[id];
    const json = m.files.find(f => f.endsWith('.json'));
    let meta = json ? JSON.parse(fs.readFileSync(path.join(dir, json), 'utf8')) : {};
    let sessions;
    if (id === 'htdemucs_6s' && !meta.models) {
      // models-v1 format: one HTDemucs network
      meta = { family: 'demucs', sources: meta.sources, samplerate: 44100, models: [{ file: 'htdemucs_6s.onnx', weights: meta.sources.map(() => 1), ...meta }] };
    }
    if (meta.family === 'demucs') sessions = [];
    if (meta.family === 'demucs') for (const sm of meta.models) sessions.push(await createSession(path.join(dir, sm.file)));
    else if (meta.family === 'roformer') sessions = [await createSession(path.join(dir, meta.file))];
    else if (meta.family === 'larsnet') { sessions = {}; meta.sources.forEach((s, i) => { sessions[s] = meta.files[i]; }); for (const s of meta.sources) sessions[s] = await createSession(path.join(dir, sessions[s])); }
    else sessions = [await createSession(path.join(dir, m.files[0]))];
    const r = { meta, sessions };
    cache.set(id, r);
    return r;
  };
  // free the WebAssembly memory of all sessions (big models need it for the next one)
  load.release = async (id = null) => {
    for (const [k, r] of [...cache.entries()]) {
      if (id && k !== id) continue;
      const list = Array.isArray(r.sessions) ? r.sessions : Object.values(r.sessions);
      for (const s of list) { try { await s.release(); } catch { /* ignore */ } }
      cache.delete(k);
    }
  };
  return load;
}
