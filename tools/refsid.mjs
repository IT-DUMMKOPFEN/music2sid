#!/usr/bin/env node
// music2sid – analyse a (hand-made) SID tune: trace the SID registers frame by frame and describe
// the instruments (waveform sequence, ADSR, pulse width, filter), arpeggios and note ranges per voice.
// usage: node tools/refsid.mjs tune.sid [--frames N] [--wav out.wav --model 8580]
import fs from 'fs';
import { SIDPlayer } from '../src/core/sid.js';

const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf('--' + k); return i >= 0 ? args[i + 1] : d; };
const file = args[0], frames = +opt('frames', 50 * 360);
const bytes = fs.readFileSync(file);
const pl = new SIDPlayer(44100, opt('model', '8580'));
pl.load(bytes);
const nChips = pl.chips.length;
// CIA timer (tunes with "speed" bit: play rate from the timer the init routine set)
const cia = pl.mem[0xDC04] | (pl.mem[0xDC05] << 8);
const regs = pl.chips.map(() => new Uint8Array(32));
pl.chips.forEach((c, k) => { const w = c.write.bind(c); c.write = (r, v) => { regs[k][r] = v; w(r, v); }; });
const trace = [];
for (let f = 0; f < frames; f++) { pl.cpu.call(pl.tune.play); trace.push(regs.map(r => Uint8Array.from(r))); }

const PAL = 985248;
const midiOf = (fr) => fr > 0 ? 69 + 12 * Math.log2((fr * PAL / 16777216) / 440) : null;
const NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
const nn = (m) => m == null ? '-' : NAMES[Math.round(m) % 12] + (Math.floor(Math.round(m) / 12) - 1);
const wname = (c) => { const w = []; if (c & 0x80) w.push('N'); if (c & 0x40) w.push('P'); if (c & 0x20) w.push('S'); if (c & 0x10) w.push('T'); let s = w.join('') || '-'; if (c & 0x08) s += 't'; if (c & 0x04) s += 'r'; if (c & 0x02) s += 's'; return s + (c & 1 ? '' : '·'); };

console.log(`${file}: ${nChips} SID(s), ${frames} frames, CIA timer ${cia ? cia + ' (' + (PAL / cia).toFixed(1) + ' Hz)' : '-'}`);
const summary = [];
for (let k = 0; k < nChips; k++) for (let v = 0; v < 3; v++) {
  const o = v * 7;
  const notes = [], insts = new Map();
  let arpFrames = 0, vibFrames = 0, pwmFrames = 0, gated = 0;
  for (let f = 1; f < trace.length; f++) {
    const r = trace[f][k], p = trace[f - 1][k];
    const ctrl = r[o + 4], pctrl = p[o + 4];
    const freq = r[o] | (r[o + 1] << 8), pf = p[o] | (p[o + 1] << 8);
    if (ctrl & 1) gated++;
    if ((ctrl & 1) && !(pctrl & 1)) {
      // gate on: instrument signature = ADSR + waveforms of the first 6 frames
      const seq = []; for (let j = 0; j < 6 && f + j < trace.length; j++) seq.push(wname(trace[f + j][k][o + 4]));
      const pw = (r[o + 2] | (r[o + 3] << 8)) & 0xFFF;
      const sig = `AD ${r[o + 5].toString(16).padStart(2, '0')} SR ${r[o + 6].toString(16).padStart(2, '0')} | ${seq.join(' ')}`;
      const e = insts.get(sig) || { sig, n: 0, lo: 999, hi: -1, pw: new Set() };
      const m = midiOf(freq); e.n++; if (m != null) { e.lo = Math.min(e.lo, m); e.hi = Math.max(e.hi, m); } e.pw.add(pw >> 8);
      insts.set(sig, e);
      notes.push({ f, m });
    } else if ((ctrl & 1) && freq !== pf) {
      const d = Math.abs(12 * Math.log2((freq || 1) / (pf || 1)));
      if (d > 2.5) arpFrames++; else if (d > 0.02) vibFrames++;
    }
    const pw = (r[o + 2] | (r[o + 3] << 8)), ppw = (p[o + 2] | (p[o + 3] << 8));
    if ((ctrl & 0x40) && pw !== ppw) pwmFrames++;
  }
  const filt = trace.filter(fr => fr[k][0x17] & (1 << v)).length;
  const list = [...insts.values()].sort((a, b) => b.n - a.n);
  console.log(`\n== SID ${k + 1} voice ${v + 1}: ${notes.length} notes, gate ${(gated / trace.length * 100).toFixed(0)} %, arpeggio frames ${arpFrames}, vibrato/slide frames ${vibFrames}, PWM frames ${pwmFrames}, filtered ${(filt / trace.length * 100).toFixed(0)} %`);
  for (const e of list.slice(0, 8)) console.log(`   ${String(e.n).padStart(4)}× ${e.sig}  ${nn(e.lo)}..${nn(e.hi)}  PW hi ${[...e.pw].slice(0, 4).map(x => x.toString(16)).join(',')}`);
  summary.push({ chip: k, voice: v, notes: notes.length, arpFrames, vibFrames, pwmFrames, filt: filt / trace.length, instruments: list.length });
}
// filter use
for (let k = 0; k < nChips; k++) {
  const types = new Map(); let cutMin = 9999, cutMax = 0, resSum = 0, n = 0;
  for (const fr of trace) { const r = fr[k]; if (!(r[0x17] & 7)) continue; const ty = ['', 'LP', 'BP', 'LP+BP', 'HP', 'LP+HP', 'BP+HP', 'all'][(r[0x18] >> 4) & 7]; types.set(ty, (types.get(ty) || 0) + 1); const c = (r[0x15] & 7) | (r[0x16] << 3); cutMin = Math.min(cutMin, c); cutMax = Math.max(cutMax, c); resSum += r[0x17] >> 4; n++; }
  console.log(`\nSID ${k + 1} filter: ${n ? [...types].map(([t, c]) => `${t || 'off'} ${(c / trace.length * 100).toFixed(0)} %`).join(', ') + `, cutoff ${cutMin}..${cutMax}, resonance ⌀ ${(resSum / n).toFixed(1)}` : 'not used'}`);
}
const wav = opt('wav', null);
if (wav) {
  pl.load(bytes);
  const out = new Float32Array(Math.round(frames * pl.spf)); pl.generate(out);
  const b = Buffer.alloc(44 + out.length * 2);
  b.write('RIFF', 0); b.writeUInt32LE(36 + out.length * 2, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22);
  b.writeUInt32LE(44100, 24); b.writeUInt32LE(88200, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(out.length * 2, 40);
  let pk = 1e-6; for (const x of out) pk = Math.max(pk, Math.abs(x)); const g = 0.9 / pk;
  for (let i = 0; i < out.length; i++) b.writeInt16LE(Math.round(out[i] * g * 32767), 44 + i * 2);
  fs.writeFileSync(wav, b);
}
