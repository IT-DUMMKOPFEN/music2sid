// music2sid – ONNX Runtime (WebAssembly build) for the AI process and the command line tool
// (c) IT-DUMMKOPFEN, GPL-3.0. ONNX Runtime: (c) Microsoft, MIT licence.
// The WebAssembly runtime runs the same models on macOS (Apple Silicon + Intel), Windows and Linux
// without native add-ons (native add-ons with large output tensors crash under Electron's memory sandbox).
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import * as ort from 'onnxruntime-web';

const require = createRequire(import.meta.url);
const dist = path.dirname(require.resolve('onnxruntime-web')) + path.sep; // .../onnxruntime-web/dist/
ort.env.wasm.wasmPaths = pathToFileURL(dist.replace('app.asar' + path.sep, 'app.asar.unpacked' + path.sep)).href;
// the AI runs in its own process, so it may use every core (the UI process stays responsive)
ort.env.wasm.numThreads = Math.max(1, Math.min(16, os.availableParallelism ? os.availableParallelism() : os.cpus().length));
ort.env.logLevel = 'error';

export { ort };
// big models (> 2 GB protobuf limit or simply large) keep their weights in <file>.data (ONNX external data);
// this also avoids holding the weights twice in the WebAssembly memory while loading
export async function createSession(file) {
  const opt = { executionProviders: ['wasm'], graphOptimizationLevel: 'all' };
  const data = file + '.data';
  if (fs.existsSync(data)) {
    return ort.InferenceSession.create(fs.readFileSync(file), { ...opt, enableCpuMemArena: false,
      externalData: [{ path: path.basename(data), data: fs.readFileSync(data) }] });
  }
  return ort.InferenceSession.create(file, opt);
}
