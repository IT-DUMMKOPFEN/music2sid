#!/usr/bin/env node
// music2sid command line: node tools/cli.mjs <audio> [--sids N] [--out dir] [--stems dir] [--render sec]
//   [--sep htdemucs_6s|htdemucs_ft|bs_roformer] [--vocals none|melband_kim] [--drums dsp|drumsep|larsnet] [--models dir]
import fs from 'fs'; import path from 'path'; import v8 from 'v8';
import { ort } from '../src/main/ort.mjs';
import { makeLoader } from '../src/main/models.mjs';
import { decodeFile, writeWav } from './test/decode.mjs';
import { analyzeAudio, buildModule, analyzeMusic, convertMusic } from '../src/core/music.js';
import { setModel } from '../src/core/classifier.js';
import { SIDPlayer } from '../src/core/sid.js';
import { PARTS } from '../src/core/audio/transcribe.js';
import { kiTargets, applyKi } from '../src/core/kiinstr.js';
import { matchInstrument } from '../src/core/soundmatch.js';
import { resample, toMono } from '../src/core/audio/dsp.js';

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
const load = makeLoader({ builtinDir: path.join(ROOT, 'models'), userDir: opt('models', path.join(ROOT, 'models')) });
const aiOpts = { separate: opt('sep', 'htdemucs_6s'), vocals: opt('vocals', 'none'), drums: opt('drums', 'dsp') };
let t = Date.now();
// --cache file: keep the AI analysis (separation, notes, drums) between runs
const cacheFile = opt('cache', null);
let ai;
if (cacheFile && fs.existsSync(cacheFile)) ai = v8.deserialize(fs.readFileSync(cacheFile));
else {
  ai = await analyzeAudio(audio, load, ort.Tensor, { stems, ai: aiOpts, onProgress: (s, p, d) => { if (p === 0) process.stderr.write(s + (d ? '(' + d + ')' : '') + ' '); } });
  if (cacheFile) fs.writeFileSync(cacheFile, v8.serialize(ai));
}
await load.release();
const dump = opt('dump-stems', null);
if (dump && !stems) { fs.mkdirSync(dump, { recursive: true }); for (const [k, v] of Object.entries(ai.stems)) await writeWav(path.join(dump, k + '.wav'), v); }
console.error('\nAI', (Date.now() - t) / 1000, 's; bpm', ai.grid.bpm.toFixed(2));
const ctx = buildModule(ai, { title: base });
console.log('parts:', ctx.parts.map(p => `${p.role}(${p.channels}ch,${p.notes}n,${p.level.toFixed(0)}dB)`).join(' '));
const an = analyzeMusic(ctx, {});
const model = opt('model', '8580');
if (args.includes('--ki')) {
  // instrument AI (sound matching), like the app does in its workers
  const R = 22050, mono = {}, dmono = {};
  for (const [k, v] of Object.entries(ai.stems)) mono[k] = resample(toMono(v), ai.rate, R);
  if (ai.drumStems) for (const [k, v] of Object.entries(ai.drumStems)) dmono[k] = resample(toMono(v), ai.rate, R);
  const res = [];
  for (const tg of kiTargets(ctx, an, { rate: R, stems: mono, drumStems: ai.drumStems ? dmono : null })) {
    const r = matchInstrument(tg, { model, budget: +opt('budget', 320) });
    if (args.includes('--ki-dump')) {
      // target hit and the generated instrument as WAVs (listening / spectrogram comparison)
      const { renderNote } = await import('../src/core/soundmatch.js');
      const tot = Math.min(1.4, tg.audio.length / R);
      await writeWav(path.join(out, `ki_${tg.role}_target.wav`), [tg.audio], R);
      await writeWav(path.join(out, `ki_${tg.role}_ki.wav`), [renderNote(r.preset, r.env, { note: tg.note, gateSec: Math.min(tg.gateSec, tot), totalSec: tot, model })], R);
      console.log('  ', tg.role, JSON.stringify(r.params), 'end', tg.endSec.toFixed(3));
    }
    res.push({ ...r, role: tg.role, index: tg.index, model });
    console.log('  KI', tg.role.padEnd(14), 'lib', r.libId, r.libLoss.toFixed(2), '-> KI', r.loss.toFixed(2));
  }
  applyKi(an, res);
}
for (const a of an.samples) if (a.used) console.log('  ', PARTS[a.role]?.de, '->', a.cls, a.presetId, 'shift', a.noteShift, 'w', a.weight);
t = Date.now();
const res = convertMusic(ctx, an, { sids, title: base, model });
console.log('convert', Date.now() - t, 'ms; sid bytes', res.sidInfo.size, 'truncated', !!res.truncated, 'voices', res.voices);
fs.writeFileSync(path.join(out, `${base}_${sids}sid.sid`), res.sid);
for (const s of res.songs) fs.writeFileSync(path.join(out, `${base}_${sids}sid.${s.ext}`), s.data);
if (seconds) {
  const pl = new SIDPlayer(44100, model); pl.load(res.sid);
  const buf = new Float32Array(Math.round(44100 * seconds)); const t2 = Date.now(); pl.generate(buf);
  console.log('render', (Date.now() - t2) / 1000, 's for', seconds, 's');
  await writeWav(path.join(out, `${base}_${sids}sid.wav`), [buf]);
}
