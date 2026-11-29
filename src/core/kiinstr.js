// music2sid – glue between the analysed parts and the instrument AI (soundmatch.js)
// (c) IT-DUMMKOPFEN, GPL-3.0
import { PRESET_BY_ID } from './library.js';
import { fitADSR } from './analyze.js';
import { MATCH_RATE } from './soundmatch.js';
import { resample } from './audio/dsp.js';
import { PARTS } from './audio/transcribe.js';

// the separated drum sounds of a drum model are cleaner targets than the whole drum part
const DRUM_STEM = { kick: ['kick', 'bombo'], snare: ['snare', 'redoblante'], tom: ['toms'], hihat: ['hihat', 'platillos', 'cymbals'], cymbal: ['cymbals', 'platillos'] };
const BAND = { kick: [0, 1600], tom: [0, 3000], hihat: [3000, 20000], cymbal: [3000, 20000] };
const CAT = { kick: 'drums', snare: 'drums', tom: 'drums', hihat: 'drums', cymbal: 'drums', bass: 'bass', lead: 'lead', guitar: 'guitar', keys: 'keys', pad: 'pad',
  strings: 'strings', brass: 'brass', wood: 'wood', choir: 'choir', bell: 'bell' };

// ai: { rate, stems: { name: mono Float32Array }, drumStems }  (mono stems, e.g. the 22050 Hz ones of the UI)
export function kiTargets(ctx, analysis, ai) {
  const out = [];
  for (const p of ctx.parts) {
    const a = analysis.samples[p.sample - 1];
    if (!a || !a.used || !p.ex) continue;
    let src = ai.stems[p.stem], clean = !p.drum;
    if (p.drum && ai.drumStems) for (const k of DRUM_STEM[p.role] || []) if (ai.drumStems[k]) { src = ai.drumStems[k]; clean = true; break; }
    if (!src) continue;
    const r = ai.rate, a0 = Math.max(0, Math.floor(p.ex.t0 * r)), a1 = Math.min(src.length, Math.ceil((p.ex.t0 + 1.4) * r));
    const audio = r === MATCH_RATE ? Float32Array.from(src.subarray(a0, a1)) : resample(src.subarray(a0, a1), r, MATCH_RATE);
    const smp = ctx.mod.samples[p.sample - 1];
    const library = (a.presets || []).slice(0, 6).filter(id => PRESET_BY_ID[id] && !PRESET_BY_ID[id].auto && id !== 'mute')
      .map(id => ({ id, preset: PRESET_BY_ID[id], env: fitADSR(PRESET_BY_ID[id], a.info, smp, a.cls) }));
    out.push({ role: p.role, index: a.index, cls: a.cls, drum: !!p.drum, info: a.info, note: p.drum ? 48 : Math.max(0, p.exMidi - 12),
      gateSec: p.ex.gate, endSec: p.ex.t1 - p.ex.t0, audio, library,
      // a drum taken from the whole drum part: compare only its own frequency range (no hi-hat in the kick)
      band: clean ? null : (BAND[p.role] || null) });
  }
  return out;
}

// result of matchInstrument -> registered preset 'ki_<role>' (kept in PRESET_BY_ID for the arranger)
export function registerKi(role, cls, res, model) {
  const id = `ki_${role}`;
  const part = PARTS[role] || { de: role, en: role };
  PRESET_BY_ID[id] = {
    ...res.preset, id, ki: true, model, cat: CAT[cls] || 'synth', ad: res.env.ad, sr: res.env.sr,
    de: `★ KI: ${part.de}`, en: `★ AI: ${part.en}`, desc: { bright: 0.5, slow: 0, sus: 0.5 },
    loss: res.loss, libLoss: res.libLoss, libId: res.libId,
  };
  return id;
}

// use the generated instrument where it is clearly closer than the best library preset
export function applyKi(analysis, results, { margin = 0.97, manual = new Set() } = {}) {
  for (const r of results) {
    const a = analysis.samples[r.index - 1];
    if (!a || !a.used) continue;
    const id = registerKi(r.role, a.cls, r, r.model);
    a.kiId = id; a.kiGain = r.libLoss > 0 ? 1 - r.loss / r.libLoss : 0;
    if (!a.presets.includes(id)) a.presets = [id, ...a.presets];
    if (!manual.has(a.index) && r.loss < r.libLoss * margin) a.presetId = id;
  }
}
