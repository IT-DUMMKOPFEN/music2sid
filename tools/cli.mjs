#!/usr/bin/env node
// music2sid command line: node tools/cli.mjs <audio> [--sids N] [--out dir] [--stems dir] [--wav]
import fs from 'fs'; import path from 'path';
import { ort, createSession } from '../src/main/ort.mjs';
import { decodeFile, writeWav } from './test/decode.mjs';
import { analyzeAudio, buildModule, analyzeMusic, convertMusic } from '../src/core/music.js';
import { setModel } from '../src/core/classifier.js';
import { SIDPlayer } from '../src/core/sid.js';
import { PARTS } from '../src/core/audio/transcribe.js';

const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf('--' + k); return i >= 0 ? args[i + 1] : d; };
const file = args[0];
const sids = +opt('sids', 2), out = opt('out', '/tmp/out'), stemsDir = opt('stems', null), seconds = +opt('render', 0);
const ROOT = path.join(path.dirname(new URL(import.meta.url).pathname), '..');
setModel(JSON.parse(fs.readFileSync(path.join(ROOT, 'src/core/model.json'))));
fs.mkdirSync(out, { recursive: true });
const base = path.basename(file).replace(/\.\w+$/, '');
const audio = decodeFile(file);
let stems = null;
if (stemsDir) { stems = {}; for (const s of ['drums', 'bass', 'other', 'vocals', 'guitar', 'piano']) stems[s] = decodeFile(path.join(stemsDir, s + '.wav')).channels; }
const meta = JSON.parse(fs.readFileSync(path.join(ROOT, 'models/htdemucs_6s.json')));
const models = {
  demucs: { session: stems ? null : await createSession(path.join(ROOT, 'models/htdemucs_6s.onnx')), meta },
  pitch: { session: await createSession(path.join(ROOT, 'models/basic_pitch.onnx')) },
};
let t = Date.now();
const ai = await analyzeAudio(audio, models, ort.Tensor, { stems, onProgress: (s, p) => { if (p === 0) process.stderr.write(s + ' '); } });
console.error('\nAI', (Date.now() - t) / 1000, 's; bpm', ai.grid.bpm.toFixed(2));
const ctx = buildModule(ai, { title: base });
console.log('parts:', ctx.parts.map(p => `${p.role}(${p.channels}ch,${p.notes}n,${p.level.toFixed(0)}dB)`).join(' '));
const an = analyzeMusic(ctx, {});
for (const a of an.samples) if (a.used) console.log('  ', PARTS[a.role]?.de, '->', a.cls, a.presetId, 'shift', a.noteShift, 'w', a.weight);
t = Date.now();
const res = convertMusic(ctx, an, { sids, title: base });
console.log('convert', Date.now() - t, 'ms; sid bytes', res.sidInfo.size, 'truncated', !!res.truncated, 'voices', res.voices);
for (const p of res.sidParts) fs.writeFileSync(path.join(out, `${base}${p.suffix ? '_' + p.suffix : ''}_${sids}sid.sid`), p.psid);
for (const s of res.songs) fs.writeFileSync(path.join(out, `${base}${s.suffix ? '_' + s.suffix : ''}_${sids}sid.${s.ext}`), s.data);
if (seconds) {
  const pl = new SIDPlayer(44100, '6581'); pl.load(res.preview, 0, res.previewSids);
  const buf = new Float32Array(Math.round(44100 * seconds)); const t2 = Date.now(); pl.generate(buf);
  console.log('render', (Date.now() - t2) / 1000, 's for', seconds, 's');
  await writeWav(path.join(out, `${base}_${sids}sid.wav`), [buf]);
}
