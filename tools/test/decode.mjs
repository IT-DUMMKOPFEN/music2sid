// decode any audio file to stereo float32 44.1 kHz with ffmpeg (tests / CLI only; the app uses Web Audio)
import { execFileSync } from 'child_process';
export function decodeFile(p, rate = 44100) {
  const buf = execFileSync('ffmpeg', ['-v', 'error', '-i', p, '-f', 'f32le', '-ac', '2', '-ar', String(rate), '-'], { maxBuffer: 1 << 30 });
  const f = new Float32Array(buf.buffer, buf.byteOffset, buf.length / 4), n = f.length / 2;
  const l = new Float32Array(n), r = new Float32Array(n);
  for (let i = 0; i < n; i++) { l[i] = f[2 * i]; r[i] = f[2 * i + 1]; }
  return { rate, channels: [l, r] };
}
export function writeWav(p, chans, rate = 44100) {
  const n = chans[0].length, c = chans.length, b = Buffer.alloc(44 + n * c * 2);
  b.write('RIFF', 0); b.writeUInt32LE(36 + n * c * 2, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20);
  b.writeUInt16LE(c, 22); b.writeUInt32LE(rate, 24); b.writeUInt32LE(rate * c * 2, 28); b.writeUInt16LE(c * 2, 32); b.writeUInt16LE(16, 34);
  b.write('data', 36); b.writeUInt32LE(n * c * 2, 40);
  for (let i = 0; i < n; i++) for (let k = 0; k < c; k++) b.writeInt16LE(Math.max(-32768, Math.min(32767, Math.round(chans[k][i] * 32767))), 44 + (i * c + k) * 2);
  return import('fs').then(fs => fs.writeFileSync(p, b));
}
