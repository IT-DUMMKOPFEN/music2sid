// music2sid – ONNX Runtime (WebAssembly build) for the AI process and the command line tool
// (c) IT-DUMMKOPFEN, GPL-3.0. ONNX Runtime: (c) Microsoft, MIT licence.
// The WebAssembly runtime runs the same models on macOS (Apple Silicon + Intel), Windows and Linux
// without native add-ons (native add-ons with large output tensors crash under Electron's memory sandbox).
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import * as ort from 'onnxruntime-web';

const require = createRequire(import.meta.url);
const dist = path.dirname(require.resolve('onnxruntime-web')) + path.sep; // .../onnxruntime-web/dist/
ort.env.wasm.wasmPaths = pathToFileURL(dist.replace('app.asar' + path.sep, 'app.asar.unpacked' + path.sep)).href;
ort.env.wasm.numThreads = Math.max(1, Math.min(8, (os.availableParallelism ? os.availableParallelism() : os.cpus().length) - 1));
ort.env.logLevel = 'error';

export { ort };
export async function createSession(file) {
  return ort.InferenceSession.create(file, { executionProviders: ['wasm'], graphOptimizationLevel: 'all' });
}
