// music2sid – full pipeline: audio -> stems -> notes / drums -> virtual module -> mod2sid -> SID
// (c) IT-DUMMKOPFEN, GPL-3.0
import { replaySong } from './song.js';
import { analyzeMod, rankPresets, descriptor, WEIGHT } from './analyze.js';
import { realNote, DRUM_CLASSES } from './features.js';
import { PRESET_BY_ID } from './library.js';
import { convertSong } from './arrange.js';
import { buildSID } from './sidbuild.js';
import { parseSNG } from './gtsong.js';
import { separateDemucs } from './audio/demucs.js';
import { separateRoformer } from './audio/roformer.js';
import { separateLarsnet } from './audio/larsnet.js';
import { detectNotes } from './audio/notes.js';
import { transcribeDrums, transcribeDrumStems } from './audio/drums.js';
import { analyzeTempo } from './audio/tempo.js';
import { resample, toMono, midiHz } from './audio/dsp.js';
import { buildSong, PARTS, SMP_RATE } from './audio/transcribe.js';

export const SID_CHOICES = [1, 2, 4, 6, 8];
const PITCHED = ['bass', 'vocals', 'guitar', 'piano', 'other'];
// Basic Pitch settings per stem (bass and vocals are cleaner: a little more sensitive)
const NOTE_OPTS = {
  bass: { onsetThresh: 0.45, frameThresh: 0.3, minNoteMs: 90, maxMidi: 67 },
  vocals: { onsetThresh: 0.5, frameThresh: 0.3, minNoteMs: 110 },
  guitar: { onsetThresh: 0.5, frameThresh: 0.3, minNoteMs: 100 },
  piano: { onsetThresh: 0.5, frameThresh: 0.3, minNoteMs: 100 },
  other: { onsetThresh: 0.55, frameThresh: 0.32, minNoteMs: 110 },
};

// ---------------------------------------------------------------------------- step 1: AI analysis
// audio = { rate, channels: [L, R] }; load(id) -> { meta, sessions } (src/main/models.mjs), load.release(id)
// ai = { separate: 'htdemucs_6s' | 'htdemucs_ft' | 'bs_roformer', vocals: 'none' | 'melband_kim', drums: 'dsp' | 'drumsep' | 'larsnet' }
export async function analyzeAudio(audio, load, Tensor, { onProgress = () => {}, bpm = 0, stems: preStems = null, ai = {} } = {}) {
  const rate = 44100;
  let ch = audio.channels.length === 1 ? [audio.channels[0], audio.channels[0]] : audio.channels.slice(0, 2);
  if (audio.rate !== rate) ch = ch.map(c => resample(c, audio.rate, rate));
  const dur = ch[0].length / rate;
  const used = { separate: 'htdemucs_6s', vocals: null, drums: 'dsp' };
  const release = async (id) => { if (load && load.release) await load.release(id); };
  let stems = preStems;
  if (!stems) {
    onProgress('separate', 0, 'htdemucs_6s');
    stems = await separateDemucs(await load('htdemucs_6s'), Tensor, ch, { onProgress: (p) => onProgress('separate', p, 'htdemucs_6s') });
    await release('htdemucs_6s');
  }
  stems = { ...stems };
  // better drums / bass / vocals (guitar, piano and the rest stay from htdemucs_6s)
  if (ai.separate === 'htdemucs_ft' || ai.separate === 'bs_roformer') {
    const id = ai.separate, m = await load(id);
    onProgress('separate2', 0, id);
    const res = m.meta.family === 'roformer'
      ? await separateRoformer(m.sessions[0], Tensor, m.meta, ch, { onProgress: (p) => onProgress('separate2', p, id) })
      : await separateDemucs(m, Tensor, ch, { need: ['drums', 'bass', 'vocals'], onProgress: (p) => onProgress('separate2', p, id) });
    for (const k of ['drums', 'bass', 'vocals']) if (res[k]) stems[k] = res[k];
    used.separate = id;
    await release(id);
  }
  if (ai.vocals === 'melband_kim') {
    const m = await load('melband_kim');
    onProgress('vocals', 0, 'melband_kim');
    const res = await separateRoformer(m.sessions[0], Tensor, m.meta, ch, { onProgress: (p) => onProgress('vocals', p, 'melband_kim') });
    stems.vocals = res.vocals; used.vocals = 'melband_kim';
    await release('melband_kim');
  }
  const notes = {};
  const rmsOf = (x) => { let a = 0; for (let i = 0; i < x.length; i += 8) a += x[i] * x[i]; return Math.sqrt(a / (x.length / 8)) || 1e-9; };
  const mixRms = rmsOf(ch[0]);
  const pitch = await load('basic_pitch');
  for (let i = 0; i < PITCHED.length; i++) {
    const s = PITCHED[i];
    if (!stems[s]) continue;
    // (nearly) silent stems are skipped: they are not used anyway (see transcribe.js) and cost time
    if (20 * Math.log10(rmsOf(stems[s][0]) / mixRms) < -40) { notes[s] = []; continue; }
    onProgress('notes', i / PITCHED.length, s);
    notes[s] = await detectNotes(pitch.sessions[0], Tensor, stems[s], rate, NOTE_OPTS[s]);
  }
  onProgress('drums', 0, ai.drums || 'dsp');
  let drums = [], drumStems = null;
  if (stems.drums && (ai.drums === 'drumsep' || ai.drums === 'larsnet')) {
    const m = await load(ai.drums);
    drumStems = ai.drums === 'larsnet'
      ? await separateLarsnet(m.sessions, Tensor, m.meta, stems.drums, { onProgress: (p) => onProgress('drums', p, 'larsnet') })
      : await separateDemucs(m, Tensor, stems.drums, { onProgress: (p) => onProgress('drums', p, 'drumsep') });
    drums = transcribeDrumStems(drumStems, rate);
    used.drums = ai.drums;
    await release(ai.drums);
  } else if (stems.drums) drums = transcribeDrums(stems.drums, rate);
  onProgress('tempo', 0);
  const r2 = 22050;
  const grid = analyzeTempo(resample(toMono(ch), rate, r2), r2, {
    drums: stems.drums ? resample(toMono(stems.drums), rate, r2) : null,
    bass: stems.bass ? resample(toMono(stems.bass), rate, r2) : null, bpmOverride: bpm,
  });
  onProgress('done', 1);
  return { rate, mix: ch, stems, drumStems, notes, drums, grid, duration: dur, used };
}

// ---------------------------------------------------------------------------- step 2: virtual module
export function buildModule(ai, { title = '', bpm = 0, maxPoly = 3, use = null } = {}) {
  let grid = ai.grid;
  if (bpm && Math.abs(bpm - grid.bpm) > 0.01) {
    // user tempo: keep the downbeat, new period
    const beatSec = 60 / bpm;
    let t0 = grid.t0 + 4 * grid.beatSec; while (t0 > 0) t0 -= 4 * beatSec;
    grid = { ...grid, bpm, beatSec, rowSec: beatSec / grid.rowsPerBeat, t0 };
  }
  const built = buildSong({ ...ai, grid, title }, { maxPoly, use });
  const replay = replaySong(built.song, { maxRows: 100000 });
  return { mod: built.song, replay, parts: built.parts, chanParts: built.chanParts, levels: built.levels, grid, startTime: built.startTime };
}

// ---------------------------------------------------------------------------- step 3: instruments
export function analyzeMusic(ctx, opts = {}) {
  const analysis = analyzeMod(ctx.mod, ctx.replay, opts);
  for (const p of ctx.parts) {
    const a = analysis.samples[p.sample - 1];
    if (!a || !a.used) continue;
    const def = PARTS[p.role];
    const s = ctx.mod.samples[p.sample - 1];
    a.role = p.role; a.part = p;
    a.chord = null; a.beat = null; a.voice = null;
    if (def.drum) {
      a.cls = def.cls;
      const d = descriptor(a.info, s);
      let pr = rankPresets(a.cls, d);
      const di = p.drumInfo || {};
      const want = a.cls === 'kick' ? (di.dec > 0.3 ? 'kick_deep' : di.cen > 1500 ? 'kick_click' : 'kick')
        : a.cls === 'snare' ? (di.flat > 0.5 ? 'snare_noise' : di.dec > 0.2 ? 'snare_fat' : 'snare')
          : a.cls === 'hihat' ? (di.open > 0.5 ? 'hihat_open' : 'hihat') : a.cls === 'cymbal' ? 'crash' : (di.cen < 400 ? 'tom_low' : 'tom_high');
      if (PRESET_BY_ID[want]) pr = [want, ...pr.filter(x => x !== want)];
      a.presets = pr; a.presetId = pr[0]; a.noteShift = 0; a.medianNote = 48;
    } else {
      // pitch is known from the note detection: no octave errors from the period detector
      const hz = midiHz(p.exMidi);
      a.info = { ...a.info, f0Hz: hz, f0norm: 2 * hz / SMP_RATE, pitchConf: 1 };
      let cls = def.cls;
      if (!cls || def.allowed) {
        const ranked = a.ranking.filter(r => (def.allowed || []).includes(r.cls));
        // the classifier may pick a better fitting class within the part's family
        if (ranked.length && (!cls || ranked[0].p > 0.3)) cls = ranked[0].cls;
        if (!cls) cls = 'lead';
      }
      if (a.cleanGuitar && p.stem === 'guitar') cls = 'guitar';
      a.cls = cls;
      if (!a.cleanGuitar || p.stem !== 'guitar') {
        a.presets = rankPresets(cls, descriptor(a.info, s));
        a.presetId = a.presets[0];
      }
      const notes = (ctx.replay.rows.length ? usagePeriods(analysis.usage, p.sample) : []).map(per => realNote(a.info, per)).filter(n => n !== null);
      const med = notes.length ? notes.slice().sort((x, y) => x - y)[notes.length >> 1] : null;
      let shift = 0;
      if (med !== null) {
        const [lo, hi] = cls === 'bass' ? [21, 50] : (cls === 'pad' || cls === 'choir' || cls === 'strings') ? [36, 76] : [36, 84];
        while (med + shift < lo) shift += 12;
        while (med + shift > hi) shift -= 12;
      }
      a.medianNote = med; a.noteShift = shift;
    }
    // what matters most when voices are scarce: lead vocal / melody, bass, kick, snare, then the rest
    const roleWeight = { vocal_lead: 11, bass: 10, kick: 9, snare: 8.5, other_lead: 8, guitar_lead: 8, piano_lead: 7.5, hihat: 6, guitar_chords: 6, piano_chords: 5.5, vocal_choir: 5, other_chords: 5, tom: 5, cymbal: 3 };
    a.weight = roleWeight[p.role] ?? (WEIGHT[a.cls] ?? 5);
    // parts much quieter than the mix matter less
    if (p.level < -24) a.weight *= 0.8;
    a.sustained = !DRUM_CLASSES.has(a.cls);
    a.lengthSec = a.sustained ? 1e9 : a.lengthSec;
  }
  analysis.parts = ctx.parts;
  return analysis;
}
function usagePeriods(usage, idx) { const u = usage[idx]; return u ? u.periods : []; }

// ---------------------------------------------------------------------------- step 4: SID
export function convertMusic(ctx, analysis, opts = {}) {
  const year = new Date().getFullYear();
  const sids = SID_CHOICES.includes(+opts.sids) ? +opts.sids : 2;
  let res, sid, limit = 0;
  for (let attempt = 0; attempt < 12; attempt++) {
    res = convertSong(ctx.mod, ctx.replay, analysis, { ...opts, sids, ...(limit ? { limitRows: limit } : {}) });
    try {
      sid = buildSID(res.song, {
        initTempo: res.initTempo, gate: res.gate, model: opts.model || '6581', load: 0x1000,
        name: opts.title || ctx.mod.title || 'music2sid', author: opts.author || 'music2sid', released: opts.released || `${year} music2sid`,
      });
      break;
    } catch (e) {
      // the C64 memory ($1000-$CFFF) is full: shorten the song step by step
      if (!/too large/.test(e.message)) throw e;
      limit = Math.floor((limit || res.rowsTotal) * 0.85);
      if (attempt === 11) throw e;
    }
  }
  if (limit) res.truncated = true;
  // 1 SID: GoatTracker 2 .sng, 2 SIDs: GoatTracker Stereo .sng, 4/6/8 SIDs: C64 GrooveGoat .ggt (6 as 8)
  const ggt = sids > 2;
  const data = ggt ? res.song.toGGT(sids, { model: opts.model }) : res.song.toSNG();
  parseSNG(data, res.voices); // self-check, throws on a malformed file
  return { ...res, sids, sid: sid.psid, songs: [{ ext: ggt ? 'ggt' : 'sng', data }], sidInfo: { size: sid.size, end: sid.end } };
}
