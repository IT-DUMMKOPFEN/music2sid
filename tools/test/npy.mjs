// tiny .npy reader (float32, C order) for tests
import fs from 'fs';
export function readNpy(p) {
  const b = fs.readFileSync(p), hl = b.readUInt16LE(8), h = b.slice(10, 10 + hl).toString();
  const shape = h.match(/\(([^)]*)\)/)[1].split(',').filter(s => s.trim()).map(Number);
  const off = 10 + hl, data = new Float32Array(b.buffer.slice(b.byteOffset + off, b.byteOffset + b.length));
  return { shape, data };
}
