// separate files into stems and cache them as .f32 (test helper)
import fs from 'fs'; import path from 'path';
import ort from 'onnxruntime-node';
import { decodeFile, writeWav } from './decode.mjs';
import { separate } from '../../src/core/audio/demucs.js';
const meta = JSON.parse(fs.readFileSync('models/htdemucs_6s.json'));
const sess = await ort.InferenceSession.create('models/htdemucs_6s.onnx', { intraOpNumThreads: 0 });
for (const f of process.argv.slice(2)) {
  const out = '/tmp/stems/' + path.basename(f).replace(/\.\w+$/, ''); fs.mkdirSync(out, { recursive: true });
  const a = decodeFile(f); const t = Date.now();
  const st = await separate(sess, ort.Tensor, meta, a.channels);
  console.log(f, 'sec', a.channels[0].length / 44100, 'took', (Date.now() - t) / 1000);
  for (const [k, v] of Object.entries(st)) await writeWav(`${out}/${k}.wav`, v);
}
