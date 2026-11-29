// music2sid – stems + notes + drum hits -> tracker song model (the "virtual module" mod2sid converts)
// (c) IT-DUMMKOPFEN, GPL-3.0
//
// Every part (bass, lead vocal, choir, guitar melody, guitar chords, …) becomes one or more
// tracker channels; each part gets one sample cut from its own stem (a clean, typical note), so
// the mod2sid classifier, preset ranking and ADSR fitting work on the real sound of the part.
import { OFF, makeSample } from '../song.js';
import { resample, toMono, midiHz } from './dsp.js';

export const SMP_RATE = 22050;
export const ROWS_PER_PATTERN = 64;

// role -> { de, en, cls (forced class or null = classifier), allowed classes, poly channels }
export const PARTS = {
  kick: { de: 'Bassdrum', en: 'Bass drum', cls: 'kick', drum: true },
  snare: { de: 'Snare', en: 'Snare', cls: 'snare', drum: true },
  tom: { de: 'Toms', en: 'Toms', cls: 'tom', drum: true },
  hihat: { de: 'HiHat', en: 'Hi-hat', cls: 'hihat', drum: true },
  cymbal: { de: 'Becken', en: 'Cymbal', cls: 'cymbal', drum: true },
  bass: { de: 'Bass', en: 'Bass', cls: 'bass' },
  vocal_lead: { de: 'Gesang (Lead)', en: 'Lead vocal', cls: 'lead', allowed: ['lead', 'wood', 'brass', 'strings'] },
  vocal_choir: { de: 'Chor', en: 'Choir', cls: 'choir', allowed: ['choir', 'pad', 'strings'] },
  guitar_lead: { de: 'Gitarre (Melodie)', en: 'Guitar (melody)', cls: 'guitar', allowed: ['guitar', 'lead'] },
  guitar_chords: { de: 'Gitarre (Akkorde)', en: 'Guitar (chords)', cls: 'guitar', allowed: ['guitar', 'keys', 'pad'] },
  piano_lead: { de: 'Piano (Melodie)', en: 'Piano (melody)', cls: 'keys', allowed: ['keys', 'bell'] },
  piano_chords: { de: 'Piano (Akkorde)', en: 'Piano (chords)', cls: 'keys', allowed: ['keys', 'pad'] },
  other_lead: { de: 'Synth / Lead', en: 'Synth / lead', cls: null, allowed: ['lead', 'strings', 'brass', 'wood', 'bell', 'keys', 'pad', 'guitar'] },
  other_chords: { de: 'Flächen / Begleitung', en: 'Pads / backing', cls: null, allowed: ['pad', 'strings', 'keys', 'brass', 'choir', 'guitar'] },
};

const STEM_PARTS = {
  bass: { mono: 'bass' },
  vocals: { lead: 'vocal_lead', poly: 'vocal_choir' },
  guitar: { lead: 'guitar_lead', poly: 'guitar_chords' },
  piano: { lead: 'piano_lead', poly: 'piano_chords' },
  other: { lead: 'other_lead', poly: 'other_chords' },
};

const MIDI_RANGE = { bass: [24, 64], vocals: [40, 88], guitar: [36, 96], piano: [21, 108], other: [24, 108] };

// ---------------------------------------------------------------------------- note helpers
function toRows(notes, grid, nRows) {
  const out = [];
  for (const n of notes) {
    const r0 = Math.round((n.start - grid.t0) / grid.rowSec);
    let r1 = Math.round((n.end - grid.t0) / grid.rowSec);
    if (r0 < 0 || r0 >= nRows) continue;
    if (r1 <= r0) r1 = r0 + 1;
    out.push({ ...n, r0, r1: Math.min(nRows, r1) });
  }
  return out;
}

// monophonic line: per row the strongest active note (lead: higher notes win ties, bass: lower)
function skyline(notes, nRows, { prefer = 'high' } = {}) {
  const byRow = Array.from({ length: nRows }, () => []);
  notes.forEach((n, i) => { for (let r = n.r0; r < n.r1; r++) byRow[r].push(i); });
  const score = (n) => n.amp + (prefer === 'high' ? 0.004 : -0.004) * n.midi;
  const pick = new Int32Array(nRows).fill(-1);
  let cur = -1;
  for (let r = 0; r < nRows; r++) {
    const act = byRow[r]; if (!act.length) { cur = -1; continue; }
    let best = act[0];
    for (const i of act) if (score(notes[i]) > score(notes[best]) || (score(notes[i]) === score(notes[best]) && notes[i].r0 > notes[best].r0)) best = i;
    // a new note that starts here wins over a held one, a held one keeps the line otherwise (hysteresis)
    const fresh = act.filter(i => notes[i].r0 === r);
    if (cur >= 0 && act.includes(cur) && !fresh.length && score(notes[cur]) >= 0.7 * score(notes[best])) best = cur;
    if (fresh.length) { let fb = fresh[0]; for (const i of fresh) if (score(notes[i]) > score(notes[fb])) fb = i; if (score(notes[fb]) >= 0.8 * score(notes[best])) best = fb; }
    pick[r] = best; cur = best;
  }
  const line = [], used = new Set();
  for (let r = 0; r < nRows;) {
    const i = pick[r]; if (i < 0) { r++; continue; }
    let e = r; while (e < nRows && pick[e] === i) e++;
    line.push({ ...notes[i], r0: r, r1: e, retrig: notes[i].r0 === r || !line.length || line[line.length - 1].midi !== notes[i].midi || line[line.length - 1].r1 !== r });
    used.add(i); r = e;
  }
  // merge continuation pieces of the same note (when the line returns to a held note without onset)
  const merged = [];
  for (const n of line) {
    const p = merged[merged.length - 1];
    if (p && !n.retrig && p.midi === n.midi && p.r1 === n.r0) p.r1 = n.r1; else merged.push(n);
  }
  return { line: merged, used };
}

// polyphonic notes -> channels (greedy voice allocation, at most maxCh channels, weakest notes dropped)
function allocate(notes, maxCh) {
  const chans = [];
  const sorted = notes.slice().sort((a, b) => a.r0 - b.r0 || b.amp - a.amp);
  for (const n of sorted) {
    let c = chans.findIndex(ch => ch.end <= n.r0);
    if (c < 0 && chans.length < maxCh) { chans.push({ end: 0, notes: [] }); c = chans.length - 1; }
    if (c < 0) {
      // all busy: cut the weakest held note if this one is stronger
      let w = -1; for (let i = 0; i < chans.length; i++) { const l = chans[i].notes[chans[i].notes.length - 1]; if (l && l.amp < n.amp * 0.8 && (w < 0 || l.amp < chans[w].notes[chans[w].notes.length - 1].amp)) w = i; }
      if (w < 0) continue;
      const l = chans[w].notes[chans[w].notes.length - 1];
      if (l.r0 >= n.r0) continue;
      l.r1 = n.r0; c = w;
    }
    chans[c].notes.push({ ...n }); chans[c].end = n.r1;
  }
  return chans.map(c => c.notes);
}

// ---------------------------------------------------------------------------- sample excerpts
function pickExcerptNote(notes, all, rate, minDur = 0.2) {
  if (!notes.length) return null;
  const mids = notes.map(n => n.midi).sort((a, b) => a - b), med = mids[mids.length >> 1];
  let best = null, bs = -1e9;
  for (const n of notes) {
    const dur = n.end - n.start;
    if (dur < minDur * 0.5) continue;
    // isolation: other notes of the same stem sounding during the excerpt
    let overlap = 0;
    for (const o of all) if (o !== n && o.start < n.start + Math.min(dur, 1) && o.end > n.start - 0.02) overlap += Math.min(o.end, n.end) - Math.max(o.start, n.start);
    const s = n.amp * 2 + Math.min(dur, 1.2) - overlap * 1.5 - Math.abs(n.midi - med) * 0.03;
    if (s > bs) { bs = s; best = n; }
  }
  return best || notes[0];
}

function cutSample(index, name, mono, rate, t0, t1, { loop = false, pitch = null } = {}) {
  const a = Math.max(0, Math.floor((t0 - 0.005) * rate)), b = Math.min(mono.length, Math.ceil(t1 * rate));
  let seg = resample(mono.subarray(a, Math.max(a + 32, b)), rate, SMP_RATE);
  let peak = 1e-6; for (const v of seg) peak = Math.max(peak, Math.abs(v));
  const fade = Math.min(seg.length >> 2, Math.round(0.01 * SMP_RATE));
  const d = new Int8Array(seg.length);
  for (let i = 0; i < seg.length; i++) {
    let g = 1; if (i > seg.length - fade) g = (seg.length - i) / fade;
    d[i] = Math.max(-127, Math.min(127, Math.round(seg[i] / peak * 120 * g)));
  }
  let loopStart = 0, loopLength = 0;
  if (loop && d.length > 2000) {
    // loop the middle of the note on whole periods of its pitch
    const per = pitch ? SMP_RATE / midiHz(pitch) : 200;
    loopStart = Math.round(d.length * 0.45);
    loopLength = Math.max(32, Math.round(Math.max(1, Math.floor(d.length * 0.4 / per)) * per));
    if (loopStart + loopLength > d.length) loopLength = d.length - loopStart;
  }
  return makeSample(index, name, d, { loopStart, loopLength, volume: 64, c4: SMP_RATE });
}

// ---------------------------------------------------------------------------- main
// input: { rate, mix:[L,R], stems:{name:[L,R]}, notes:{stem:[notes]}, drums:[hits], grid, title }
// use = { stems: ['bass', 'drums', …] | null (all), drums: ['kick', 'snare', …] | null (all) }: only these parts go into the song
export function buildSong(input, { maxPoly = 3, rowsPerPattern = ROWS_PER_PATTERN, speed = 6, use = null } = {}) {
  const useStem = (s) => !use || !use.stems || use.stems.includes(s);
  const useDrum = (r) => !use || !use.drums || use.drums.includes(r);
  const { rate, stems, notes, drums, grid } = input;
  const dur = input.mix[0].length / rate;
  const nRows = Math.max(rowsPerPattern, Math.ceil((dur - grid.t0) / grid.rowSec) + 1);
  const parts = []; // { role, stem, channels: [[{r0,r1,midi,vol}]], sample, info }
  const monoCache = {};
  const mono = (s) => (monoCache[s] ||= toMono(stems[s]));
  // loudness of each stem relative to the mix decides whether it is used at all
  const rmsOf = (x) => { let s = 0; for (let i = 0; i < x.length; i += 4) s += x[i] * x[i]; return Math.sqrt(s / (x.length / 4)); };
  const mixRms = rmsOf(toMono(input.mix)) || 1e-6;
  const level = {};
  for (const s of Object.keys(stems)) level[s] = 20 * Math.log10((rmsOf(mono(s)) || 1e-9) / mixRms);

  // ---- drums
  if (drums && drums.length && level.drums > -30 && useStem('drums')) {
    const groups = { kick: [], snare: [], tom: [], hihat: [], cymbal: [] };
    for (const h of drums) (groups[h.type === 'hihat_open' ? 'hihat' : h.type] || groups.hihat).push(h);
    for (const [role, hits] of Object.entries(groups)) {
      if (hits.length < 3 || !useDrum(role)) continue;
      const rows = [];
      let lastRow = -1;
      for (const h of hits) {
        const r = Math.round((h.t - grid.t0) / grid.rowSec);
        if (r < 0 || r >= nRows || r === lastRow) continue;
        rows.push({ r0: r, r1: r + 1, midi: 60, amp: h.level, open: h.type === 'hihat_open', dec: h.dec }); lastRow = r;
      }
      // sample: a loud, isolated hit
      // (isolated from ALL drum hits: a kick under a hi-hat is a mixture, not a kick sound)
      const others = drums.filter(o => !hits.includes(o)).map(o => o.t);
      // (short hi-hat ticks hardly cover the decay of a snare or tom: those only end at a heavier hit)
      const light = (o) => role !== 'hihat' && role !== 'cymbal' && (o.type === 'hihat' || o.type === 'hihat_open');
      const nextAny = (h) => { let n = 9; for (const o of drums) if (o.t > h.t + 0.03 && o.t - h.t < n && !light(o)) n = o.t - h.t; return n; };
      const iso = hits.map((h, i) => {
        const gap = Math.min(i ? h.t - hits[i - 1].t : 1, nextAny(h));
        const hit = others.some(t => Math.abs(t - h.t) < 0.03) ? 0.25 : 1; // something else sounds at the same time
        return { h, gap, sc: h.level * Math.min(gap, 0.4) * hit };
      }).sort((a, b) => b.sc - a.sc);
      const ex = iso[0].h;
      const len = Math.min(0.5, Math.max(role === 'kick' || role === 'hihat' ? 0.12 : 0.25, ex.dec + 0.05), Math.max(0.06, nextAny(ex) - 0.005));
      parts.push({ role, stem: 'drums', drum: true, channels: [rows], excerpt: { t0: ex.t, t1: ex.t + len, midi: 60 }, hits: hits.length,
        drumInfo: { dec: ex.dec, cen: ex.cen, flat: ex.flat, open: hits.filter(h => h.type === 'hihat_open').length / hits.length } });
    }
  }

  // ---- pitched stems
  for (const [stem, map] of Object.entries(STEM_PARTS)) {
    const list = notes[stem]; if (!useStem(stem) || !list || !list.length || !(level[stem] > -32)) continue;
    const [lo, hi] = MIDI_RANGE[stem];
    let ns = toRows(list.filter(n => n.midi >= lo && n.midi <= hi), grid, nRows);
    if (ns.length < 4) continue;
    // quiet notes of a loud stem are mostly crosstalk of other instruments
    const amps = ns.map(n => n.amp).sort((a, b) => a - b), aMed = amps[amps.length >> 1];
    ns = ns.filter(n => n.amp >= aMed * 0.55);
    if (map.mono) {
      const { line } = skyline(ns, nRows, { prefer: 'low' });
      if (line.length >= 4) parts.push({ role: map.mono, stem, channels: [line], src: line });
      continue;
    }
    const { line, used } = skyline(ns, nRows, { prefer: 'high' });
    const rest = ns.filter((n, i) => !used.has(i));
    // a lead line only when the stem is mostly monophonic or the line stands out
    if (line.length >= 4) parts.push({ role: map.lead, stem, channels: [line], src: line });
    if (rest.length >= 8) {
      const ch = allocate(rest, maxPoly).filter(c => c.length >= 4);
      if (ch.length) parts.push({ role: map.poly, stem, channels: ch, src: rest });
    }
  }

  // ---- samples, one per part
  const samples = [];
  for (const p of parts) {
    let ex = p.excerpt;
    if (!ex) {
      const all = notes[p.stem];
      const n = pickExcerptNote(p.src, all, rate);
      ex = { t0: n.start, t1: Math.min(n.end + 0.15, n.start + 1.6), midi: n.midi, gate: n.end - n.start };
    }
    const meanDur = p.drum ? 0 : p.src.reduce((s, n) => s + (n.end - n.start), 0) / p.src.length;
    const loop = !p.drum && meanDur > 0.45;
    const s = cutSample(samples.length + 1, PARTS[p.role].en, mono(p.stem), rate, ex.t0, ex.t1, { loop, pitch: ex.midi });
    samples.push(s);
    p.sample = s.index; p.exMidi = ex.midi; p.level = level[p.stem];
    p.ex = { t0: ex.t0, t1: ex.t1, gate: ex.gate ?? (ex.t1 - ex.t0) * 0.5 };
  }

  // ---- channels + patterns
  const chanList = [];
  for (const p of parts) for (const c of p.channels) chanList.push({ part: p, notes: c });
  const NCH = chanList.length;
  // the song starts at the first row of the audio; the first pattern runs up to the next bar line,
  // all others are bar-aligned (repeating bars give identical patterns)
  const rs = Math.max(0, Math.round(-grid.t0 / grid.rowSec));
  const bounds = [rs];
  const firstBar = Math.ceil(rs / 16) * 16;
  if (firstBar > rs) bounds.push(firstBar);
  for (let r = bounds[bounds.length - 1] + rowsPerPattern; r < nRows; r += rowsPerPattern) bounds.push(r);
  bounds.push(nRows);
  const patterns = [], patOf = new Int32Array(nRows + 1).fill(-1), rowOf = new Int32Array(nRows + 1);
  for (let k = 0; k + 1 < bounds.length; k++) {
    const len = bounds[k + 1] - bounds[k]; if (len <= 0) continue;
    for (let r = bounds[k]; r < bounds[k + 1]; r++) { patOf[r] = patterns.length; rowOf[r] = r - bounds[k]; }
    patterns.push({ rows: len, data: Array.from({ length: len }, () => new Array(NCH).fill(null)) });
  }
  const setCell = (r, c, cell) => { if (r < rs || r >= nRows) return; const p = patterns[patOf[r]]; if (p) p.data[rowOf[r]][c] = cell; };
  const bpm = speed * 2.5 / grid.rowSec;
  chanList.forEach((ch, c) => {
    const p = ch.part;
    const amps = ch.notes.map(n => n.amp), amax = Math.max(...amps, 1e-6);
    const sorted = ch.notes.slice().sort((a, b) => a.r0 - b.r0);
    for (let i = 0; i < sorted.length; i++) {
      const n = sorted[i];
      const vol = Math.max(12, Math.min(64, Math.round(64 * Math.pow(n.amp / amax, p.drum ? 0.6 : 0.8))));
      const note = p.drum ? 61 : 61 + (n.midi - p.exMidi);
      if (note < 1 || note > 120) continue;
      if (n.retrig === false && i > 0) continue; // continuation of a held note
      setCell(n.r0, c, { note, ins: p.sample, vol, fx: [] });
      const next = sorted[i + 1];
      if (!p.drum && (!next || next.r0 > n.r1)) setCell(n.r1, c, { note: OFF, ins: 0, vol: null, fx: [] });
    }
  });
  const song = {
    format: 'music2sid', title: input.title || 'music2sid', channels: NCH, linear: false, samples,
    orders: patterns.map((_, i) => i), restart: 0, patterns, speed, bpm, chanVol: new Array(NCH).fill(64),
  };
  return {
    song, nRows, startRow: rs, startTime: grid.t0 + rs * grid.rowSec,
    parts: parts.map(p => ({ role: p.role, stem: p.stem, sample: p.sample, channels: p.channels.length, notes: p.channels.reduce((s, c) => s + c.length, 0), exMidi: p.exMidi, drum: !!p.drum, drumInfo: p.drumInfo, level: p.level, ex: p.ex })),
    chanParts: chanList.map(c => c.part.role), levels: level,
  };
}
